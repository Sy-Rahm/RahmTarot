"""Rendered test of the actual reader. No remote service is contacted."""
import os, re
from playwright.sync_api import sync_playwright, expect
from browser_fixture import context, page, home, issues, create
def capture(p,name,bound='#dialog'):
 if os.environ.get('CAPTURE'):p.locator(bound).screenshot(path='test/'+name+'.png',animations='disabled')
def click(p,s):p.locator(s).click()
def pick(p,id,screen=''):
 click(p,'#find-spread')
 click(p,'[data-scope=major]')
 expect(p.locator('.sp-row')).to_have_count(3)
 click(p,'.sp-row[data-spread=major-'+id+']')
 expect(p.locator('.sp-deck-badge')).to_contain_text('메이저 전용')
 if screen:capture(p,screen)
 click(p,'.sp-apply')
def ensure(p,n):
 expect(p.locator('#desk-remaining')).to_have_text(str(22-n))
 expect(p.locator('#deck-total')).to_have_text('/ 22장')
 expect(p.locator('#pieces .piece img')).to_have_count(n)
 paths=p.locator('#pieces .piece img').evaluate_all("els=>els.map(e=>e.getAttribute('src').split('/').pop())")
 assert all(re.fullmatch('m[0-2][0-9].webp',s) for s in paths),paths
 assert len(set(paths))==len(paths)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv("CHROME","/usr/bin/chromium"),headless=True,args=["--disable-gpu","--disable-dev-shm-usage","--no-sandbox"])
 g=page(context(b),home+'guide.html#spreads')
 click(g,'button[data-type=major]')
 expect(g.locator('.hb-count')).to_have_text("3종")
 for id in ['bond','turn','circle']:
  click(g,'button[data-spec=major-'+id+']')
  expect(g.locator('.hb-meaning')).to_contain_text('메이저 22장')
 g.close()
 for id,num in [('bond',3),('turn',5),('circle',8)]:
  p=page(context(b),home)
  create(p,False,False)
  click(p,'#reader-start')
  pick(p,id,'select-'+id)
  expect(p.locator('#spread-active')).to_contain_text('메이저 전용')
  ensure(p,0)
  click(p,'#wide-fan')
  expect(p.locator('.fan-card')).to_have_count(22)
  p.locator('.fan-card').first.click()
  ensure(p,1)
  if p.locator('#dialog').is_visible():click(p,'#close')
  for i in range(1,num):
   click(p,'#wide-draw')
   ensure(p,i+1)
  p.wait_for_timeout(280)
  capture(p,'field-'+id,'#board')
  if id=='turn':
   for i in range(num,22):
    click(p,'#wide-draw');ensure(p,i+1)
   expect(p.locator('#wide-draw')).to_be_disabled()
   expect(p.locator('#wide-fan')).to_be_disabled()
  click(p,'#find-spread');click(p,'.sp-free')
  expect(p.locator('#deck-total')).to_have_text('/ 78장')
  expect(p.locator('#desk-remaining')).to_have_text(str(78-(22 if id=='turn' else num)))
  assert p.evaluate('wss.length===0')
  print('메이저 전용',id,'덱 펼치기, 한 장 뽑기, 배열 전환 통과')
  p.close()
 p=page(context(b,True),home);create(p,False,False);click(p,'#reader-start')
 pick(p,'circle','major-mobile')
 click(p,'#reversal-switch')
 expect(p.locator('#reversal-switch')).to_have_attribute('aria-checked','false')
 ensure(p,0);click(p,'#wide-draw');ensure(p,1)
 expect(p.locator('#card-tools')).to_be_visible()
 for reverse,widths in [(False,(375,390,412)),(True,(320,480,768,1024))]:
  if reverse:click(p,'#reversal-switch')
  expect(p.locator('#rotate')).to_be_visible(visible=reverse)
  for width in widths:
   p.set_viewport_size({'width':width,'height':855})
   assert p.locator('#card-tools').evaluate("""tools=>{
    const name=tools.querySelector('.selected-name'), actions=tools.querySelector('.tool-group')
    return name.clientWidth>=tools.clientWidth-1 && name.scrollWidth<=name.clientWidth+1 &&
      name.getBoundingClientRect().bottom<=actions.getBoundingClientRect().top &&
      tools.scrollWidth<=tools.clientWidth+1
   }"""),(reverse,width)
 p.close()
 p=page(context(b),home);create(p,False,False);click(p,'#reader-start')
 for n in range(1,24):
  click(p,'#wide-draw')
  expect(p.locator('#pieces .piece img')).to_have_count(n)
  if p.locator('#pieces .piece img').evaluate_all("els=>els.some(el=>!el.src.split('/').pop().startsWith('m'))"):break
 pick(p,'turn')
 expect(p.locator('#dialog-title')).to_contain_text('마이너')
 expect(p.locator('#dialog-content p')).to_have_text(['메이저 카드만 필드에 남습니다.','마이너 카드는 메모와 함께 덱으로 돌아갑니다.'])
 p.get_by_role('button',name='취소',exact=True).click()
 expect(p.locator('#pieces .piece img')).to_have_count(n)
 pick(p,'turn')
 p.get_by_role('button',name='돌려놓고 적용',exact=True).click()
 expect(p.locator('#spread-active')).to_contain_text('전환점')
 ensure(p,n-1)
 print('모바일, 도감, 마이너 반환 취소 및 확인 통과')
 assert not issues,issues[:3]
 b.close()
