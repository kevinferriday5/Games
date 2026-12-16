"""Pulsegrid browser tests (headless Chrome via Playwright).

Run from anywhere:  python3 _server/pulsegrid/browser_test.py
It serves the repo on a spare local port itself. Covers: page loads on desktop/tablet/phone sizes, controller
(menus with D-pad/stick + A/B, sticks, RT, bombs, rumble, Start, unplug), keyboard + mouse, touch (left-handed
sticks), the scoring rules, high-score sending, every sound rendered offline (audible, no clipping, panning,
the climbing kill chime, a big storm of sounds, the music) and a 4-minute fuzz run.
"""
import os, threading, functools, http.server, socketserver
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
class _Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
_srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_Q, directory=ROOT))
threading.Thread(target=_srv.serve_forever, daemon=True).start()
import asyncio, json, sys, re, subprocess
from playwright.async_api import async_playwright
URL = f'http://127.0.0.1:{_srv.server_address[1]}/pulsegrid/'
RES = []
def ok(name, cond, info=''):
    RES.append((name, bool(cond), info)); print(('PASS ' if cond else 'FAIL ') + name + (('  ' + str(info)) if info and not cond else ''))

PAD = '''
window.__pads = [null, null, null, null];
window.__rumble = [];
window.__mkPad = (i = 0) => {
  const p = { index: i, id: 'Test pad (STANDARD GAMEPAD)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], timestamp: 0,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
    vibrationActuator: { type: 'dual-rumble', playEffect(t, o) { window.__rumble.push(o); return Promise.resolve('complete'); } } };
  window.__pads[i] = p; const ev = new Event('gamepadconnected'); ev.gamepad = p; dispatchEvent(ev); return true;
};
window.__unplug = (i = 0) => { const p = window.__pads[i]; p.connected = false; window.__pads[i] = null; const ev = new Event('gamepaddisconnected'); ev.gamepad = p; dispatchEvent(ev); };
navigator.getGamepads = () => window.__pads;
window.__btn = (i, on) => { const b = window.__pads[0].buttons[i]; b.pressed = on; b.value = on ? 1 : 0; };
window.__axes = a => { window.__pads[0].axes = a.slice(); };
'''

async def press(pg, i):
    await pg.evaluate(f'__btn({i}, true)'); await pg.wait_for_timeout(90)
    await pg.evaluate(f'__btn({i}, false)'); await pg.wait_for_timeout(90)

