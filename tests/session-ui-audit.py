"""Test sign-in and sign-out UI against mocked Auth on a local build.

Build with PUBLIC_SUPABASE_URL=https://qa.example.test and
PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ui_fixture before running.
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
ACCOUNT = {
    "id": "a1000000-0000-4000-8000-000000000001",
    "aud": "authenticated",
    "email": "qa-ui@example.test",
    "email_confirmed_at": "2026-12-19T00:00:00Z",
    "app_metadata": {"prf_super_admin": True},
    "user_metadata": {"prf_display_name": "QA UI Admin"},
}
HEADERS = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
}


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def main():
    assert 'https://qa.example.test' in (DIST / 'index.html').read_text(encoding='utf-8'), 'Build against the mock host'
    handler = functools.partial(Quiet, directory=DIST)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
                page = browser.new_page(viewport={"width":375,"height":812}, service_workers="block")
                page.set_default_timeout(6000)
                pending = {}

                def mock_auth(route):
                    path = urlsplit(route.request.url).path
                    if route.request.method == "OPTIONS":
                        route.fulfill(status=204, headers=HEADERS)
                    elif path in ("/auth/v1/token", "/auth/v1/logout"):
                        pending[path] = route
                    elif path == "/auth/v1/user":
                        route.fulfill(json=ACCOUNT, headers=HEADERS)
                    elif path == "/rest/v1/rpc/prf_user_page":
                        route.fulfill(json={"accounts": [], "total": 0}, headers=HEADERS)
                    elif path == "/rest/v1/rpc/prf_portal_context":
                        route.fulfill(json={}, headers=HEADERS)
                    else:
                        route.fulfill(status=404, headers=HEADERS)

                page.route("https://qa.example.test/**", mock_auth)
                page.goto(f"http://127.0.0.1:{server.server_port}")
                page.locator("#login-form input[name=email]").fill(ACCOUNT["email"])
                page.locator("#login-form input[name=password]").fill("Synthetic-test-only-password")
                launcher = page.locator("#login-form button[type=submit]")
                launcher.click()
                sign_in = page.get_by_role("alertdialog", name="Sign in?")
                sign_in.get_by_text(ACCOUNT["email"], exact=True).wait_for()
                cancel = sign_in.get_by_role("button", name="Cancel")
                assert cancel.evaluate("el => el === document.activeElement")
                cancel.click()
                assert launcher.evaluate("el => el === document.activeElement")
                assert not pending

                launcher.click()
                with page.expect_request("**/auth/v1/token?grant_type=password"):
                    sign_in.get_by_role("button", name="Sign in", exact=True).click()
                assert sign_in.get_by_role("button", name="Signing in…").is_disabled()
                assert cancel.is_disabled()
                pending.pop("/auth/v1/token").fulfill(status=400, json={"error_code":"invalid_credentials","msg":"Invalid login credentials"}, headers=HEADERS)
                sign_in.get_by_role("alert").get_by_text("Email or password is incorrect.").wait_for()
                assert cancel.is_enabled()

                with page.expect_request("**/auth/v1/token?grant_type=password"):
                    sign_in.get_by_role("button", name="Sign in", exact=True).click()
                pending.pop("/auth/v1/token").fulfill(json={
                    "access_token":"eyJhbGciOiJIUzI1NiJ9.e30.fixture", "refresh_token":"mock-refresh-token",
                    "expires_in":3600, "expires_at":int(time.time())+3600, "token_type":"bearer", "user":ACCOUNT,
                }, headers=HEADERS)
                sign_out_launcher = page.locator('.account [data-action=signout]')
                sign_out_launcher.click()
                sign_out = page.get_by_role("alertdialog", name="Sign out?")
                sign_out.get_by_text("QA UI Admin", exact=True).wait_for()
                sign_out.get_by_role("button", name="Cancel").click()
                assert sign_out_launcher.is_visible()
                assert not pending

                sign_out_launcher.click()
                with page.expect_request("**/auth/v1/logout?scope=local"):
                    sign_out.get_by_role("button", name="Sign out", exact=True).click()
                assert sign_out.get_by_role("button", name="Signing out…").is_disabled()
                pending.pop("/auth/v1/logout").fulfill(status=204, headers=HEADERS)
                launcher.wait_for()
                browser.close()
                print("PASS iPhone XS-sized sign-in/out confirmations, cancel, pending, error and completion")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
