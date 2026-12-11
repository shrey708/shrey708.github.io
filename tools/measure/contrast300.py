# Worst-case text contrast over 300 frames on a fixed clock (80 ms apart, 0 to 24 s),
# desktop 1440x900 @2x and mobile 390x844 @3x. For every frame: the darkest 5% of
# ground within a 4 CSS px ring around every glyph (halo included), against the ink.
# Also: ink coverage of the ground behind the text during the intro.
import subprocess, sys, time, io, json
import numpy as np
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
def lum(a):
    a = a / 255.0; a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
    return .2126 * a[..., 0] + .7152 * a[..., 1] + .0722 * a[..., 2]
INK = float(lum(np.array([[0x17, 0x1f, 0x30]], float))[0])
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '4399', '-d', sys.argv[1] if len(sys.argv) > 1 else 'dist'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
out = {}
try:
  with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for name, opts in [('desktop', dict(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)),
                       ('mobile', dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True))]:
        pg = b.new_page(**opts); pg.goto('http://localhost:4399/?clock=manual'); pg.wait_for_function('window.__hero'); pg.wait_for_timeout(600)
        d = opts['device_scale_factor']
        # glyph mask, once: landscape hidden, text white on black, no halos
        pg.add_style_tag(content='.m-on .landscape{visibility:hidden!important} .m-on body{background:#000!important} .m-on .hero h1 .line, .m-on .hero .tagline, .m-on .pop, .m-on .pop *{color:#fff!important;-webkit-text-stroke:0!important;text-shadow:none!important;filter:none!important;background:none!important} .m-on header, .m-on .bg-pause{visibility:hidden!important}')
        pg.evaluate("document.documentElement.classList.add('m-on')"); pg.wait_for_timeout(100)
        m = Image.open(io.BytesIO(pg.screenshot())).convert('L')
        pg.evaluate("document.documentElement.classList.remove('m-on')"); pg.wait_for_timeout(100)
        glyph = np.asarray(m) > 100
        r = int(4 * d)
        ring = (np.asarray(m.filter(ImageFilter.MaxFilter(2 * r + 1))) > 100) & ~(np.asarray(m.filter(ImageFilter.MaxFilter(5))) > 40)
        boxes = pg.evaluate("[...document.querySelectorAll('.hero h1, .hero .tagline')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })")
        tb = np.zeros_like(glyph)
        for x0, y0, x1, y1 in boxes: tb[int(y0 * d):int(y1 * d), int(x0 * d):int(x1 * d)] = True
        tb &= ~(np.asarray(m.filter(ImageFilter.MaxFilter(2 * r + 1))) > 100)
        worst, worst_t, intro_cov, ratios = 1e9, None, [], []
        for i in range(300):
            if i: pg.evaluate('window.__hero.step(80)')
            f = np.asarray(Image.open(io.BytesIO(pg.screenshot())).convert('RGB'), float)
            L = lum(f)
            dark = float(np.percentile(L[ring], 5))
            ratio = (max(L[ring].max() * 0 + dark, 0) + .05) / (INK + .05)
            ratios.append(ratio)
            if ratio < worst:
                worst, worst_t = ratio, i * 0.08
                Image.fromarray(f.astype(np.uint8)).save(f'./worst-{name}.png')
            if i * 0.08 <= 2.4:
                g = np.asarray(Image.fromarray(f.astype(np.uint8)).convert('L'))
                intro_cov.append(float((g[tb] < 200).mean()))
        out[name] = dict(frames=300, worst_ratio=round(worst, 2), worst_at_s=round(worst_t, 2), median_ratio=round(float(np.median(ratios)), 2),
                         intro_peak_coverage_behind_text=round(max(intro_cov), 3))
        print(name, out[name], flush=True)
        pg.close()
    b.close()
finally:
    srv.terminate()
json.dump(out, open('./contrast300.json', 'w'), indent=1)
