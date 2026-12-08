"""Assemble l'appli web dans dist/ à partir de www/ (partagé avec l'appli iPhone) et de web/."""
import os, pathlib, shutil
R = pathlib.Path(__file__).resolve().parent.parent
D = R / 'dist'
shutil.rmtree(D, ignore_errors=True)
shutil.copytree(R / 'web', D, ignore=shutil.ignore_patterns('build.py', '__pycache__'))
shutil.copy(R / 'www/ticket.js', D)
s = (R / 'www/index.html').read_text('utf-8')
def put(a, b):
    global s
    assert s.count(a) == 1, a
    s = s.replace(a, b)
put('<title>', '''<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob: https://api.anthropic.com; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#ffd91a">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Mes dépenses"><meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icons/180.png"><link rel="icon" href="icons/192.png">
<title>''')
put('<script src="ticket.js"></script>', '<script src="web.js"></script><script src="ticket.js"></script>')
put('<header class="band top">', '''<div id="inst" hidden style="position:fixed;inset:0;z-index:20;background:#ffd91a;color:#17150c;display:grid;align-content:center;justify-items:center;gap:18px;padding:28px;text-align:center"><img src="icons/180.png" alt="" width="96" height="96" style="border-radius:22px;border:1.5px solid #17150c"><h2>Installe d’abord l’appli</h2><p style="max-width:32ch;text-align:left">1. Touche <b>Partager</b> (ou les trois points, puis Partager).<br>2. Choisis <b>Sur l’écran d’accueil</b>.<br>3. Touche <b>Ajouter</b>, puis ouvre l’icône.</p><p style="max-width:32ch">Ce que tu saisis ici, dans le navigateur, n’apparaîtra pas dans l’appli installée.</p><button class="link" id="i-ok" style="color:#17150c">Continuer sans installer</button></div>
<header class="band top">''')
(D / 'index.html').write_text(s, 'utf-8')
sw = D / 'sw.js'
sw.write_text(sw.read_text('utf-8').replace('__VERSION__', os.environ.get('GITHUB_SHA', 'local')[:12]), 'utf-8')
(D / '.nojekyll').touch()
