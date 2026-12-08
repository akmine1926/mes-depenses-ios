// Lecture d'un ticket sans IA, à partir des mots reconnus par l'iPhone.
// Renvoie le même format que Claude : {ticket, magasin, date, devise, total, categorie, articles, doute}.
(function (root) {
  const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const MAG = [
    [/leclerc/, 'E.Leclerc', 'Courses'], [/carrefour/, 'Carrefour', 'Courses'], [/auchan/, 'Auchan', 'Courses'], [/\blidl\b/, 'Lidl', 'Courses'], [/\baldi\b/, 'Aldi', 'Courses'],
    [/intermarche/, 'Intermarché', 'Courses'], [/(super|hyper|marche) ?u\b/, 'Magasin U', 'Courses'], [/monoprix/, 'Monoprix', 'Courses'], [/franprix/, 'Franprix', 'Courses'], [/picard/, 'Picard', 'Courses'], [/grand frais/, 'Grand Frais', 'Courses'], [/\bcasino\b/, 'Casino', 'Courses'], [/netto\b/, 'Netto', 'Courses'], [/biocoop/, 'Biocoop', 'Courses'], [/naturalia/, 'Naturalia', 'Courses'], [/\bcora\b/, 'Cora', 'Courses'], [/la vie claire/, 'La Vie Claire', 'Courses'], [/cooperative u/, 'Magasin U', 'Courses'], [/boulangerie/, 'Boulangerie', 'Courses'],
    [/totalenergies|total access/, 'TotalEnergies', 'Transport et carburant'], [/\besso\b/, 'Esso', 'Transport et carburant'], [/\bsncf\b/, 'SNCF', 'Transport et carburant'], [/parking|indigo|effia/, 'Parking', 'Transport et carburant'],
    [/pharmacie/, 'Pharmacie', 'Santé'], [/leroy merlin/, 'Leroy Merlin', 'Maison'], [/castorama/, 'Castorama', 'Maison'], [/brico/, 'Brico', 'Maison'], [/\bgifi\b/, 'GiFi', 'Maison'], [/action (france|nederland)|\baction\.com/, 'Action', 'Maison'], [/\bikea\b/, 'IKEA', 'Maison'],
    [/sephora/, 'Sephora', 'Hygiène et beauté'], [/nocibe/, 'Nocibé', 'Hygiène et beauté'], [/decathlon/, 'Decathlon', 'Loisirs'], [/\bfnac\b/, 'Fnac', 'Loisirs'], [/cultura\b/, 'Cultura', 'Loisirs'], [/boulanger\b/, 'Boulanger', 'Maison'], [/\bdarty\b/, 'Darty', 'Maison'], [/primark/, 'Primark', 'Vêtements'], [/\bcelio\b/, 'Celio', 'Vêtements'], [/\bgemo\b/, 'Gémo', 'Vêtements'], [/kiabi/, 'Kiabi', 'Vêtements'], [/\bzara\b/, 'Zara', 'Vêtements'], [/h ?& ?m\b/, 'H&M', 'Vêtements'],
    [/mcdonald/, "McDonald's", 'Restaurants et cafés'], [/burger king/, 'Burger King', 'Restaurants et cafés'], [/\bkfc\b/, 'KFC', 'Restaurants et cafés'], [/restaurant|brasserie|pizzeria/, 'Restaurant', 'Restaurants et cafés']
  ];
  const ART = [[/shamp|dentif|savon|gel douche|deodor|coton|rasoir/, 'Hygiène et beauté'], [/couche|lait inf|petit pot|bebe/, 'Enfants'], [/lessive|eponge|sac poubelle|liq.? vaiss|essuie/, 'Maison']];
  const FOOD = /\b(lait|pain|oeufs?|beurre|yaourts?|yrt|fromage|emmental|mozza\w*|poulet|plt|dinde|boeuf|bf|steak|viande|jambon|saumon|thon|riz|pates?|farine|sucre|huile|eau|jus|coca|cafe|the|chocolat|choco|biscuits?|cereales|pommes?|bananes?|tomates?|oignons?|carottes?|salade|avocats?|citrons?|oranges?|clementines?|legumes?|fruits?|creme|pdt|crf|bio)\b/;
  const MOIS = ['janv', 'fev', 'mars', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'];
  // Regroupe les mots en lignes : le nom à gauche et le prix à droite sont souvent lus séparément.
  function lignes(words) {
    const rows = [];
    for (const w of [...words].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)) {
      const c = w.y + w.h / 2, r = rows.at(-1);
      if (r && Math.abs(c - r.c) < Math.min(r.h, w.h) * .55 && !r.w.some(o => Math.min(o.x + o.w, w.x + w.w) - Math.max(o.x, w.x) > Math.min(o.w, w.w) * .3)) { r.w.push(w); r.c = (r.c * (r.w.length - 1) + c) / r.w.length }
      else rows.push({ c, h: w.h, w: [w] });
    }
    return rows.map(r => r.w.sort((a, b) => a.x - b.x).map(w => w.t).join(' '));
  }
  // "1 234,56" n'est lu comme un seul montant que si l'espace sépare bien des milliers.
  const PRIX = /(^|[^\d,.])(-\s?)?(\d{1,3}(?:[ .]\d{3})+|\d{1,5})\s?[,.]\s?(\d{2})(?![\d%]|\s?%|[,.]\d)(\s?-(?!\d))?/g;
  const prix = s => [...s.matchAll(PRIX)].map(m => ({ i: m.index + m[1].length, v: (m[2] || m[5] ? -1 : 1) * (+m[3].replace(/[ .]/g, '') * 100 + +m[4]) / 100 }));
  function date(L) {
    for (const l of L) {
      let m = l.match(/(?:^|\D)(\d{1,2})\s?[\/.\-]\s?(\d{1,2})\s?[\/.\-]\s?(20\d\d|\d\d)(?!\d)/), d, o, y;
      if (m) [, d, o, y] = m.map(Number);
      else if (m = norm(l).match(/(?:^|\D)(\d{1,2})(?:er)? (janv|fev|mars|avr|mai|juin|juil|aou|sep|oct|nov|dec)[a-z.]* (20\d\d)/)) { d = +m[1]; o = MOIS.indexOf(m[2]) + 1; y = +m[3] }
      else continue;
      if (y < 100) y += 2000;
      const t = new Date(y, o - 1, d);
      if (o >= 1 && t.getMonth() === o - 1 && t.getDate() === d && y >= 2015) return y + '-' + String(o).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
    return null;
  }
  const PASTOT = /sous.?total|s\/total|total (ht|tva|h\.t|remise|avantage|econom|fidel|article|point)|hors tax|\btva\b|dont |cagnot|fidelit|econom/;
  function lire(pages) {
    const L = pages.flatMap(lignes).map(s => s.trim()).filter(Boolean), N = L.map(norm), tout = N.join('\n');
    if (L.length < 3) return { ticket: false };
    const pick = re => { for (let i = 0; i < L.length; i++) if (re.test(N[i]) && !PASTOT.test(N[i])) { const p = prix(L[i]), q = p.length ? p : i + 1 < L.length && !/[a-z]{3}/.test(N[i + 1].replace(/eur(os?)?/, '')) ? prix(L[i + 1]) : []; if (q.length && q.at(-1).v > 0) return { i, v: q.at(-1).v } } return null };
    const fort = pick(/net a payer|a payer|total ttc|montant ttc|total du|montant du\b/), tot = pick(/\btotal(?!energies| access)\b/), cb = pick(/\bcb\b|carte bancaire|carte bleue|montant reel|\bvisa\b|mastercard|sans contact/);
    // Colonnes séparées (texte copié d'un PDF) : le plus gros montant présent au moins deux fois, à confirmer.
    const tous = L.filter((l, i) => !/rendu|especes|capital/.test(N[i])).flatMap(l => prix(l).map(p => p.v)).filter(v => v > 0), dbl = tous.filter((v, i) => tous.indexOf(v) !== i), devine = !(fort || tot || cb) && /total|payer/.test(tout) && dbl.length ? Math.max(...dbl) : null;
    const T = fort || tot || cb || (devine ? { i: L.length, v: devine } : null), total = T ? T.v : null, sur = [fort, tot, cb].filter(x => x && x.v === total).length > 1;
    // Le logo est une image, donc souvent illisible. On cherche l'enseigne en tête, puis partout hors articles
    // (site web, carte de fidélité, bas de ticket), puis dans les marques distributeur.
    const hors = N.filter((l, i) => !prix(L[i]).length).join('\n');
    const m = MAG.find(x => x[0].test(N.slice(0, 8).join('\n'))) || MAG.find(x => x[2] !== 'Restaurants et cafés' && !/^(Parking|Casino|Picard|Brico)$/.test(x[1]) && x[0].test(hors)) || (/\bcrf\b|carrefour/.test(tout) ? MAG.find(x => x[1] === 'Carrefour') : null);
    // Une ville ou une adresse n'est jamais un magasin.
    const villes = [...tout.matchAll(/\b\d{5}\s+([a-z][a-z' -]{2,})/g)].map(x => x[1].trim()), lieu = (l, i) => /\d{5}/.test(l) || /^(saint|sainte|st|ste)\b/.test(l) || /\b(les|sur|sous|en|lez) [a-z]+$/.test(l) && i > 0 || villes.some(v => l === v || l.replace(/[^a-z]/g, '') === v.replace(/[^a-z]/g, ''));
    const brut = m ? '' : (L.slice(0, 6).find((l, i) => (l.match(/\p{L}/gu) || []).length >= 4 && !prix(l).length && !/\b(rue|avenue|av|bd|boulevard|route|place|chemin|zac|centre|tel|siret|bienvenue|ticket|facture|www|merci|client|caisse|horaires?|ouvert|lundi|vous|votre)\b/.test(N[i]) && !lieu(N[i].trim(), i)) || '').slice(0, 40);
    const prec = m && m[1] === 'Carrefour' ? (tout.match(/carrefour (market|city|express|contact)\b/) || [])[1] : '';
    const nom = m ? m[1] + (prec ? ' ' + prec[0].toUpperCase() + prec.slice(1) : '') : brut;
    // Repères pour reconnaître le même magasin la prochaine fois.
    const cles = [], chif = tout.replace(/[ .]/g, ''), tel = chif.match(/tel\D{0,12}(0\d{9})/), sir = chif.match(/siret?n?\D{0,6}(\d{14}|\d{9})/), rue = N.slice(0, 10).find(l => /\b(rue|avenue|av|bd|boulevard|route|chemin)\b/.test(l) && l.length > 8);
    if (tel) cles.push('t' + tel[1]); if (sir && sir[1].length === 14) cles.push('s' + sir[1]); if (rue) cles.push('a' + rue.replace(/[^a-z0-9]/g, '').slice(0, 60)); if (brut) cles.push('n' + norm(brut));
    const cat = m ? m[2] : /gazole|sp95|sp98|e10\b|carburant/.test(tout) ? 'Transport et carburant' : L.filter((l, i) => FOOD.test(N[i]) && prix(l).length).length >= 2 ? 'Courses' : 'Autre';
    const fin = [fort, tot, cb].filter(Boolean).reduce((a, x) => Math.min(a, x.i), L.length), art = [];
    for (let i = 0; i < fin; i++) {
      const p = prix(L[i]); if (!p.length || PASTOT.test(N[i]) && !(/^\W*(remise|reduc|promo|bon )/.test(N[i])) || /\btel\b|siret|capital|^volume|^prix|^montant|^quantite|^especes|^rendu/.test(N[i])) continue;
      const q = p.at(-1), n = L[i].slice(0, p[0].i).replace(/[\s.:*€x-]+$/i, '').trim(); if ((n.match(/\p{L}/gu) || []).length < 2) continue;
      const neg = /remise|reduc|promo|bon d/.test(N[i]) && q.v > 0; const u = L[i].match(/\b(\d{1,2})\s?[x*]\s?(\d+)[,.](\d{2})/i) || (L[i + 1] || '').match(/^\W*(\d{1,2})\s?[x*]\s?(\d+)[,.](\d{2})/i), uv = u && +u[2] + u[3] / 100; art.push({ nom: n, ...(u && Math.abs(u[1] * uv - q.v) < .011 && { unite: uv }), prix: neg ? -q.v : q.v, categorie: (cat === 'Courses' && ART.find(a => a[0].test(N[i])) || [0, cat])[1] });
    }
    // Les articles sont toujours gardés pour la recherche. S'ils donnent le total exact, le montant est confirmé.
    const ok = total != null && art.length && Math.abs(art.reduce((s, a) => s + a.prix, 0) - total) < .015;
    return { ticket: true, magasin: nom, date: date(L), devSure: /€|\beur/.test(tout), devise: /\bdzd\b|dinar|\d ?da\b/.test(tout) ? 'DZD' : 'EUR', total, categorie: cat, articles: art, sur: !!m, cles, doute: devine ? 'montant à confirmer' : total == null || sur || ok ? '' : 'montant lu une seule fois sur le ticket' };
  }
  // Catégorie d'après le nom du magasin, sinon d'après les articles (au moins deux produits alimentaires).
  root.devineCat = (nom, articles) => (MAG.find(x => x[0].test(norm(nom || ''))) || [])[2] || ((articles || []).filter(a => FOOD.test(norm(a))).length >= 2 ? 'Courses' : null);
  root.lireTicket = lire;
  if (typeof module !== 'undefined') module.exports = lire;
})(typeof window !== 'undefined' ? window : globalThis);
