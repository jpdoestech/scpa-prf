"""Run against a LOCAL PUBLIC_DEMO=true build. Requires Python Playwright and Chromium.
CHROMIUM_PATH optionally selects a local Chromium binary; no production requests.
"""
import functools
import os
import re
import subprocess
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
VIEWPORTS = [(320,568),(360,800),(375,812),(390,844),(414,896),(430,932),(768,1024),(820,1180),
             (1024,768),(1280,800),(1440,900),(1920,1080),(844,390)]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

def audit(page, screen):
    for width, height in VIEWPORTS:
        page.set_viewport_size({"width":width,"height":height})
        actual = page.evaluate("document.documentElement.scrollWidth")
        assert actual <= width + 1, f"{screen} {width}x{height} overflow: {actual}"
    print(f"PASS {screen}: {len(VIEWPORTS)} viewport widths")

def select(page, selector, value):
    page.locator(selector).evaluate("(el, val) => { el.value = val; el.dispatchEvent(new Event('change', {bubbles:true})); }", value)

def menu(page, title):
    panel = page.get_by_role("group", name=title, exact=True)
    panel.locator(".workspace-menu-row").first.wait_for()
    assert panel.evaluate("""el => {
      const box = el.getBoundingClientRect(), view = visualViewport;
      return el.classList.contains('menu-positioned') && box.left >= view.offsetLeft &&
        box.right <= view.offsetLeft + view.width && box.top >= view.offsetTop &&
        box.bottom <= view.offsetTop + view.height;
    }"""), title
    return panel

