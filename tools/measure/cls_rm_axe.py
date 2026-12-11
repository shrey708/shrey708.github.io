# Layout shift over load + intro, reduced-motion behaviour, and axe-core on both pages.
import subprocess, sys, time, json, hashlib, os
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '4399', '-d', sys.argv[1] if len(sys.argv) > 1 else 'dist'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
axe = open(os.environ.get('AXE', 'node_modules/axe-core/axe.min.js')).read()
res = {}
try:
  with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for name, opts in [('desktop', dict(viewport={'width': 1440, 'height': 900})), ('mobile', dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True))]:
        ctx = b.new_context(**opts); pg = ctx.new_page()
        pg.add_init_script("window.__cls=0; new PerformanceObserver(l=>{for(const e of l.getEntries()) if(!e.hadRecentInput) window.__cls+=e.value}).observe({type:'layout-shift',buffered:true});")
        pg.goto('http://localhost:4399/'); pg.wait_for_timeout(4000)
        res[f'cls_{name}'] = pg.evaluate('window.__cls')
        ctx.close()
    # reduced motion: one still frame, nothing animates, no pause button
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce'); pg = ctx.new_page()
    pg.goto('http://localhost:4399/'); pg.wait_for_timeout(2500)
    h1 = hashlib.md5(pg.screenshot()).hexdigest(); pg.wait_for_timeout(2000); h2 = hashlib.md5(pg.screenshot()).hexdigest()
    pg.screenshot(path='./reduced-motion.png')
    res['reduced_motion'] = dict(background_drawn=pg.evaluate("!!document.querySelector('.landscape canvas')"), identical_frames_2s_apart=h1 == h2,
                                 pause_button_hidden=pg.evaluate("document.querySelector('[data-pause]').hidden"), worker_started=pg.evaluate("performance.getEntriesByType('resource').some(e => /qubo-worker/.test(e.name))"))
    ctx.close()
    for path in ['/', '/optimization/']:
        for name, opts in [('desktop', dict(viewport={'width': 1440, 'height': 900})), ('mobile', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True))]:
            ctx = b.new_context(**opts); pg = ctx.new_page(); pg.goto('http://localhost:4399' + path); pg.wait_for_timeout(3500)
            pg.add_script_tag(content=axe)
            r = pg.evaluate("axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa']}}).then(r => ({violations: r.violations.map(v => ({id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0] && v.nodes[0].target.join(' ')})), passes: r.passes.length, incomplete: r.incomplete.map(v => v.id)}))")
            res[f'axe {path} {name}'] = r
            ctx.close()
    b.close()
finally:
    srv.terminate()
json.dump(res, open('./cls_rm_axe.json', 'w'), indent=1)
print(json.dumps(res, indent=1))
