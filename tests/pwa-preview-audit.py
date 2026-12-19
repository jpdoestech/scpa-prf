"""Exercise the built PWA behind a cookie-protected local preview."""

import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


DIST = Path(__file__).resolve().parents[1] / "dist"
COOKIE = "qa_preview=authorized"


class ProtectedPreview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIST, **kwargs)

    def log_message(self, *_args):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if self.headers.get("Cookie") != COOKIE:
            if path == "/sign-in-to-preview":
                self.send_response(302)
                self.send_header("Set-Cookie", f"{COOKIE}; Path=/; HttpOnly; SameSite=Lax")
                self.send_header("Location", "/")
            else:
                self.send_response(302)
                self.send_header("Location", "/preview-access-required")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return
        super().do_GET()


def main():
    with ThreadingHTTPServer(("127.0.0.1", 0), ProtectedPreview) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            try:
                page = browser.new_page(viewport={"width": 375, "height": 812})
                page.set_default_timeout(5000)
                origin = f"http://127.0.0.1:{server.server_port}"
                page.goto(f"{origin}/sign-in-to-preview")

                def verify_online():
                    page.get_by_role("button", name="App settings", exact=True).click()
                    page.wait_for_function("document.querySelector('[data-pwa-status]')?.textContent === 'Online'")
                    page.get_by_role("button", name="Close", exact=True).click()

                verify_online()
                page.wait_for_function("Boolean(navigator.serviceWorker.controller)")
                page.reload()
                verify_online()
                assert page.evaluate("Boolean(navigator.serviceWorker.controller)")
                cached = page.evaluate("""async () => {
                    const names = await caches.keys();
                    const entries = await Promise.all(names.map(async name => (await caches.open(name)).keys()));
                    return entries.flat().map(request => request.url);
                }""")
                assert cached == [], "Cookie-protected preview responses must stay out of Cache Storage"
                print("PASS cookie-protected preview reports Online before and after service worker control")
            finally:
                browser.close()
                server.shutdown()


if __name__ == "__main__":
    main()
