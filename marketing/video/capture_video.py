"""Captures d'écran propres pour la vidéo : vue fixe + contenu défilant sans barres fixes."""
import subprocess, time, json
src = open('/home/claude/uitest/ui_check.py', encoding='utf-8').read()
exec(src.split('server = subprocess.Popen')[0])  # données simulées + handle() + fake_session()
from playwright.sync_api import sync_playwright

POSTS[:] = [p for p in POSTS if p['id'] != 'p4']  # pas de publication masquée dans une pub
OUT = '/home/claude/video/screens'
import os
os.makedirs(OUT, exist_ok=True)

PAGES = [('fil', '#/'), ('annuaire', '#/annuaire'), ('service', '#/membre/a3'), ('jeux', '#/jeux'),
         ('partie', '#/jeux/partie/g1'), ('gagne', '#/jeux/tournoi/c3')]

server = subprocess.Popen(['npx', 'vite', 'preview', '--port', '4173', '--strictPort'], cwd='/home/claude/yiri',
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(3)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='fr-FR',
                                  service_workers='block')
        ctx.route('http://mock.local/**', handle)
        ctx.add_init_script(f"localStorage.setItem('sb-mock-auth-token', {json.dumps(fake_session())});")
        pg = ctx.new_page()
        for name, h in PAGES:
            pg.goto(f'http://localhost:4173/{h}')
            pg.reload()  # une navigation par # garde le style injecté : on recharge vraiment
            pg.wait_for_timeout(1400)
            pg.screenshot(path=f'{OUT}/{name}_vue.png')
            pg.add_style_tag(content='.bottom-nav,.fab,.chat-pill{display:none!important}.topbar{display:none!important}'
                                     '.shell{padding-bottom:0!important}')
            pg.wait_for_timeout(200)
            pg.screenshot(path=f'{OUT}/{name}_contenu.png', full_page=True)
        browser.close()
finally:
    server.terminate()
print('captures ok')
