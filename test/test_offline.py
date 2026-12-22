import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
target=Path(sys.argv[1]).resolve().as_uri()
issues=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'),headless=True,args=["--disable-gpu","--disable-dev-shm-usage","--no-sandbox"])
 for w,h in [(1350,870),(1920,1080),(960,780),(768,900),(560,762),(390,844),(320,672)]:
  p=b.new_page(viewport={'width':w,'height':h})
  p.set_default_timeout(3200)
  p.on('pageerror',lambda e:issues.append(str(e)[:130]))
  p.on('request',lambda r:issues.append(r.url[:70]) if r.url.startswith('http') else None)
  p.goto(target)
  expect(p.locator('nav button')).to_have_count(3)
  for i,n in enumerate([3,5,8]):
   p.locator('nav button').nth(i).click()
   expect(p.locator('.spot')).to_have_count(n)
   expect(p.locator('#count')).to_contain_text("22장")
   p.locator('#single').click()
   p.locator('#fill').click()
   expect(p.locator('.spot img')).to_have_count(n)
   expect(p.locator('#count')).to_contain_text(str(22-n)+'장')
   assert p.locator('.spot img').evaluate_all('xs=>xs.every(x=>x.complete&&x.naturalWidth>85)')
   assert p.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
   assert p.locator('.spot').evaluate_all("""xs=>{
     const rects=xs.flatMap(x=>[x.getBoundingClientRect(),x.querySelector('span').getBoundingClientRect()]);
     const bounds=xs[0].parentElement.getBoundingClientRect();
     return rects.every((a,i)=>a.left>=bounds.left-0.1&&a.right<=bounds.right+0.1&&a.top>bounds.top&&a.bottom<bounds.bottom&&rects.every((b,j)=>i===j||b.right<=a.left+0.5||a.right<=b.left+0.5||a.top>=b.bottom-0.5||a.bottom<=b.top+0.5))
   }"""),(w,n)
   if os.environ.get("CAPTURE") and i==2 and w in (390,1350):p.screenshot(path='test/off'+str(w)+'.png',full_page=True)
   p.locator('.spot').first.click();expect(p.locator('dialog')).to_be_visible()
   p.locator('#close').click()
   p.locator('#reset').click();expect(p.locator('#count')).to_contain_text('22장')
  p.close();print(w,'passed')
 assert not issues,issues
 b.close()
