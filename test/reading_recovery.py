"""Cross-role regressions on the locally served Pages build and test relay."""
from playwright.sync_api import expect
from browser_fixture import context, create, guest, home, page


def click(tab, selector):
    tab.locator(selector).click()


def menu(reader, selector):
    if not reader.locator("#room-management").evaluate("node=>node.open"):
        click(reader, "#room-menu-toggle")
    click(reader, selector)


def invite(reader):
    menu(reader, "#remote-invite")
    box = reader.locator("#peer-dialog textarea")
    box.wait_for(timeout=10000)
    link = box.input_value()
    click(reader, "#peer-dialog .peer-head button")
    return link


def download(tab, kind):
    anchor = tab.locator('dialog[open] a[download$=".' + kind + '"]')
    anchor.wait_for(timeout=9500)
    with tab.expect_download() as save:
        anchor.click()
    return save.value.path().read_bytes()


def reading_recovery_check(browser):
    reader = page(context(browser), home)
    create(reader, pin=False, invite=False, capacity=2)
    click(reader, "#help")
    expect(reader.locator("#table-handbook h1")).to_have_text("리더 사용법")
    reader.keyboard.press("Escape")
    first = invite(reader)
    menu(reader, "#invite-room")
    expect(reader.locator("#notice")).to_contain_text("기존 초대 링크가 만료되었습니다.")
    menu(reader, "#invite-room")
    expect(reader.locator("#notice")).to_contain_text("새 링크")
    expect(reader.locator("#gate-info")).to_contain_text("게스트 초대")
    link = invite(reader)
    assert first != link
    expect(reader.locator("#gate-info")).to_be_hidden()
    person = guest(context(browser, True), link, 1, pin=False)
    person.locator("#queue-question").wait_for(timeout=10500)
    with person.context.expect_page() as new_tab:
        click(person, "#help")
    guide = new_tab.value
    expect(guide.locator(".hb-title h1")).to_have_text("게스트 사용법")
    guide.close()
    print("리더와 게스트 대기 중 사용법, 입장 재허용 후 새 초대 링크 발급 통과")

    observer = guest(context(browser), link, 2, pin=False)
    observer.locator("#queue-question").wait_for(timeout=10500)
    person.locator("#queue-question").fill("질문자만 등록한 질문")
    click(person, "#queue-submit")
    expect(reader.locator("#pinned")).to_have_text("질문자만 등록한 질문")
    click(reader, "#next-person")
    expect(person.locator("#wide-draw")).to_be_visible(timeout=9500)
    for variant, caption in [("timeline","과거, 현재, 미래"),("three-advice","상황, 문제, 조언"),
                             ("situation-action-result","상황, 행동, 결과")]:
        click(reader,"#find-spread")
        click(reader,'button[data-size="3"]')
        click(reader,".sp-row[data-spread=timeline]")
        click(reader,".sp-variant[data-mode="+variant+"]")
        click(reader,".sp-apply")
        label = "세 장 일렬 / "+caption
        expect(reader.locator("#spread-active")).to_have_text(label)
        for tab in [person,observer]:
            expect(tab.locator("#current-spread")).to_have_text(label, timeout=9000)
    for width in [320,390,768]:
        person.set_viewport_size({"width":width,"height":860})
        assert person.locator("#current-spread").evaluate("""el=>{
          const r=el.getBoundingClientRect();
          return r.width>0 && r.left>=0 && r.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1;
        }""")
    person.set_viewport_size({"width":390,"height":855})
    click(reader,"#find-spread")
    click(reader,".sp-free")
    expect(person.locator("#current-spread")).to_have_text("자유 배열")
    click(person,"#wide-draw")
    for tab in [observer,reader]:
        expect(tab.locator("#pieces .piece")).to_have_count(1,timeout=9000)
    click(observer,"#export-reading")
    text=download(observer,"txt").decode("utf-8-sig")
    assert text.startswith("질문 비공개\r\n") and "[스프레드] 자유 배열" in text
    assert "리더 사전 배치" not in text and "질문자만 등록한 질문" not in text
    observer.keyboard.press("Escape")
    click(person,"#export-reading")
    assert download(person,"txt").decode("utf-8-sig").startswith("질문자만 등록한 질문\r\n")
    person.keyboard.press("Escape")
    print("3가지 세 장 일렬, 모바일 배열명, 참여자와 대기자의 TXT 구분 통과")

    click(reader,"#memo-toggle")
    click(reader,"#note-summary")
    editor = reader.locator("#desk-note textarea:visible").first
    editor.fill("리더의 마지막 풀이")
    editor.blur()
    expect(reader.locator("#desk-note")).to_contain_text("저장됨",timeout=6000)
    click(reader,"#memo-close")
    click(person,"#back-home")
    click(person,"#dialog button.primary")
    expect(reader.locator("#dialog-title")).to_have_text("질문자가 퇴장했습니다.",timeout=9500)
    expect(reader.locator("#pieces .piece")).to_have_count(1)
    expect(reader.locator("#guest-total")).to_have_text("게스트 1/2")
    expect(reader.locator("#scope-toggle")).to_be_hidden()
    expect(reader.locator("#field-lock")).to_be_hidden()
    expect(observer.locator("#board")).to_be_hidden(timeout=9500)
    expect(observer.locator("#export-reading")).to_be_hidden()
    expect(observer.locator("#memo-toggle")).to_be_hidden()
    observer.locator("#queue-question").fill("다음 질문")
    click(observer,"#queue-submit")
    expect(reader.locator("#queue-count")).to_have_text("1명",timeout=8500)
    reader.get_by_role("button",name="저장하러 가기",exact=True).click()
    assert download(reader,"png").startswith(b"\x89PNG\r\n\x1a\n")
    result=download(reader,"txt").decode("utf-8-sig")
    assert result.startswith("질문자만 등록한 질문\r\n")
    assert "[질문 등록] 손님1" in result and "리더의 마지막 풀이" in result and "#1 " in result
    reader.locator("#dialog").get_by_role("button",name="이번 질문 마치기",exact=True).click()
    reader.locator("#dialog").get_by_role("button",name="종료",exact=True).click()
    expect(reader.locator("#pinned")).to_have_text("다음 질문")
    click(reader,"#next-person")
    expect(observer.locator("#wide-draw")).to_be_visible(timeout=9500)
    for tab in [reader,observer]:
        expect(tab.locator("#pieces .piece")).to_have_count(0)
        expect(tab.locator("#pinned")).to_have_text("다음 질문")
    click(observer,"#export-reading")
    result=download(observer,"txt").decode("utf-8-sig")
    assert "리더의 마지막 풀이" not in result and "질문자만 등록한 질문" not in result
    observer.keyboard.press("Escape")
    print("질문자 퇴장 후 리더 전용 PNG, TXT 저장 및 다음 리딩 초기화 통과")

    lobby = page(reader.context,home)
    expect(lobby.locator("#directory")).to_contain_text("2명)")
    observer.close()
    expect(reader.locator("#guest-total")).to_contain_text("재접속 대기 1명",timeout=12000)
    expect(lobby.locator("#directory")).to_contain_text("1/2명",timeout=10500)
    expect(lobby.locator("#directory")).to_contain_text("재접속 대기 1명",timeout=10500)
    print("방과 이미 열어 둔 로비의 정원 및 재접속 대기 인원 동기화 통과")
    lobby.close()
    reader.close()
    person.close()
