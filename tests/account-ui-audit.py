"""Local signed-in UI audit using fictional roles and intercepted API requests.
Build with PUBLIC_SUPABASE_URL=https://qa.example.test
PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ui_fixture npm run build.
No actual authentication or live data access.
"""
import functools
import os
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / "dist"
SIZES = [(320,568),(375,812),(390,844),(430,932),(667,375),(768,1024),(820,1180),(1280,800),(1920,1080)]
ROLES = ['employee','supervisor','hrd','coordinator','agency_team_leader','agency_supervisor',
         'other','agency_admin','agency_staff','super_admin']
HEADERS = {'access-control-allow-origin':'*','access-control-allow-headers':'*',
           'access-control-allow-methods':'GET, POST, HEAD, OPTIONS','access-control-expose-headers':'content-range'}

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

    def copyfile(self, source, outputfile):
        try: super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError): pass

def geometry(page, selector):
    panel = page.locator(selector)
    panel.wait_for()
    page.wait_for_function("""s => {
      const p=document.querySelector(s),r=p.getBoundingClientRect(),v=window.visualViewport;
      return p.classList.contains('menu-positioned') && r.width>0 &&
        r.left>=v.offsetLeft+9 && r.right<=v.offsetLeft+v.width-9 &&
        r.top>=v.offsetTop+9 && r.bottom<=v.offsetTop+v.height-9;
    }""", arg=selector)
    assert panel.evaluate('p => p.scrollWidth <= p.clientWidth+1'), selector
    last=panel.locator('button').last
    last.scroll_into_view_if_needed()
    assert last.evaluate("""b=>{const r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b}"""), selector

def screen(page,label):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), (label,page.viewport_size)
    assert page.locator('.page h1').count() or page.locator('dialog[open]').count(), label

