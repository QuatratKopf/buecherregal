// Fragt die Deutsche Nationalbibliothek (offene SRU-Schnittstelle) nach Titel, Autor und Klappentext.
// Aufruf: /.netlify/functions/isbn?isbn=978...   oder   /.netlify/functions/isbn?t=Titel&a=Autor
const ent = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
const clean = s => ent(String(s || '')).replace(/[\u0098\u009c]/g, '').replace(/\s+/g, ' ').trim();
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=86400' } });

function fields(rec, tag) {
  const out = [];
  const re = new RegExp(`<datafield[^>]*tag="${tag}"[^>]*>([\\s\\S]*?)</datafield>`, 'g');
  let m;
  while ((m = re.exec(rec))) {
    const sub = {};
    const sr = /<subfield code="(\w)">([\s\S]*?)<\/subfield>/g;
    let s;
    while ((s = sr.exec(m[1]))) (sub[s[1]] ??= []).push(clean(s[2]));
    out.push(sub);
  }
  return out;
}
const name = n => { const p = String(n || '').split(',').map(x => x.trim()); return p.length > 1 ? `${p.slice(1).join(' ')} ${p[0]}`.trim() : p[0] || ''; };

export default async (req) => {
  const u = new URL(req.url);
  const isbn = (u.searchParams.get('isbn') || '').replace(/[^0-9Xx]/g, '');
  const t = (u.searchParams.get('t') || '').replace(/["\\]/g, '').slice(0, 150).trim();
  const a = (u.searchParams.get('a') || '').replace(/["\\]/g, '').slice(0, 100).trim();
  let q;
  if (isbn.length === 10 || isbn.length === 13) q = `num=${isbn}`;
  else if (t) q = `tit="${t}"` + (a ? ` and per="${a.split(/\s+/).pop()}"` : '');
  else return json({ error: 'isbn oder t fehlt' }, 400);

  const sru = 'https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&maximumRecords=8&recordSchema=MARC21-xml&query=' + encodeURIComponent(q);
  let xml = '';
  try { const r = await fetch(sru, { signal: AbortSignal.timeout(8000) }); xml = await r.text(); } catch { return json({ error: 'dnb nicht erreichbar' }, 502); }

  const recs = xml.split('<recordData>').slice(1).map(r => r.split('</recordData>')[0]);
  const items = recs.map(rec => {
    const t245 = fields(rec, '245')[0] || {};
    const p = (fields(rec, '100')[0] || fields(rec, '700')[0] || {}).a?.[0];
    const isbns = fields(rec, '020').flatMap(f => f.a || []).map(x => x.replace(/[^0-9Xx]/g, '')).filter(x => x.length === 13);
    const blurbUrl = fields(rec, '856').find(f => (f['3'] || []).some(x => /inhaltstext/i.test(x)))?.u?.[0] || '';
    return { title: (t245.a || [''])[0].replace(/\s*[:/;]\s*$/, ''), author: name(p), isbn: isbns[0] || '', blurbUrl };
  }).filter(x => x.title);

  const pick = (isbn ? items[0] : items.find(x => x.blurbUrl) || items[0]);
  if (!pick) return json({ found: false });

  let blurb = '';
  if (/^https:\/\/(services|deposit)\.dnb\.de\//.test(pick.blurbUrl)) {
    try {
      const r = await fetch(pick.blurbUrl, { signal: AbortSignal.timeout(6000) });
      const txt = await r.text();
      blurb = ent(txt.replace(/<[^>]*>/g, ' ')).split('\n').map(l => l.trim()).filter(l => l && !/^-{3,}$/.test(l)).join('\n').slice(0, 3000);
    } catch {}
  }
  return json({ found: true, title: pick.title, author: pick.author, isbn: pick.isbn || (isbn.length === 13 ? isbn : ''), blurb });
};
