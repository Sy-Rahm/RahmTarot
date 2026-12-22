"""Room settings and live notifications on a private test relay."""
from playwright.sync_api import expect
from browser_fixture import context, page, create, guest, home
from reading_recovery import invite, click
from live_files import note, pick, file

def update_check(browser):
    r=page(context(browser),home)
    create(r,False,False,capacity=1)
    link=invite(r)
    g=guest(context(browser,True),link,1,False)
    g.locator("#queue-question").wait_for(timeout=10000)
    def events(expected):
        expect(r.locator("#room-chat .chat-event-action")).to_have_text(expected,timeout=9500)
    events(["입장"])
    g.reload()
    g.locator("#queue-question").wait_for(timeout=10000)
    events(["입장","재접속"])
    expect(g.locator("#room-capacity")).to_have_count(0)
    guests_lobby=page(g.context,home)
    readers_lobby=page(r.context,home)
    click(r,"#room-menu-toggle")
    r.locator("#room-capacity").select_option("3")
    for tab in [r,g]:
        expect(tab.locator("#guest-total")).to_have_text("게스트 1/3",timeout=8500)
    for tab in [readers_lobby,guests_lobby]:
        expect(tab.locator("#directory")).to_contain_text("1/3명",timeout=8500)
        tab.close()
    r.keyboard.press("Escape")
    other=guest(context(browser),link,2,False)
    other.locator("#queue-question").wait_for(timeout=10000)
    events(["입장","재접속","입장"])
    print("입장, 재접속, 정원 변경 통과")
    click(r,"#room-menu-toggle")
    expect(r.locator('#room-capacity option[value="1"]')).to_have_js_property("disabled",True)
    r.locator("#room-capacity").select_option("2")
    r.keyboard.press("Escape")
    expect(g.locator("#guest-total")).to_have_text("게스트 2/2",timeout=9500)
    g.locator("#queue-question").fill("테스트")
    click(g,"#queue-submit")
    expect(r.locator("#pinned")).to_have_text("테스트",timeout=7000)
    click(r,"#scope-toggle")
    click(r,"#cards-private")
    click(r,"#next-person")
    expect(g.locator("#memo-toggle")).to_be_visible(timeout=8500)
    expect(other.locator("#pinned")).to_contain_text("비공개",timeout=8500)
    expect(r.locator(".chat-event")).to_have_count(0)
    pick(r,"five-flow")
    for i in range(5):
        click(r,"#wide-draw")
        expect(g.locator("#pieces .piece")).to_have_count(i+1,timeout=9500)
    click(r,"#add-clarifier")
    for t in [r,g]:
        cards=t.locator("#pieces .piece")
        expect(cards).to_have_count(6,timeout=9500)
        expect(t.locator('#board')).to_have_attribute('data-spread','five-flow')
        assert cards.evaluate_all("""cards=>{const a=cards.map(c=>c.getBoundingClientRect());
          return a.every((c,i)=>a.slice(i+1).every(d=>c.right<=d.left||d.right<=c.left||c.bottom<=d.top||d.bottom<=c.top))}""")
    note(r,"card","첫 메모")
    def badge(n):
        expect(g.locator("#memo-toggle")).to_have_attribute("data-unread",str(n),timeout=10000)
    badge(1)
    note(r,"card","카드 메모 수정")
    note(r,"slot","미래")
    note(r,"summary","종합 풀이")
    badge(3)
    for t in [r,other]:
        expect(t.locator("#memo-toggle[data-unread]")).to_have_count(0)
    expect(other.locator("#memo-toggle")).to_be_hidden()
    click(g,"#memo-toggle")
    expect(g.locator("#desk-note")).to_contain_text("카드 메모 수정")
    badge(2)
    click(g,"#note-slot")
    badge(1)
    click(g,"#note-summary")
    expect(g.locator("#memo-toggle[data-unread]")).to_have_count(0)
    click(g,"#memo-close")
    note(r,"summary","다시 작성")
    badge(1)
    click(g,"#memo-toggle")
    expect(g.locator("#desk-note")).to_contain_text("다시 작성")
    click(g,"#memo-close")
    click(g,"#export-reading")
    assert "다시 작성" in file(g)[1] and file(g,"png")[1].startswith(b"\x89PNG")
    g.keyboard.press("Escape")
    click(other,"#leave-room")
    click(other,"#dialog .primary")
    r.locator(".chat-tab").filter(has_text="대기실").click()
    events(["입장","재접속","입장","퇴장"])
    expect(r.locator("#guest-total")).to_have_text("게스트 1/2",timeout=9500)
    # A small card's hover memo control used to swallow the click at its centre.
    r.set_viewport_size({"width":1366,"height":768})
    pick(r,"tree")
    target=r.locator('#pieces .piece[data-number="3"]')
    target.hover()
    expect(r.locator("#field-memo-pop")).to_be_visible()
    target.click()
    expect(target).to_have_attribute("aria-pressed","true")
    check_field_space(r,g)
    for tab in (other,g,r):tab.context.close()
    print("기존 링크 정원 변경, 입퇴장과 재접속 구분, 보조 카드 배치, 메모 알림과 공개 범위 통과")


