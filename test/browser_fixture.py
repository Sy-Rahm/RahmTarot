import os, mimetypes, re
from urllib.parse import urlsplit
from pathlib import Path
def clean(s):return re.sub(r'https?://\S+|[A-Za-z0-9_-]{38,}','[redacted]',str(s))[:245]
root=Path(__file__).resolve().parents[1]
issues=[]
def handle(route):
 u=urlsplit(route.request.url)
 if u.netloc!='sy-rahm.github.io' or not u.path.startswith('/RahmTarot/'):
  issues.append('nonasset '+u.netloc+u.path[:55]);return route.abort()
 f=u.path.removeprefix('/RahmTarot/') or 'index.html'
 p=root/'dist'/f
 if p.is_relative_to(root/'dist') and '..' not in p.parts and p.is_file():
   data=p.read_bytes()
   if f.endswith('.html'):data=data.replace(b'connect-src wss:',b'connect-src ws://127.0.0.1:8787 wss:')
   return route.fulfill(status=200,body=data,content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
 issues.append(f);route.abort()
home='https://sy-rahm.github.io/RahmTarot/'
pages=[]
def context(b,mobile=False):
 c=b.new_context(viewport={'width':390,'height':855} if mobile else {'width':1920,'height':1080},is_mobile=mobile,has_touch=mobile)
 c.grant_permissions(["local-network-access","clipboard-write","clipboard-read"],origin="https://sy-rahm.github.io")
 c.route('**/*',handle)
 c.add_init_script("""const WS=WebSocket;window.wss=[];window.exposed=false;
 const check=body=>{if(/테스트 전송|시범 리딩|손님1|nickname|목표 확인/.test(body))window.exposed=true};
 window.WebSocket=class extends WS{
  constructor(url){
   if(!url.startsWith('wss://rahmtarot-relay-pilot.homucz.workers.dev/'))throw Error('unexpected target');
   super(url.replace('wss://rahmtarot-relay-pilot.homucz.workers.dev','ws://127.0.0.1:8787'));wss.push(this);
   this.addEventListener('message',e=>check(e.data))}
  send(body){check(body);return super.send(body)}
 };""")
 return c
def page(ctx,url):
 g=ctx.new_page();pages.append(g)
 g.set_default_timeout(4900)
 g.on('pageerror',lambda e:issues.append(clean(e)+' '+clean(e.stack)[:105]))
 g.on('console',lambda e:print(e.type,clean(e.text)) if "429" not in e.text and e.type in ['error','warning'] else None)
 g.goto(url)
 return g
def create(r,pin=True,invite=True,capacity=None):
 r.locator('#create-tab').click()
 r.locator('#nickname').fill('리더')
 r.locator('#room-name').fill("시범 리딩")
 if capacity:r.locator('#room-capacity').select_option(str(capacity))
 if pin:
  r.locator('#set-lock').check();r.locator('#room-password').fill('0456')
 r.locator('#submit-entry').click()
 r.locator('#room-menu-toggle').wait_for()
 assert not r.evaluate("sessionStorage.getItem('rt.web.pending')") and r.evaluate('wss.length===0')
 if invite:
  r.locator('#room-menu-toggle').click()
  r.locator('#remote-invite').click()
def guest(c,link,i,pin=True):
 g=page(c,link)
 g.get_by_placeholder('이 방에서 사용할 이름').fill('손님'+str(i))
 assert not urlsplit(g.url).fragment
 if pin:g.get_by_placeholder('숫자 4자리').fill('0456')
 g.get_by_role('button',name='입장하기',exact=True).click()
 return g
