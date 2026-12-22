import os, re
from playwright.sync_api import sync_playwright, expect
from browser_fixture import context, page, home, issues, create
import subprocess, json
from urllib.parse import urlsplit
from browser_fixture import guest, root, pages, clean
from guest_recovery import recovery_check
from room_updates import update_check
from chat_updates import chat_check, full_chat
from reading_recovery import reading_recovery_check
from live_files import live_files, solo_files, concurrent_memos
proc=subprocess.Popen(['node','test/local.mjs'],cwd=root,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def ops(c='status'):
 proc.stdin.write(c+'\n');proc.stdin.flush();return json.loads(proc.stdout.readline())
try:
 assert proc.stdout.readline().strip()=='READY'
 assert ops('open')['mode']=='open'
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.getenv("CHROME","/usr/bin/chromium"),headless=True,args=["--disable-gpu","--disable-dev-shm-usage","--no-sandbox"])
  try:
   rc=context(b);mc=context(b,True)
   r=page(rc,home)
   expect(r.locator('#directory-status')).to_have_text('현재 브라우저에서 열어 둔 방이 없습니다.')
   assert not any(t in r.locator('body').inner_text() for t in ['리더 등록','등록된 리더','등록한 브라우저','프로그램 설치'])
   assert ops()['rooms']==0 and 'devices' not in ops()
   assert r.evaluate('wss.length===0')
   print("처음 방문한 PC에서 로그인 없이 로비 진입")
   create(r)
   box=r.locator('#peer-dialog textarea');box.wait_for(timeout=8500);url=box.input_value()
   assert r.evaluate("wss.length===1 && wss[0].url.endsWith('/room')")
   assert url.startswith(home+'guest.html#W1.')
   expect(r.locator('#peer-dialog')).to_contain_text('초대 링크 유효 시간은 ')
   expect(r.locator('#peer-dialog')).to_contain_text('까지입니다.')
   r.get_by_role("button",name="링크 복사",exact=True).click()
   expect(r.locator('#peer-dialog')).to_contain_text('복사 완료')
   assert r.evaluate('navigator.clipboard.readText()')==url
   print("미등록 PC 브라우저에서 비밀방 개설 및 초대 링크 복사 성공")
   r.locator('#peer-dialog .peer-head button').click()
   g=guest(mc,url,1);g.locator('#queue-question').wait_for(timeout=7900)
   assert ops()['guests']==1
   assert g.locator('#remote-invite').count()==0
   second=page(context(b,True),home)
   create(second,False)
   other=second.locator('#peer-dialog textarea');other.wait_for(timeout=8500);otherurl=other.input_value()
   assert otherurl!=url and otherurl.startswith(home+'guest.html#W1.')
   otherguest=guest(context(b),otherurl,'별도',False)
   otherguest.locator('#queue-question').wait_for(timeout=8000)
   assert ops()['rooms']==2 and ops()['guests']==2
   second.close()
   otherguest.close()
   g.wait_for_timeout(400)
   assert ops()['rooms']==1 and ops()['guests']==1
   print("새 모바일 브라우저도 리더로 초대 성공, 별도 PC 입장 및 방 분리 확인")
   g.evaluate("wss[0].close()")
   for _ in range(100):
    g.wait_for_timeout(100)
    if g.evaluate("wss.length>=2 && document.querySelector('.reconnecting').hidden"):break
   else:raise AssertionError("reconnect")
   draft=g.locator('#room-chat textarea.chat-draft')
   draft.fill('테스트 전송');draft.press('Enter')
   expect(r.locator('#room-chat')).to_contain_text('테스트 전송')
   assert not r.evaluate('exposed') and not g.evaluate('exposed')
   print('게스트 입장 및 재접속, 채팅 수신, 중계 평문 확인 통과')
   room_tabs=[r,g]
   for i in range(2,9):
    tab=guest(mc,url,i)
    tab.locator('#queue-question').wait_for(timeout=7500)
    room_tabs.append(tab)
   assert ops()['guests']==8
   print('동시 8명 성공')
   full_chat(room_tabs)
   assert ops('drain')['mode']=='drain'
   last=guest(mc,url,9);expect(last.locator(".peer-status")).to_have_text("방이 열려 있는지 확인 후 다시 시도해 주세요.",timeout=5800)
   assert ops()['guests']==8
   g.locator('#queue-question').fill('목표 확인')
   g.locator('#queue-submit').click()
   expect(r.locator('#wait-list')).to_contain_text('손님1')
   assert not any(g.evaluate('exposed') for g in [pg for pg in pages if not pg.is_closed()])
   r.bring_to_front()
   if not r.locator('#room-management').evaluate('e=>e.open'):r.locator('#room-menu-toggle').click()
   r.locator('#remote-invite').click();r.get_by_role('button',name='초대 취소',exact=True).click()
   expect(r.locator('#joined-notice')).to_have_text('초대를 취소했습니다. 기존 게스트의 접속은 유지됩니다.')
   assert ops()['guests']==8
   r.locator('#next-person').click()
   r.locator('#find-spread').click()
   r.locator('[data-scope=major]').click()
   r.locator('.sp-row[data-spread=major-circle]').click()
   r.locator('.sp-apply').click()
   expect(g.locator('#current-spread')).to_contain_text('여덟 장의 원 / 메이저 전용')
   for pe in [r,g]:expect(pe.locator('#desk-remaining')).to_have_text("22")
   g.locator('#wide-fan').click()
   expect(g.locator('.fan-card')).to_have_count(22)
   g.locator('.fan-card').first.click()
   for pe in [r,g]:
    expect(pe.locator('#desk-remaining')).to_have_text("21")
    expect(pe.locator('#pieces .piece img').first).to_have_attribute('src',re.compile('/m[0-2][0-9]\\.webp$'))
   if g.locator('#dialog').is_visible():g.locator('#close').click()
   r.locator('#find-spread').click()
   r.locator('.sp-free').click()
   for pe in [r,g]:expect(pe.locator('#desk-remaining')).to_have_text("77")
   print('실시간 메이저 22장, 게스트가 펼쳐서 고르기, 일반 덱 복귀 통과')
   r.locator('#find-spread').click()
   r.locator('button[data-size="7"]').click()
   r.locator('.sp-row[data-spread=mutual]').click()
   expect(g.locator('#current-spread')).to_contain_text('자유 배열')
   r.locator('.sp-apply').click()
   expect(g.locator('#current-spread')).to_contain_text('상호 궁합')
   expect(g.locator('#find-spread')).not_to_be_visible()
   r.locator('#find-spread').click()
   r.locator('.sp-row[data-spread=mutual]').click()
   r.locator('.sp-variant[data-mode=group-2-mutual]').click()
   expect(r.locator('.sp-apply')).to_have_text('참여자 선택')
   r.locator('.sp-apply').click()
   expect(r.locator('.participant-form')).to_be_visible()
   r.locator('#close').click()
   expect(g.locator('#current-spread')).to_contain_text('상호 궁합')
   print('게스트 필드 동기화, 적용 전 상태 유지, 다인 지정과 취소 통과')
   assert not issues,issues[:5]
   r.close();g.wait_for_timeout(970);assert ops()['guests']==0 and ops()['rooms']==0
   mc.close()
   print("신규 입장 중지 및 방 종료 성공")
   solo=page(context(b),home);create(solo,False,False)
   assert solo.evaluate('wss.length===0')
   solo.locator('#reader-start').click()
   expect(solo.locator('#wide-draw')).to_be_visible()
   solo.locator('#help').click()
   solo.locator('#table-handbook .hb-content a[href$="#reconnect"]').click()
   expect(solo.locator('#table-handbook h1')).to_have_text('재접속 및 퇴장')
   solo.keyboard.press('Escape')
   for msg in ['신규 입장을 제한했습니다.', '신규 입장을 허용했습니다.']:
    solo.locator('#room-menu-toggle').click()
    solo.locator('#invite-room').click()
    expect(solo.locator('#notice')).to_have_text(msg)
   solo.locator('#back-home').click()
   expect(solo.locator('#dialog-content')).to_contain_text('종료된 방은 다시 열 수 없습니다.')
   solo.keyboard.press('Escape')
   print('리딩 중 재접속 안내, 신규 입장 제한 및 허용, 방 종료 안내 통과')
   solo.locator('#wide-draw').click()
   solo.wait_for_timeout(500)
   expect(solo.locator('#laid-count')).to_have_text('1')
   solo.locator('#export-reading').click()
   dl=solo.locator('dialog[open] a[download]')
   expect(dl).to_have_count(2)
   for idx in range(2):
    with solo.expect_download() as save:dl.nth(idx).click()
    item=save.value;buf=item.path().read_bytes()
    assert (item.suggested_filename.endswith('.png') and buf.startswith(bytes.fromhex('89504e47'))) or (item.suggested_filename.endswith('.txt') and len(buf)>10)
   solo.keyboard.press('Escape')
   print('PNG 및 TXT 내려받기 성공')
   events=[]
   def dismiss(d):
    events.append(d.type);d.dismiss()
   solo.on('dialog',dismiss)
   try:solo.reload(timeout=2300)
   except:pass
   assert events==['beforeunload'] and solo.url.endswith('reader.html')
   print('중계 미사용 단독 리딩, 카드 뽑기, 새로고침 경고 성공')
   for path in ['#macros','#create','atlas.html','guide.html#start','guide.html#reader','install.html']:
    a=page(rc,home+path);a.wait_for_timeout(450)
    if path.startswith('#'):assert a.locator('dialog[open]').count()>=1
    if path=='install.html':assert a.url==home
    a.close()
   assert not issues,issues[:6]
   assert ops('open')['mode']=='open'
   fresh=page(context(b),home)
   create(fresh,False)
   fresh.locator('#peer-dialog textarea').wait_for(timeout=7000)
   assert ops()['rooms']==1
   fresh.get_by_role('button',name='초대 취소',exact=True).click()
   fresh.wait_for_timeout(450)
   assert ops()['rooms']==0
   fresh.close()
   recovery_check(b)
   update_check(b)
   reading_recovery_check(b)
   solo_files(b)
   live_files(b)
   concurrent_memos(b)
   chat_check(b)
   print('이전 메모, 저장창 갱신, 이미지 재시도, 참여자 입퇴장 동기화 통과')
   assert not issues,issues[:6]
   print('매크로, 방 만들기, 도감, 안내, 설치 주소 이동 성공')
  except Exception as e:
   print(type(e).__name__,clean(e),issues[:6])
   for pg in [pg for pg in pages if not pg.is_closed()][-2:]:
    print(urlsplit(pg.url).path,clean(pg.locator('body').inner_text())[-200:])
    for el in pg.locator('.peer-status:visible,#connection:visible,#home-error:visible,#entry-error:visible,#notice:visible').all():print(clean(el.inner_text()))
   raise SystemExit(1)
  finally:b.close()
finally:
 try:proc.stdin.write("STOP\n");proc.stdin.flush();proc.wait(4)
 except:proc.kill()
