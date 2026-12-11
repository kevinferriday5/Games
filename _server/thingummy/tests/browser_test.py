"""Plays a whole Thingummy game in headless Chrome against the real server with the fake answerer.

    cd _server && python3 thingummy/tests/browser_test.py [--shots DIR]

Starts scores_api.py (throwaway data, THINGUMMY_FAKE=1) and a little static server for the site that passes /api/
through to it (like Nginx does), then plays on a phone-sized screen: starter question, typed questions, a
guess-shaped question, a wrong guess, the right guess, the result sheet, copy, the boards and the calendar.
"""
import http.server
import json
import os
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.abspath(os.path.join(HERE, "..", "..", "scores_api.py"))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
API_PORT, WEB_PORT = 8131, 8132


class Web(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def proxy(self):
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n) if n else None
        req = urllib.request.Request("http://127.0.0.1:%d%s" % (API_PORT, self.path), data=body, method=self.command)
        for h in ("Content-Type", "X-Admin-Key"):
            if self.headers.get(h):
                req.add_header(h, self.headers[h])
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                code, data = r.status, r.read()
        except urllib.error.HTTPError as e:
            code, data = e.code, e.read()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/api/"):
            return self.proxy()
        return super().do_GET()

    def do_POST(self):
        return self.proxy()


def main():
    shots = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else None
    tmp = tempfile.mkdtemp()
    env = dict(os.environ, SCORES_DB=os.path.join(tmp, "scores.db"), SCORES_PORT=str(API_PORT), THINGUMMY_FAKE="1",
               STORYTELLER_NO_JOBS="1", THINGUMMY_GAP="0.2")
    srv = subprocess.Popen([sys.executable, SERVER], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    socketserver.TCPServer.allow_reuse_address = True
    web = socketserver.ThreadingTCPServer(("127.0.0.1", WEB_PORT), Web)
    threading.Thread(target=web.serve_forever, daemon=True).start()
    time.sleep(2)
    key = open(os.path.join(tmp, "admin_key")).read().strip()

    def admin(path, body=None):
        req = urllib.request.Request("http://127.0.0.1:%d/api/thingummy/%s" % (API_PORT, path),
                                     data=json.dumps(body).encode() if body is not None else None,
                                     method="POST" if body is not None else "GET")
        req.add_header("X-Admin-Key", key)
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read())

    admin("admin/repack", {})                                # the 5am pack, from the fake storyteller
    ov = admin("admin/overview")
    answer = ov["today"]["name"]
    print("today's thing:", answer, "| pack:", ov["today"]["pack"]["source"], ov["today"]["pack"]["note"])

    from playwright.sync_api import sync_playwright
    errors = []
    ok = True
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=2, is_mobile=True,
                            has_touch=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin="http://127.0.0.1:%d" % WEB_PORT)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.add_init_script("localStorage.setItem('kg-name','Test Nan');localStorage.setItem('kg-notrack','1')")
        page.goto("http://127.0.0.1:%d/thingummy/" % WEB_PORT)
        page.wait_for_function("window.TG && TG.S")
        page.click("#helpV [data-close]")
        if shots:
            page.screenshot(path=os.path.join(shots, "1-start.png"))
        assert page.evaluate("document.documentElement.scrollWidth") <= 390, "page is wider than a phone"
        assert answer not in page.evaluate("JSON.stringify(TG.S)").lower(), "answer leaked before the end"

        page.click("#starters button >> nth=0")                  # "Is it alive?"
        page.wait_for_function("TG.S.questions.length === 1")
        time.sleep(0.3)
        for q in ("Is it bigger than a breadbox?", "Can you eat it?", "Is it made by people?", "Does it have a handle?",
                  "Would I find it in the kitchen?", "Does it have wheels?"):
            n = len(page.evaluate("TG.S.questions")) + 1
            page.fill("#q", q)
            page.click("#send")
            try:
                page.wait_for_function("n => TG.S.questions.length === n", arg=n, timeout=6000)
            except Exception:
                raise AssertionError("no answer to %r; Hoot said %r" % (q, page.inner_text("#say")))
            time.sleep(0.25)
        st = page.evaluate("TG.S")
        print("asked %d, counted %d, clues %d" % (len(st["questions"]), st["used"], len(st["clues"])))
        assert st["used"] >= 5
        assert page.locator(".clue").count() >= 1, "clue should show after 6 questions"
        assert page.locator("#dots .dot.y, #dots .dot.n, #dots .dot.s").count() == st["used"]

        # a guess-shaped question offers a choice
        page.fill("#q", "Is it a kettle?" if answer != "kettle" else "Is it a toaster?")
        page.click("#send")
        page.wait_for_selector(".choice")
        if shots:
            page.screenshot(path=os.path.join(shots, "2-playing.png"))
        page.click(".choice .a")
        page.wait_for_function("TG.S.guesses.length === 1")
        assert page.evaluate("TG.S.status") == "playing"

        # reload: progress is on the server
        page.reload()
        page.wait_for_function("window.TG && TG.S && TG.S.guesses.length === 1")
        assert page.evaluate("TG.S.used") == st["used"]

        page.click("#modeBtn")
        page.fill("#q", answer.upper() + "!")
        page.click("#send")
        page.wait_for_function("TG.S.status === 'won'")
        page.wait_for_selector("#endV.on", timeout=8000)
        txt = page.inner_text("#endS")
        assert answer in txt.lower(), txt
        share = page.inner_text("#shareTxt")
        print("share text:\n" + share)
        assert answer not in share.lower()
        assert "❌🎯" in share
        page.click("#copyBtn")
        time.sleep(0.3)
        clip = page.evaluate("navigator.clipboard.readText()")
        assert clip.strip() == share.strip(), (clip, share)
        if shots:
            page.screenshot(path=os.path.join(shots, "3-won.png"))
        page.click("#todayBoard")
        page.wait_for_selector(".kgs-box >> text=Test Nan", timeout=5000)
        page.click(".kgs-box button:has-text('Close')")
        page.wait_for_selector(".kgs-back", state="detached")
        page.click("#calBtn2")
        page.wait_for_selector(".cd.won")
        page.click(".cd.won")
        assert "Solved with" in page.inner_text("#calInfo")
        if shots:
            page.screenshot(path=os.path.join(shots, "4-calendar.png"))
        # tablet look
        page.set_viewport_size({"width": 820, "height": 1180})
        page.evaluate("document.querySelectorAll('.veil').forEach(v => v.classList.remove('on'))")
        if shots:
            page.screenshot(path=os.path.join(shots, "5-tablet.png"))
        b.close()
    scores = json.loads(urllib.request.urlopen("http://127.0.0.1:%d/api/scores/thingummy/daily-%s" %
                                               (API_PORT, ov["today"]["day"])).read())
    print("daily board:", scores["rows"])
    assert scores["rows"] and scores["rows"][0]["name"] == "Test Nan"
    real_errors = [e for e in errors if "fonts.g" not in e and "ERR_" not in e]
    if real_errors:
        print("page errors:", real_errors)
        ok = False
    srv.terminate()
    web.shutdown()
    print("BROWSER TEST", "PASSED" if ok else "FAILED")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
