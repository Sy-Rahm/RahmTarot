"""Chat audiences, instant feedback, pop-out and retained history on the local relay."""
from playwright.sync_api import expect
from browser_fixture import context, create, guest, home, page
from reading_recovery import click, invite

def chat_check(browser):
    r = page(context(browser), home)
    create(r, False, False, capacity=3)
    link = invite(r)
    g = guest(context(browser, True), link, 1, False)
    w = guest(context(browser), link, 2, False)
    for tab in (g, w):
        tab.locator("#queue-question").wait_for(timeout=9000)
        tab.evaluate("""() => {
            window.received=[];
            addEventListener("rahm-chat",e=>received.push(e.detail.chat.text))
        }""")
    def send(tab, text):
        field=tab.locator(".chat-draft")
        field.fill(text)
        field.press("Enter")
        expect(field).to_have_value("")
    def check(tab, texts):
        expect(tab.locator(".chat-message-text")).to_have_text(texts,timeout=9000)
        expect(tab.locator(".chat-pending")).to_have_count(0,timeout=9000)
        expect(tab.locator(".chat-error")).to_be_hidden()
    send(r,"방 입장")
    for tab in (g, w):
        check(tab,["방 입장"])
    g.locator("#queue-question").fill("비공개 확인")
    click(g,"#queue-submit")
    expect(r.locator("#pinned")).to_have_text("비공개 확인",timeout=8500)
    click(r,"#scope-toggle")
    click(r,"#cards-private")
    click(r,"#next-person")
    expect(g.locator(".chat-target")).to_have_text("비공개 / 리더",timeout=8500)
    expect(w.locator("#pinned")).to_contain_text("비공개",timeout=8500)
    expect(w.locator(".chat-target")).to_have_text("방 전체")
    with r.expect_popup() as child:
        click(r,".chat-detach")
    pop=child.value
    expect(pop.locator(".chat-target")).to_have_text("비공개 / 손님1")
    send(pop,"리더 비공개")
    check(g,["방 입장","리더 비공개"])
    assert g.evaluate("received.includes('리더 비공개')")
    send(g,"게스트 비공개")
    check(pop,["방 입장","리더 비공개","게스트 비공개"])
    expect(pop.locator(".chat-restricted")).to_have_count(2)
    pop.get_by_role("button",name="다시 붙이기").click()
    send(w,"공개 대화")
    first=["방 입장","리더 비공개","게스트 비공개","공개 대화"]
    for tab in (r,g):
        check(tab,first)
    check(w,["방 입장","공개 대화"])
    g.reload()
    check(g,first)
    g.locator(".chat-draft").fill("보내지 않은 비공개 초안")
    click(r,"#scope-toggle")
    click(r,"#cards-public")
    click(r,"#dialog button.primary")
    expect(g.locator(".chat-target")).to_have_text("방 전체",timeout=8500)
    expect(g.locator(".chat-draft")).to_have_value("")
    send(g,"공개 전환")
    for tab in (r,g):
        check(tab,first+["공개 전환"])
    check(w,["방 입장","공개 대화","공개 전환"])
    click(r,"#finish-round")
    r.locator("#dialog").get_by_role("button",name="저장 없이 이번 질문 마치기",exact=True).click()
    for tab in (g,r):
        expect(tab.locator(".chat-boundary")).to_have_text(["질문 시작","질문 종료"],timeout=9000)
        check(tab,first+["공개 전환"])
    check(w,["방 입장","공개 대화","공개 전환"])
    assert not w.evaluate("received.some(text=>text.includes('비공개'))")
    for tab in (w,g,r):
        tab.close()
    print("대기 중 채팅, 비공개 전송, 새 창, 재접속, 공개 전환 및 질문 종료 후 기록 유지 통과")

def full_chat(tabs):
    """A single push overlapping a later page must not conceal a gap."""
    assert len(tabs)==9
    reader=tabs[0]
    def rows(tab):
        return tab.locator(".chat-message-text").filter(has_text="연속")
    for phase in range(2):
        for i,tab in enumerate(tabs):
            tab.evaluate("""([who,start])=>{
                const input=document.querySelector('.chat-draft');
                for(let n=0;n<7;n++){
                    input.value='연속'+who+'-'+(start+n);
                    input.dispatchEvent(new InputEvent('input',{bubbles:true}));
                    input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
                }
            }""",[i,7*phase])
        for tab in tabs:
            expect(rows(tab)).to_have_count(63 if not phase else 100,timeout=10000)
            expect(tab.locator(".chat-pending")).to_have_count(0,timeout=8000)
            expect(tab.locator(".chat-error")).to_be_hidden()
        if not phase:
            reader.wait_for_timeout(3100)
    for i,tab in enumerate(tabs):
        tab.locator(".chat-log").evaluate("el=>el.scrollTop=0")
        expect(rows(tab)).to_have_count(126,timeout=9000)
        lines=rows(tab).all_inner_texts()
        if i==0:
            ordered=lines
            for n in range(9):
                assert [m for m in lines if m.startswith(f"연속{n}-")]==[f"연속{n}-{k}" for k in range(14)]
        assert lines==ordered
    print("리더 및 게스트 8명 동시 전송, 이전 대화 126건 순서와 중복 검사 통과")
