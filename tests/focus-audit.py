"""Local shared-control focus audit; synthetic markup plus real search-select module."""
import functools
import os
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SIZES = [(320,568),(360,800),(375,812),(390,844),(414,896),(430,932),(768,1024),(820,1180),
         (1024,768),(1280,800),(1440,900),(1920,1080),(844,390)]
FIXTURE = """
<main class="page">
  <h1 tabindex="-1">Focus test</h1>
  <label class="search">Search <input type="search" aria-label="Search requests"></label>
  <label>Position <select id="position" data-search-select required>
    <option value="">Select</option><option value="sales">Sales</option></select></label>
  <div class="account-directory-dialog"><label>Account <select id="directory" data-search-select="directory" required>
    <option value="">Search</option><option value="test">Test account</option></select></label></div>
  <input id="plain" aria-label="Text"><textarea aria-label="Note"></textarea>
  <label>Fixed <select id="fixed"><option value="a">A</option><option value="b">B</option></select></label>
  <label class="file-picker button secondary">Choose file<input type="file" aria-label="Choose file"></label>
  <label class="density-option"><input type="radio" name="density" checked><span>Compact</span></label>
  <div class="assignment-checklist"><label class="branch-check"><input type="checkbox">Branch</label></div>
  <label class="branch-check setting-switch"><input type="checkbox" role="switch">Setting</label>
  <table class="data-table request-table"><tbody><tr class="request-row"><td class="prf-record-check">
    <label><input type="checkbox" aria-label="Select PRF"></label></td><td><button class="button secondary">Open</button></td></tr></tbody></table>
  <details><summary>Menu</summary><button>Close</button></details>
  <button id="launch">Open dialog</button>
  <dialog class="option-dialog"><button autofocus>Close</button><input aria-label="Modal field"></dialog>
</main>"""

def ring(page, selector):
    return page.locator(selector).evaluate("""el => {
      const cs = getComputedStyle(el);
      return [cs.outlineStyle, cs.outlineWidth, cs.outlineOffset, cs.outlineColor];
    }""")

def expect_ring(page, selector, expected=True):
    style, width, offset, color = ring(page, selector)
    assert (style != "none" and width != "0px") == expected, (selector, style, width, offset, color)
    return offset, color

def keyboard_focus(page, selector):
    page.keyboard.press("Tab")
    page.locator(selector).focus()
    assert page.locator(selector).evaluate("el => el === document.activeElement")

def audit(page):
    keyboard_focus(page, ".search input")
    assert expect_ring(page, ".search")[0] == "-2px"
    expect_ring(page, ".search input", False)
    keyboard_focus(page, "#position + .search-select input")
    expect_ring(page, "#position + .search-select")
    expect_ring(page, "#position + .search-select input", False)
    page.locator("#position + .search-select input").evaluate("el => el.setAttribute('aria-invalid','true')")
    assert expect_ring(page, "#position + .search-select")[1] == page.locator("html").evaluate("el => {const x=document.createElement('i'); x.style.color='var(--focus-error)'; el.append(x); const c=getComputedStyle(x).color;x.remove();return c}")
    page.locator("#position + .search-select input").evaluate("el => el.removeAttribute('aria-invalid')")
    page.locator("#position").evaluate("el => {el.value='sales';el.dispatchEvent(new Event('change'))}")
    keyboard_focus(page, "#position + .search-select .select-clear")
    expect_ring(page, "#position + .search-select", False)
    expect_ring(page, "#position + .search-select .select-clear")
    keyboard_focus(page, ".search-select-directory input")
    expect_ring(page, ".search-select-directory", False)
    expect_ring(page, ".search-select-directory input")
    for selector in ["#plain", "textarea", ".tap-select-trigger", ".assignment-checklist .branch-check input",
                     '[role=switch]', ".prf-record-check input", ".request-row button", "summary"]:
        keyboard_focus(page, selector)
        expect_ring(page, selector)
        if selector == ".assignment-checklist .branch-check input":
            expect_ring(page, ".assignment-checklist .branch-check", False)
        if selector == ".prf-record-check input":
            expect_ring(page, ".prf-record-check label", False)
            expect_ring(page, ".request-row", False)
        if selector == ".request-row button":
            expect_ring(page, ".request-row", False)
    keyboard_focus(page, ".file-picker input")
    expect_ring(page, ".file-picker")
    expect_ring(page, ".file-picker input", False)
    keyboard_focus(page, ".density-option input")
    expect_ring(page, ".density-option input", False)
    expect_ring(page, ".density-option span")
    page.locator("h1").focus()
    expect_ring(page, "h1", False)
    page.locator("dialog").evaluate("el => el.showModal()")
    keyboard_focus(page, "dialog input")
    expect_ring(page, "dialog input")
    expect_ring(page, "dialog button", False)
    page.locator("dialog").evaluate("el => el.close()")
    # Actual keyboard selection must preserve focus on the selected field.
    control = page.locator("#position + .search-select")
    control.locator(".select-clear").click()
    control.locator("input").press("ArrowDown")
    control.locator("input").press("Enter")
    assert page.locator("#position").input_value() == "sales"
    assert control.locator("input").evaluate("el => el === document.activeElement")
    expect_ring(page, "#position + .search-select .select-clear", False)
    # Reset and choose with a pointer; the neighboring clear button must not gain focus.
    control.locator(".select-clear").click()
    control.get_by_role("option", name="Sales").tap()
    assert page.locator("#position").input_value() == "sales"
    assert not control.locator(".select-clear").evaluate("el => el === document.activeElement")
    expect_ring(page, "#position + .search-select .select-clear", False)
    expect_ring(page, "#position + .search-select", False)

def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(SimpleHTTPRequestHandler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),
                                    args=["--no-sandbox","--disable-gpu","--no-zygote","--single-process"])
        page = browser.new_page(has_touch=True)
        # Source served locally; not connected to Supabase or production.
        page.goto(f"http://127.0.0.1:{server.server_port}/web/styles.css")
        for theme in ["light","dark"]:
            for width,height in SIZES:
                page.set_viewport_size({"width":width,"height":height})
                page.set_content(f'<html data-theme="{theme}"><head><link rel="stylesheet" href="/web/styles.css"></head><body>{FIXTURE}</body></html>')
                page.evaluate("async () => { const {enhanceSelects} = await import('/web/search-select.js'); enhanceSelects(document); }")
                audit(page)
            print(f"PASS {theme}: {len(SIZES)} viewport sizes; shared focus, keyboard/touch selection, validation and dialog checks")
        browser.close()

if __name__ == "__main__":
    main()
