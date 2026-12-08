// Version web : remplace les fonctions natives de l'iPhone par celles du navigateur.
(function () {
  const open = () => new Promise((ok, ko) => { const r = indexedDB.open('mes-depenses', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(Error('lecture')) });
  let dbp;
  const tx = async (mode, f) => { const db = await (dbp ||= open().catch(e => { dbp = null; throw e })); return new Promise((ok, ko) => { const t = db.transaction('k', mode), q = f(t.objectStore('k')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ko(Error('ecriture')) }) };
  const get = k => tx('readonly', s => s.get(k)), put = (k, v) => tx('readwrite', s => s.put(v, k)), del = k => tx('readwrite', s => s.delete(k));

  // Choix d'un fichier. Si le téléphone ne signale pas l'annulation, le prochain choix libère le précédent.
  let free = null;
  function choose(set) {
    free?.([]);
    return new Promise(ok => {
      const i = document.createElement('input'); i.type = 'file'; Object.assign(i, set); if (set.cap) i.setAttribute('capture', 'environment');
      i.style.display = 'none'; document.body.append(i);
      const end = f => { if (free === end) free = null; i.remove(); ok(f) }; free = end;
      i.onchange = () => end([...i.files]); i.addEventListener('cancel', () => end([])); i.click();
    });
  }
  async function jpeg(file) {
    const u = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = u; await im.decode();
      const k = Math.min(1, 3200 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', .88); c.width = c.height = 0; return { img: d.split(',')[1] };
    } finally { URL.revokeObjectURL(u) }
  }
  async function photos(set) { const f = (await choose(set)).slice(0, 5); if (!f.length) return null; const out = []; for (const x of f) out.push([await jpeg(x)]); return out }
  // PDF : le texte numérique est lu directement ; un PDF scanné passe par la lecture d'image.
  let lib = null;
  async function pdfs() {
    const f = (await choose({ accept: 'application/pdf,.pdf,image/*', multiple: true })).slice(0, 5); if (!f.length) return null;
    const out = []; for (const x of f) out.push(/^image\//.test(x.type) ? [await jpeg(x)] : await pdf(x)); return out;
  }
  async function pdf(file, texte) {
    const B = location.href.split(/[?#]/)[0], P = await (lib ||= import(new URL('pdf/pdf.min.mjs', B).href).catch(e => { lib = null; throw Error('pdf') })); P.GlobalWorkerOptions.workerSrc = new URL('pdf/pdf.worker.min.mjs', B).href;
    let d; try { d = await P.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise } catch (e) { throw Error(e?.name === 'PasswordException' ? 'mdp' : 'pdf') }
    const pages = [];
    for (let i = 1; i <= Math.min(d.numPages, texte || 6); i++) {
      const p = await d.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: Math.min(4, 1700 / v0.width, 4000 / v0.height) }), c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
      if (!texte) await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v, background: '#fff' }).promise;
      const words = (await p.getTextContent()).items.filter(t => t.str?.trim()).map(t => { const [x, y] = v0.convertToViewportPoint(t.transform[4], t.transform[5]), h = t.height || Math.hypot(t.transform[2], t.transform[3]) || 8; return { t: t.str.trim(), x: x / v0.width, y: (y - h) / v0.height, w: t.width / v0.width, h: h / v0.height } });
      const g = { img: texte ? '' : c.toDataURL('image/jpeg', .86).split(',')[1] }; c.width = c.height = 0; if (words.map(w => w.t).join('').length > 30) g.words = words; pages.push(g);
    }
    await d.loadingTask?.destroy?.(); return pages;
  }
  async function share(d, name) {
    if (navigator.canShare?.(d)) { try { await navigator.share(d) } catch (e) { if (e.name !== 'AbortError') throw e } return true }
    if (!name) { await navigator.clipboard.writeText(d.text); return true }
    const a = document.createElement('a'); a.href = URL.createObjectURL(d.files[0]); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true;
  }
  const ops = {
    load: async () => (await get('data')) ?? null,
    save: async m => { await put('data', m.data); navigator.storage?.persist?.().catch(() => 0); return true },
    hasKey: async () => !!(await get('key')),
    setKey: async m => { await (m.data ? put('key', m.data) : del('key')); return true },
    claude: async m => {
      const key = await get('key'); if (!key) throw Error('cle'); let r, body;
      try { r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'x-api-key': key }, body: m.data, signal: AbortSignal.timeout(120000) }); body = await r.text() } catch { throw Error('reseau') }
      return { status: r.status, body };
    },
    scan: () => photos({ accept: 'image/*', cap: true }),
    photos: () => photos({ accept: 'image/*', multiple: true }),
    pdf: pdfs,
    pref: async m => m.data ? put('pref', m.data) : get('pref'),
    copy: m => navigator.clipboard.writeText(m.data), readclip: () => navigator.clipboard.readText(),
    bank: async () => {
      const [f] = await choose({ accept: '.csv,.ofx,.qfx,.txt,.tsv,.pdf,text/csv,text/plain,application/pdf,application/x-ofx' }); if (!f) return null;
      if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) return { pages: (await pdf(f, 30)).map(p => p.words || []) };
      const b = await f.arrayBuffer(); try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b) } } catch { return { text: new TextDecoder('windows-1252').decode(b) } }
    },
    // Texte d'un PDF copié par le raccourci « Mes dépenses ». Chaque ligne devient une ligne de ticket.
    paste: async () => {
      let t; try { t = await navigator.clipboard.readText() } catch { throw Error('colle') }
      const l = t.split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 600); if (l.length < 3) throw Error('vide');
      return [[{ text: t, words: l.map((s, i) => ({ t: s, x: 0, y: i / l.length, w: 1, h: .6 / l.length })) }]];
    },
    import: async () => { const [f] = await choose({ accept: '.json,application/json' }); return f ? f.text() : null },
    shareText: m => share({ text: m.data }),
    shareFile: m => share({ files: [new File([m.data], m.name, { type: m.name.endsWith('.csv') ? 'text/csv' : 'application/json' })] }, m.name),
    reminder: async () => false
  };
  window.webApp = true;
  window.webkit = { messageHandlers: { app: { postMessage: m => ops[m.op](m) } } };

  // Lecture de texte sur le téléphone (Tesseract). On efface d'abord les ombres : chaque pixel est comparé au papier autour.
  function clean(im) {
    const W = im.naturalWidth, H = im.naturalHeight, k = Math.min(1.6, 2600 / Math.max(W, H / 1.5), 3600 / H), w = Math.round(W * k), h = Math.round(H * k);
    const mk = (a, b) => { const c = document.createElement('canvas'); c.width = a; c.height = b; return c }, c = mk(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, w, h); const sw = Math.max(2, Math.round(w / 48)), sh = Math.max(2, Math.round(h / 48)), s = mk(sw, sh), y = s.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, sw, sh);
    const b = mk(w, h), z = b.getContext('2d', { willReadFrequently: true }); z.imageSmoothingQuality = 'high'; z.drawImage(s, 0, 0, w, h);
    const A = x.getImageData(0, 0, w, h), a = A.data, g = z.getImageData(0, 0, w, h).data;
    for (let i = 0; i < a.length; i += 4) { const v = a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11, f = g[i] * .3 + g[i + 1] * .59 + g[i + 2] * .11 + 1, q = Math.max(0, Math.min(255, (v / f - .45) * 510)); a[i] = a[i + 1] = a[i + 2] = q }
    x.putImageData(A, 0, 0); s.width = b.width = 0; return c;
  }
  let engine = null;
  const load = () => engine ||= (async () => {
    if (!window.Tesseract) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = ko; document.head.append(s) });
    const u = f => new URL('ocr/' + f, location.href.split(/[?#]/)[0]).href;
    const w = await Tesseract.createWorker('fra', 1, { workerPath: u('worker.min.js'), corePath: u('core.wasm.js'), langPath: u('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none' });
    await w.setParameters({ preserve_interword_spaces: '1' }); return w;
  })().catch(e => { engine = null; throw e });
  window.ocr = async b64 => {
    const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode();
    const w = await load(), c = clean(im), W = c.width, H = c.height;
    const read = async mode => { await w.setParameters({ tessedit_pageseg_mode: mode }); return lines((await w.recognize(c, {}, { text: false, blocks: true })).data, W, H) };
    // 6 = bloc de lignes, 11 = texte éparpillé, essayé seulement si le total n'a pas été trouvé.
    let a = await read('6'); if (lireTicket([a]).total == null) { const b = await read('11'); if (lireTicket([b]).total != null) a = b }
    c.width = 0; return a;
  };
  function lines(data, W, H) {
    return (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({ t: l.text.replace(/\s+/g, ' ').trim(), x: l.bbox.x0 / W, y: l.bbox.y0 / H, w: (l.bbox.x1 - l.bbox.x0) / W, h: (l.bbox.y1 - l.bbox.y0) / H, c: l.confidence })).filter(l => l.t && l.c > 25);
  }
  if ('serviceWorker' in navigator) {
    // Nouvelle version prête : on recharge tout de suite, sauf si une saisie ou une lecture est en cours.
    const had = navigator.serviceWorker.controller; let done = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !done && !document.querySelector('dialog[open],.job')) { done = true; location.reload() } });
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => 0));
  }
  // Safari et l'icône de l'écran d'accueil n'ont pas la même mémoire : on demande d'installer avant de saisir.
  const solo = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  addEventListener('DOMContentLoaded', () => { document.getElementById('inst').hidden = !!solo || !/iPhone|iPad|Android/.test(navigator.userAgent); document.getElementById('i-ok').onclick = () => { document.getElementById('inst').hidden = true } });
})();