async def new_page(b, w=640, h=400, touch=False, pad=False, dpr=1):
    c = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, device_scale_factor=dpr)
    if pad: await c.add_init_script(PAD)
    pg = await c.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(700)
    return c, pg, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**({'executable_path': '/usr/bin/google-chrome'} if os.path.exists('/usr/bin/google-chrome') else {}), args=['--autoplay-policy=no-user-gesture-required'])

        # ---------- page loads cleanly on every screen
        for name, (w, h, t) in {'desktop': (1440, 900, False), 'tablet': (1180, 820, True), 'phone-land': (844, 390, True), 'phone-port': (390, 844, True)}.items():
            c, pg, errs = await new_page(b, w, h, t)
            await pg.evaluate('newGame()'); await pg.wait_for_timeout(600)
            ok(f'loads and plays without errors on {name}', not errs, errs)
            await c.close()

        # ---------- controller
        c, pg, errs = await new_page(b, pad=True)
        await pg.evaluate('__mkPad(0)'); await pg.wait_for_timeout(150)
        st = await pg.evaluate('({inp: G.input, toast: document.getElementById("toast").classList.contains("on"), txt: document.getElementById("toast").textContent})')
        ok('controller: connecting shows a toast and switches to pad', st['inp'] == 'pad' and st['toast'], st)
        foc = await pg.evaluate('document.activeElement && document.activeElement.id')
        ok('controller: Play button gets focus on the title', foc == 'bPlay', foc)
        await pg.evaluate('__axes([0,1,0,0])'); await pg.wait_for_timeout(120); await pg.evaluate('__axes([0,0,0,0])'); await pg.wait_for_timeout(80)
        foc2 = await pg.evaluate('document.activeElement && document.activeElement.id')
        ok('controller: stick down moves menu focus', foc2 and foc2 != 'bPlay', foc2)
        await press(pg, 12); await pg.wait_for_timeout(60)   # d-pad up back to play
        foc3 = await pg.evaluate('document.activeElement && document.activeElement.id')
        ok('controller: D-pad up moves focus back', foc3 == 'bPlay', foc3)
        await press(pg, 0)
        ok('controller: A starts the game', await pg.evaluate("G.mode === 'play' && G.alive"))
        await pg.evaluate('G.invT = 1e9')
        x0 = await pg.evaluate('P.x')
        await pg.evaluate('__axes([1,0,0,0])'); await pg.wait_for_timeout(500)
        x1 = await pg.evaluate('P.x'); ok('controller: left stick moves the ship', x1 - x0 > 100, (x0, x1))
        await pg.evaluate('__axes([0,0,0,-1])'); await pg.wait_for_timeout(300)
        nb = await pg.evaluate('B.length'); ok('controller: right stick fires', nb > 3, nb)
        await pg.evaluate('__axes([0,0,0,0])'); await pg.wait_for_timeout(1600)
        ok('controller: bullets stop when the stick is let go', await pg.evaluate('B.length') == 0)
        await pg.evaluate('__btn(7, true)'); await pg.wait_for_timeout(300)
        r = await pg.evaluate('({n: B.length, up: B.length ? B[B.length-1].vy < 0 : false})'); await pg.evaluate('__btn(7, false)')
        ok('controller: holding RT fires the way you last aimed', r['n'] > 2 and r['up'], r)
        await pg.evaluate('__axes([0,0,0,0])'); await pg.evaluate('spawn("chase", P.x + 300, P.y)'); await pg.wait_for_timeout(1000)
        bombs0 = await pg.evaluate('G.bombs'); await press(pg, 4); await pg.wait_for_timeout(60)
        st = await pg.evaluate('({b: G.bombs, e: E.length, s: G.score, rum: __rumble.length})')
        ok('controller: LB drops a bomb and clears the screen', st['b'] == bombs0 - 1 and st['e'] == 0, st)
        ok('controller: bomb kills score nothing', st['s'] == 0, st)
        ok('controller: bomb makes the pad rumble', st['rum'] >= 1, st)
        await pg.wait_for_timeout(500); await press(pg, 5)
        ok('controller: RB also bombs', await pg.evaluate('G.bombs') == bombs0 - 2)
        await press(pg, 9)
        st = await pg.evaluate('({p: G.paused, f: document.activeElement && document.activeElement.id, hint: document.getElementById("pauseHint").textContent})')
        ok('controller: Start pauses with Resume focused', st['p'] and st['f'] == 'bResume', st)
        ok('controller: pause screen shows pad hints', 'B to resume' in st['hint'], st)
        await press(pg, 1); ok('controller: B resumes', not await pg.evaluate('G.paused'))
        await press(pg, 9); await press(pg, 9)
        ok('controller: Start toggles pause off again', not await pg.evaluate('G.paused'))
        # walk to "How to play" from the pause menu and open/close it
        await press(pg, 9)
        await press(pg, 13)
        for _ in range(4):
            fid = await pg.evaluate('document.activeElement.id')
            if fid == 'bPHelp': break
            await press(pg, 14)
        await press(pg, 0)
        ok('controller: can open How to play from pause', await pg.evaluate('helpOpen()'))
        await press(pg, 1)
        st = await pg.evaluate('({h: helpOpen(), p: G.paused, f: document.activeElement.id})')
        ok('controller: B closes How to play back to pause', not st['h'] and st['p'] and st['f'] == 'bResume', st)
        # toggles are reachable and work
        await pg.evaluate("document.getElementById('tAssist2').focus()"); a0 = await pg.evaluate('SET.assist'); await press(pg, 0)
        ok('controller: A flips a setting toggle', await pg.evaluate('SET.assist') != a0)
        await press(pg, 0)
        # disconnect during play pauses
        await press(pg, 1); await pg.wait_for_timeout(100)
        await pg.evaluate('__unplug(0)'); await pg.wait_for_timeout(100)
        ok('controller: unplugging during play pauses the game', await pg.evaluate('G.paused'))
        await pg.evaluate('__mkPad(0)'); await pg.wait_for_timeout(100)
        await pg.evaluate("document.getElementById('bQuit').focus()"); await press(pg, 0)
        ok('controller: Quit to title works', await pg.evaluate("G.mode === 'title'"))
        await press(pg, 9); ok('controller: Start on the title starts a game', await pg.evaluate("G.mode === 'play'")); await pg.evaluate('G.invT = 1e9')
        # high-score pop-up open and close by pad
        await pg.evaluate('toTitle()'); await pg.evaluate("document.getElementById('bScores').focus()"); await press(pg, 0); await pg.wait_for_timeout(200)
        opened = await pg.evaluate('scoresOpen()'); await press(pg, 1); await pg.wait_for_timeout(200)
        ok('controller: high scores open with A and close with B', opened and not await pg.evaluate('scoresOpen()'), opened)
        ok('controller: no script errors', not errs, errs)
        await c.close()

        # ---------- keyboard + mouse
        c, pg, errs = await new_page(b)
        await pg.keyboard.press('Enter'); ok('keys: Enter starts', await pg.evaluate("G.mode === 'play'"))
        x0 = await pg.evaluate('P.x'); await pg.keyboard.down('KeyD'); await pg.wait_for_timeout(400); await pg.keyboard.up('KeyD')
        ok('keys: D moves right', await pg.evaluate('P.x') - x0 > 80)
        await pg.keyboard.down('ArrowUp'); await pg.wait_for_timeout(300)
        r = await pg.evaluate('({n: B.length, up: B.length ? B[B.length-1].vy < 0 : false})'); await pg.keyboard.up('ArrowUp')
        ok('keys: arrow fires that way', r['n'] > 2 and r['up'], r)
        await pg.keyboard.press('Escape'); ok('keys: Esc pauses', await pg.evaluate('G.paused'))
        await pg.keyboard.press('ArrowDown'); f = await pg.evaluate('document.activeElement.id')
        ok('keys: arrows move menu focus', f and f != 'bResume', f)
        await pg.keyboard.press('Escape'); ok('keys: Esc resumes', not await pg.evaluate('G.paused'))
        await pg.keyboard.press('KeyP'); await pg.keyboard.press('KeyP'); ok('keys: P pauses and resumes', not await pg.evaluate('G.paused'))
        await pg.wait_for_timeout(800); b0 = await pg.evaluate('G.bombs'); await pg.keyboard.press('Space'); await pg.wait_for_timeout(60)
        ok('keys: Space bombs', await pg.evaluate('G.bombs') == b0 - 1)
        await pg.mouse.move(600, 200); await pg.mouse.down(); await pg.wait_for_timeout(300)
        r = await pg.evaluate('({n: B.length, right: B.length ? B[B.length-1].vx > 0 : false})'); await pg.mouse.up()
        ok('mouse: hold left button fires at the cursor', r['n'] > 2 and r['right'], r)
        await pg.wait_for_timeout(600); b0 = await pg.evaluate('G.bombs'); await pg.mouse.click(300, 300, button='right'); await pg.wait_for_timeout(60)
        ok('mouse: right-click bombs', await pg.evaluate('G.bombs') == b0 - 1)
        ok('keys+mouse: no script errors', not errs, errs)
        await c.close()

        # ---------- touch, left-handed
        c, pg, errs = await new_page(b, 1180, 820, touch=True)
        await pg.evaluate('SET.swap = true; syncToggles()'); await pg.tap('#bPlay'); await pg.wait_for_timeout(200)
        cdp = await c.new_cdp_session(pg); T = lambda pts: [{'x': x, 'y': y, 'id': i} for i, (x, y) in pts]
        x0 = await pg.evaluate('P.x')
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': T([(0, (900, 600)), (1, (250, 550))])})
        for k in range(1, 10):
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': T([(0, (900 + k * 7, 600)), (1, (250, 550 - k * 7))])}); await pg.wait_for_timeout(50)
        await pg.wait_for_timeout(300)
        st = await pg.evaluate('({dx: P.x, b: B.length, up: B.length ? B[B.length-1].vy < 0 : false})')
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        ok('touch left-handed: right thumb moves, left thumb fires', st['dx'] - x0 > 60 and st['b'] > 2 and st['up'], (x0, st))
        bx = await pg.evaluate('(layoutButtons(), [BTN.bomb.x, BTN.bomb.y])'); b0 = await pg.evaluate('G.bombs')
        await pg.touchscreen.tap(bx[0], bx[1]); await pg.wait_for_timeout(80)
        ok('touch left-handed: bomb button moves to the left and works', bx[0] < 300 and await pg.evaluate('G.bombs') == b0 - 1, bx)
        await pg.evaluate('SET.swap = false'); ok('touch: no script errors', not errs, errs)
        await c.close()

        # ---------- rules (driven through the game's own functions)
        c, pg, errs = await new_page(b)
        r = await pg.evaluate('''() => {
          const out = {}; newGame(); G.invT = 1e9; G.quiet = 1e9;
          const killN = (n, t='chase') => { for (let i = 0; i < n; i++) { const e = spawn(t, 100, 100); e.spawn = 0; killEnemy(e, false); E.length = 0; } };
          killN(24); out.m24 = G.mult; killN(1); out.m25 = G.mult; killN(25); out.m50 = G.mult; killN(50); out.m100 = G.mult;
          killN(6300); out.m6400 = G.mult;
          // death resets the multiplier
          G.invT = 0; G.alive = true; const L0 = G.lives; E.length = 0; const e = spawn('chase', P.x, P.y); e.spawn = 0; step(1/60); out.afterDeath = G.mult; out.lostLife = L0 - G.lives;
          // fresh game: point values
          newGame(); G.invT = 1e9; G.quiet = 1e9;
          const pts = {}; for (const t of ['drift','chase','dodge','split','snake','shield','midge']) { const s0 = G.score; const k = spawn(t, 100, 100); k.spawn = 0; killEnemy(k, false); pts[t] = G.score - s0; }
          out.pts = pts;
          // splitter leaves 3 shards
          E.length = 0; const sp = spawn('split', 500, 500); sp.spawn = 0; const n0 = E.filter(x=>!x.dead).length; killEnemy(sp, false); out.shards = E.filter(x => x.t === 'mini' && !x.dead).length;
          // sinkhole value
          const w = spawn('well', 800, 300); w.spawn = 0; w.absorb = 5; const s1 = G.score; killEnemy(w, false); out.well5 = G.score - s1;
          const w2 = spawn('well', 800, 300); w2.spawn = 0; w2.absorb = 40; const s2 = G.score; killEnemy(w2, false); out.wellMax = G.score - s2;
          // extra life, bomb, spread, power
          newGame(); const L = G.lives, Bm = G.bombs; addScore(75000, 0, 0, 0); out.life = G.lives - L; addScore(25000, 0, 0, 0); out.bomb = G.bombs - Bm;
          newGame(); addScore(9999, 0, 0, 0); out.w1 = weapon(); addScore(1, 0, 0, 0); out.w2 = weapon(); addScore(10000, 0, 0, 0); out.w3 = weapon(); G.invT = 0; G.alive = true; E.length = 0; { const z = spawn('chase', P.x, P.y); z.spawn = 0; } step(1/60); out.wDead = weapon(); out.cap = (() => { newGame(); for (let i = 0; i < 40; i++) addScore(75000, 0, 0, 0); return [G.lives, G.bombs]; })();
          // bomb gives no points
          newGame(); G.invT = 1e9; for (let i = 0; i < 20; i++) { const z = spawn('chase', 300 + i * 10, 100); z.spawn = 0; } const sb = G.score; G.bombT = 0; useBomb(); out.bombPts = G.score - sb; out.bombLeft = E.filter(x => !x.dead).length;
          return out; }''')
        ok('rules: ×1 until 25 kills, ×2 at 25', r['m24'] == 1 and r['m25'] == 2, r)
        ok('rules: ×3 at 50, ×4 at 100, ×10 at 6,400', r['m50'] == 3 and r['m100'] == 4 and r['m6400'] == 10, r)
        ok('rules: dying resets the multiplier and costs a life', r['afterDeath'] == 1 and r['lostLife'] == 1, r)
        ok('rules: kill values 25/50/100/100/150/150/10', r['pts'] == {'drift': 25, 'chase': 50, 'dodge': 100, 'split': 100, 'snake': 150, 'shield': 150, 'midge': 10}, r['pts'])
        ok('rules: splitter breaks into 3 shards', r['shards'] == 3, r)
        ok('rules: sinkhole = 150 + 100 per swallow, max 1,450', r['well5'] == 650 and r['wellMax'] == 1450, r)
        ok('rules: extra life at 75,000 and bomb at 100,000', r['life'] == 1 and r['bomb'] == 1, r)
        ok('rules: gun changes every 10,000 points', r['w1'] == 'twin' and r['w2'] == 'tri' and r['w3'] == 'rapid', r)
        ok('rules: losing a life puts you back on the twin stream', r['wDead'] == 'twin', r)
        ok('rules: lives and bombs top out at 9', r['cap'] == [9, 9], r)
        ok('rules: bombs score nothing and clear everything', r['bombPts'] == 0 and r['bombLeft'] == 0, r)
        r = await pg.evaluate('''() => { newGame(); G.invT = 1e9; G.quiet = 1e9; const out = {};
          // serpent tail blocks a bullet
          const s = spawn('snake', 800, 300); s.spawn = 0; s.h = 0; for (let i = 0; i < s.tail.length; i++) { s.tail[i].x = 800 - 11 * (i + 1); s.tail[i].y = 300; }
          B.length = 0; B.push({ x: 745, y: 250, vx: 0, vy: 1150, life: 1, col: 5, bounce: 0 }); for (let i = 0; i < 6; i++) bulletStep(1/60);
          out.snakeAlive = !s.dead; out.bulletGone = B.length === 0;
          // bulwark bounces a shot from the front, dies from behind
          const h = spawn('shield', 400, 600); h.spawn = 0; h.face = 0; B.length = 0;
          B.push({ x: 440, y: 600, vx: -1150, vy: 0, life: 1, col: 5, bounce: 0 }); for (let i = 0; i < 4; i++) bulletStep(1/60);
          out.frontAlive = !h.dead; out.bounced = B.length > 0 && B[0].vx > 0;
          B.length = 0; B.push({ x: 360, y: 600, vx: 1150, vy: 0, life: 1, col: 5, bounce: 0 }); for (let i = 0; i < 4; i++) bulletStep(1/60);
          out.backKill = h.dead; return out; }''')
        ok('rules: serpent tail blocks bullets', r['snakeAlive'] and r['bulletGone'], r)
        r3 = await pg.evaluate('''() => { newGame(); const o = {}; G.heat = 0; o.s0 = spdMul(); G.heat = 120; o.s2 = spdMul(); G.heat = 400; o.s7 = spdMul();
          G.heat = 300; G.alive = true; G.invT = 0; E.length = 0; { const z = spawn('chase', P.x, P.y); z.spawn = 0; } step(1/60); o.afterDeath = G.heat; return o; }''')
        ok('difficulty: enemies keep speeding up the longer you survive', 1 <= r3['s0'] < r3['s2'] < r3['s7'] <= 2.6, r3)
        ok('difficulty: losing a life eases it a little', 250 < r3['afterDeath'] < 299, r3)
        ok('rules: bulwark shield bounces shots from the front', r['frontAlive'] and r['bounced'], r)
        ok('rules: bulwark dies to a shot from behind', r['backKill'], r)
        # ---------- score is sent once at game over, with meta
        r = await pg.evaluate('''async () => {
          window.__sent = []; window.KGScores = Object.assign({}, window.KGScores || {}, { submit: (...a) => { window.__sent.push(a); return Promise.resolve(); } });
          G.hooked = false; newGame(); G.score = 12345; G.lives = 0; G.invT = 0; G.quiet = 1e9;
          const e = spawn('chase', P.x, P.y); e.spawn = 0;
          for (let i = 0; i < 240; i++) step(1/60);
          await new Promise(r => setTimeout(r, 1200));
          return { mode: G.mode, sent: window.__sent, over: document.getElementById('over').classList.contains('on') }; }''')
        s0 = r['sent'][0] if r['sent'] else None
        ok('scores: game over screen shows', r['mode'] == 'over' and r['over'], r)
        ok('scores: score sent once to pulsegrid/score with meta', len(r['sent']) == 1 and s0[0] == 'pulsegrid' and s0[1] == 'score' and s0[2] == 12345 and 'mult' in s0[3], r['sent'])
        r = await pg.evaluate('''async () => { window.__sent = []; const x = window.PG; newGame(); G.score = 500; G.lives = 0; G.invT = 0; G.quiet = 1e9;
          const e = spawn('chase', P.x, P.y); e.spawn = 0; for (let i = 0; i < 240; i++) step(1/60); await new Promise(r => setTimeout(r, 1200)); return window.__sent.length; }''')
        ok('scores: not sent once the test hook has been used', r == 0, r)
        ok('rules: no script errors', not errs, errs)
        await c.close()

        # ---------- sound: render offline and measure
        c, pg, errs = await new_page(b)
        r = await pg.evaluate('''async () => {
          const out = {}; const SR = 44100;
          const meas = async (fn, secs) => {
            const A = new OfflineAudioContext(2, SR * secs, SR); const keep = AU.ctx, keepV = AU.voices;
            buildAudio(A); SET.sound = true; SET.music = true; AU.sfx.gain.value = 1; AU.mus.gain.value = 0.5; AU.off = 0; SG.last = {}; SG.streakT = -9;
            fn(A); const buf = await A.startRendering(); AU.ctx = keep; AU.voices = keepV; AU.off = 0;
            let peak = 0, sum = 0, nan = false; const L = buf.getChannelData(0), R = buf.getChannelData(1);
            for (let i = 0; i < L.length; i++) { const a = Math.abs(L[i]), b = Math.abs(R[i]); if (L[i] !== L[i]) nan = true; peak = Math.max(peak, a, b); sum += L[i] * L[i]; }
            let ls = 0, rs = 0; for (let i = 0; i < L.length; i++) { ls += L[i] * L[i]; rs += R[i] * R[i]; }
            return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / L.length).toFixed(4), nan, bal: +(ls / (rs + 1e-9)).toFixed(2) };
          };
          const keepCam = cam.x; cam.x = 800; VW = VW || 640;
          for (const [k, f] of Object.entries({
            shot: () => SFX.shot('tri', 800), kill: () => SFX.kill(1, 800), spawn: () => SFX.spawn('chase', 800), hit: () => SFX.hit(800),
            deflect: () => SFX.deflect(800), wellOn: () => SFX.wellOn(800), gulp: () => SFX.gulp(800), wellBlow: () => SFX.wellBlow(800),
            death: () => SFX.death(), bomb: () => SFX.bomb(), mult: () => SFX.mult(5), life: () => SFX.life(), bombUp: () => SFX.bombUp(),
            power: () => SFX.power(), ui: () => SFX.ui(), uiMove: () => SFX.uiMove(), uiBack: () => SFX.uiBack(), start: () => SFX.start() }))
            out[k] = await meas(f, 2.5);
          // panning: a kill on the far left should be louder in the left ear
          out.panLeft = await meas(() => SFX.kill(1, 0), 1);
          // a storm: 80 kills and 40 shots in two seconds, plus a bomb
          out.storm = await meas(() => { for (let i = 0; i < 80; i++) { AU.off = i * 0.025; SFX.kill(1 + (i % 3), Math.random() * 1600); if (i % 2) SFX.shot('tri', 800); } AU.off = 1; SFX.bomb(); AU.off = 0; }, 4);
          // the kill chime climbs while kills keep coming
          out.music = await meas(A => { G.mode = 'play'; G.alive = true; G.heat = 200; for (let s = 0; s < 64; s++) musStep(s, s * 0.119, 0.119); G.mode = 'title'; }, 8);
          cam.x = keepCam;
          return out; }''')
        for k, v in r.items():
            if k in ('panLeft', 'storm', 'music'): continue
            ok(f'sound: {k} is audible, never clips', 0.004 < v['peak'] < 1.0 and not v['nan'], v)
        ok('sound: stereo panning puts a left-side blast in the left ear', r['panLeft']['bal'] > 1.5, r['panLeft'])
        ok('sound: 80 kills + 40 shots + a bomb at once stays under clipping', r['storm']['peak'] < 1.0 and not r['storm']['nan'], r['storm'])
        ok('sound: music plays at full intensity without clipping', 0.01 < r['music']['peak'] < 1.0, r['music'])
        # chime climbs: count distinct ping pitches in a quick run of kills
        r2 = await pg.evaluate('''() => { const t0 = []; const A = new OfflineAudioContext(2, 44100, 44100); const keep = AU.ctx; buildAudio(A); SG.last = {}; SG.streakT = -9;
          const pitches = []; const orig = A.createOscillator.bind(A);
          A.createOscillator = () => { const o = orig(); const set = o.frequency.setValueAtTime.bind(o.frequency); o.frequency.setValueAtTime = (v, t) => { if (o.type === 'triangle') pitches.push(Math.round(v)); return set(v, t); }; return o; };
          for (let i = 0; i < 8; i++) { AU.off = i * 0.1; SFX.kill(1, 800); }
          AU.ctx = keep; AU.off = 0; return pitches; }''')
        ok('sound: kill chime climbs while kills keep coming', len(r2) >= 6 and all(r2[i] < r2[i + 1] for i in range(len(r2) - 1)), r2)
        ok('sound: no script errors', not errs, errs)
        await c.close()

        # ---------- long fuzz: everything spawning, every weapon, no errors, no NaNs
        c, pg, errs = await new_page(b)
        r = await pg.evaluate('''() => { newGame(); G.invT = 1e9; G.input = 'pad'; let bad = 0;
          const types = Object.keys(DEF);
          for (let i = 0; i < 60 * 240; i++) {
            if (i % 30 === 0) { const t = types[i / 30 % types.length | 0]; spawn(t, Math.random() * 1600, Math.random() * 960); }
            if (i % 600 === 0) G.gunLv = (i / 600) | 0;
            IN.padMove = [Math.cos(i / 70), Math.sin(i / 50)]; IN.padAim = [Math.cos(i / 13), Math.sin(i / 13)];
            if (i % 1500 === 0) { G.bombs = 3; IN.bombReq = true; }
            step(1/60);
            if (!isFinite(P.x) || !isFinite(P.y) || E.some(e => !isFinite(e.x) || !isFinite(e.y))) bad++;
          }
          let gbad = 0; for (let k = 0; k < GN; k++) if (!isFinite(gdx[k]) || !isFinite(gdy[k])) gbad++;
          return { bad, gbad, e: E.length, score: G.score, kills: G.kills }; }''')
        ok('fuzz: 4 minutes of everything at once, no NaNs anywhere', r['bad'] == 0 and r['gbad'] == 0, r)
        ok('fuzz: no script errors', not errs, errs)
        await c.close()
        await b.close()
    fails = [n for n, okk, _ in RES if not okk]
    print(f'\n{len(RES) - len(fails)}/{len(RES)} passed')
    sys.exit(1 if fails else 0)
if __name__ == "__main__": asyncio.run(main())