def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT / "dist"))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        path = os.environ.get("CHROMIUM_PATH")
        browser = p.chromium.launch(executable_path=path, args=["--no-sandbox","--disable-gpu","--no-zygote","--single-process"])
        page = browser.new_page(viewport={"width":390,"height":844}, service_workers="block")
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(f"http://127.0.0.1:{server.server_port}")
        page.locator("#demo-role").wait_for(state="attached")
        page.locator(".nav").wait_for()
        page.locator(".nav [data-action=requests]").click()
        page.locator("#request-list .request-row").first.wait_for()
        audit(page, "My requests")
        # Sort complete result set, restore state after navigation, and search
        # only the active role's existing request scopes.
        page.set_viewport_size({"width":375,"height":812})
        mobile_sort = page.locator("[data-action=request-sort-menu]")
        assert not page.locator(".list-tools").is_visible()
        mobile_sort.click()
        menu(page,"Sort requests").get_by_role("button", name="Oldest requested", exact=True).click()
        page.wait_for_function("document.querySelector('.request-identity strong')?.textContent === 'Inventory Clerk'")
        page.locator(".nav [data-action=inbox]").click()
        page.locator("#request-list").wait_for()
        page.locator(".nav [data-action=requests]").click()
        page.wait_for_function("document.querySelector('#request-sort')?.value === 'oldest' && document.querySelector('.request-identity strong')?.textContent === 'Inventory Clerk'")
        mobile_sort.click()
        assert page.get_by_role("button", name="Oldest requested", exact=True).get_attribute("aria-pressed") == "true"
        page.get_by_role("button", name="Newest requested", exact=True).click()
        page.wait_for_function("document.querySelector('.request-identity strong')?.textContent === 'Warehouse Assistant'")
        page.locator("[data-action=workspace-finder]").click()
        page.get_by_role("button", name="Search accessible requests").click()
        page.locator("dialog[open] input[name=term]").fill("   ")
        page.locator("dialog[open] button[type=submit]").click()
        page.locator("dialog[open]").get_by_role("alert").get_by_text("Enter a search term.").wait_for()
        page.locator("dialog[open] input[name=term]").fill("Warehouse")
        page.locator("dialog[open] button[type=submit]").click()
        page.get_by_role("heading", name="Search results").wait_for()
        audit(page, "Scoped finder results")
        page.set_viewport_size({"width":390,"height":844})
        assert page.locator("dialog[open] .finder-item").count() >= 1
        assert "Inventory Clerk" not in page.locator("dialog[open]").inner_text()
        page.locator("dialog[open] [data-action=dismiss-option-dialog]").click()
        print("PASS server-order demo, view memory, and scoped finder")
        page.set_viewport_size({"width":1280,"height":800})
        page.locator("[data-action=request-insights]").click()
        page.get_by_role("heading",name="Request insights").wait_for()
        assert page.locator(".insights-total strong").inner_text().isdigit()
        audit(page,"Request insights")
        page.locator("dialog[open] [data-action=dismiss-option-dialog]").click()
        page.set_viewport_size({"width":1280,"height":800})
        page.locator("[data-action=settings]").click()
        select(page,"dialog[open] select[name=quick]","insights")
        select(page,"dialog[open] select[name=insights]","overview")
        select(page,"dialog[open] select[name=neededColumn]","hide")
        select(page,"dialog[open] select[name=branchColumn]","hide")
        page.locator("dialog[open] button[type=submit]").click()
        page.locator("[data-action=quick-find]").wait_for(state="detached")
        page.locator("[data-action=request-insights]").click()
        page.get_by_role("heading",name="Request insights").wait_for()
        assert page.locator(".insight-row").count()==0
        page.locator("dialog[open] [data-action=dismiss-option-dialog]").click()
        page.set_viewport_size({"width":1280,"height":800})
        assert not page.locator(".request-table th.due").is_visible()
        page.set_viewport_size({"width":390,"height":844})
        assert page.locator(".request-table td.due").first.is_visible()
        page.locator("[data-action=settings]").click()
        select(page,"dialog[open] select[name=quick]","insights")
        select(page,"dialog[open] select[name=insights]","status")
        select(page,"dialog[open] select[name=neededColumn]","show")
        select(page,"dialog[open] select[name=branchColumn]","show")
        page.locator("dialog[open] button[type=submit]").click()
        for width in (320, 360, 375, 390, 414, 430):
            page.set_viewport_size({"width":width,"height":844})
            controls = page.locator(".request-toolbar .search, .mobile-list-actions>button, .mobile-list-actions details>summary").all()
            positions = [control.bounding_box() for control in controls]
            assert len(positions) == 4
            assert all(abs(p["y"] - positions[0]["y"]) <= 2 for p in positions), (width, positions)
            assert all(p["width"] >= 44 and p["height"] >= 44 for p in positions[1:]), (width, positions)
        print("PASS exact workspace insights, optional columns and shortcuts")

        page.set_viewport_size({"width":390,"height":844})
        page.locator("[data-action=request-filters]").click()
        filters = menu(page,"Filter requests")
        assert filters.locator("select").count() == 0
        filters.get_by_role("button", name="Approved", exact=True).click()
        page.locator("#applied-request-filters").get_by_text("Approved").wait_for()
        page.locator("[data-action=request-filters]").click()
        assert page.get_by_role("button", name="Approved", exact=True).get_attribute("aria-pressed") == "true"
        page.get_by_role("button", name="All statuses", exact=True).click()
        page.locator(".request-row").first.wait_for()
        filter_trigger = page.locator("[data-action=request-filters]")
        filter_trigger.click()
        filters = menu(page,"Filter requests")
        filters.get_by_role("button", name="Approved", exact=True).press("Escape")
        filters.wait_for(state="hidden")
        assert filter_trigger.evaluate("el => el === document.activeElement")
        print("PASS mobile filter apply and reset")
        page.locator("[data-action=settings]").click()
        select(page,"dialog[open] select[name=theme]","dark")
        select(page,"dialog[open] select[name=autosave]","on")
        select(page,"dialog[open] select[name=dates]","needed")
        audit(page, "Grouped settings")
        page.set_viewport_size({"width":390,"height":844})
        page.locator("dialog[open] button[type=submit]").click()
        page.wait_for_function("document.documentElement.dataset.theme === 'dark'")
        audit(page, "Dark requests")
        page.set_viewport_size({"width":1280,"height":800})
        assert not page.locator("td.request-submitted").first.is_visible()
        page.set_viewport_size({"width":390,"height":844})
        assert page.locator("td.request-submitted").first.is_visible()
        print("PASS optional desktop date column; mobile retains both dates")
        page.set_viewport_size({"width":390,"height":844})
        page.locator("[data-action=new]").click()
        page.locator(".request-steps").wait_for()
        guide = page.locator(".request-step-toolbar")
        assert guide.locator(".step-count").inner_text() == "Step 1 of 4"
        for width, height in [(320,568),(390,844),(430,932)]:
            page.set_viewport_size({"width":width,"height":height})
            page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
            assert guide.evaluate("el => getComputedStyle(el).position") == "sticky"
            bounds = guide.bounding_box()
            assert bounds["y"] >= -1 and bounds["y"] + bounds["height"] <= height, (width, bounds)
        page.set_viewport_size({"width":844,"height":390})
        assert guide.evaluate("el => getComputedStyle(el).position") == "static"
        page.set_viewport_size({"width":390,"height":844})
        assert guide.evaluate("el => { document.documentElement.classList.add('keyboard-open'); return getComputedStyle(el).position; }") == "static"
        page.evaluate("document.documentElement.classList.remove('keyboard-open'); window.scrollTo(0,0)")
        print("PASS guided progress stays visible while scrolling; releases for short/keyboard viewport")
        audit(page,"Guided request")
        page.set_viewport_size({"width":390,"height":844})
        page.locator(".step-next").click()
        assert page.locator("[aria-current=step]").inner_text() == "Personnel"
        select(page,"#request-form select[name=position]","Sales Promodiser")
        select(page,"#request-form select[name=area]","Quezon City")
        page.locator("[name=headcount]").fill("3")
        page.locator("[name=needed]").fill("2026-12-28")
        page.locator(".step-next").click()
        assert page.locator("[aria-current=step]").inner_text() == "Assignment"
        select(page,"#request-form select[name=service]","continuous")
        select(page,"#request-form select[name=assignment]","full_time")
        page.locator("[name=schedule]").fill("Monday to Friday")
        page.locator(".step-next").click()
        assert page.locator("[aria-current=step]").inner_text() == "Requisition"
        select(page,"#request-form select[name=requisition]","new")
        page.locator(".step-next").click()
        assert page.locator("[aria-current=step]").inner_text() == "Review"
        assert guide.locator(".step-count").inner_text() == "Step 4 of 4"
        assert "Sales Promodiser" in page.locator(".step-review-content").inner_text()
        assert "Monday to Friday" in page.locator(".step-review-content").inner_text()
        page.get_by_text("Private draft saved",exact=True).wait_for(timeout=10000)
        page.locator(".step-toggle").click()
        assert page.locator("[name=headcount]").input_value() == "3"
        audit(page,"Full request")
        page.set_viewport_size({"width":390,"height":844})
        page.locator(".request-editor-actions [type=submit]").click()
        confirmation = page.get_by_role("alertdialog", name="Submit request?")
        confirmation.get_by_text("Sales Promodiser", exact=True).wait_for()
        assert confirmation.locator(".confirmation-icon").is_visible()
        assert confirmation.get_by_role("button", name="Cancel").evaluate("el => el === document.activeElement")
        confirmation.get_by_role("button", name="Cancel").click()
        assert page.locator("[name=headcount]").input_value() == "3"
        page.locator(".request-editor-actions [type=submit]").click()
        confirmation.get_by_role("button", name="Submit request").click()
        page.locator(".approval-progress").wait_for()
        audit(page,"Request detail")
        page.set_viewport_size({"width":390,"height":844})
        print("PASS guided required fields, review, autosave, full form and submit")
        select(page,"#demo-role","supervisor")
        page.locator(".request-row").first.wait_for()
        notifications = page.locator(".page-top [data-action=notifications]")
        assert notifications.count() == 1 and not notifications.locator(".icon").is_hidden()
        notifications.click()
        notice_menu = menu(page,"Notifications")
        notice_menu.get_by_text("Awaiting my decision", exact=True).wait_for()
        page.mouse.click(2, page.viewport_size["height"] // 2)
        notice_menu.wait_for(state="hidden")
        notifications.click()
        menu(page,"Notifications").get_by_role("button", name="Awaiting my decision", exact=False).click()
        page.get_by_role("heading", name="Approval inbox", exact=True).wait_for()
        audit(page,"Supervisor inbox")
        page.set_viewport_size({"width":390,"height":844})
        page.locator(".request-row [data-action=record]").first.click()
        page.locator("#decision-form").wait_for()
        audit(page,"Supervisor review")
        page.set_viewport_size({"width":375,"height":812})
        page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
        go_top = page.get_by_role("button", name="Back to top", exact=True)
        go_top.wait_for()
        assert not go_top.inner_text().strip()
        go_top.click()
        page.wait_for_function("window.scrollY < 2")
        page.locator("[data-action=choose-decision][data-id=return]").click()
        assert page.locator("#decision-form [name=note]").evaluate("(el) => el.required && !el.validity.valid")
        page.locator("[data-action=choose-decision][data-id=approve]").click()
        page.locator("dialog[open]").wait_for()
        page.locator("dialog[open] button[type=submit]").click()
        page.locator(".approval-progress").get_by_text("Recruitment Supervisor approved", exact=True).wait_for()
        print("PASS required reason and approval confirmation")
        back = page.locator(".floating-back")
        assert back.is_visible() and not back.inner_text().strip()
        assert back.get_attribute("aria-label") == "Back to approval inbox"
        back.click()
        page.get_by_role("heading", name="Approval inbox").wait_for()
        page.locator(".nav [data-action=transactions]").click()
        page.locator("[data-action=request-filters]").click()
        sheet = menu(page,"Filter requests")
        assert sheet.get_by_role("heading", name="Request status").is_visible()
        assert sheet.get_by_role("heading", name="Transaction view").is_visible()
        sheet.get_by_role("button", name="Assigned to me", exact=True).click()
        page.locator("#applied-request-filters").get_by_text("Assigned to me").wait_for()
        print("PASS icon-only return and scroll controls, and direct transaction scope selection")
        for role in ["coordinator", "agency_team_leader", "agency_supervisor", "hrd"]:
            select(page, "#demo-role", role)
            page.locator("#request-list").wait_for()
            page.wait_for_function("!document.querySelector('#request-list')?.hasAttribute('aria-busy')")
            audit(page, f"{role} landing")
        page.set_viewport_size({"width":390,"height":844})
        select(page,"#demo-role","employee")
        page.locator(".nav [data-action=requests]").click()
        page.locator(".request-row [data-action=record]").first.click()
        page.locator(".approval-progress").wait_for()
        page.locator("[data-action=export]").click()
        page.locator("#print-preview:not([hidden])").wait_for()
        audit(page, "Print preview")
        page.get_by_role("combobox", name="Print template").click()
        page.get_by_role("option", name="Wrapped PRF", exact=True).click()
        page.get_by_role("combobox", name="Paper size").click()
        page.get_by_role("option", name="Letter", exact=True).click()
        page.locator("#print-root .print-sheet").first.wait_for()
        assert page.locator("#print-root .print-sheet").count() == 1
        positions = page.locator("#print-root").evaluate("""root => {
            const entries = [...root.querySelectorAll('svg text')];
            const title = entries.find(node => node.textContent === 'Request submitted');
            const meta = title && entries.find(node => node.parentNode === title.parentNode &&
                node.getAttribute('y') === title.getAttribute('y') && node.textContent.includes(' PHT · '));
            return title && meta ? +meta.getAttribute('x') - +title.getAttribute('x') - title.getComputedTextLength() : null;
        }""")
        assert positions is not None and 2 <= positions <= 14, positions
        pdf_bundle = re.compile(r"/assets/print-pdf-[A-Z0-9]+\.js$")
        stalled_pdf = []
        page.route(pdf_bundle, lambda route: stalled_pdf.append(route))
        page.locator("#print-preview [data-action=download-print]").click()
        with page.expect_download() as pending:
            download = page.get_by_role("alertdialog", name="Download PDF?")
            with page.expect_request(pdf_bundle):
                download.get_by_role("button", name="Download PDF").click()
            preparing_pdf = download.get_by_role("button", name="Preparing PDF…")
            preparing_pdf.wait_for()
            assert preparing_pdf.is_disabled()
            assert download.get_by_role("button", name="Cancel").is_disabled()
            assert len(stalled_pdf) == 1
            stalled_pdf[0].continue_()
        page.unroute(pdf_bundle)
        subprocess.run(["node", "--input-type=module", "-e",
            "import fs from 'node:fs'; import assert from 'node:assert/strict'; import { PDFDocument } from 'pdf-lib'; "
            "const pdf = await PDFDocument.load(fs.readFileSync(process.argv[1])); "
            "assert.equal(pdf.getPageCount(), 1); const {width,height} = pdf.getPage(0).getSize(); "
            "assert.ok(Math.abs(width-612)<0.01 && Math.abs(height-792)<0.01, {width,height});",
            str(pending.value.path())], cwd=ROOT, check=True)
        page.get_by_role("combobox", name="Paper size").click()
        page.get_by_role("option", name="A4", exact=True).click()
        page.get_by_role("combobox", name="Download as").click()
        page.get_by_role("option", name="PNG", exact=True).click()
        page.locator("#print-preview [data-action=download-print]").click()
        with page.expect_download() as pending_png:
            page.get_by_role("alertdialog").get_by_role("button", name="Download PNG").click()
        with open(pending_png.value.path(), "rb") as image:
            assert image.read(8) == bytes.fromhex("89504e470d0a1a0a")
        print("PASS Wrapped timeline spacing, one-page Letter PDF, and A4 PNG")
        assert not errors, errors
        print("PASS no uncaught page errors")
        browser.close()

if __name__ == "__main__":
    main()
