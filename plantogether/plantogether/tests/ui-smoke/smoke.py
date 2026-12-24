import json, base64, time
from playwright.sync_api import sync_playwright
import os, tempfile
OUT=os.environ.get('SMOKE_OUT') or tempfile.mkdtemp()
G='33333333-3333-4333-8333-333333333333'
def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
exp=int(time.time())+36000
tok=b64({'alg':'HS256'})+'.'+b64({'sub':'11111111-1111-4111-8111-111111111111','exp':exp,'role':'authenticated'})+'.x'
sess={'access_token':tok,'refresh_token':'r','expires_at':exp,'expires_in':36000,'token_type':'bearer','user':{'id':'11111111-1111-4111-8111-111111111111','email':'asha@test.dev'}}
cookie='base64-'+base64.urlsafe_b64encode(json.dumps(sess).encode()).decode().rstrip('=')
pages=['/dashboard','/groups','/groups/new','/discover','/calendar','/notifications','/activity','/profile','/settings','/onboarding','/invite/abc']+[f'/groups/{G}?tab={t}' for t in 'overview members availability preferences budget polls compare ai itinerary expenses chat settings'.split()]
bad=0
with sync_playwright() as p:
    b=p.chromium.launch()
    for label,w,h in [('desk',1280,900),('phone',390,844)]:
        ctx=b.new_context(viewport={'width':w,'height':h})
        ctx.add_cookies([{'name':'sb-127-auth-token','value':cookie,'url':'http://localhost:3112'}])
        for path in pages:
            pg=ctx.new_page(); errs=[]
            pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
            pg.on('console',lambda m:m.type=='error' and 'WebSocket' not in m.text and errs.append(m.text[:200]))
            pg.goto('http://localhost:3112'+path); pg.wait_for_timeout(900)
            over=pg.evaluate('document.documentElement.scrollWidth-innerWidth')
            alerts=pg.locator('[role=alert]').all_inner_texts()
            spin=pg.locator('[aria-label=Loading]').count()
            if errs or over>1 or [a for a in alerts if a.strip()] or spin or '/login' in pg.url:
                bad+=1; print(label,path.replace(G,'G'),errs[:3],'overflow',over,alerts,'spinners',spin,pg.url if '/login' in pg.url else '')
            key=path.split('tab=')[-1].strip('/').replace('/','_')
            pg.screenshot(path=f'{OUT}/{label}_{key}.png')
            pg.close()
    ctx=b.new_context(viewport={'width':390,'height':844}); ctx.add_cookies([{'name':'sb-127-auth-token','value':cookie,'url':'http://localhost:3112'}])
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    def check(cond,label):
        global bad
        print('ok' if cond else 'FAIL',label); bad+=0 if cond else 1
    pg.goto('http://localhost:3112/calendar'); pg.wait_for_timeout(900)
    for v in ['month','week','day','agenda']:
        pg.get_by_role('button',name=v,exact=True).click(); pg.wait_for_timeout(200)
        check(not errs and pg.evaluate('document.documentElement.scrollWidth-innerWidth')<=1,f'calendar {v} view')
        pg.screenshot(path=f'{OUT}/phone_calendar_{v}.png')
    check(pg.locator('a[href="/settings"]').bounding_box()['x']+20<=390,'Settings icon fits on a phone')
    pg.goto(f'http://localhost:3112/groups/{G}?tab=chat'); pg.wait_for_timeout(1200)
    box=pg.locator('main a[aria-current=page]').bounding_box()
    check(box['x']>=0 and box['x']+box['width']<=390,'selected group tab is in view')
    b.close()
print('screen renders',len(pages)*2,'problems',bad)
print('screenshots in', OUT)