def main():
    assert 'https://qa.example.test' in (DIST/'index.html').read_text()
    with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=DIST)) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-gpu'])
        ctx=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
        for role in ROLES:
            agency=role in ('agency_admin','agency_staff')
            admin=role=='super_admin'
            approver=role in ('employee','supervisor','hrd')
            account={'id':'a1000000-0000-4000-8000-000000000001','aud':'authenticated','email':'qa-ui@example.test','email_confirmed_at':'2026-12-19T00:00:00Z','app_metadata':{'prf_super_admin':admin},'user_metadata':{'prf_display_name':'Fictional Long Name for Layout Verification'}}
            profile={'id':account['id'],'name':'Fictional Long Name for Layout Verification','role':role,'agency':agency,'approver':approver,'branch':'Test branch','branchIds':['b1000000-0000-4000-8000-000000000001'],'canCreateRequest':approver,'canManageOptions':role in ('supervisor','hrd'),'canManageScpaUsers':role in ('supervisor','hrd'),'canAccessEmployees':agency or admin}
            def mock(route):
                path=urlsplit(route.request.url).path
                method=route.request.method
                if method=='OPTIONS': return route.fulfill(status=204,headers=HEADERS)
                if path=='/auth/v1/token':
                    data={'access_token':'eyJhbGciOiJIUzI1NiJ9.e30.fixture','refresh_token':'mock-refresh-token','expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':account}
                elif path=='/auth/v1/user': data=account
                elif path=='/rest/v1/rpc/prf_portal_context': data=profile
                elif path=='/rest/v1/rpc/prf_user_page': data={'accounts':[],'branches':[],'total':0}
                elif path=='/rest/v1/rpc/prf_my_request_summary': data=[0,0,0,0]
                elif path=='/rest/v1/rpc/prf_workforce_page': data={'employees':[],'requests':[],'employee_total':0,'request_total':0,'branches':[],'permissions':{},'agency':agency}
                elif path=='/rest/v1/requests':
                    return route.fulfill(json=[],headers={**HEADERS,'content-range':'*/0'})
                else: return route.fulfill(status=404,headers=HEADERS)
                return route.fulfill(json=data,headers=HEADERS)
            page=ctx.new_page()
            page.set_default_timeout(6000)
            errors=[]
            page.on('pageerror',lambda err:errors.append(str(err)))
            page.route('https://qa.example.test/**',mock)
            page.goto(f'http://127.0.0.1:{server.server_port}')
            page.evaluate('localStorage.clear()')
            page.reload()
            page.locator('#login-form input[name=email]').fill(account['email'])
            page.locator('#login-form input[name=password]').fill('Synthetic-test-only-password')
            page.locator('#login-form button[type=submit]').click()
            page.get_by_role('alertdialog',name='Sign in?').get_by_role('button',name='Sign in',exact=True).click()
            summary=page.locator('.account-menu summary')
            summary.wait_for()
            page.locator('.page h1').wait_for()
            for theme in ('light','dark'):
                page.evaluate("(theme)=>{localStorage.setItem('prf-theme',theme);document.documentElement.dataset.theme=theme}",theme)
                for w,h in SIZES:
                    page.set_viewport_size({'width':w,'height':h})
                    page.evaluate('window.scrollTo(0,0)')
                    screen(page,role)
                    summary.click()
                    geometry(page,'.account-menu-panel')
                    page.locator('.account-menu-panel button').last.focus()
                    page.keyboard.press('Escape')
                    assert not page.locator('.account-menu').evaluate('e=>e.open')
                    assert summary.evaluate('e=>e===document.activeElement')
                    if approver and (w,h)==(375,812):
                        bell=page.locator('.account-notifications')
                        panel='[data-workspace-menu="notifications"] .workspace-menu-panel'
                        bell.click()
                        geometry(page,panel)
                        assert page.evaluate("""selector => {
                          const profile = getComputedStyle(document.querySelector('.account-menu-panel'));
                          const bellMenu = getComputedStyle(document.querySelector(selector));
                          return ['backgroundColor','borderRadius','boxShadow'].every(key => profile[key] === bellMenu[key]);
                        }""",panel)
                        page.locator(panel).get_by_role('button').first.press('Escape')
                        assert bell.evaluate('e=>e===document.activeElement')
                    if admin:
                        tools=page.locator('.user-tools summary')
                        tools.click()
                        geometry(page,'.user-tools-list')
                        page.keyboard.press('Escape')
                        assert not page.locator('.user-tools').evaluate('e=>e.open')
            page.set_viewport_size({'width':375,'height':812})
            page.evaluate('window.scrollTo(0,0)')
            summary.click()
            page.locator('.account-menu-panel [data-action=settings]').click()
            dialog=page.get_by_role('dialog',name='Settings')
            dialog.wait_for()
            for w,h in SIZES:
                page.set_viewport_size({'width':w,'height':h})
                screen(page,'Settings '+role)
                assert dialog.evaluate('e=>e.getBoundingClientRect().width<=innerWidth'), role
            dialog.locator('[data-action=dismiss-option-dialog]').click()
            summary.click()
            page.locator('.account-menu-panel [data-action=profile]').click()
            page.get_by_role('heading',name='My account',exact=True).wait_for()
            for w,h in SIZES:
                page.set_viewport_size({'width':w,'height':h})
                screen(page,'Profile '+role)
            for action in page.locator('.nav button').evaluate_all('els=>els.map(e=>e.dataset.action)'):
                page.set_viewport_size({'width':375,'height':812})
                page.locator(f'.nav [data-action={action}]').click()
                page.locator('.page h1').wait_for()
                if action in ('requests','inbox','transactions'):
                    page.locator('#request-list:not([aria-busy=true])').wait_for()
                    assert not page.get_by_text('Could not load requests',exact=False).is_visible()
                elif action=='admin':
                    if agency: page.locator('.agency-user-list').wait_for()
                    else: page.locator('#user-results:not([aria-busy=true])').wait_for()
                elif action=='workforce': page.locator('.employee-directory').wait_for()
                for w,h in SIZES:
                    page.set_viewport_size({'width':w,'height':h})
                    screen(page,role+' '+action)
            assert not errors, (role,errors)
            print('PASS',role,'role-specific menus, settings, profile, and navigation',flush=True)
            page.close()
        browser.close()
        server.shutdown()
if __name__=='__main__': main()
