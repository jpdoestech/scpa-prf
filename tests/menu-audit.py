"""Isolated disclosure geometry audit: shared production CSS/module and synthetic role headers."""
import functools
import os
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SIZES = [(320,568),(360,800),(375,812),(390,844),(414,896),(430,932),(768,1024),(820,1180),
         (1024,768),(1280,800),(1440,900),(1920,1080),(844,390),(667,375)]
LABELS = ['My account','Find across workspaces','Request insights','Device notifications','Settings','App settings']
TOOLS = ['Add branch','Request options','Employee access','Request permissions','Date needed format','Print templates','Manage PRF records']
ICON = '<svg class="icon" viewBox="0 0 20 20"><circle cx="10" cy="10" r="5"/></svg>'

def buttons(items):
    return ''.join(f'<button class="button secondary">{ICON}{item}</button>' for item in items)

def fixture(variant, theme, base):
    viewed = variant == 'viewed'
    labels = LABELS if not viewed else ['Find across workspaces','Request insights','Settings','App settings','Exit account view']
    controls = '<button class="button account-view-mode">M</button>' if viewed else ''
    bell = '<button class="button account-notifications">N</button>' if variant != 'agency' else ''
    return f'''<!doctype html><html data-theme="{theme}"><head><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="{base}/web/styles.css"></head><body><div id="app"><div class="frame">
    <aside class="sidebar"><div class="brand"><img src="{base}/web/assets/strellas-wordmark.png" alt="Strellas"></div>
    <nav class="nav">{buttons(['My requests','Approval inbox','Transactions','Users','Employees'])}</nav>
    <header class="page-top"><div class="account{' account-view-controls' if viewed else ''}">{controls}
    <details class="account-menu"><summary class="button secondary profile-button" aria-label="Account menu">
    <span class="avatar account-avatar">NZ</span><span class="account-name">Sample Long Employee Name</span>{ICON}</summary>
    <div class="account-menu-panel"><p class="account-full-name">Sample Long Employee Name Without Clipping</p>{buttons(labels)}</div></details>
    {bell}<button class="button signout">X</button></div></header></aside>
    <main class="page"><div class="heading register-heading users-heading"><h1>Users</h1><div class="actions">
    <details class="user-tools"><summary class="button secondary">Tools</summary><div class="user-tools-list">{buttons(TOOLS)}</div></details>
    <button class="button primary">New user</button></div></div><div style="height:1200px"></div></main></div></div>
    <script type="module">import {{setupAnchoredMenus}} from '{base}/web/anchored-menu.js';
    setupAnchoredMenus(document.getElementById('app'));document.body.dataset.ready='true';</script></body></html>'''

def contained(page, panel):
    page.wait_for_function("""s => {
      const p=document.querySelector(s), r=p.getBoundingClientRect(), v=window.visualViewport;
      return p.classList.contains('menu-positioned') && r.width > 0 &&
        r.left >= v.offsetLeft+9 && r.right <= v.offsetLeft+v.width-9 &&
        r.top >= v.offsetTop+9 && r.bottom <= v.offsetTop+v.height-9;
    }""", arg=panel)
    assert page.locator(panel).evaluate("p => p.scrollWidth <= p.clientWidth+1"), f"Horizontal scroll: {panel}"
    last = page.locator(panel + " button").last
    last.scroll_into_view_if_needed()
    assert last.evaluate("""b => { const r=b.getBoundingClientRect(), p=b.parentElement.getBoundingClientRect();
      return r.top>=p.top-1 && r.bottom<=p.bottom+1 && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b; }"""), f"Last action not reachable: {panel}"

def main():
    server = ThreadingHTTPServer(("127.0.0.1",0), functools.partial(SimpleHTTPRequestHandler, directory=ROOT))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    base=f"http://127.0.0.1:{server.server_port}"
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu","--no-zygote","--single-process"])
        page = browser.new_page(viewport={"width":390,"height":844})
        for theme in ['light','dark']:
            for variant in ['officer','agency','viewed']:
                page.goto(base + '/web/styles.css')
                for w,h in SIZES:
                    page.set_viewport_size({"width":w,"height":h})
                    page.set_content(fixture(variant,theme,base))
                    page.wait_for_selector('body[data-ready=true]',state='attached')
                    for disclosure,panel in [('.account-menu','.account-menu-panel'),('.user-tools','.user-tools-list')]:
                        page.locator(disclosure+' summary').click()
                        contained(page,panel)
                        page.locator(disclosure+' summary').click()
                        assert not page.locator(disclosure).evaluate('d => d.open')
                    assert page.evaluate('document.documentElement.scrollWidth') <= w+1
                print(f"PASS {variant}, {theme}: {len(SIZES)} viewport sizes, profile and tools menus")
        page.goto(base+'/web/styles.css')
        page.set_content(fixture('officer','light',base))
        page.wait_for_selector('body[data-ready=true]',state='attached')
        page.locator('.account-menu summary').click()
        contained(page,'.account-menu-panel')
        page.set_viewport_size({"width":320,"height":420})
        contained(page,'.account-menu-panel')
        page.set_viewport_size({"width":430,"height":932})
        contained(page,'.account-menu-panel')
        page.close()
        browser.close()
        print("PASS open profile menu repositions on viewport resize")

if __name__ == '__main__':
    main()
