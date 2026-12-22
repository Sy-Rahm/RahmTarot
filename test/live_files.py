"""File and roster checks using only the local browser fixture and test relay."""
from playwright.sync_api import expect
from browser_fixture import page, context, home, create, guest
from reading_recovery import click, invite, menu


def file(tab, kind="txt"):
    anchor=tab.locator('dialog[open] a[data-format="'+kind+'"]')
    anchor.wait_for(timeout=9000)
    with tab.expect_download() as item:
        anchor.click()
    data=item.value.path().read_bytes()
    return item.value.suggested_filename, data if kind=="png" else data.decode("utf-8-sig")


def note(reader, kind, value):
    click(reader, "#memo-toggle")
    click(reader, "#note-"+kind)
    editor=reader.locator("#desk-note textarea:visible").first
    editor.fill(value)
    editor.blur()
    expect(reader.locator("#desk-note")).to_contain_text("저장됨",timeout=8500)
    click(reader, "#memo-close")


def pick(reader, spread):
    click(reader,"#find-spread")
    click(reader,'.sp-row[data-spread="'+spread+'"]')
    click(reader,".sp-apply")


def solo_files(browser):
    r=page(context(browser),home)
    create(r,False,False)
    click(r,"#scope-toggle")
    click(r,"#cards-private")
    expect(r.locator("#notice")).to_have_text("다음 리딩은 참여자만 볼 수 있습니다. 종료 후 [방 전체]로 돌아갑니다.")
    click(r,"#reader-start")
    expect(r.locator("#pinned")).to_have_text("리딩 준비 중 / 참여자만 열람 가능")
    click(r,"#scope-toggle")
    click(r,"#cards-public")
    click(r,"#dialog button.primary")
    expect(r.locator("#pinned")).to_have_text("리딩 준비 중 / 대기자 열람 및 저장 가능")
    pick(r,"timeline")
    note(r,"slot","퇴장 전 보관")
    pick(r,"five-flow")
    click(r,"#finish-round")
    expect(r.locator("#dialog .save-warning")).to_have_text("이전 메모 TXT를 내려받은 기록이 없습니다.")
    r.get_by_role("button",name="저장하러 가기").click()
    assert "퇴장 전 보관" not in file(r)[1]
    assert "퇴장 전 보관" in file(r,"previous")[1]
    r.keyboard.press("Escape")
    click(r,"#finish-round")
    expect(r.locator("#dialog .save-warning")).to_have_count(0)
    r.keyboard.press("Escape")
    pick(r,"timeline")
    click(r,"#wide-draw")
    click(r,"#position-numbers")
    click(r,"#export-reading")
    named=file(r)[1]
    assert "#1 [과거]" in named and "1번 자리 과거 (#1)" in named
    expect(r.locator('[data-format="previous"]')).to_have_count(0)
    r.keyboard.press("Escape")
    note(r,"card","덱에 넣기 전")
    click(r,"#return-card")
    expect(r.locator("#pieces .piece")).to_have_count(0)
    click(r,"#export-reading")
    assert "덱에 넣기 전" in file(r,"previous")[1]
    r.context.close()
    r=page(context(browser,True),home)
    create(r,False,False)
    click(r,"#reader-start")
    r.route("**/cards/*.webp",lambda route:route.fulfill(status=503,body="offline"))
    click(r,"#wide-draw")
    note(r,"summary","이미지 없이 파일 저장")
    click(r,"#export-reading")
    retry=r.locator("#dialog").get_by_role("button",name="다시 시도",exact=True)
    expect(retry).to_be_visible()
    assert "이미지 없이 파일 저장" in file(r)[1]
    r.unroute("**/cards/*.webp")
    retry.click()
    assert file(r,"png")[1].startswith(b"\x89PNG")
    assert "이미지 없이 파일 저장" in file(r)[1]
    r.context.close()


