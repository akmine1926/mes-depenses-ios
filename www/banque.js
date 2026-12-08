// Relevé bancaire : lit un CSV, un OFX ou les mots d'un PDF et renvoie [{date, label, amount}] en centimes (négatif = débit).
(function (root) {
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const p2 = n => String(n).padStart(2, '0');
  function jour(s, ref) {
    s = String(s || '').trim(); let m = s.match(/^(20\d\d)-?(\d\d)-?(\d\d)/); if (m) return ok(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[\/.\- ](\d{1,2})(?:[\/.\- ](20\d\d|\d\d))?(?!\d)/); if (!m) return null;
    let y = m[3] ? +m[3] + (m[3].length < 3 ? 2000 : 0) : ref ? +ref.slice(0, 4) : null; if (!y) return null;
    if (!m[3] && ref && +m[2] > +ref.slice(5, 7)) y--; return ok(y, +m[2], +m[1]);
  }
  const ok = (y, o, d) => { const t = new Date(y, o - 1, d); return t.getMonth() === o - 1 && t.getDate() === d && y > 2010 ? y + '-' + p2(o) + '-' + p2(d) : null };
  function cts(s) { s = String(s ?? '').replace(/[\s  €"]|EUR|DZD|DA/gi, '').replace(/−/g, '-'); if (!/\d/.test(s)) return null; const neg = /^-|-$|^\(/.test(s); s = s.replace(/[()+-]/g, ''); const i = Math.max(s.lastIndexOf(','), s.lastIndexOf('.')); if (i >= 0 && s.length - i - 1 <= 2) s = s.slice(0, i).replace(/[.,]/g, '') + '.' + s.slice(i + 1); else s = s.replace(/[.,]/g, ''); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(+s * 100) * (neg ? -1 : 1) : null }
  function lignes(t, sep) { const out = []; let r = [''], q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { r[r.length - 1] += c; i++ } else q = false } else r[r.length - 1] += c } else if (c === '"') q = true; else if (c === sep) r.push(''); else if (c === '\n') { out.push(r); r = [''] } else if (c !== '\r') r[r.length - 1] += c } if (r.length > 1 || r[0]) out.push(r); return out }
  function csv(t) {
    const tete = t.split('\n').slice(0, 30).join('\n'), sep = [';', '\t', ','].sort((a, b) => tete.split(b).length - tete.split(a).length)[0], R = lignes(t.replace(/^﻿/, ''), sep);
    const h = R.findIndex(r => r.some(c => /^"?(date|started|completed)/.test(norm(c))) && r.some(c => /montant|amount|debit|credit/.test(norm(c)))), H = h >= 0 ? R[h].map(norm) : [], col = (...re) => { for (const x of re) { const i = H.findIndex(c => x.test(c)); if (i >= 0) return i } return -1 };
    let D = col(/date.*op/, /completed|^date$/, /date/), L = col(/libell.*(simpl|op|compl)/, /libell|^label|descr|intitule/, /nature|detail|operation(?!.*date)/), M = col(/^(montant|amount)/, /montant|amount/), DB = col(/debit/), CR = col(/credit/), CU = col(/currency|devise/), ST = col(/^state$/); const out = [];
    if (L === D) L = -1;
    for (const r of R.slice(h + 1)) {
      const d = D >= 0 ? jour(r[D]) : jour(r.find(c => jour(c))); if (!d) continue; if (CU >= 0 && r[CU] && !/eur|€|dzd|da/i.test(r[CU]) || ST >= 0 && /revert|declin|pend/i.test(r[ST])) continue;
      let a = null; if (DB >= 0 && CR >= 0 && DB !== CR) { const x = cts(r[DB]), y = cts(r[CR]); a = x ? -Math.abs(x) : y ? Math.abs(y) : null } else if (M >= 0) a = cts(r[M]); else if (h < 0) a = r.map(c => /[,.]\d{2}\D*$/.test(c) ? cts(c) : null).filter(x => x != null)[0];
      const label = (L >= 0 ? r[L] : '') || r.filter((c, i) => i !== D && !jour(c) && cts(c) == null).sort((x, y) => y.length - x.length)[0] || ''; if (a && !(h < 0 && /^compte|solde/.test(norm(label)))) out.push({ date: d, label: label.replace(/\s+/g, ' ').trim(), amount: a });
    }
    return out;
  }
  function ofx(t) { return t.split(/<STMTTRN>/i).slice(1).map(b => { const g = k => ((b.match(new RegExp('<' + k + '>([^<\\r\\n]*)', 'i')) || [])[1] || '').trim(), n = g('NAME'), m = g('MEMO'); return { date: jour(g('DTPOSTED')), amount: cts(g('TRNAMT')), label: (n && m && !norm(m).includes(norm(n)) ? n + ' ' + m : m || n).replace(/&amp;/g, '&').replace(/\s+/g, ' ') } }).filter(x => x.date && x.amount) }
  const MT = /^[+\-−]?\s?\d{1,3}(?:[ .  ]?\d{3})*,\d{2}\s?[-+€]?$/;
  function pdf(pages) {
    const tout = pages.flat().map(w => w.t).join(' '), an = (tout.match(/\b\d{1,2}[\/.]\d{1,2}[\/.](20\d\d)\b/g) || []).map(d => jour(d)).filter(Boolean).sort().pop() || new Date().toISOString().slice(0, 10), out = []; let xd = null, xc = null;
    for (const P of pages) {
      const R = []; for (const w of [...P].sort((a, b) => a.y - b.y || a.x - b.x)) { const r = R.find(r => Math.abs(r.y - (w.y + w.h / 2)) < w.h * .5); if (r) r.w.push(w); else R.push({ y: w.y + w.h / 2, w: [w] }) } R.sort((a, b) => a.y - b.y);
      for (const r of R) {
        const W = r.w.sort((a, b) => a.x - b.x), hd = W.find(w => /^debits?\b/.test(norm(w.t))), hc = W.find(w => /^credits?\b/.test(norm(w.t))); if (hd && hc) { xd = hd.x + hd.w; xc = hc.x + hc.w; continue }
        const txt = W.map(w => w.t).join(' '), d = jour(txt, an); if (!d || /solde|total/.test(norm(txt))) continue;
        let M = W.filter(w => MT.test(w.t.trim())), a, mw; if (M.length) { mw = xd != null ? M.sort((p, q) => Math.min(Math.abs(p.x + p.w - xd), Math.abs(p.x + p.w - xc)) - Math.min(Math.abs(q.x + q.w - xd), Math.abs(q.x + q.w - xc)))[0] : M[0]; a = cts(mw.t) } else { const m = txt.match(/([+\-−]?\s?\d{1,3}(?:[ .]\d{3})*,\d{2})\s?€?\s*$/); if (!m) continue; a = cts(m[1]) }
        if (!a) continue; const label = W.filter(w => !M.includes(w)).map(w => w.t).join(' ').replace(/^(\d{1,2}[\/.\- ]\d{1,2}([\/.\- ]\d{2,4})?\s*){1,2}/, '').replace(/[+\-−]?\s?\d{1,3}(?:[ .]\d{3})*,\d{2}\s?€?\s*$/, '').trim();
        const signe = /^[+\-−]|-$/.test((mw ? mw.t : '').trim()) || a < 0; if (!signe) a = xd != null && mw ? (Math.abs(mw.x + mw.w - xc) < Math.abs(mw.x + mw.w - xd) ? a : -a) : /vir.*(recu|de )|salaire|remise|versement|remboursement|avoir/.test(norm(label)) ? a : -a;
        if (label) out.push({ date: d, label, amount: a });
      }
    }
    return out;
  }
  const CATS = [[/loyer|foncia|nexity|bailleur/, 'Logement'], [/edf|engie|totalenergies elec|veolia|suez|\bsfr\b|orange sa|\bfree\b|bouygues tel|sosh|netflix|spotify|disney|canal|prime video|apple\.com|icloud|google|anthropic|claude|openai|assur|maif|macif|matmut|axa|impot|dgfip|cotis|frais banc|abonnement/, 'Factures et abonnements'], [/retrait|\bdab\b/, 'Autre'], [/livret|epargne|pel\b|ldd|virement|^vir\b|western union|wise|taptap/, 'Virements et épargne'], [/credit|pret\b|echeance|cofidis|cetelem|sofinco|oney/, 'Prêts et remboursements'], [/uber ?eat|deliveroo|just eat|resto|restaurant|brasserie|pizz|kebab|tacos|starbucks|cafe|sushi|burger|bistro/, 'Restaurants et cafés'], [/uber|bolt|sncf|ratp|tisseo|tcat|blablacar|peage|vinci|aprr|sanef|station|shell|\bbp\b|avia|carbur|parking|air algerie|transavia|ryanair|easyjet/, 'Transport et carburant'], [/docteur|\bdr\b|dentiste|laboratoire|hopital|clinique|opticien|cpam/, 'Santé'], [/vinted|shein|zalando/, 'Vêtements'], [/cinema|steam|playstation|nintendo|basic fit|fitness/, 'Loisirs']];
  // Nettoie "CARTE 05/12/26 CARREFOUR MARKET CB*1234" et récupère la vraie date d'achat.
  function detail(l) {
    const n = norm(l.label), m = n.match(/\b(\d{2})[\/.]?(\d{2})(?:[\/.]?(?:20)?(\d{2}))?\b/), carte = /\b(carte|cb|achat|paiement)\b/.test(n); let d = l.date; if (carte && m) { const x = jour(m[1] + '/' + m[2] + (m[3] ? '/' + m[3] : ''), l.date); if (x && x <= l.date && new Date(l.date) - new Date(x) < 12 * 864e5) d = x }
    const nom = l.label.replace(/\b(facture|paiement|achat|par|carte|cb|prlv|prelevement|prélèvement|sepa|europeen|emis|recu|reçu|vir|virement|inst|instantane|permanent|du|de|web|psc|sans contact|ref|mandat)\b\.?/gi, ' ').replace(/\ben votre faveur\b/gi, ' ').replace(/\b(\d*[xX*]+\d+|\d{4,}[xX*]+\d*)\b|[*xX]{2,}\d+|\b(CB)?\*?\d{4,}\b|\b\d{2}[\/.]\d{2}([\/.]\d{2,4})?\b/g, ' ').replace(/[*:;\/]+|\s-\s/g, ' ').replace(/\s+/g, ' ').trim();
    return { date: d, nom: (nom || l.label).slice(0, 40), cat: (CATS.find(c => c[0].test(n)) || [])[1] || null, salaire: l.amount > 0 && /salaire|\bpaie\b|paye\b|remuneration/.test(n), retrait: /retrait|\bdab\b/.test(n) };
  }
  const lire = t => /<OFX>|<STMTTRN>/i.test(t) ? ofx(t) : csv(t);
  root.Banque = { lire, pdf, detail, csv, ofx }; if (typeof module !== 'undefined') module.exports = root.Banque;
})(typeof window !== 'undefined' ? window : globalThis);
