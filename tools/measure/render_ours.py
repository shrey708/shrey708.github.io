# Render our hero background frame by frame with the manual clock, text
# hidden, at the reference's pixel size (1080 x 1350), then encode an MP4.
#   python3 render_ours.py URL OUTDIR SECONDS
import sys, os, subprocess, time
from playwright.sync_api import sync_playwright
url, out, secs = sys.argv[1], sys.argv[2], float(sys.argv[3])
os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 540, 'height': 675}, device_scale_factor=2)
    pg.goto(url); pg.wait_for_function('window.__hero'); pg.wait_for_timeout(500)
    pg.add_style_tag(content='header, .hero-inner, .pop, .bg-pause, main > section:not(.hero), footer { visibility: hidden !important; }')
    pg.evaluate('window.__hero.fullGrid && window.__hero.fullGrid()')
    n = int(secs * 30)
    for i in range(n):
        if i: pg.evaluate('window.__hero.step(1000/30)')
        pg.screenshot(path=f'{out}/f{i:04d}.png')
    print(pg.evaluate('window.__hero.info()'))
    b.close()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-i', f'{out}/f%04d.png', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', f'{out}.mp4'], check=True)
print('wrote', out + '.mp4')
