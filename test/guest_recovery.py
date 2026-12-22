"""Guest continuity in the actual pages, with an isolated local relay."""
from datetime import datetime, timezone
from playwright.sync_api import expect
from browser_fixture import context, create, guest, home, page

def recovery_check(browser):
    reader = page(context(browser), home)
    reader.clock.install()
    create(reader, capacity=1)
    box = reader.locator('#peer-dialog textarea')
    box.wait_for(timeout=8500)
    link = box.input_value()
    reader.locator('#peer-dialog .peer-head button').click()
    mobile = context(browser, True)
    user = guest(mobile, link, 1)
    user.locator('#queue-question').fill('질문 저장 확인')
    user.locator('#queue-submit').click()
    expect(reader.locator('#pinned')).to_have_text('질문 저장 확인')
    reader.locator('#scope-toggle').click()
    reader.locator('#cards-private').click()
    expect(reader.locator('#scope-value')).to_have_text('참여자만')
    reader.locator('#next-person').click()

    def draw(count):
        expect(user.locator('#wide-draw')).to_be_visible(timeout=10500)
        expect(user.locator('#pinned')).to_have_text('질문 저장 확인')
        expect(user.locator('#lead')).to_contain_text('손님1 (나)')
        expect(reader.locator('#guest-total')).to_have_text('게스트 1/1')
        assert user.url == home+'guest.html'
        assert not user.evaluate("sessionStorage.getItem('rt.guest.recovery')")
        user.locator('#wide-draw').click()
        for tab in (user,reader):
            expect(tab.locator('#pieces .piece')).to_have_count(count,timeout=8000)

    draw(1)
    full = guest(context(browser),link,1)
    expect(full.locator('.peer-status')).to_have_text('게스트 정원이 찼습니다. (1/1)',timeout=8000)
    full.close()
    user.reload()
    draw(2)
    waiting=reader.locator(".chat-tab").filter(has_text="대기실")
    waiting.click()
    events=reader.locator(".chat-event-action")
    expect(events).to_have_text(["입장","재접속"],timeout=9000)

    def wait_socket(tab,count):
        for _ in range(130):
            if tab.evaluate("""n=>wss.length>=n && wss.at(-1).readyState===1 &&
                !document.querySelector('.reconnecting:not([hidden])')""",count):return
            tab.wait_for_timeout(100)
        raise AssertionError(('connection',count))

    now = reader.evaluate("Date.now()")
    def minutes(tab,n):
        tab.clock.set_fixed_time(datetime.fromtimestamp(now/1000+n*60,tz=timezone.utc))
    minutes(reader,29)
    minutes(user,29)
    wait_socket(reader,2)
    wait_socket(user,2)
    draw(3)
    expect(events).to_have_text(["입장","재접속"]) # automatic handover
    minutes(reader,31)
    minutes(user,31)
    user.evaluate("wss.at(-1).close()")
    wait_socket(user,3)
    draw(4)
    user.reload()
    draw(5)
    expect(events).to_have_text(["입장","재접속","재접속","재접속"],timeout=9000)
    expired=page(context(browser),home)
    minutes(expired,31)
    expired.goto(link)
    expect(expired.locator('#peer-dialog')).to_contain_text('초대 링크가 만료되었습니다. 리더에게 새 링크를 요청해 주세요.')
    expired.close()

    user.close()
    expect(reader.locator('#guest-list')).to_contain_text('연결 끊김',timeout=8000)
    lobby=page(reader.context,home)
    expect(lobby.locator('#directory')).to_contain_text('1/1명')
    expect(lobby.locator('#directory')).to_contain_text('재접속 대기 1명')
    expect(events).to_have_count(4) # still reserved
    minutes(reader,33)
    expect(reader.locator('#guest-total')).to_have_text("게스트 0/1",timeout=8500)
    expect(events).to_have_text(["입장","재접속","재접속","재접속","퇴장"],timeout=9000)
    expect(lobby.locator('#directory')).to_contain_text('0/1명',timeout=8500)
    expect(lobby.locator('#directory')).not_to_contain_text('재접속 대기')
    lobby.close()
    expect(reader.locator('#pieces .piece')).to_have_count(5)
    expect(reader.locator('#pinned')).to_have_text('질문 저장 확인')
    reader.close()
    print('정원 1명 비밀방, 새로고침, 만석 안내, 30분 이후 재접속, 예약 만료와 필드 유지 통과')
