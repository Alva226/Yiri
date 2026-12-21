"""Filme film.html image par image : render(t) puis capture JPEG."""
import sys, os
from playwright.sync_api import sync_playwright
FPS = 30
def shoot(times, outdir, prefix='f'):
    os.makedirs(outdir, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--allow-file-access-from-files'])
        pg = b.new_page(viewport={'width': 540, 'height': 960}, device_scale_factor=2)
        pg.goto('file:///home/claude/video/film.html')
        pg.wait_for_timeout(800)
        for i, t in enumerate(times):
            pg.evaluate(f'render({t})')
            pg.screenshot(path=f'{outdir}/{prefix}{i:05d}.jpg', type='jpeg', quality=92)
        b.close()
if __name__ == '__main__':
    if sys.argv[1] == 'test':
        shoot([float(x) for x in sys.argv[2:]], '/home/claude/video/test', 't')
    else:  # scene a b dossier
        a, z, out = float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
        n = round((z - a) * FPS)
        shoot([a + i / FPS for i in range(n)], out)