def check_field_space(r,g):
    r.set_viewport_size({"width":1366,"height":768})
    pick(r,"five-flow")
    expect(g.locator("#board")).to_have_attribute("data-spread","five-flow",timeout=9000)
    for t in (r,g):
        click(t,"#zoom-all")
        t.locator("#board").scroll_into_view_if_needed()
        view=t.locator(".field-viewport").bounding_box()
        field=t.locator("#surface").bounding_box()
        assert field["width"]>=1.98*view["width"] and field["height"]>=1.98*view["height"]
        if t==r:
            assert view["width"]>=1000 and view["height"]>=515
            assert t.evaluate("document.body.scrollHeight<=innerHeight+1")
        else:
            assert view["width"]>=360 and view["height"]>=520
    selector='#pieces .piece[data-number="3"]'
    def start_drag(t):
        click(t,"#zoom-out")
        click(t,"#zoom-out")
        expect(t.locator("#zoom-reset")).to_have_text("50%")
        t.locator("#board").scroll_into_view_if_needed()
        card=t.locator(selector).bounding_box()
        view=t.locator(".field-viewport").bounding_box()
        return card["x"]+card["width"]/2,card["y"]+card["height"]/2,view
    def visible(t):
        assert t.locator("#pieces .piece").evaluate_all("""nodes=>{
            const v=document.querySelector('.field-viewport').getBoundingClientRect();
            return nodes.map(n=>n.getBoundingClientRect()).every(c=>c.top>=v.top-1 && c.left>=v.left-1 &&
                c.bottom<=v.bottom+1 && c.right<=v.right+1);
        }""")
    x,y,v=start_drag(r)
    r.mouse.move(x,y)
    r.mouse.down()
    r.mouse.move(v["x"]+v["width"]*.90,v["y"]+v["height"]*.12,steps=8)
    r.mouse.up()
    g.wait_for_function("""()=>{const v=document.querySelector('#surface').getBoundingClientRect(),
        a=document.querySelector('#pieces .piece[data-number="3"]').getBoundingClientRect();
        return a.left+a.width/2>v.x+.78*v.width && a.top+a.height/2<v.y+.24*v.height}""",timeout=9500)
    visible(g)
    click(r,"#zoom-all")
    visible(r)
    # The mobile guest drags the same card back across both axes.
    click(g,"#zoom-reset")
    x,y,v=start_drag(g)
    touch=g.context.new_cdp_session(g)
    def finger(kind,points):
        touch.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":points})
    finger("touchStart",[{"x":x,"y":y}])
    for i in range(1,10):
        finger("touchMove",[{"x":x+(v["x"]+v["width"]*.12-x)*i/9,"y":y+(v["y"]+v["height"]*.87-y)*i/9}])
    finger("touchEnd",[])
    touch.detach()
    r.wait_for_function("""()=>{const v=document.querySelector('#surface').getBoundingClientRect(),
        a=document.querySelector('#pieces .piece[data-number="3"]').getBoundingClientRect();
        return a.left+a.width/2<v.x+.22*v.width && a.top+a.height/2>v.y+.76*v.height}""",timeout=9500)
    visible(r)
    click(g,"#zoom-all")
    visible(g)
    click(r,"#export-reading")
    data=file(r,"png")[1]
    assert int.from_bytes(data[16:20],"big")>2300 and int.from_bytes(data[20:24],"big")>1200
    r.keyboard.press("Escape")
    print("필드 확장, PC와 모바일 간 바깥 영역 카드 이동, 전체 맞춤 및 PNG 저장 통과")
