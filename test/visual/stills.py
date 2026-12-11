# Regression stills of the home page hero on a fixed clock.
#   python3 test/visual/stills.py URL [--update]
# Renders 1440x900 @2x and 390x844 @3x at 0.8, 1.8, 3, 8 and 16 s of virtual
# time (?clock=manual) and compares each with test/visual/baseline. A still
# fails if more than 0.5% of its pixels differ by more than 24 levels
# (compared at half size).
import sys, os, io
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
URL = sys.argv[1].rstrip('/'); UPDATE = '--update' in sys.argv
HERE = os.path.dirname(os.path.abspath(__file__)); BASE = os.path.join(HERE, 'baseline'); OUT = os.path.join(HERE, 'out')
os.makedirs(BASE, exist_ok=True); os.makedirs(OUT, exist_ok=True)
TIMES = [0.8, 1.8, 3.0, 8.0, 16.0]
fails = 0
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for name, opts in [('desktop', dict(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)),
                       ('mobile', dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True))]:
        pg = b.new_page(**opts); pg.goto(URL + '/?clock=manual'); pg.wait_for_function('window.__hero'); pg.wait_for_timeout(500)
        t = 0.0
        for T in TIMES:
            while t < T - 1e-9: pg.evaluate('window.__hero.step(1000/24)'); t += 1 / 24
            img = Image.open(io.BytesIO(pg.screenshot())).convert('RGB')
            img = img.resize((img.width // 2, img.height // 2), Image.LANCZOS)   # half size keeps the repo small
            f = f'{name}-{T:04.1f}s.png'
            img.save(os.path.join(OUT, f))
            if UPDATE: img.save(os.path.join(BASE, f)); continue
            ref = np.asarray(Image.open(os.path.join(BASE, f)).convert('RGB'), int); cur = np.asarray(img, int)
            share = float((np.abs(ref - cur).max(axis=2) > 24).mean())
            ok = share <= 0.005; fails += not ok
            print(f'{f}: {100 * share:.3f}% of pixels differ  {"ok" if ok else "FAIL"}')
        pg.close()
    b.close()
print('baseline updated' if UPDATE else ('all stills match' if not fails else f'{fails} stills differ'))
sys.exit(1 if fails else 0)