def live_files(browser):
    r=page(context(browser),home)
    create(r,False,False,capacity=4)
    link=invite(r)
    def join(n):
        g=guest(context(browser,n==1),link,n,False)
        g.locator("#queue-question").wait_for(timeout=12000)
        return g
    a=join(1)
    b=join(2)
    a.locator("#queue-question").fill("질문 A")
    click(a,"#queue-submit")
    expect(r.locator("#pinned")).to_have_text("질문 A")
    click(r,"#next-person")
    expect(a.locator("#wide-draw")).to_be_visible(timeout=9500)
    menu(r,"#remove-guest")
    r.locator("#dialog").get_by_role("button",name="손님1",exact=True).click()
    expect(r.locator("#dialog-content > p")).to_have_text("질문자를 내보내면 리딩이 종료됩니다. 카드와 메모는 다시 열 수 없습니다.")
    r.keyboard.press("Escape")
    click(a,"#export-reading")
    original,txt=file(a)
    assert txt.startswith("질문 A")
    click(r,"#edit-question")
    r.locator("#edit-question-text").fill("질문 B")
    click(r,".question-editor .primary")
    expect(a.locator("#pinned")).to_have_text("질문 B")
    changed,txt=file(a)
    assert original!=changed and txt.startswith("질문 B") and file(a)[1]==txt
    a.keyboard.press("Escape")
    click(r,"#wide-draw")
    expect(a.locator("#pieces .piece")).to_have_count(1,timeout=9000)
    click(r,"#export-reading")
    assert "#2 [" not in file(r)[1]
    click(a,"#wide-draw")
    expect(r.locator("#pieces .piece")).to_have_count(2,timeout=9000)
    assert "#2 [" in file(r)[1]
    r.keyboard.press("Escape")
    click(a,"#export-reading")
    assert file(a,"png")[1].startswith(b"\x89PNG")
    menu(r,"#new")
    r.locator("#dialog .modal-actions button").filter(has_text="초기화").click()
    expect(a.locator("#pieces .piece")).to_have_count(0,timeout=9000)
    expect(a.locator('#dialog [data-format="png"]')).to_have_count(0)
    assert "#1 [" not in file(a)[1]
    a.keyboard.press("Escape")
    click(r,"#find-spread")
    click(r,'button[data-size="7"]')
    click(r,'.sp-row[data-spread=mutual]')
    click(r,'.sp-variant[data-mode=group-2-mutual]')
    click(r,'.sp-apply')
    selects=r.locator(".participant-form select")
    expect(selects).to_have_count(2)
    first=selects.nth(0).input_value()
    assert first and selects.nth(1).input_value()
    c=join(3)
    expect(selects.first.locator("option")).to_have_count(4,timeout=9500)
    click(b,"#leave-room")
    click(b,"#dialog button.primary")
    expect(selects.first.locator("option")).to_have_count(3,timeout=9500)
    expect(selects.nth(0)).to_have_value(first)
    expect(selects.nth(1)).to_have_value("")
    expect(r.locator(".participant-form .primary")).to_be_disabled()
    selects.nth(1).select_option(label="손님3")
    click(a,"#leave-room")
    expect(a.locator("#dialog-content p")).to_have_text("방을 나가면 리더만 카드와 메모를 보고 저장할 수 있습니다.")
    click(r,".participant-form .primary")
    expect(c.locator("#current-spread")).to_contain_text("상호 궁합",timeout=9500)
    expect(a.locator("#dialog-content p")).to_have_text("방을 나가도 나머지 참여자는 리딩을 계속할 수 있습니다.",timeout=9500)
    a.keyboard.press("Escape")
    d=join(4)
    expect(r.locator("#guest-total")).to_have_text("게스트 3/4",timeout=9500)
    click(r,"#group-members")
    selects.nth(0).select_option(label="손님4")
    click(r,".participant-form .primary")
    expect(a.locator("#role-line")).to_have_text("카드 조작 불가 / 리딩 채팅 가능",timeout=9500)
    expect(a.locator("#wide-draw")).to_be_hidden()
    a.set_viewport_size({"width":1024,"height":720})
    expect(a.locator("#role-line")).to_be_visible()
    for tab in (d,c,b,a,r):
        tab.context.close()
