/* Nexus 2.0 — department modules: Purchase, Merchant, Store, Development, Production, Accounts, Tickets, Checklist. */
'use strict';

/* ---------- shared helpers ---------- */
// item by code (or exact name): an index, rebuilt only when the data has changed — this lookup runs thousands of times per screen
let MAT_IX = null, MAT_IX_ARR = null, MAT_IX_VER = -1;
// consumables (Settings: consumable_groups, default Compound): bought for stock, never reserved for a job card,
// never in material tracking / Net Requirement / PO Raise of a job card; issued from stock as needed
function matConsumable(code) { const m = matBy(code); if (!m) return false; const gs = (typeof settings === 'function' && settings().consumable_groups) || ['Compound']; return gs.some(g => norm(g) === norm(m.group || '')); }
function matBy(code) {
  const all = Store.all('materials');
  if (!MAT_IX || MAT_IX_ARR !== all || MAT_IX_VER !== DB_VER) {
    MAT_IX = new Map(); MAT_IX_ARR = all; MAT_IX_VER = DB_VER;
    for (let i = all.length - 1; i >= 0; i--) { const x = all[i]; if (x && x.name) MAT_IX.set('n:' + norm(x.name), x); }
    for (let i = all.length - 1; i >= 0; i--) { const x = all[i]; if (x && x.code) MAT_IX.set('c:' + norm(x.code), x); }
  }
  const k = norm(code); return MAT_IX.get('c:' + k) || MAT_IX.get('n:' + k);
}
const UOMS = ['NOS', 'PAIR', 'PCS', 'PACK', 'BOX', 'ROLL', 'CONE', 'SET', 'DOZ', 'KGS', 'GM', 'MTR', 'CM', 'MM', 'INCH', 'FT', 'YARD', 'DM', 'LTR', 'ML', 'CAN', 'SQFT', 'SQM', 'SHEET'];
const ITEM_CATS = ['Compound', 'Consumable Item', 'Fabric', 'Grinderies', 'Leather', 'Packaging', 'Silicon', 'Sole', 'Synthetic', 'Upper'];
const CAT_PREFIX = { 'compound': 'COM', 'consumable item': 'CON', 'fabric': 'FAB', 'grinderies': 'GRI', 'leather': 'LEA', 'packaging': 'PAC', 'silicon': 'SIL', 'sole': 'SOL', 'synthetic': 'SYN' };
function itemCodeAuto(cat) {
  const p = CAT_PREFIX[norm(cat)] || (cat ? norm(cat).slice(0, 3).toUpperCase() : 'ITM');
  const max = Store.all('materials').reduce((m, x) => x.code && x.code.startsWith(p) ? Math.max(m, parseInt(x.code.slice(p.length), 10) || 0) : m, 0);
  return p + String(max + 1).padStart(4, '0');
}
function jcNo() {
  let max = 0;
  const scan = no => { if (no && String(no).startsWith('ZF-')) max = Math.max(max, parseInt(String(no).slice(3), 10) || 0); };
  Store.all('job_cards').forEach(j => scan(j.no));
  Store.all('orders').forEach(o => (o.lines || []).forEach(l => scan(l.jc_no)));
  return 'ZF-' + String(max + 1).padStart(4, '0');
}
// every photo kept in Nexus is at most 200 KB: a JPEG, made smaller in quality first and then in size until it fits
const IMG_MAX_BYTES = 200 * 1024;
const dataUrlBytes = u => Math.floor((String(u).length - String(u).indexOf(',') - 1) * 3 / 4);
function imgShrink(img, maxDim, maxBytes, minDim) {
  maxBytes = maxBytes || IMG_MAX_BYTES; let dim = Math.min(maxDim || 800, Math.max(img.width, img.height)); minDim = minDim || 320;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  for (let round = 0; round < 12; round++) {
    const k = dim / Math.max(img.width, img.height); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);   // white behind see-through PNGs
    for (const q of [0.8, 0.7, 0.6, 0.5]) { const u = c.toDataURL('image/jpeg', q); if (dataUrlBytes(u) <= maxBytes) return u; }
    if (dim <= minDim) return c.toDataURL('image/jpeg', 0.45);
    dim = Math.max(minDim, Math.round(dim * 0.8));
  }
  return c.toDataURL('image/jpeg', 0.45);
}
// a picture file (or a data URL) → a JPEG data URL of at most 200 KB
function readImg(file, cb, maxDim) {
  if (!file) return cb('');
  const img = new Image();
  img.onload = () => { try { cb(imgShrink(img, maxDim || 800)); } catch (e) { cb(''); } };
  img.onerror = () => { flash('This picture could not be read — use a JPG or PNG.', 'err'); cb(''); };
  if (typeof file === 'string') { img.src = file; return; }
  const fr = new FileReader(); fr.onload = () => { img.src = fr.result; }; fr.readAsDataURL(file);
}
function imgField(id, label, req) { return '<label>' + label + (req ? ' *' : '') + '<input type="file" id="' + id + '" accept="image/*"></label>'; }
function photoThumb(src) { return src ? '<a data-act="img-view" data-src="' + esc(src) + '"><img src="' + esc(src) + '" style="height:26px;border-radius:3px;vertical-align:middle"></a>' : ''; }
// In-page viewer for photos and PDFs: a dark overlay over the screen you are on, closed by the ×, Esc or a
// click outside. Takes one source or a list; a PDF (data URI or a signed link) shows in a frame.
function nxView(srcs) {
  const list = (Array.isArray(srcs) ? srcs : [srcs]).filter(Boolean); if (!list.length) return;
  const old = $('#nxLb'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'nxLb'; d.className = 'nxlb'; d.tabIndex = -1;
  const isPdf = s => /^data:application\/pdf|\.pdf(\?|$)/i.test(s);
  d.innerHTML = '<button class="nxlb-x" data-lb="x" aria-label="Close">×</button><div class="nxlb-body">' +
    list.map(s => isPdf(s) ? '<iframe class="nxlb-pdf" src="' + esc(s) + '"></iframe>' : '<img class="nxlb-img" src="' + esc(s) + '">').join('') + '</div>';
  d.addEventListener('click', ev => { if (ev.target === d || ev.target.dataset.lb === 'x') d.remove(); });
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape') d.remove(); });
  document.body.appendChild(d); d.focus();
}
ACTIONS['img-view'] = el => nxView(el.dataset.src);
/* Documents (GRN, PO, reports) open in a popup over the screen you are on, never in a new tab. nxDocWin() stands in
   for nxDocWin(): the page writes its HTML into it as before; it shows in a frame with Print and ×. The
   document's own "print on load" script is dropped — printing is the Print button. */
function nxDocWin() {
  let buf = '', fr = null, d = null, t = null, title = 'Document';
  const clean = h => h.replace(/<script>[^<]*window\.print\(\)[^<]*<\/script>/g, '');
  const show = () => {
    const m = buf.match(/<title>([^<]*)<\/title>/i); if (m) title = m[1];
    if (!d) {
      const old = $('#nxDoc'); if (old) old.remove();
      d = document.createElement('div'); d.id = 'nxDoc'; d.className = 'nxdoc'; d.tabIndex = -1;
      d.innerHTML = '<div class="nxdoc-in"><div class="nxdoc-h"><b class="nxdoc-t"></b><span class="grow"></span><button class="btn primary sm" data-nxd="p">Print</button><button class="btn sm" data-nxd="x" aria-label="Close">×</button></div><iframe class="nxdoc-f"></iframe></div>';
      d.addEventListener('click', ev => { if (ev.target === d || ev.target.dataset.nxd === 'x') d.remove(); if (ev.target.dataset.nxd === 'p') w.print(); });
      d.addEventListener('keydown', ev => { if (ev.key === 'Escape') d.remove(); });
      document.body.appendChild(d); fr = $('.nxdoc-f', d);
      fr.addEventListener('load', () => { try { fr.contentDocument.addEventListener('keydown', ev => { if (ev.key === 'Escape') d.remove(); }); } catch (e) { } });
      d.focus();
    }
    $('.nxdoc-t', d).textContent = title; fr.srcdoc = clean(buf);
  };
  const w = {
    document: { write(h) { buf += h; clearTimeout(t); t = setTimeout(show, 0); }, close() { clearTimeout(t); show(); } },
    print() { if (!fr) { setTimeout(() => w.print(), 80); return; } try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { } },
    focus() { }, close() { if (d) d.remove(); }
  };
  return w;
}
/* Item photos are not part of the bulk load (13 MB that every user pulled on every open). A material
   arrives with has_photo; the picture is fetched for that one item when its icon is tapped, kept in
   memory for the session, and never written back by the browser unless the user changes it. */
const MAT_PH_BUSY = new Set();
async function matPhotoLoad(ids) {
  ids = Array.from(new Set(ids.filter(Boolean))).filter(id => { const m = Store.get('materials', id); return m && !m.photo && m.has_photo && !MAT_PH_BUSY.has(id); });
  if (!ids.length || !SB) return;
  ids.forEach(id => MAT_PH_BUSY.add(id));
  try {
    for (let i = 0; i < ids.length; i += 50) {
      const { data, error } = await SB.from(TBL).select('id,photo:data->>photo').eq('collection', 'materials').in('id', ids.slice(i, i + 50));
      if (error) throw error;
      (data || []).forEach(r => { const m = Store.get('materials', r.id); if (m && r.photo) { m.photo = r.photo; SNAP.set('materials|' + m.id, JSON.stringify(m)); } });
    }
  } catch (e) { flash('Could not load the photo: ' + esc(e.message || e), 'err'); }
  ids.forEach(id => MAT_PH_BUSY.delete(id));
}
const matHasPhoto = m => !!(m && (m.photo || m.has_photo));
// thumbnail if the photo is here, a camera icon that fetches it if not, nothing if the item has no photo
const MT_THUMB = new Map();
let MT_IO = null;
function mtMake(img) {
  const code = img.dataset.mtc; if (MT_THUMB.has(code)) { img.src = MT_THUMB.get(code); return; }
  const m = matBy(code); if (!m || !m.photo) return;
  const big = new Image(); big.onload = () => { try { const c = document.createElement('canvas'); const k = 52 / Math.max(big.width, big.height); c.width = Math.max(1, Math.round(big.width * Math.min(1, k))); c.height = Math.max(1, Math.round(big.height * Math.min(1, k))); c.getContext('2d').drawImage(big, 0, 0, c.width, c.height); const u = c.toDataURL('image/jpeg', 0.75); MT_THUMB.set(code, u); document.querySelectorAll('img.mthumb[data-mtc="' + CSS.escape(code) + '"]').forEach(x => { x.src = u; }); } catch (e) { img.src = m.photo; } };
  big.src = m.photo;
}
function mtFill(root) {
  const imgs = (root || document).querySelectorAll('img.mthumb:not([src])'); if (!imgs.length) return;
  if (!('IntersectionObserver' in window)) { imgs.forEach(mtMake); return; }
  if (!MT_IO) MT_IO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { MT_IO.unobserve(e.target); mtMake(e.target); } }), { rootMargin: '200px' });
  imgs.forEach(i => MT_IO.observe(i));
}
// popups and parts drawn outside a screen redraw get their small pictures too
new MutationObserver(ms => { if (ms.some(x => Array.from(x.addedNodes).some(n => n.nodeType === 1 && (n.matches && n.matches('img.mthumb') || n.querySelector && n.querySelector('img.mthumb:not([src])'))))) { clearTimeout(mtFill.t); mtFill.t = setTimeout(() => mtFill(document), 30); } }).observe(document.documentElement, { childList: true, subtree: true });
ACTIONS['mat-pv'] = el => { const m = matBy(el.dataset.c); if (m && m.photo) nxView(m.photo); };
function matThumb(m) {
  if (!m) return '';
  // a small picture made from the photo when it comes into view (the full photo is not put into the page); click opens it full size
  if (m.photo) return '<a data-act="mat-pv" data-c="' + esc(m.code) + '"><img class="mthumb" data-mtc="' + esc(m.code) + '" alt=""' + (MT_THUMB.has(m.code) ? ' src="' + MT_THUMB.get(m.code) + '"' : '') + ' style="height:26px;width:26px;border-radius:3px;vertical-align:middle;object-fit:cover;background:#eef2f7"></a>';
  if (!m.has_photo) return '';
  return '<a class="phico" data-act="mat-photo" data-id="' + esc(m.id) + '" title="Show photo"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></a>';
}
// 📷 of a sample / BOM / job card / gate entry / checklist proof: the photo is fetched on the tap (PH_FIELD in core.js)
ACTIONS['ph-view'] = async el => {
  if (el.classList) el.classList.add('busy'); const v = await phGet(el.dataset.col, el.dataset.id); if (el.classList) el.classList.remove('busy');
  if (!v || (Array.isArray(v) && !v.length)) { flash('No photo.', 'err'); return; }
  if (typeof v === 'string' && /^data:application\/pdf/.test(v) && typeof nxView === 'function') nxView(v); else nxView(v);
};
ACTIONS['mat-photo'] = async el => {
  const m = Store.get('materials', el.dataset.id); if (!m) return;
  if (el.classList) el.classList.add('busy'); await matPhotoLoad([m.id]); if (el.classList) el.classList.remove('busy');
  if (m.photo) { nxView(m.photo); cloudRefreshView(); }
};
function dlMat(id) { return '<datalist id="' + id + '">' + Store.all('materials').map(m => '<option value="' + esc(m.code) + '">' + esc(m.name + ' · ' + m.uom) + '</option>').join('') + '</datalist>'; }
function vendorNames() { return Store.all('vendors').map(v => v.name).sort(); }
function vendorBy(name) { return Store.all('vendors').find(v => norm(v.name) === norm(name)); }
function lowStockList() { const { stk } = stockMaps(); return Store.all('materials').filter(m => num(m.min_level) > 0 && (stk[norm(m.code)] || 0) < num(m.min_level)); }
// PO vendor list: only vendors who supply an item that still has a net requirement (job card / BOM supplier, else Sourcing)
function poVendorNeeds() {
  const need = {};
  netReqRows().filter(r => r.net > 0.0001).forEach(r => Array.from(r.suppliers).forEach(v => { const k = norm(v); (need[k] = need[k] || { name: (vendorBy(v) || {}).name || v, items: 0 }).items++; }));
  return Object.values(need).sort((a, b) => a.name.localeCompare(b.name));
}
// supplier dropdown: only vendors from the Vendors master; an old name that is not in the master shows as "not in Vendors" and blocks saving
function vendorSel(attr, cur) {
  const v = cur ? vendorBy(cur) : null;
  return '<select ' + attr + '><option value=""></option>' + (cur && !v ? '<option value="' + esc(cur) + '" selected data-notven>' + esc(cur) + ' — not in Vendors</option>' : '') +
    vendorNames().map(n => '<option' + (v && v.name === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>';
}
// Only a name from the Vendors master is a vendor. Anything else comes back blank and is reported,
// so a pasted sheet can never invent a supplier.
function supplierOf(text, bad) { const t = String(text || '').trim(); const v = vendorBy(t); if (v) return v.name; if (t && bad) bad.push(t); return ''; }
function badSuppliers(lines) { return Array.from(new Set(lines.filter(l => l.supplier && !vendorBy(l.supplier)).map(l => l.supplier))); }
function dlVendor() { return '<datalist id="dlVen">' + vendorNames().map(v => '<option value="' + esc(v) + '">').join('') + '</datalist>'; }
// stk = good stock; rej = GRN rejection (goes back to the vendor);
// rejLine = line rejection that is unused and can go back to the vendor; rejScrap = line rejection that cannot
function stockMaps() {
  const stk = {}, rej = {}, rejLine = {}, rejScrap = {}, rtvx = {};
  const add = (m, k, q) => { const key = norm(k); m[key] = (m[key] || 0) + q; };
  Store.all('opening_stock').forEach(o => { if (o.status === 'Approved') add(stk, o.material, num(o.qty)); });   // approved opening stock
  Store.all('stock_adj').forEach(a => { if (a.status === 'Approved') add(stk, a.material, num(a.qty)); });        // approved stock adjustments (+ / −)
  Store.all('grns').filter(g => !g.hold).forEach(g => (g.lines || []).forEach(l => { add(stk, l.material, num(l.accepted) + (l.excess_status === 'Approved' ? num(l.excess) : 0)); add(rej, l.material, num(l.rejected) + num(l.over_inv)); if (l.excess_status === 'Rejected') add(rtvx, l.material, num(l.excess)); }));
  // only APPROVED issues deduct stock (a pending request does not); returns add back
  Store.all('issues').forEach(i => {
    if (i.status !== 'Approved') return;
    if (i.type === 'line_reject') { add(i.returnable ? rejLine : rejScrap, i.material, num(i.qty)); return; }
    if (i.type === 'scrap') { add(rejScrap, i.material, -num(i.qty)); return; }
    add(stk, i.material, i.type === 'return' ? num(i.qty) : -num(i.qty));
  });
  Store.all('rtvs').forEach(r => add(r.source === 'line' ? rejLine : r.source === 'excess' ? rtvx : rej, r.material, -num(r.qty)));
  return { stk, rej, rejLine, rejScrap, rtvx };
}
function stockOf(code) { return stockMaps().stk[norm(code)] || 0; }
// Reserved stock per JC: reserved qty is part of physical stock.
function reservedOf(code, jc) { return Store.all('rsjw').filter(r => norm(r.material) === norm(code) && (!jc || norm(r.jc_no) === norm(jc))).reduce((s2, r) => s2 + num(r.qty), 0); }
function openStockOf(code) { return Math.max(0, stockOf(code) - reservedOf(code)); }
// Transit = ordered on approved POs but not yet received
function transitOf(code) { return openPOs().reduce((s2, p) => s2 + p.lines.reduce((a, l, k) => a + (norm(l.material) === norm(code) ? poLinePending(p, l, k) : 0), 0), 0); }
function jcBy(no) { return Store.all('job_cards').find(j => norm(j.no) === norm(no)); }
// net issued to a JC: returns and line rejections come off, so a replacement for rejected material
// re-opens within the JC balance instead of counting as excess
function issuedToJc(jc, code) { return Store.all('issues').filter(i => i.status === 'Approved' && i.type !== 'scrap' && norm(i.to_jc) === norm(jc) && norm(i.material) === norm(code)).reduce((s2, i) => s2 + (i.type === 'return' || i.type === 'line_reject' ? -num(i.qty) : num(i.qty)), 0); }
// Net requirement per item across all open JCs:
//   JC balance (required − net issued) − good stock − open PO pending (approved + awaiting approval) + min level (if set)
function netReqRows(vendor, excludePo) {
  const by = {};
  const row = code => { const k = norm(code); return by[k] || (by[k] = { material: (matBy(code) || {}).code || code, jcs: [], demand: 0, suppliers: new Set() }); };
  const frozen = jcStopped(true);   // job cards cancelled or on hold (by the order or on their own)
  const MT = typeof mtAll === 'function' ? mtAll(excludePo) : null;
  const toOrder = {};   // per item: what the job cards still have to order, after stock and open POs are shared out
  Store.all('job_cards').filter(j => j.status !== 'Closed' && !frozen.has(norm(j.no))).forEach(j => {
    // the same item may sit on two sections of one job card: its requirement is the sum, issued is counted once
    const byMat = {}; (j.lines || []).filter(l => !matConsumable(l.material)).forEach(l => { const k = norm(l.material); const g = byMat[k] || (byMat[k] = { material: l.material, required: 0, supplier: '' }); g.required += num(l.required); if (l.supplier && !g.supplier) g.supplier = l.supplier; });
    Object.values(byMat).forEach(l => {
      const bal = Math.max(0, l.required - issuedToJc(j.no, l.material));
      if (bal <= 0.0001) return;
      const mr = MT ? MT.rows.find(x => x.jc === j.no && norm(x.material) === norm(l.material)) : null;
      const r = row(l.material); r.demand += bal; r.jcs.push({ jc: j.no, bal, toOrder: mr ? mr.toOrder : 0, supplier: l.supplier || '', brand: j.brand || '', article: j.article || '', colour: j.colour || '' }); if (l.supplier) r.suppliers.add(l.supplier);
      if (mr) toOrder[norm(l.material)] = (toOrder[norm(l.material)] || 0) + mr.toOrder;
    });
  });
  // manual requirements (Purchase › Requirements): demand until received; the vendor Purchase picked is the supplier
  if (typeof activeReqs === 'function') activeReqs().forEach(q => {
    const r = row(q.material); r.demand += num(q.qty); r.jcs.push({ jc: q.no, bal: num(q.qty), supplier: q.vendor || '', brand: q.brand || '', article: '', colour: '', req: true }); if (q.vendor) r.suppliers.add(q.vendor);
  });
  Store.all('materials').filter(m => num(m.min_level) > 0).forEach(m => row(m.code));
  const src = Store.all('sourcing');
  const openPo = code => Store.all('purchase_orders').filter(p => !p.cancelled && p.approval !== 'Rejected' && p.id !== excludePo)
    .reduce((s2, p) => s2 + (p.lines || []).reduce((a, l, k) => a + (norm(l.material) === norm(code) ? poLinePending(p, l, k) : 0), 0), 0);
  return Object.values(by).map(r => {
    const m = matBy(r.material) || {};
    src.filter(x => norm(x.material) === norm(r.material)).forEach(x => { if (!r.suppliers.size) r.suppliers.add(x.vendor); });
    r.name = m.name || r.material; r.uom = m.uom || ''; r.min = num(m.min_level);
    r.stock = Math.max(0, stockOf(r.material)); r.openPo = openPo(r.material);
    if (MT && toOrder[norm(r.material)] != null) {
      // job cards: what the tracking engine says is still to order; requirements and min level: against what is left over
      const k = norm(r.material); const extra = r.jcs.filter(x => x.req).reduce((a2, x) => a2 + x.bal, 0);
      const leftover = Math.max(0, (MT.free[k] || 0) + (MT.poLeft[k] || 0));
      r.net = qWhole(Math.max(0, toOrder[k] + Math.max(0, extra + r.min - leftover)));
    } else r.net = qWhole(Math.max(0, r.demand + r.min - r.stock - r.openPo));
    const sc = vendor ? src.find(x => norm(x.material) === norm(r.material) && norm(x.vendor) === norm(vendor)) : null;
    r.rate = num(m.price) || ''; r.moq = sc ? num(sc.moq) : 0;   // price only from the item (set via price approval)
    r.jcs.sort((a, b) => String(a.jc).localeCompare(String(b.jc)));
    return r;
  }).filter(r => (r.demand > 0 || r.net > 0) && (!vendor || Array.from(r.suppliers).some(v => norm(v) === norm(vendor))))
    .sort((a, b) => (b.net > 0) - (a.net > 0) || a.material.localeCompare(b.material));
}
const r3 = v => Math.round(num(v) * 1000) / 1000;
// whole units for counted UOMs, 3 decimals for measured ones (always rounded UP so the need is covered)
const UOM_WHOLE = ['PCS', 'PC', 'PIECE', 'PIECES', 'PAIR', 'PAIRS', 'PRS', 'NOS', 'NO', 'SET', 'SETS', 'BOX', 'BOXES', 'ROLL', 'ROLLS', 'SHEET', 'SHEETS', 'PKT', 'PACKET', 'BAG', 'BAGS', 'CTN', 'CARTON', 'DOZEN', 'DOZ', 'CONE', 'CONES'];
// every quantity in the system is a whole number, rounded UP: requirement, PO, GRN. No decimals in any UOM.
const qWhole = v => Math.max(0, Math.ceil(num(v) - 1e-9));
function roundUom(uom, q) { return qWhole(q); }
// received on a PO line = what its GRNs record (accepted + rejected). The copy on the line is only a cache,
// so a stale save of the PO can never lose a receipt.
function grnLinesOf(p, l, k) { return Store.all('grns').filter(g => !g.hold).filter(g => g.po_id === p.id || (!g.po_id && norm(g.po_no) === norm(p.no))).flatMap(g => (g.lines || []).filter(x => x.po_line != null && k != null ? x.po_line === k : norm(x.material) === norm(l.material))); }
// received = accepted only. Rejected material goes back to the vendor, so the PO stays open for its replacement
function grnRecvOf(p, l, k) { return r3(grnLinesOf(p, l, k).reduce((a, x) => a + num(x.accepted), 0)); }
function grnAcceptedOf(p, l, k) { return r3(grnLinesOf(p, l, k).reduce((a, x) => a + num(x.accepted), 0)); }
// a line with GRNs is read from its GRNs; the stored figure only counts where no GRN exists (opening data)
function recvOf(p, l, k) { return grnLinesOf(p, l, k).length ? grnRecvOf(p, l, k) : r3(l.received); }
// pending on a line: nothing once it is short-closed; tiny decimal leftovers count as 0
/* One item ordered against several job cards is several PO lines in the data (one per job card) but ONE row wherever a
   person reads it: the PO document, invoice approval, GRN. poItemGroups merges the lines of one item; the lines inside a
   group are ordered by who gets the material first — the earliest Line Plan date, then the job card made first. */
function poLineOrder(p) {
  const key = l => {
    const j = l.jc_no ? jcBy(l.jc_no) : null; if (!j) return '9999-99-99|9999';
    let d = '';
    if (typeof mtNeedDate === 'function') (j.lines || []).forEach(x => {
      if (norm((matBy(x.material) || {}).code || x.material) !== norm(l.material)) return;
      const nd = mtNeedDate(j, mtProcKey(x)); if (nd && (!d || nd < d)) d = nd;
    });
    if (!d && typeof mtPlanDate === 'function') d = mtPlanDate(j);
    return (d || '9999-99-99') + '|' + (j.at || '9999');
  };
  return (p.lines || []).map((l, k) => ({ k, l, o: key(l) })).sort((a, b) => a.o < b.o ? -1 : a.o > b.o ? 1 : a.k - b.k).map(x => x.k);
}
function poItemGroups(p, byRate) {
  const order = poLineOrder(p); const groups = []; const by = {};
  (p.lines || []).forEach((l, k) => {
    const key = norm(l.material) + (byRate ? '|' + num(l.rate) + '|' + num(l.gst) + '|' + norm(l.uom || '') : '');
    let g = by[key]; if (!g) { g = by[key] = { key, material: l.material, first: k, idxs: [], qty: 0, pen: 0, received: 0 }; groups.push(g); }
    g.idxs.push(k); g.qty = r3(g.qty + num(l.qty)); g.pen = r3(g.pen + poLinePending(p, l, k)); g.received = r3(g.received + recvOf(p, l, k));
  });
  groups.forEach(g => { g.idxs.sort((a, b) => order.indexOf(a) - order.indexOf(b)); g.lines = g.idxs.map(k => p.lines[k]); g.jcs = Array.from(new Set(g.lines.map(l => l.jc_no).filter(Boolean))); });
  return groups;
}
function poLinePending(p, l, k) { if (!l || l.closed) return 0; const v = r3(num(l.qty) - recvOf(p, l, k)); return v > 1e-6 ? v : 0; }
function poPending(po) { return (po.lines || []).reduce((s, l, k) => s + poLinePending(po, l, k), 0); }
function poStatus(po) {
  if (po.cancelled) return 'Cancelled';
  if (po.approval === 'Rejected') return 'Rejected';
  if (po.approval === 'Amend') return 'Amend';
  if (po.approval !== 'Approved') return 'Pending Approval';
  const p = poPending(po); const got = (po.lines || []).some((l, k) => recvOf(po, l, k) > 0);
  return p <= 0 ? ((po.lines || []).some(l => l.closed) ? 'Short Closed' : 'Received') : got ? 'Partial' : 'Open';
}
function poStCls(st) { return st === 'Received' || st === 'Short Closed' ? 'Done' : st === 'Partial' ? 'Pending' : st === 'Cancelled' || st === 'Rejected' ? 'Cancelled' : st === 'Pending Approval' || st === 'Amend' ? 'Late' : 'Waiting'; }
// GRN, followup and inwarding run only against APPROVED POs.
function openPOs() { return Store.all('purchase_orders').filter(p => !p.cancelled && p.approval === 'Approved' && poPending(p) > 0); }
function autoTask(title, doer, dueDays, extra, from) {
  if (extra && extra.kind && typeof taskDue === 'function') dueDays = taskDue(extra.kind, dueDays);   // TAT from Task Setup
  const due = new Date(Date.now() + (dueDays || 0) * 86400000); if (due.getDay() === 0) due.setDate(due.getDate() + 1); // Sunday -> Monday
  Store.put('checklist', Object.assign({ id: uid(), title, doer, freq: 'Once', due: ymdOf(due), done: {}, active: true, by: 'auto', auto: true, auto_from: from || '' }, extra || {}));
}
// Standard letterhead document printer used by every report
function printDoc(o) {
  const w = nxDocWin();
  w.document.write('<html><head><title>' + esc(o.ref || o.title) + '</title><style>' +
    'body{font:12.5px/1.5 "Segoe UI",system-ui,sans-serif;color:#111;margin:34px}' +
    '.hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2.5px solid #16202b;padding-bottom:10px;margin-bottom:14px}' +
    '.hd h1{margin:0;font-size:19px}.hd small{color:#555}.hd .doc{text-align:right}.hd .doc b{font-size:15px;text-transform:uppercase;letter-spacing:.06em}' +
    '.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:2px 26px;margin:10px 0 14px}' +
    '.meta div{padding:2.5px 0;border-bottom:1px dotted #ccc}.meta span{color:#666;font-size:11px;text-transform:uppercase;letter-spacing:.04em;display:inline-block;min-width:92px}' +
    'table{border-collapse:collapse;width:100%;margin:10px 0}th,td{border:1px solid #8a8f96;padding:5px 9px;text-align:left}' +
    'th{background:#eef1f5;font-size:11px;text-transform:uppercase;letter-spacing:.04em}td.n,th.n{text-align:right}' +
    'tfoot td{font-weight:700;background:#f6f8fa}.note{color:#555;font-size:11.5px;margin-top:8px}' +
    '.sig{display:flex;justify-content:space-between;margin-top:52px}.sig div{border-top:1px solid #333;padding:4px 26px 0;font-size:11.5px;color:#333}' +
    '@media print{body{margin:12mm}}</style></head><body>' +
    '<div class="hd"><div><h1>' + esc(settings().company || 'Nexus 2.0') + '</h1><small>' + esc(settings().address || '') + (settings().gstin ? ' · GSTIN ' + esc(settings().gstin) : '') + '</small></div>' +
    '<div class="doc"><b>' + esc(o.title) + '</b><br><small>' + esc(o.ref || '') + (o.date ? ' · ' + fmtD(o.date) : '') + '</small></div></div>' +
    (o.meta && o.meta.length ? '<div class="meta">' + o.meta.filter(x => x[1] !== undefined && x[1] !== '').map(x => '<div><span>' + esc(x[0]) + '</span> <b>' + esc(x[1]) + '</b></div>').join('') + '</div>' : '') +
    o.body +
    (o.note ? '<p class="note">' + esc(o.note) + '</p>' : '') +
    '<div class="sig"><div>Prepared By' + (o.by ? ': ' + esc(o.by) : '') + '</div><div>Checked By</div><div>Authorised Signatory</div></div>' +
    '<script>window.print()</' + 'script></body></html>');
  w.document.close();
}
function pTable(heads, rows, foot) {
  return '<table><thead><tr>' + heads.map(h => '<th' + (h[1] === 'n' ? ' class="n"' : '') + '>' + esc(h[0] || h) + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(r => '<tr>' + r.map((c, i) => '<td' + ((heads[i] && heads[i][1]) === 'n' ? ' class="n"' : '') + '>' + c + '</td>').join('') + '</tr>').join('') + '</tbody>' +
    (foot ? '<tfoot><tr>' + foot.map((c, i) => '<td' + ((heads[i] && heads[i][1]) === 'n' ? ' class="n"' : '') + '>' + c + '</td>').join('') + '</tr></tfoot>' : '') + '</table>';
}
// Job Card document: one fixed layout shared by the screen view and the print/PDF.
// Teal banner, 12-field details table, product photo, size table with 2% extra, full-width BOM.
function jcDocHtml(j) {
  const o = Store.all('orders').find(x => norm(x.no) === norm(j.order_no)) || {};
  const ol = (o.lines || []).find(l => norm(l.article) === norm(j.article) && (!j.colour || norm(l.colour || '') === norm(j.colour))) || (o.lines || [])[0] || {};
  const sizes = j.sizes || [];
  const run = ol.size_run || ol.size || (sizes.length ? sizes[0].size + '-' + sizes[sizes.length - 1].size : '');
  const mean = sizes.length ? sizes[Math.floor((sizes.length - 1) / 2)].size : '';
  const actT = sizes.reduce((a, x) => a + num(x.act), 0), extT = sizes.reduce((a, x) => a + num(x.extra), 0);
  const leftRows = [['JOB CARD', j.no], ['Date', fmtD(j.at)], ['Brand', j.brand], ['Style Name', j.style || ol.style || ''], ['Colour', j.colour || ol.colour || ''], ['Gender', j.gender || ol.gender || ''],
    ['Category', j.category || o.category || ''], ['Last/Tooling', o.tooling_no || ''], ['Mean Size', mean], ['Article', j.article], ['Size Run', run], ['Style Code/No.', j.style_code || 'NA']];
  let szRows = '';
  const nRows = Math.max(10, sizes.length);   // pad so the size box matches the photo/details height
  for (let i = 0; i < nRows; i++) {
    const s = sizes[i]; let c0 = '', c1 = '', hl = '';
    if (i === 0) { c0 = esc(j.order_no || ''); c1 = esc(fmtD(o.order_date || o.created_at)); }
    else if (i === 3) c0 = esc(j.line_status && j.line_status !== 'NA' ? j.line_status : (o.channel || '').toUpperCase());
    else if (i === 5) { c0 = esc(j.remarks || (ol.pack ? ol.pack.toUpperCase() + ' PACKING' : '')); hl = ' class="hl"'; }
    szRows += '<tr><td' + hl + '>' + c0 + '</td><td' + hl + '>' + c1 + '</td><td>' + (s ? esc(s.size) : '') + '</td><td>' + (s ? qtyFmt(s.act) : '') + '</td><td>' + (s ? qtyFmt(s.extra) : '') + '</td></tr>';
  }
  return '<div class="jcdoc"><div class="jcban">JOB CARD</div>' +
    '<div class="jcmid"><div class="jcl"><table class="jckv">' + leftRows.map((r, i) => '<tr><td class="k">' + esc(r[0]) + '</td><td class="v' + (i === 0 ? ' b' : '') + '">' + esc(String(r[1] || '')) + '</td></tr>').join('') + '</table></div>' +
    '<div class="jcph">' + (j.photo ? '<img src="' + j.photo + '">' : phHas('job_cards', j) ? phIcon('job_cards', j.id, 'Show photo') : 'PRODUCT PHOTO') + '</div>' +
    '<div class="jcr"><table class="jcszt"><tr class="hd"><th>Order No</th><th>Order Date</th><th>SIZE</th><th>Act.Ord</th><th>With 2% Extra</th></tr>' + szRows +
    '<tr class="tt"><td></td><td>Total</td><td></td><td>' + qtyFmt(actT) + '</td><td>' + qtyFmt(extT) + '</td></tr></table></div></div>' +
    '<table class="jcbom"><tr class="hd"><th>Sr No</th><th>Process</th><th>Section</th><th>Item Category</th><th>Item Name</th><th>Item Code</th><th>Uom</th><th>Norms</th><th>Required Qty</th><th>Supplier</th></tr>' +
    (j.lines || []).map((l, i) => '<tr><td class="c">' + (i + 1) + '</td><td>' + esc(l.process || '') + '</td><td>' + esc(l.section || '') + '</td><td>' + esc(l.category || '') + '</td><td>' + esc((matBy(l.material) || {}).name || l.material) + '</td><td class="c">' + esc(l.material) + '</td><td class="c">' + esc(l.uom || '') + '</td><td class="c">' + l.norms + '</td><td class="c">' + qtyFmt(l.required) + '</td><td>' + esc(l.supplier || '') + '</td></tr>').join('') +
    '</table></div>';
}
const JC_DOC_CSS =
  '.jcdoc table{border-collapse:collapse}' +
  '.jcban{background:#0d7377;color:#fff;text-align:center;font-weight:bold;font-size:15px;padding:6px;border-radius:4px}' +
  '.jcmid{display:flex;gap:10px;margin:10px 0;align-items:stretch}' +
  '.jcl,.jcr{flex:none;display:flex}' +
  '.jckv{width:100%}.jckv td{border:1px solid #b9d4d4;font-size:11px;padding:3px 8px}.jckv .k{font-weight:bold;width:95px;background:#e3f2f2;color:#0a5c5f}.jckv .b{font-weight:bold}' +
  '.jcph{border:1px solid #b9d4d4;border-radius:4px;flex:1;min-height:220px;display:flex;align-items:center;justify-content:center;color:#999;font-size:12px;letter-spacing:.2em;overflow:hidden}' +
  '.jcph img{max-width:100%;max-height:250px;object-fit:contain}' +
  '.jcszt{height:100%}.jcszt th,.jcszt td{border:1px solid #b9d4d4;font-size:11px;padding:3px 7px;text-align:center}.jcszt .hd th{background:#0d7377;color:#fff}.jcszt .tt td{font-weight:bold;background:#e3f2f2}.jcszt .hl{background:#e3f2f2;font-weight:bold}' +
  '.jcbom{width:100%}.jcbom th,.jcbom td{border:1px solid #b9d4d4;font-size:10.5px;padding:3.5px 7px}.jcbom .hd th{background:#0d7377;color:#fff;text-align:center}.jcbom .c{text-align:center}';
const JC_EXTRA_CSS =
  '.jcph-wrap{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}' +
  '.jcrem{border:1px solid #b9d4d4;border-radius:4px;padding:4px 8px;font-size:12px;font-weight:bold;color:#c62828;text-transform:uppercase;display:flex;gap:8px;align-items:center}' +
  '.jcrem .k{color:#0a5c5f}';
/* Excel-style grid: Enter/ArrowDown move down the same column (a new row appears at the end),
   ArrowUp moves up, and pasting multi-cell clipboard data fills rows directly. */
function excelGrid(tbl, opts) {
  if (!tbl) return;
  tbl.addEventListener('keydown', e => {
    const inp = e.target.closest('input'); if (!inp) return;
    const key = e.key.toLowerCase();
    const tr = inp.closest('tr'); const rows = $$(opts.rowSel, tbl);
    const ri = rows.indexOf(tr); if (ri < 0) return;
    const ci = $$('input,select', tr).indexOf(inp);
    if ((e.ctrlKey || e.metaKey) && key === 'd') {   // Excel fill-down: copy the cell above
      e.preventDefault();
      if (ri > 0) {
        const src = $$('input,select', rows[ri - 1])[ci];
        if (src) { inp.value = src.value; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && key === 'c') {   // Ctrl+C with nothing selected copies the whole cell
      if (inp.selectionStart === inp.selectionEnd) { e.preventDefault(); try { navigator.clipboard.writeText(inp.value); } catch (err) {} }
      return;
    }
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (e.key === 'ArrowUp') { if (ri > 0) { const t2 = $$('input,select', rows[ri - 1])[ci]; if (t2) t2.focus(); } return; }
    if (ri === rows.length - 1 && e.key === 'Enter') opts.addRow();
    const rows2 = $$(opts.rowSel, tbl);
    if (rows2[ri + 1]) { const t2 = $$('input,select', rows2[ri + 1])[ci]; if (t2) { t2.focus(); if (t2.select) t2.select(); } }
  });
  tbl.addEventListener('paste', e => {
    const txt = e.clipboardData ? e.clipboardData.getData('text') : '';
    if (!/\t|\n/.test(txt)) return;   // single-cell paste behaves normally
    e.preventDefault();
    opts.importText(txt);
  });
}
ACTIONS['print-jc'] = async el => {
  const j = Store.get('job_cards', el.dataset.id); if (!j) return;
  await phLoad('job_cards', [j.id]); await matPhotoLoad((j.lines || []).map(l => (matBy(l.material) || {}).id));   // a print carries its photos
  const w = nxDocWin();
  w.document.write('<html><head><title>' + esc(j.no) + '</title><style>' +
    '@page{size:A4 landscape;margin:8mm}' +
    'html,body{margin:0;font-family:Helvetica,Arial,sans-serif;color:#000}' +
    JC_DOC_CSS +
    '*{-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '</style></head><body>' + jcDocHtml(j) +
    '<script>window.print()</' + 'script></body></html>');
  w.document.close();
};
// BOM document: same fixed layout for the screen form and the print/PDF (mirrors the Job Card document)
function bomDocHtml(b) {
  const leftRows = [['Brand', b.brand || ''], ['Article Name', b.article || ''], ['Style Name', b.style || ''], ['Colour Wise', b.colour || 'All'], ['Gender', b.gender || ''],
    ['Category', b.category || ''], ['Size Run', b.size_run || ''], ['Last (Mould No)', b.mould_no || ''], ['Version', 'v' + b.version], ['Date', fmtD(b.at)]];
  const rmc = (b.lines || []).reduce((a, l) => a + num(l.qty) * num(l.price || 0), 0);
  return '<div class="jcdoc"><div class="jcban">BILL OF MATERIALS</div><div class="jcmid">' +
    '<div class="jcl"><table class="jckv">' + leftRows.map(([k, v], i) => '<tr><td class="k">' + k + '</td><td class="v' + (i === 0 ? ' b' : '') + '">' + esc(String(v)) + '</td></tr>').join('') + '</table></div>' +
    '<div class="jcph-wrap"><div class="jcph">' + (b.photo ? '<img src="' + b.photo + '">' : phHas('boms', b) ? phIcon('boms', b.id, 'Show photo') : 'PRODUCT PHOTO') + '</div>' +
    '<div class="jcrem"><span class="k">REMARK</span><span>' + esc(b.remark || '') + '</span></div></div></div>' +
    '<table class="jcbom"><tr class="hd"><th>Sr No</th><th>Process</th><th>Section</th><th>Category</th><th>Item Name</th><th>Item Code</th><th>UOM</th><th>Norms</th><th>Price</th><th>Cost</th><th>Supplier</th><th>Remark</th></tr>' +
    (b.lines || []).map((l, i) => '<tr><td class="c">' + (i + 1) + '</td><td>' + esc(l.process || '') + '</td><td>' + esc(l.section || '') + '</td><td>' + esc(l.category || '') + '</td><td>' + esc((matBy(l.material) || {}).name || l.material) + '</td><td class="c">' + esc(l.material) + '</td><td class="c">' + esc(l.uom || '') + '</td><td class="c">' + l.qty + '</td><td class="c">' + money(l.price || 0) + '</td><td class="c">' + money(num(l.qty) * num(l.price || 0)) + '</td><td>' + esc(l.supplier || '') + '</td><td>' + esc(l.remark || '') + '</td></tr>').join('') +
    '<tr><td colspan="9" style="text-align:right;font-weight:bold;background:#e3f2f2">Total RMC/Pair</td><td class="c" style="font-weight:bold;background:#e3f2f2">' + money(rmc) + '</td><td style="background:#e3f2f2"></td><td style="background:#e3f2f2"></td></tr>' +
    '</table></div>';
}
ACTIONS['print-bom'] = async el => {
  const b = Store.get('boms', el.dataset.id); if (!b) return;
  await phLoad('boms', [b.id]);   // a print carries its photo
  const w = nxDocWin();
  w.document.write('<html><head><title>BOM ' + esc(b.article) + ' v' + b.version + '</title><style>' +
    '@page{size:A4 landscape;margin:8mm}html,body{margin:0;font-family:Helvetica,Arial,sans-serif;color:#000}' +
    JC_DOC_CSS + JC_EXTRA_CSS + '*{-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '</style></head><body>' + bomDocHtml(b) + '<script>window.print()</' + 'script></body></html>');
  w.document.close();
};
// Code 128 (set B) barcode as inline SVG
const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
function barcodeSvg(text, h) {
  const vals = [104].concat(String(text).split('').map(c => Math.max(0, Math.min(94, c.charCodeAt(0) - 32))));
  const chk = vals.reduce((s2, v, i) => s2 + (i === 0 ? v : v * i), 0) % 103;
  const seq = vals.concat([chk, 106]).map(v => C128[v]).join('');
  let x = 10, bars = '';
  for (let i = 0; i < seq.length; i++) { const w = +seq[i]; if (i % 2 === 0) bars += '<rect x="' + x + '" y="0" width="' + w + '" height="' + h + '"/>'; x += w; }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + (x + 10) * 1.4 + '" height="' + (h * 1.4) + '" viewBox="0 0 ' + (x + 10) + ' ' + h + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">' + bars + '</g></svg>';
}
function slipWin(title, html) {
  const w = nxDocWin();
  w.document.write('<html><head><title>' + esc(title) + '</title><style>' +
    'body{font:12px/1.45 "Segoe UI",system-ui,sans-serif;color:#111;margin:28px}' +
    '.band{background:#0e6a73;color:#fff;display:flex;justify-content:space-between;align-items:center;padding:8px 12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}.band b{font-size:15px;letter-spacing:.06em}' +
    '.hd{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin:10px 0}.hd h1{margin:0;font-size:17px}.hd small{color:#555}.bc{text-align:center;font:600 11px monospace}' +
    '.box{border:1.5px solid #111;padding:8px 10px;margin:10px 0}.kv{display:grid;grid-template-columns:repeat(3,max-content max-content);gap:4px 12px}.kv span{color:#555}.kv b{white-space:nowrap}' +
    'table{border-collapse:collapse;width:100%;margin-top:10px}th,td{border:1px solid #8a8f96;padding:5px 8px;text-align:left;white-space:nowrap}th{background:#eef1f5;font-size:11px;text-transform:uppercase;letter-spacing:.03em}.n{text-align:right}tfoot td{font-weight:700;background:#f6f8fa}' +
    '.sig{display:flex;justify-content:space-between;margin-top:56px}.sig div{border-top:1px solid #333;padding:4px 30px 0;font-size:11.5px}' +
    '@media print{body{margin:10mm}}</style></head><body>' + html + '<script>window.print()</' + 'script></body></html>');
  w.document.close();
}
const kvHtml = pairs => '<div class="kv">' + pairs.map(([k, v]) => '<span>' + esc(k) + '</span><b>' + esc(v == null ? '' : v) + '</b>').join('') + '</div>';
// Requisition Slip — format R5 (header band, boxed details, barcode, no footer)
ACTIONS['print-req'] = el => {
  const r = Store.all('requisitions').find(x => x.id === el.dataset.id || norm(x.no) === norm(el.dataset.id)); if (!r) return;
  const j = r.jc_no ? jcBy(r.jc_no) : null;
  const rows = r.lines.map((l, i) => { const m = matBy(l.material) || {}; return '<tr><td>' + (i + 1) + '</td><td>' + esc(m.name || '') + '</td><td>' + esc(l.material) + '</td><td>' + esc(m.uom || '') + '</td><td class="n">' + (l.req != null ? qtyFmt(l.req) : '') + '</td><td class="n">' + (l.stock != null ? qtyFmt(l.stock) : '') + '</td><td class="n">' + qtyFmt(l.qty) + '</td></tr>'; }).join('');
  slipWin(r.no, '<div class="band"><b>REQUISITION SLIP</b><span>' + esc(r.no) + ' · ' + esc(r.at ? fmtDT(r.at) : fmtD(r.date)) + '</span></div>' +
    '<div class="hd"><div><h1>' + esc(settings().company || 'Nexus 2.0') + '</h1><small>' + esc(settings().address || '') + '</small></div><div class="bc">' + barcodeSvg(r.no, 44) + '<br>' + esc(r.no) + '</div></div>' +
    '<div class="box">' + kvHtml([['Method', r.method === 'cons' ? 'Consumable Items' : 'Job Card'], ['Job Card', r.jc_no || ''], ['Department', r.dept || ''], ['Brand', j ? j.brand || '' : ''], ['Article', j ? j.article || '' : ''], ['Process', r.process || ''], ['Line', r.line || ''], ['Picker Name', r.picker || ''], ['Requested By', r.by], ['Created At', r.at ? fmtDT(r.at) : fmtD(r.date)]]) + '</div>' +
    '<table><thead><tr><th>#</th><th>Item Name</th><th>Item Code</th><th>UOM</th><th class="n">Req Qty</th><th class="n">Stock</th><th class="n">Requisition Qty</th></tr></thead><tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td></td><td>Total</td><td></td><td></td><td class="n">' + (r.lines.some(l => l.req != null) ? qtyFmt(r.lines.reduce((a, l) => a + num(l.req || 0), 0)) : '') + '</td><td></td><td class="n">' + qtyFmt(r.lines.reduce((a, l) => a + num(l.qty), 0)) + '</td></tr></tfoot></table>');
};
// Issue Slip — format I6 (barcode, Req Qty and Issue Qty); one slip per issue batch
ACTIONS['print-iss'] = el => {
  const i0 = Store.get('issues', el.dataset.id); if (!i0) return;
  const list = i0.slip_no ? Store.all('issues').filter(x => x.slip_no === i0.slip_no) : [i0];
  const ref = i0.slip_no || i0.no; const req = i0.req_no ? Store.all('requisitions').find(r => r.no === i0.req_no) : null;
  const rows = list.map((i, k) => { const m = matBy(i.material) || {}; return '<tr><td>' + (k + 1) + '</td><td>' + esc(m.name || '') + '</td><td>' + esc(i.material) + '</td><td>' + esc(m.uom || '') + '</td><td class="n">' + (i.req_qty != null ? qtyFmt(i.req_qty) : '') + '</td><td class="n">' + qtyFmt(i.qty) + '</td><td>' + esc(i.status) + '</td></tr>'; }).join('');
  const appr = list.find(i => i.approved_by);
  slipWin(ref, '<div class="hd"><div><h1>' + esc(settings().company || 'Nexus 2.0') + '</h1><small>' + (i0.type === 'return' ? 'Material Return Slip' : 'Material Issue Slip') + '</small></div><div class="bc">' + barcodeSvg(ref, 44) + '<br>' + esc(ref) + '</div></div>' +
    kvHtml([['Issued At', fmtDT(i0.at)], ['Req No', i0.req_no || ''], ['Job Card', i0.to_jc || (req ? req.dept : '')], ['Process', i0.process || ''], ['Line', i0.line || ''], ['Picker Name', i0.picker || ''], ['Issued To', i0.to_dept || ''], ['Issue Type', i0.issue_type || 'Regular'], ['Issued By', i0.by], ['Approved By', appr ? appr.approved_by + ' · ' + fmtDT(appr.approved_at) : '']]) +
    '<table><thead><tr><th>#</th><th>Item Name</th><th>Item Code</th><th>UOM</th><th class="n">Req Qty</th><th class="n">Issue Qty</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td></td><td>Total</td><td></td><td></td><td class="n">' + qtyFmt(list.reduce((a, i) => a + num(i.req_qty || 0), 0)) + '</td><td class="n">' + qtyFmt(list.reduce((a, i) => a + num(i.qty), 0)) + '</td><td></td></tr></tfoot></table>' +
    '<div class="sig"><div>Issued By</div><div>Received By</div></div>');
};

function newBtn(label, act) { return '<button class="btn primary" data-act="' + act + '">+ ' + label + '</button>'; }
function subTitle() { return ''; }

/* ================= PURCHASE ================= */
// VIEWS.purchasedash: see dash.js

const PO_UI = { f: 'open', form: false, open: null };
VIEWS.po = {
  mod: 'purchase', render(param) {
    if (param === 'approvals') { PO_UI.f = 'appr'; }
    else if (param) { const p = Store.get('purchase_orders', param); if (p) { PO_UI.f = 'all'; PO_UI.q = p.no; } }
    const edit = can('purchase', 'edit');
    const rows = Store.all('purchase_orders').slice().sort((a, b) => b.at < a.at ? -1 : 1).filter(p => {
      if (PO_UI.q && !norm(p.no + ' ' + p.vendor + ' ' + p.lines.map(l => l.material).join(' ')).includes(norm(PO_UI.q))) return false;
      const st = poStatus(p);
      switch (PO_UI.f) {
        case 'appr': return st === 'Pending Approval';
        case 'open': return st === 'Open' || st === 'Partial';
        case 'done': return st === 'Received';
        case 'cancel': return st === 'Cancelled' || st === 'Rejected';
        default: return true;
      }
    });
    let h = subTitle('Purchase Orders', 'GRN/followup only after approval') + '<div class="toolbar">' + seg('f', [{ v: 'appr', l: 'For approval' }, { v: 'open', l: 'Open' }, { v: 'done', l: 'Received' }, { v: 'cancel', l: 'Rejected/Cancelled' }, { v: 'all', l: 'All' }], PO_UI.f) +
      '<input id="poQ" placeholder="PO / vendor / material…" value="' + esc(PO_UI.q || '') + '"><span class="grow"></span>' + (edit ? newBtn('New PO', 'po-new') : '') + '</div>';
    if (PO_UI.form && edit) h = poForm();
    else h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Created At</th><th>PO Number / Vendor</th><th>Job Card / Brand</th><th>Item</th><th class="num">Total Quantity</th><th class="num">Unit Price</th><th>Delivery Date</th><th>Photo</th><th class="num">Received Qty</th><th class="num">Balance</th><th>GRN Status</th><th>PO Status</th><th></th></tr>' +
      (rows.length ? rows.map(p => {
        const st = poStatus(p);
        const act = (st === 'Amend' && edit && (p.amend_by ? ((p.amend_by_id ? p.amend_by_id === ME.id : p.amend_by === ME.name) || isSuperAdmin()) : (poOwn(p) || isSuperAdmin())) ? '<button class="btn sm primary" data-act="po-edit" data-id="' + esc(p.id) + '">Edit</button>' : '') +
          (edit && st === 'Open' && poRevisable(p) ? ' <button class="btn ghost sm" data-act="po-qty-amend" data-id="' + esc(p.id) + '" title="Change quantities: a new PO replaces this one and the vendor is told after approval">Amend qty</button>' : '') +
          (edit && canApprove() && (st === 'Open' || st === 'Pending Approval' || st === 'Amend') && !pendingInwardOf(p.no) ? ' <button class="btn ghost sm danger" data-act="po-cancel" data-id="' + esc(p.id) + '">Cancel</button>' : '') +
          (edit && canApprove() && st === 'Partial' && !pendingInwardOf(p.no) ? ' <button class="btn ghost sm" data-act="po-close" data-id="' + esc(p.id) + '">Short close</button>' : '');
        let row = p.lines.map((l, i) => { const m = matBy(l.material) || {}; const rec = recvOf(p, l, i); const bal = poLinePending(p, l, i);
          const grn = p.approval !== 'Approved' ? '<span class="muted">—</span>' : rec >= num(l.qty) - 1e-9 ? '<span class="st Done">Received</span>' : rec > 0 ? '<span class="st Pending">Part received</span>' : '<span class="st Waiting">Pending</span>';
          return '<tr class="click' + (i === 0 ? ' bomfirst' : '') + '" data-act="po-toggle" data-id="' + esc(p.id) + '"><td class="nowrap">' + fmtDT(p.at || p.date) + '</td><td><b>' + esc(p.no) + '</b><div class="small">' + esc(p.vendor) + '</div></td><td class="nowrap"><b>' + esc(l.jc_no || '') + '</b><div class="small muted">' + esc(l.brand || '') + '</div></td><td><b>' + esc(l.material) + '</b> ' + esc(m.name || '') + '<div class="small muted">' + esc(m.group || '') + '</div></td><td class="num">' + qtyFmt(l.qty) + ' <span class="muted small">' + esc(l.uom || '') + '</span></td><td class="num">' + money(l.rate) + '</td><td class="nowrap">' + fmtD(p.expected) + '</td><td>' + matThumb(m) + '</td><td class="num">' + (rec > 0 ? qtyFmt(rec) : '') + '</td><td class="num' + (bal > 1e-9 && p.approval === 'Approved' ? ' late-txt' : '') + '">' + qtyFmt(bal) + '</td><td>' + grn + '</td><td><span class="st ' + poStCls(st) + '">' + st + '</span></td><td class="right">' + (i === 0 ? act : '') + '</td></tr>'; }).join('');
        if (PO_UI.open === p.id) row += '<tr class="inline-form"><td colspan="13">' + poDetail(p) + '</td></tr>';
        return row;
      }).join('') : '<tr><td colspan="13" class="empty">No purchase orders</td></tr>') + '</table></div>';
    setMain(h);
    if (PO_UI.form && edit) poFormSetup();
    onSeg(e => { PO_UI.f = e.detail; VIEWS.po.render(); });
    const poQ = $('#poQ'); if (poQ) poQ.addEventListener('input', e => { PO_UI.q = e.target.value; clearTimeout(PO_UI.t); PO_UI.t = setTimeout(() => { VIEWS.po.render(); const i = $('#poQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
  }
};
// the person who raised a PO never approves it; only the Super Admin (system role) is exempt
function poOwn(p) { return !!ME && ((p.created_by_id && p.created_by_id === ME.id) || (!p.created_by_id && p.created_by === ME.name)); }
function poAmendedByMe(p) { return !!ME && (p.amended_by_id ? p.amended_by_id === ME.id : (!!p.amended_by && p.amended_by === ME.name)); }
// never the person who raised or amended it; an MOQ over-order only by the Super Admin
function canApprovePo(p) { if (isSuperAdmin()) return true; if (!canApprove()) return false; if (poOwn(p) || poAmendedByMe(p)) return false; if ((p.moq_log || []).length) return false; return true; }
function poWhyNot(p) { return poOwn(p) ? 'You raised this PO — someone else must approve it.' : poAmendedByMe(p) ? 'You amended this PO — someone else must approve it.' : (p.moq_log || []).length ? 'This PO orders above the requirement (MOQ) — only the Super Admin can approve it.' : 'Only Admin/Manager can approve POs.'; }
function poDetail(p) {
  // an approved PO can be mailed to the vendor again (PDF attached); the last mail's state shows next to it
  const mq = p.mail_id && Store.get('mail_queue', p.mail_id);
  const ms = mq ? (mq.status === 'sent' ? '<span class="small done-txt">✓ mailed ' + (mq.sent_at ? fmtDT(mq.sent_at) : '') + '</span>' : '<span class="small late-txt">Mail ' + esc(mq.status) + (mq.error ? ': ' + esc(mq.error) : '') + '</span>') : '';
  const mb = p.approval === 'Approved' && !p.cancelled && can('purchase', 'edit') ? '<button class="btn sm" data-act="po-mail" data-id="' + p.id + '">✉ Mail to vendor</button>' : '';
  return poDocHtml(p) + '<div class="toolbar noprint" style="margin-top:8px"><button class="btn sm" data-act="po-print" data-id="' + p.id + '">Print</button>' + mb + ms + '</div>';
}
ACTIONS['po-toggle'] = (el, ev) => { if (ev.target.closest('button')) return; PO_UI.open = PO_UI.open === el.dataset.id ? null : el.dataset.id; VIEWS.po.render(); };
function poForm() {
  const ed = PO_UI.editId ? Store.get('purchase_orders', PO_UI.editId) : null;
  const lastAmend = ed && (ed.amend_log || []).length ? ed.amend_log[ed.amend_log.length - 1] : null;
  return '<div class="card"><div class="card-b">' + dlMat('dlMatPo') + '<datalist id="dlBrandPo">' + Store.all('customers').map(c => '<option value="' + esc(c.name) + '">').join('') + '</datalist>' +
    (lastAmend ? '<div class="panel" style="border-left:3px solid var(--late);margin-bottom:10px"><b>' + esc(ed.no) + '</b> \u2014 ' + esc(lastAmend.remark) + ' <span class="muted small">(' + esc(lastAmend.by) + ', ' + fmtDT(lastAmend.at) + ')</span></div>' : '') +
    '<div class="row">' + 
    '<label>Vendor *' + (ed ? '<input id="npVen" value="' + esc(ed.vendor) + '" readonly>' : '<select id="npVen"><option value="">' + (poVendorNeeds().length ? 'Select vendor…' : 'No net requirement') + '</option>' + poVendorNeeds().map(v => '<option value="' + esc(v.name) + '">' + esc(v.name) + ' (' + v.items + ' item' + (v.items > 1 ? 's' : '') + ')</option>').join('') + '</select>') + '</label><label>PO date<input id="npDate" type="date" value="' + esc(ed ? ed.date : todayYmd()) + '" readonly></label><label>Expected delivery *<input id="npExp" type="date" value="' + esc(ed ? ed.expected : '') + '"></label><label style="flex:1">Remarks<input id="npRem" value="' + esc(ed ? ed.remarks || '' : '') + '"></label></div>' +
    '<div id="npHint" class="muted small" style="margin:6px 0"></div>' +
    '<div class="np-wrap"><table style="margin-top:4px"><tr id="npHead"></tr><tbody id="npLines"></tbody></table></div><a class="small" data-act="po-line" id="npAdd">+ material</a>' +
    '</div><div class="card-f"><button class="btn primary" data-act="po-save">' + (ed ? 'Save & send for approval' : 'Save PO') + '</button><button class="btn" data-act="po-new">Close</button><span id="npMsg" class="small"></span></div></div>';
}
function poFormSetup() {
  // new POs are made only from the job card requirement; the line editor is used only to amend an existing PO
  PO_UI.mode = PO_UI.editId ? 'manual' : 'jc';
  const mode = PO_UI.mode;
  $('#npHead').innerHTML = mode === 'manual'
    ? '<th>Item Name</th><th>Category</th><th>Code</th><th>HSN</th><th>UOM</th><th>Brand *</th><th class="num">Rate</th><th class="num">GST %</th><th>Remark</th><th class="num">Qty</th><th class="num">Amount</th><th class="num">Total</th><th></th>'
    : '<th>Photo</th><th>Item Name</th><th>Category</th><th>Code</th><th>HSN</th><th>UOM</th><th>Job Card</th><th>Brand</th><th class="num" style="width:90px">Rate</th><th class="num" style="width:70px">GST %</th><th style="width:160px">Remark</th><th class="num">Qty</th><th class="num">Amount</th><th class="num">Total</th><th></th>';
  $('#npAdd').classList.toggle('hidden', mode !== 'manual');
  const ed = PO_UI.editId ? Store.get('purchase_orders', PO_UI.editId) : null;
  $('#npLines').innerHTML = ed ? ed.lines.map(l => poLineRow(l)).join('') : mode === 'manual' ? poLineRow() : '';
  const tb = $('#npLines').closest('table');
  if (!$('#npFoot', tb)) tb.insertAdjacentHTML('beforeend', '<tr id="npFoot"></tr>');
  $('#npFoot').innerHTML = '';
  if (!document.getElementById('dlJcPo')) document.body.insertAdjacentHTML('beforeend', '<datalist id="dlJcPo"></datalist>');
  document.getElementById('dlJcPo').innerHTML = Store.all('job_cards').filter(j => j.status !== 'Closed').map(j => '<option value="' + esc(j.no) + '">').join('');
  $('#npHint').textContent = '';
}
// JC mode: rows come from the net requirement split over JCs; qty is computed, never typed.
// An MOQ override may raise one item's qty above net — it is logged on the PO and mailed to the alert person.
function poFillJc(vendor) {
  PO_UI.vendor = vendor; PO_UI.net = netReqRows(vendor).filter(r => r.net > 0.0001);
  PO_UI.moq = {}; PO_UI.ed = {}; PO_UI.skip = {};
  poJcDraw();
}
/* One PO line per JOB CARD per item: the line carries its JC number, so when the PO is raised that job card's
   "PO Raised" goes up and its To order comes down — exactly the way the Job Card sheet worked. Requirements and
   min-level needs (no job card) make a line of their own. An MOQ override adds its extra to the first line of the item. */
function poJcLines() {
  const out = [];
  (PO_UI.net || []).forEach(r => {
    const m = matBy(r.material) || {}; const o = PO_UI.moq[r.material]; const extra = o && o.qty > r.net + 1e-9 ? r3(o.qty - r.net) : 0;
    const jcLines = (r.jcs || []).filter(x => !x.req && num(x.toOrder) > 1e-9).map(x => { const j = jcBy(x.jc) || {}; return { key: r.material + '|' + x.jc, r, m, jc: x.jc, qty: roundUom(m.uom, x.toOrder), brand: j.brand || x.brand || '', article: j.article || x.article || '', colour: j.colour || x.colour || '', moq: false }; });
    const rest = r3(Math.max(0, r.net - jcLines.reduce((s, x) => s + x.qty, 0)));
    if (rest > 1e-9 || !jcLines.length) jcLines.push({ key: r.material + '|', r, m, jc: '', qty: roundUom(m.uom, jcLines.length ? rest : r.net), brand: Array.from(new Set((r.jcs || []).filter(x => x.req).map(x => x.brand).filter(Boolean))).join(', '), article: '', colour: '', moq: false, req: true });
    if (extra > 1e-9 && jcLines.length) { jcLines[0].qty = r3(jcLines[0].qty + extra); jcLines[0].moq = true; }
    jcLines.filter(x => x.qty > 1e-9 && !(PO_UI.skip || {})[x.key]).forEach(x => out.push(x));   // ✕ on a line leaves it out of this PO
  });
  return out;
}
function poJcDraw() {
  const lines = poJcLines(); const vendor = PO_UI.vendor;
  const src = Store.all('sourcing');
  let q = 0, amt = 0, tot = 0;
  const html = lines.map(L => {
    const e = PO_UI.ed[L.key] || {};
    const rate = num(L.m.price);   // never typed on a PO: the approved item price
    const gst = e.gst != null ? e.gst : (L.m.gst != null ? L.m.gst : '');
    const rem = e.rem != null ? e.rem : (L.moq ? 'MOQ: net ' + qtyFmt(L.r.net) + ' → ' + qtyFmt(L.qty) : !L.r.demand && L.r.min ? 'Min level' : '');
    const a2 = num(L.qty) * num(rate); const g2 = a2 * (1 + num(gst) / 100); q += num(L.qty); amt += a2; tot += g2;
    return '<tr data-jrow data-key="' + esc(L.key) + '"' + (L.moq ? ' class="moqrow"' : '') + '><td>' + matThumb(L.m) + '</td>' +
      '<td><b>' + esc(L.m.name || L.r.material) + '</b></td><td>' + esc(L.m.group || '') + '</td><td>' + esc(L.r.material) + '</td><td>' + esc(L.m.hsn || '') + '</td><td>' + esc(L.m.uom || '') + '</td>' +
      '<td class="nowrap">' + (L.jc ? '<b>' + esc(L.jc) + '</b><div class="small muted">' + esc(L.article + (L.colour ? ' · ' + L.colour : '')) + '</div>' : '<span class="muted small">' + (L.req ? 'Requirement / min level' : '—') + '</span>') + '</td>' +
      '<td>' + (L.brand ? esc(L.brand) : '<input data-jbrand list="dlBrandPo" style="width:120px" value="' + esc((PO_UI.ed[L.key] || {}).brand || '') + '">') + '</td>' +
      '<td class="num">' + poRateCell(L.r.material) + '</td><td class="num">' + esc(gst) + '</td>' +
      '<td><input data-jrem value="' + esc(rem) + '"></td>' +
      '<td class="num"><b>' + qtyFmt(L.qty) + '</b></td>' +   /* no MOQ: a PO never orders more than the requirement */
      '<td class="num">' + money(a2) + '</td><td class="num">' + money(g2) + '</td><td><button class="btn ghost sm" data-act="po-jc-skip" data-key="' + esc(L.key) + '" title="Remove from this PO">\u00d7</button></td></tr>' +
      (PO_UI.moqOpen === L.r.material ? '<tr class="inline-form"><td colspan="14"><div class="row">' +
        '<span class="small">Net requirement <b>' + qtyFmt(L.r.net) + ' ' + esc(L.m.uom || '') + '</b></span>' +
        '<label>MOQ (min order qty) *<input id="moqQty" type="number" min="0" step="1" value="' + esc((PO_UI.moq[L.r.material] || {}).qty || L.r.moq || '') + '"></label>' +
        '<label style="flex:1">Reason *<input id="moqWhy" placeholder="Why more than the net requirement?" value="' + esc((PO_UI.moq[L.r.material] || {}).reason || '') + '"></label>' +
        '<button class="btn primary sm" data-act="po-moq-set" data-m="' + esc(L.r.material) + '">Apply MOQ</button>' +
        (PO_UI.moq[L.r.material] ? '<button class="btn sm" data-act="po-moq-clear" data-m="' + esc(L.r.material) + '">Remove MOQ</button>' : '') + '</div></td></tr>' : '');
  }).join('');
  const nSkip = Object.keys(PO_UI.skip || {}).length;
  $('#npLines').innerHTML = lines.length ? html : '<tr><td colspan="15" class="empty">' + (nSkip ? 'All items are removed from this PO.' : 'Nothing to order from this vendor — net requirement is covered by stock and open POs.') + '</td></tr>';
  const f = $('#npFoot'); if (f) f.innerHTML = lines.length ? '<td colspan="11" class="right"><b>Total</b></td><td class="num"><b>' + qtyFmt(q) + '</b></td><td class="num"><b>' + money(amt) + '</b></td><td class="num"><b>' + money(tot) + '</b></td>' : '';
  $('#npHint').innerHTML = nSkip ? '<span class="pend-txt">' + nSkip + ' item line' + (nSkip > 1 ? 's' : '') + ' removed from this PO (they stay in the requirement for a later PO).</span> <a data-act="po-jc-unskip">Bring back</a>' : '';
}
ACTIONS['po-jc-skip'] = el => { (PO_UI.skip || (PO_UI.skip = {}))[el.dataset.key] = 1; poJcDraw(); };
ACTIONS['po-jc-unskip'] = () => { PO_UI.skip = {}; poJcDraw(); };
document.addEventListener('input', e => {
  const tr = e.target.closest && e.target.closest('#npLines tr[data-jrow]'); if (!tr) return;
  const k = tr.dataset.key; const ed = PO_UI.ed[k] || (PO_UI.ed[k] = {});
  if (e.target.dataset.jrate != null) ed.rate = e.target.value;
  else if (e.target.dataset.jgst != null) ed.gst = e.target.value;
  else if (e.target.dataset.jrem != null) { ed.rem = e.target.value; return; }
  else if (e.target.dataset.jbrand != null) { ed.brand = e.target.value; return; }
  else return;
  clearTimeout(PO_UI.dt); PO_UI.dt = setTimeout(() => { const pos = e.target.selectionStart; const sel = '[data-key="' + k + '"] ' + (e.target.dataset.jrate != null ? '[data-jrate]' : '[data-jgst]'); poJcDraw(); const x = $(sel); if (x) { x.focus(); try { x.setSelectionRange(pos, pos); } catch (err) {} } }, 400);
});
ACTIONS['po-moq'] = el => { return; PO_UI.moqOpen = PO_UI.moqOpen === el.dataset.m ? null : el.dataset.m; poJcDraw(); const i = $('#moqQty'); if (i) i.focus(); };
ACTIONS['po-moq-set'] = el => { flash('MOQ is switched off — a PO orders only the net requirement.', 'err'); return;
  const r = (PO_UI.net || []).find(x => x.material === el.dataset.m); if (!r) return;
  const q = qWhole($('#moqQty').value); const why = $('#moqWhy').value.trim();
  if (!why) { flash('Reason is required for an MOQ order.', 'err'); return; }
  if (q <= r.net + 1e-9) { flash('MOQ ' + qtyFmt(q) + ' is not above the net requirement ' + qtyFmt(r.net) + ' — no MOQ needed.', 'err'); return; }
  if (num(r.moq) > 0 && q > num(r.moq) + 1e-9) { flash('Vendor MOQ in Sourcing is ' + qtyFmt(r.moq) + ' — an MOQ order cannot be more than that.', 'err'); return; }
  if (!(num(r.moq) > 0) && q > Math.max(r.net * 2, r.net + 100) + 1e-9) { flash('Add this vendor\'s MOQ in Purchase › Sourcing first — without it an MOQ order is limited to double the requirement.', 'err'); return; }
  PO_UI.moq[r.material] = { qty: q, reason: why }; PO_UI.moqOpen = null; poJcDraw();
};
ACTIONS['po-moq-clear'] = el => { delete PO_UI.moq[el.dataset.m]; PO_UI.moqOpen = null; poJcDraw(); };
function poLineRow(l) {
  l = l || {}; const m = l.material ? (matBy(l.material) || {}) : {};
  const a2 = num(l.qty) * num(l.rate), g2 = a2 * (1 + num(l.gst) / 100);
  return '<tr data-mline><td><input data-np="mat" list="dlMatPo" placeholder="Item Name" value="' + esc(m.name || '') + '"></td><td class="muted small" data-np-cat>' + esc(m.group || '') + '</td><td class="muted" data-np-code>' + esc(m.code || '') + '</td><td class="muted small" data-np-hsn>' + esc(m.hsn || '') + '</td><td class="muted" data-uom>' + esc(m.uom || '') + '</td>' +
    '<td><input data-np="brand" list="dlBrandPo" style="width:120px" value="' + esc(l.brand || '') + '"></td>' +
    '<td class="num" data-np-rate>' + (m.code ? poRateCell(m.code) : '') + '</td><td class="num" data-np-gst>' + esc(m.code ? (m.gst != null ? m.gst : '') : '') + '</td>' +
    '<td><input data-np="rem" style="width:120px" value="' + esc(l.remark || '') + '"></td>' +
    '<td><input data-np="qty" type="number" min="0" step="1" class="right" style="width:80px" value="' + esc(l.qty || '') + '"></td><td class="num muted" data-np-amt>' + (a2 ? money(a2) : '0') + '</td><td class="num muted" data-np-tot>' + (a2 ? money(g2) : '0') + '</td><td><button class="btn ghost sm" data-act="po-line-del">\u00d7</button></td></tr>';
}
function poRateCell(code) {
  const p = num((matBy(code) || {}).price); const q = typeof prPending === 'function' && prPending(code);
  return (p ? money(p) : '<span class="late-txt">No price · skipped</span>') + (q ? '<div class="small pend-txt">₹' + money(q.new_price) + ' pending</div>' : '');
}
function npGst(tr) { const v = $('[data-np="mat"]', tr).value; const m = Store.all('materials').find(x => norm(x.name) === norm(v) || norm(x.code) === norm(v)); return m ? num(m.gst) : 0; }
function npRate(tr) { const v = $('[data-np="mat"]', tr).value; const m = Store.all('materials').find(x => norm(x.name) === norm(v) || norm(x.code) === norm(v)); return m ? num(m.price) : 0; }
function poManualRecalc() {
  let q = 0, amt = 0, net = 0;
  $$('#npLines tr[data-mline]').forEach(tr => { const a2 = num($('[data-np="qty"]', tr).value) * npRate(tr); const g = a2 * (1 + npGst(tr) / 100); $('[data-np-amt]', tr).textContent = a2 ? money(a2) : '0'; $('[data-np-tot]', tr).textContent = a2 ? money(g) : '0'; q += num($('[data-np="qty"]', tr).value); amt += a2; net += g; });
  const f = $('#npFoot'); if (f) f.innerHTML = '<td><b>Total:</b></td><td colspan="8"></td><td class="num"><b>' + qtyFmt(q) + '</b></td><td class="num"><b>' + money(amt) + '</b></td><td class="num"><b>' + money(net) + '</b></td><td></td>';
}
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('tr[data-mline]')) poManualRecalc(); });
ACTIONS['po-new'] = () => { PO_UI.form = !PO_UI.form; PO_UI.editId = null; VIEWS.po.render(); if (PO_UI.form) $('#npVen').focus(); };
ACTIONS['po-edit'] = el => { PO_UI.form = true; PO_UI.editId = el.dataset.id; VIEWS.po.render(); poManualRecalc(); window.scrollTo(0, 0); };
document.addEventListener('change', e => { if (e.target.id === 'npVen' && (PO_UI.mode || 'jc') === 'jc') { const v = vendorBy(e.target.value); PO_UI.moqOpen = null; if (v) { poFillJc(v.name); poPriceAfterVendor(v.name); } } });
// on vendor select: every item of this vendor with no approved price (and none asked yet) → price popup straight away
// the vendor-details popup (if any) comes first; the price popup follows once it is closed
function poPriceAfterVendor(vendor) {
  clearInterval(PO_UI.prT);
  PO_UI.prT = setInterval(() => {
    if ($('#venDlg')) return;
    clearInterval(PO_UI.prT); const sel = $('#npVen');
    if (sel && norm(sel.value) === norm(vendor)) poPriceCheck(vendor);
  }, 150);
}
function poPriceCheck(vendor) {
  const all = poJcLines().map(L => L.r.material).filter(c => !matPrice(c));
  if (all.some(c => !prPending(c))) prDialog(all, 'PO', vendor, 'Price missing · ' + vendor);
}
ACTIONS['po-line'] = () => { $('#npLines').insertAdjacentHTML('beforeend', poLineRow()); };
ACTIONS['po-line-del'] = el => el.closest('tr').remove();
document.addEventListener('change', e => {
  if (e.target.dataset.np !== 'mat') return;
  const m = Store.all('materials').find(x => norm(x.name) === norm(e.target.value) || norm(x.code) === norm(e.target.value));
  const tr = e.target.closest('tr'); if (!m) return;
  e.target.value = m.name;
  $('[data-np-cat]', tr).textContent = m.group || ''; $('[data-np-code]', tr).textContent = m.code; $('[data-np-hsn]', tr).textContent = m.hsn || ''; $('[data-uom]', tr).textContent = m.uom;
  $('[data-np-rate]', tr).innerHTML = poRateCell(m.code);
  $('[data-np-gst]', tr).textContent = m.gst != null ? m.gst : '';
  const q = $('[data-np="qty"]', tr); if (!q.value) { const nr = netReqRows(null, PO_UI.editId).find(x => norm(x.material) === norm(m.code)); q.value = nr && nr.net > 0 ? +nr.net.toFixed(3) : ''; }
  poManualRecalc();
});
ACTIONS['po-save'] = async el => {
  if (!requirePerm('purchase', 'edit')) return;
  if (el && el.disabled) return; if (el) el.disabled = true;
  if (el) el.disabled = false;   // the live feed keeps the data fresh; the number is double-checked after the save
  if (!$('#npVen')) return;
  const ven = $('#npVen').value.trim(); const exp = $('#npExp').value;
  { const vv = vendorBy(ven); if (vv && (vendorMissing(vv).length || !vendorVerified(vv))) { vendorDialog(vv); $('#npMsg').innerHTML = '<span class="late-txt">' + esc(vv.name) + ': fill and check the email and mobile first — a PO is raised only to a verified vendor.</span>'; return; } }
  const mode = PO_UI.editId ? 'manual' : 'jc';
  let lines = mode === 'manual'
    ? $$('#npLines tr[data-mline]').map(tr => { const m = Store.all('materials').find(x => norm(x.name) === norm($('[data-np="mat"]', tr).value) || norm(x.code) === norm($('[data-np="mat"]', tr).value)); return m ? { material: m.code, uom: m.uom, qty: qWhole($('[data-np="qty"]', tr).value), rate: matPrice(m.code), gst: num(m.gst), remark: $('[data-np="rem"]', tr).value.trim(), brand: $('[data-np="brand"]', tr).value.trim(), jc_no: '', received: 0, rejected: 0 } : null; }).filter(l => l && l.qty > 0)
    : poJcLines().map(L => { const tr = $('#npLines tr[data-key="' + L.key + '"]'); return { material: L.r.material, uom: L.m.uom || '', qty: L.qty, rate: matPrice(L.r.material), gst: num(L.m.gst), remark: $('[data-jrem]', tr).value.trim(), jc_no: L.jc || '', article: L.article || '', colour: L.colour || '', brand: L.brand || ($('[data-jbrand]', tr) || { value: '' }).value.trim(), moq: L.moq, net: L.r.net, received: 0, rejected: 0 }; });
  // an item with no approved price: ask for it now (Super Admin approves), the PO waits
  const noPrice = Array.from(new Set(lines.filter(l => !(num(l.rate) > 0)).map(l => l.material)));
  // items without an approved price are left out of this PO (they stay in the net requirement for a later PO)
  if (noPrice.length) {
    lines = lines.filter(l => num(l.rate) > 0);
    if (!lines.length) { $('#npMsg').innerHTML = '<span class="late-txt">No item has an approved price yet — ask for the prices (Super Admin approves), then raise the PO.</span>'; return; }
  }
  PO_UI.skipped = noPrice;
  const brandNames = Store.all('customers').map(c => norm(c.name));
  const noBrand = lines.find(l => !l.brand || l.brand.split(',').some(b => !brandNames.includes(norm(b))));
  if (noBrand) { $('#npMsg').innerHTML = '<span class="late-txt">' + esc(noBrand.material) + ': select a Brand from the CDB list.</span>'; return; }
  // never above net requirement (fresh figures) unless an MOQ override is logged for that item
  const freshNet = {}; netReqRows(ven).forEach(r => { freshNet[norm(r.material)] = r.net; });
  const allNet = {}; netReqRows(null, PO_UI.editId).forEach(r => { allNet[norm(r.material)] = r.net; });
  if (PO_UI.editId) (Store.get('purchase_orders', PO_UI.editId).moq_log || []).forEach(x => { const k = norm(x.material); if (allNet[k] != null) allNet[k] = Math.max(allNet[k], num(x.moq)); });
  const byMat = {}; lines.forEach(l => { byMat[norm(l.material)] = (byMat[norm(l.material)] || 0) + num(l.qty); });
  for (const k of Object.keys(byMat)) {
    const uom = (matBy(k) || {}).uom;
    const cap = mode === 'manual' ? roundUom(uom, allNet[k] || 0) : roundUom(uom, Math.max(freshNet[k] || 0, ((PO_UI.moq || {})[(matBy(k) || {}).code] || {}).qty || 0));
    if (byMat[k] > cap + 1e-6) { $('#npMsg').innerHTML = '<span class="late-txt">' + esc((matBy(k) || {}).code || k) + ': qty ' + qtyFmt(byMat[k]) + ' is more than the net requirement ' + qtyFmt(cap) + (mode === 'manual' ? ' — use From JC requirement (with MOQ if the vendor needs it).' : ' — refresh the vendor to recalculate.') + '</span>'; return; }
  }
  const moqLog = mode === 'manual' ? [] : Object.keys(PO_UI.moq || {}).map(code => { const net = freshNet[norm(code)] || 0; return { material: code, net, moq: PO_UI.moq[code].qty, extra: r3(PO_UI.moq[code].qty - net), reason: PO_UI.moq[code].reason, by: ME.name, at: nowIso() }; });
  if (!ven || !exp || !lines.length) { $('#npMsg').innerHTML = '<span class="late-txt">Vendor, expected date and at least one material line are required.</span>'; return; }
  if (exp < todayYmd()) { $('#npMsg').innerHTML = '<span class="late-txt">Expected delivery date ' + fmtD(exp) + ' is already past — enter the real delivery date.</span>'; return; }
  const vm = vendorBy(ven);
  if (!vm) { $('#npMsg').innerHTML = '<span class="late-txt">Vendor is not in the master — add it in Purchase → Vendors first (with GST/mobile).</span>'; return; }
  if (!vendorVerified(vm)) { vendorDialog(vm); $('#npMsg').innerHTML = '<span class="late-txt">' + esc(vm.name) + ': the email and mobile must be filled and checked (mail and WhatsApp reached) before a PO.</span>'; return; }
  const bad = lines.find(l => !matBy(l.material)); if (bad) { $('#npMsg').innerHTML = '<span class="late-txt">Material "' + esc(bad.material) + '" is not in the master — add it in Store → Materials first.</span>'; return; }
  // double-submit guard: same vendor + same lines within 60s
  const sig = norm(ven) + '|' + lines.map(l => l.material + ':' + l.qty).sort().join(',');
  if (PO_UI.editId) {
    const ep = Store.get('purchase_orders', PO_UI.editId);
    if (!ep || ep.approval !== 'Amend') { $('#npMsg').innerHTML = '<span class="late-txt">This PO is no longer open for amendment.</span>'; return; }
    if (ep.amend_by && !(ep.amend_by_id ? ep.amend_by_id === ME.id : ep.amend_by === ME.name) && !isSuperAdmin()) { $('#npMsg').innerHTML = '<span class="late-txt">' + esc(ep.amend_by) + ' is amending this PO.</span>'; return; }
    Object.assign(ep, { date: $('#npDate').value || ep.date, expected: exp, remarks: $('#npRem').value.trim(), lines });
    ep.edit_log = (ep.edit_log || []).concat([{ by: ME.name, at: nowIso() }]);
    // an amended PO always goes back for approval, and never to the person who amended it
    ep.amended_by = ME.name; ep.amended_by_id = ME.id; ep.amend_by = ''; ep.amend_by_id = '';
    ep.approval = 'Pending';
    Store.put('purchase_orders', ep); audit('po.amended', ep.no, 'resubmitted for approval'); waSend('po_submitted', ep.id);
    PO_UI.form = false; PO_UI.editId = null; flash(esc(ep.no) + ' updated and sent for approval.' + ((PO_UI.skipped || []).length ? ' Skipped (no approved price): ' + esc(PO_UI.skipped.join(', ')) + '.' : '')); PO_UI.skipped = []; VIEWS.po.render(); return;
  }
  const dup = Store.all('purchase_orders').find(p => p._sig === sig && (Date.now() - new Date(p.at)) < 60000);
  if (dup) { $('#npMsg').innerHTML = '<span class="late-txt">An identical PO ' + esc(dup.no) + ' was just created (double-submit guard).</span>'; return; }
  const po = Store.put('purchase_orders', { id: uid(), no: fyNo('purchase_orders', 'PO', 3), date: $('#npDate').value || todayYmd(), vendor: vm.name, expected: exp, remarks: $('#npRem').value.trim(), lines, moq_log: moqLog, followups: [], approval: 'Pending', created_by: ME.name, created_by_id: ME.id, at: nowIso(), _sig: sig });
  audit('po.create', po.no, ven + ' · ' + qtyFmt(lines.reduce((s, l) => s + l.qty, 0)) + ' qty'); poUniqueCheck(po).then(() => waSend('po_submitted', po.id));
  try { poInwSync(po); } catch (e) { console.error(e); }   // material inwarding task on whoever raised the PO
  if (typeof reqLinkPo === 'function') reqLinkPo(po);
  let mailNote = '';
  if (moqLog.length) {
    moqLog.forEach(x => audit('po.moq_override', po.no, x.material + ' net ' + qtyFmt(x.net) + ' → ' + qtyFmt(x.moq) + ' (+' + qtyFmt(x.extra) + ') · ' + x.reason));
    const to = String(settings().alert_moq_email || '').trim();
    const body = 'PO ' + po.no + ' (' + vm.name + ') was raised above the net requirement because of MOQ.\n\n' +
      moqLog.map(x => x.material + ' ' + ((matBy(x.material) || {}).name || '') + ': net ' + qtyFmt(x.net) + ', ordered ' + qtyFmt(x.moq) + ' (+' + qtyFmt(x.extra) + '). Reason: ' + x.reason).join('\n') + '\n\nRaised by ' + ME.name + '.';
    const mq = Store.put('mail_queue', { id: uid(), to, subject: 'MOQ over-order on ' + po.no + ' — ' + vm.name, body, ref: po.no, status: to ? 'queued' : 'no_recipient', name: 'Nexus 2.0', no_reply: true, at: nowIso(), by: ME.name }); if (to) mailSend(mq.id);
    mailNote = to ? ' MOQ alert queued for ' + esc(to) + '.' : ' <b>Set the MOQ alert email in Settings</b> — the alert is logged but has no recipient.';
  }
  const skipNote = (PO_UI.skipped || []).length ? ' Skipped (no approved price): ' + esc(PO_UI.skipped.join(', ')) + ' — they stay in the net requirement.' : ''; PO_UI.skipped = [];
  PO_UI.form = false; PO_UI.moq = {}; flash(esc(po.no) + ' saved — <b>approval pending</b>.' + skipNote + mailNote); VIEWS.po.render();
};
/* ---- price revision of an approved PO: the old PO is cancelled, a new PO with the new rates goes to the CEO ---- */
// after saving: if the cloud already has another PO with this number, take the next one
async function poUniqueCheck(po) {
  if (!CLOUD || SANDBOX || !SB) return;
  for (let tries = 0; tries < 3; tries++) {
    const { data, error } = await SB.from('nx_docs').select('id,data').eq('collection', 'purchase_orders').neq('id', po.id);
    if (error) return;
    const taken = new Set((data || []).map(r => norm((r.data || {}).no)));
    if (!taken.has(norm(po.no))) return;
    (data || []).forEach(r => { if (!Store.get('purchase_orders', r.id)) DB.purchase_orders.push(r.data); });
    const was = po.no; po.no = fyNo('purchase_orders', 'PO', 3); Store.put('purchase_orders', po);
    audit('po.renumber', po.no, 'was ' + was + ' — another PO took that number'); flash('Another PO took ' + esc(was) + ' — this PO is now ' + esc(po.no) + '.', 'err');
  }
}
function poRevisable(p) { return !p.cancelled && p.approval === 'Approved' && !(p.lines || []).some((l, k) => recvOf(p, l, k) > 0) && !Store.all('inwards').some(i => norm(i.po_no) === norm(p.no)); }
ACTIONS['po-revise'] = el => {
  if (!requirePerm('purchase', 'edit')) return;
  const p = Store.get('purchase_orders', el.dataset.id); if (!p || !poRevisable(p)) { flash('Only an approved PO with nothing received can be revised.', 'err'); return; }
  const old = $('#prvDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'prvDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg" style="max-width:820px"><div class="dlg-h">Revise price · ' + esc(p.no) + ' · ' + esc(p.vendor) + '</div><div class="tbl-wrap"><table class="nopage"><tr><th>Item Name</th><th>Item Code</th><th>UOM</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">New Rate</th></tr>' +
    p.lines.map((l, k) => '<tr><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.material) + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td class="num">' + esc(l.rate) + '</td><td class="num"><input data-prv="' + k + '" type="number" min="0" step="any" value="' + esc(l.rate) + '" style="width:110px"></td></tr>').join('') + '</table></div>' +
    '<table class="jckv"><tr><td class="k">Reason *</td><td class="v"><textarea id="prvWhy" rows="2"></textarea></td></tr></table>' +
    '<div class="dlg-f"><span id="prvMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Cancel ' + esc(p.no) + ' &amp; send new PO for CEO approval</button></div></div>';
  document.body.appendChild(d);
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-x]')) { d.remove(); return; }
    if (!ev.target.closest('[data-ok]')) return;
    const why = $('#prvWhy', d).value.trim(); const rates = $$('[data-prv]', d).map(i => num(i.value));
    if (rates.some(r => !(r > 0))) { $('#prvMsg', d).textContent = 'Every rate must be more than 0.'; return; }
    if (rates.every((r, k) => Math.abs(r - num(p.lines[k].rate)) < 1e-9)) { $('#prvMsg', d).textContent = 'No rate was changed.'; return; }
    if (!why) { $('#prvMsg', d).textContent = 'Write the reason.'; return; }
    const cur = Store.get('purchase_orders', p.id); if (!cur || !poRevisable(cur)) { $('#prvMsg', d).textContent = 'This PO can no longer be revised.'; return; }
    const changes = p.lines.map((l, k) => ({ material: l.material, from: num(l.rate), to: rates[k] })).filter(x => Math.abs(x.from - x.to) > 1e-9);
    const np = clone(p); ['cancelled', '_sig', 'approved_by', 'approved_at', 'reject_remark', 'amend_by', 'amend_by_id', 'superseded_by', 'cancel_reason', 'cancelled_at', 'cancelled_by'].forEach(k => delete np[k]);
    Object.assign(np, { id: uid(), no: fyNo('purchase_orders', 'PO', 3), date: todayYmd(), at: nowIso(), created_at: nowIso(), created_by: ME.name, created_by_id: ME.id, approval: 'Pending',
      lines: p.lines.map((l, k) => Object.assign(clone(l), { rate: rates[k], received: 0, rejected: 0 })), amend_log: [], edit_log: [], followups: [],
      revised_from: p.no, revised_from_id: p.id, revise_reason: why, price_changes: changes, remarks: ((p.remarks ? p.remarks + ' | ' : '') + 'Replaces PO ' + p.no + ' (price revised)').slice(0, 300) });
    Store.put('purchase_orders', np);
    cur.cancelled = true; cur.cancel_reason = 'Price revised — replaced by ' + np.no; cur.superseded_by = np.no; cur.cancelled_at = nowIso(); cur.cancelled_by = ME.name;
    Store.put('purchase_orders', cur); poJcRaise(cur, -1);
    audit('po.price_revised', cur.no, 'replaced by ' + np.no + ' · ' + changes.map(x => x.material + ' ' + x.from + '→' + x.to).join(', ') + ' · ' + why);
    audit('po.create', np.no, 'price revision of ' + cur.no + ' — waiting for CEO approval');
    try { poInwSync(cur); poInwSync(np); } catch (e) { console.error(e); }
    waSend('po_submitted', np.id); d.remove(); flash(esc(cur.no) + ' cancelled — ' + esc(np.no) + ' sent to the CEO for approval. The vendor is told when it is approved.'); VIEWS.po.render();
  });
};
// Amend quantities of an approved PO (nothing received yet): a new PO number replaces it (the old one is cancelled),
// it goes for approval, and on approval the vendor gets the new PO by mail saying it amends and replaces the old one
ACTIONS['po-qty-amend'] = el => {
  if (!requirePerm('purchase', 'edit')) return;
  const p = Store.get('purchase_orders', el.dataset.id); if (!p || !poRevisable(p)) { flash('Only an approved PO with nothing received can be amended.', 'err'); return; }
  const old = $('#pqaDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'pqaDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg" style="max-width:820px"><div class="dlg-h">Amend quantity · ' + esc(p.no) + ' · ' + esc(p.vendor) + '</div>' +
    '<div class="small muted" style="margin-bottom:6px">A new PO number replaces ' + esc(p.no) + ' (it is cancelled). After approval the vendor gets the new PO by mail, saying it amends and replaces ' + esc(p.no) + '. Rates stay the same.</div>' +
    '<div class="tbl-wrap"><table class="nopage"><tr><th>Item Name</th><th>Item Code</th><th>Job Card</th><th>UOM</th><th class="num">Qty now</th><th class="num">New qty</th></tr>' +
    p.lines.map((l, k) => '<tr><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.material) + '</td><td>' + esc(l.jc_no || '—') + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td class="num"><input data-pqa="' + k + '" type="number" min="0" step="any" value="' + esc(l.qty) + '" style="width:90px"></td></tr>').join('') + '</table></div>' +
    '<table class="jckv"><tr><td class="k">Reason *</td><td class="v"><textarea id="pqaWhy" rows="2" placeholder="e.g. ZF-0010 was short by 10 pcs"></textarea></td></tr></table>' +
    '<div class="dlg-f"><span id="pqaMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Cancel ' + esc(p.no) + ' &amp; send the amended PO for approval</button></div></div>';
  document.body.appendChild(d);
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-x]')) { d.remove(); return; }
    if (!ev.target.closest('[data-ok]')) return;
    const msg = t => { $('#pqaMsg', d).textContent = t; };
    const why = $('#pqaWhy', d).value.trim(); const qs = $$('[data-pqa]', d).map(i => num(i.value));
    if (qs.some(q => q < 0)) return msg('A quantity cannot be below 0.');
    if (!qs.some(q => q > 0)) return msg('At least one line needs a quantity — use Cancel to drop the whole PO.');
    if (qs.every((q, k) => Math.abs(q - num(p.lines[k].qty)) < 1e-9)) return msg('No quantity was changed.');
    if (!why) return msg('Write the reason.');
    const cur = Store.get('purchase_orders', p.id); if (!cur || !poRevisable(cur)) return msg('This PO can no longer be amended.');
    const changes = p.lines.map((l, k) => ({ material: l.material, jc_no: l.jc_no || '', from: num(l.qty), to: qs[k] })).filter(x => Math.abs(x.from - x.to) > 1e-9);
    const np = clone(p); ['cancelled', '_sig', 'approved_by', 'approved_at', 'reject_remark', 'amend_by', 'amend_by_id', 'superseded_by', 'cancel_reason', 'cancelled_at', 'cancelled_by', 'mail_id', 'cancel_mail_id', 'price_changes'].forEach(k => delete np[k]);
    Object.assign(np, { id: uid(), no: fyNo('purchase_orders', 'PO', 3), date: todayYmd(), at: nowIso(), created_at: nowIso(), created_by: ME.name, created_by_id: ME.id, approval: 'Pending',
      lines: p.lines.map((l, k) => Object.assign(clone(l), { qty: qs[k], received: 0, rejected: 0 })).filter(l => num(l.qty) > 0), amend_log: [], edit_log: [], followups: [],
      revised_from: p.no, revised_from_id: p.id, revise_kind: 'qty', revise_reason: why, qty_changes: changes, remarks: ((p.remarks ? p.remarks + ' | ' : '') + 'Amends and replaces PO ' + p.no + ' (quantity changed)').slice(0, 300) });
    Store.put('purchase_orders', np);
    cur.cancelled = true; cur.cancel_reason = 'Quantity amended — replaced by ' + np.no; cur.superseded_by = np.no; cur.cancelled_at = nowIso(); cur.cancelled_by = ME.name;
    Store.put('purchase_orders', cur); poJcRaise(cur, -1);
    audit('po.qty_amended', cur.no, 'replaced by ' + np.no + ' · ' + changes.map(x => x.material + (x.jc_no ? ' (' + x.jc_no + ')' : '') + ' ' + x.from + '→' + x.to).join(', ') + ' · ' + why);
    audit('po.create', np.no, 'quantity amendment of ' + cur.no + ' — waiting for approval');
    try { poInwSync(cur); poInwSync(np); } catch (e) { console.error(e); }
    waSend('po_submitted', np.id); d.remove(); flash(esc(cur.no) + ' cancelled — amended PO ' + esc(np.no) + ' sent for approval. The vendor gets it by mail when it is approved.'); VIEWS.po.render();
  });
};
// Cancel: only an approver, with a reason, and only while nothing has been received or is at the gate
ACTIONS['po-cancel'] = el => {
  if (!requirePerm('purchase', 'edit')) return; if (!canApprove()) { flash('Only an approver can cancel a PO.', 'err'); return; }
  const p = Store.get('purchase_orders', el.dataset.id); if (!p || p.cancelled) return;
  const st = poStatus(p); if (!(st === 'Open' || st === 'Pending Approval' || st === 'Amend')) { flash('A PO with receipts cannot be cancelled — short close it instead.', 'err'); return; }
  if (pendingInwardOf(p.no)) { flash('A gate entry is waiting on this PO — finish or correct it first.', 'err'); return; }
  const owe = typeof brwPoBlock === 'function' ? brwPoBlock(p) : '';
  // material borrowed against this PO has to come back to the lender, so the PO can never be cancelled
  if (owe) { flash('This PO cannot be cancelled — material was borrowed against it and has to come back: ' + esc(owe) + '.', 'err'); return; }
  formDialog('Cancel ' + p.no + ' · ' + p.vendor, [{ k: 'why', l: 'Reason', type: 'textarea', req: true }], 'Cancel PO', v => {
    p.cancelled = true; p.cancel_reason = v.why; p.cancelled_by = ME.name; p.cancelled_at = nowIso(); Store.put('purchase_orders', p);
    try { poInwSync(p); } catch (e) { console.error(e); }
    if (p.approval === 'Approved') poJcRaise(p, -1);
    audit('po.cancel', p.no, v.why + (p.approval === 'Approved' ? ' · was approved — cancellation mailed to ' + p.vendor : '')); VIEWS.po.render();
    // the vendor already got the approved PO: the cancellation goes to them by mail too
    if (p.approval === 'Approved' && typeof poCancelMail === 'function') poCancelMail(p).then(r => { audit('po.cancel_mail', p.no, r); flash(esc(p.no) + ' cancelled · vendor ' + esc(r) + (/^mailed/.test(r) ? '' : ' — inform ' + esc(p.vendor) + ' yourself.'), /^mailed/.test(r) ? '' : 'err'); });
    else flash(esc(p.no) + ' cancelled.');
  }, true);
};
// Short close: the undelivered balance of a partly received PO is closed, so the need can be ordered again
ACTIONS['po-close'] = el => {
  if (!requirePerm('purchase', 'edit')) return; if (!canApprove()) { flash('Only an approver can short close a PO.', 'err'); return; }
  const p = Store.get('purchase_orders', el.dataset.id); if (!p || poStatus(p) !== 'Partial') return;
  if (pendingInwardOf(p.no)) { flash('A gate entry is waiting on this PO — finish it first.', 'err'); return; }
  const owe = typeof brwPoBlock === 'function' ? brwPoBlock(p) : '';
  // material borrowed against this PO has to come back to the lender, so it can never be short closed
  if (owe) { flash('This PO cannot be short closed — material was borrowed against it and has to come back: ' + esc(owe) + '.', 'err'); return; }
  const open = p.lines.map((l, k) => ({ l, k, pen: poLinePending(p, l, k) })).filter(x => x.pen > 0);
  // only a small balance may be written off: 1% of the line's PO qty at most
  const big = open.filter(x => x.pen > num(x.l.qty) * 0.01 + 1e-9);
  if (big.length) { flash('Short close is allowed only when the pending qty is 1% of the PO qty or less. Still pending: ' + big.map(x => esc(x.l.material) + (x.l.jc_no ? ' (' + esc(x.l.jc_no) + ')' : '') + ' ' + qtyFmt(x.pen) + ' of ' + qtyFmt(x.l.qty) + ' (' + Math.round(x.pen * 1000 / Math.max(1, num(x.l.qty))) / 10 + '%)').join(', ') + '.', 'err'); return; }
  formDialog('Short close ' + p.no + ' · ' + p.vendor, [{ k: 'what', l: 'Closing', type: 'static', value: open.map(x => x.l.material + ' ' + qtyFmt(x.pen) + ' ' + (x.l.uom || '')).join(', ') }, { k: 'why', l: 'Reason', type: 'textarea', req: true }], 'Short close', v => {
    open.forEach(x => { x.l.closed = true; x.l.closed_qty = x.pen; x.l.closed_by = ME.name; x.l.closed_at = nowIso(); x.l.closed_why = v.why; });
    Store.put('purchase_orders', p); audit('po.short_close', p.no, open.map(x => x.l.material + ' −' + qtyFmt(x.pen)).join(', ') + ' · ' + v.why);
    flash(esc(p.no) + ' short closed — the closed qty will not be ordered again.'); VIEWS.po.render();
  });
};

VIEWS.netreq = {
  mod: 'purchase', render() {
    const rows = netReqRows();
    const toOrder = rows.filter(r => r.net > 0);
    setMain(subTitle('Net Requirement', 'JC requirement − stock − open PO + min level') +
      '<div class="toolbar"><span class="small"><b>' + toOrder.length + '</b> item(s) to order</span><span class="grow"></span>' + (canRaiseReq() ? '<button class="btn" data-act="prq-new">+ Create Requirement</button>' : '') + (can('purchase', 'edit') ? '<a class="btn primary" data-act="netreq-po">+ New PO</a>' : '') + '</div>' +
      '<div class="tbl-wrap"><table><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th>JC No</th><th>Brand</th><th>Article</th><th>Colour</th><th>Supplier</th><th class="num">JC Balance</th><th class="num">Total JC Requirement</th><th class="num">Stock</th><th class="num">Open PO</th><th class="num">Min Level</th><th class="num">Net Requirement</th></tr>' +
      (rows.length ? rows.map(r => (r.jcs.length ? r.jcs : [{ jc: '', bal: 0, supplier: Array.from(r.suppliers)[0] || '' }]).map((x, i) => '<tr class="' + (i === 0 ? 'bomfirst' : '') + (r.net > 0 ? '' : ' muted') + '"><td><b>' + esc(r.material) + '</b></td><td>' + esc(r.name) + '</td><td>' + esc(r.uom) + '</td><td>' + esc(x.jc) + '</td><td>' + esc(x.brand || '') + '</td><td>' + esc(x.article || '') + '</td><td>' + esc(x.colour || '') + '</td><td>' + esc(x.supplier || '') + '</td><td class="num">' + (x.jc ? qtyFmt(x.bal) : '') + '</td>' +
        '<td class="num">' + qtyFmt(r.demand) + '</td><td class="num">' + qtyFmt(r.stock) + '</td><td class="num">' + qtyFmt(r.openPo) + '</td><td class="num">' + (r.min ? qtyFmt(r.min) : '') + '</td><td class="num"><b' + (r.net > 0 ? ' class="late-txt"' : '') + '>' + qtyFmt(r.net) + '</b></td></tr>').join('')).join('')
        : '<tr><td colspan="14" class="empty">No open JC requirement</td></tr>') + '</table></div>');
  }
};
ACTIONS['netreq-po'] = () => { PO_UI.form = true; PO_UI.mode = 'jc'; go('po'); };

VIEWS.sourcing = {
  mod: 'purchase', render() {
    masterView({
      col: 'sourcing', mod: 'purchase', title: 'Sourcing', view: VIEWS.sourcing, sort: 'material', paste: true,
      cols: [{ k: 'material', l: 'Material', w: 140, upper: true }, { k: 'vendor', l: 'Vendor', opts: () => [{ v: '', l: '' }].concat(vendorNames().map(n => ({ v: n, l: n }))) }, { k: 'moq', l: 'MOQ', type: 'number', w: 80 }, { k: 'lead_days', l: 'Lead days', type: 'number', w: 80 }, { k: 'remark', l: 'Remark' }],
      normalize: d => { const v = vendorBy(d.vendor); if (v) d.vendor = v.name; const m = matBy(d.material); if (m) d.material = m.code; },
      validate: d => !String(d.material || '').trim() ? 'Material is required.' : !matBy(d.material) ? 'Material ' + d.material + ' is not in the item master.' :
        !String(d.vendor || '').trim() ? 'Vendor is required.' : !vendorBy(d.vendor) ? 'Vendor ' + d.vendor + ' is not in the Vendors master \u2014 add the vendor first.' :
        (Store.all('sourcing').some(x => x.id !== d.id && norm(x.material) === norm(d.material) && norm(x.vendor) === norm(d.vendor)) ? 'This material+vendor already exists.' : '')
    });
    $('#main').insertAdjacentHTML('beforeend', '');
  }
};

VIEWS.followup = {
  mod: 'purchase', render() {
    const edit = can('purchase', 'edit');
    const rows = openPOs().map(p => { const f = (p.followups || []).slice(-1)[0]; return { p, f }; })
      .sort((a, b) => ((a.f && a.f.next) || '0') < ((b.f && b.f.next) || '0') ? -1 : 1);
    let h = '<div class="tbl-wrap"><table class="bomflat"><tr><th>PO No</th><th>Vendor</th><th class="num">Pending Qty</th><th>Expected</th><th>Last Followup</th><th>Followup By</th><th>Followup Date</th><th>Next Followup</th>' + (edit ? '<th>New Followup</th><th>Next Date</th><th></th>' : '') + '</tr>' +
      (rows.length ? rows.map(x => '<tr><td><b>' + esc(x.p.no) + '</b></td><td>' + esc(x.p.vendor) + '</td><td class="num">' + qtyFmt(poPending(x.p)) + '</td><td class="' + (x.p.expected < todayYmd() ? 'late-txt' : '') + '">' + fmtD(x.p.expected) + '</td>' +
        '<td>' + (x.f ? esc(x.f.note) : '') + '</td><td>' + (x.f ? esc(x.f.by) : '') + '</td><td>' + (x.f ? fmtD(x.f.at) : '') + '</td><td class="' + (x.f && x.f.next && x.f.next <= todayYmd() ? 'late-txt' : '') + '">' + (x.f ? fmtD(x.f.next) : '') + '</td>' +
        (edit ? '<td><input data-fu-note style="min-width:160px"></td><td><input data-fu-next type="date" style="width:130px"></td><td><button class="btn sm" data-act="fu-save" data-id="' + esc(x.p.id) + '">Save</button></td>' : '') + '</tr>').join('') : '<tr><td colspan="11" class="empty">No open POs</td></tr>') + '</table></div>';
    setMain(h);
  }
};
ACTIONS['fu-save'] = el => {
  const tr = el.closest('tr'); const note = $('[data-fu-note]', tr).value.trim(); const next = $('[data-fu-next]', tr).value;
  if (!note) { flash('Enter a followup note.', 'err'); return; }
  const p = Store.get('purchase_orders', el.dataset.id);
  p.followups = p.followups || []; p.followups.push({ at: todayYmd(), by: ME.name, note, next });
  Store.put('purchase_orders', p); audit('po.followup', p.no, note); flash('Followup saved.'); VIEWS.followup.render();
};

/* ================= MERCHANT: job cards ================= */
const JC_UI = { f: 'open', form: false, open: null };
let JCF = null;   // job card form state
function jcOrderLine(o, idx) { return (o.lines || [])[idx] || {}; }
// the same article can have a BOM for more than one brand: only the order's brand (or a BOM with no brand) may load
const bomFinal = b => !b.status || b.status === 'Final';   // BOMs made before approval existed carry no status
function jcBomFor(article, colour, brand, style, orPending) {
  let all = Store.all('boms').filter(x => norm(x.article) === norm(article) && (bomFinal(x) || (orPending && x.status === 'Pending')));
  if (brand) all = all.filter(x => !x.brand || norm(x.brand) === norm(brand));
  const rank = x => (brand && x.brand && norm(x.brand) === norm(brand) ? 8 : 0) + (colour && x.colour && norm(x.colour) === norm(colour) ? 4 : 0) + (style && x.style && norm(x.style) === norm(style) ? 2 : 0);
  return all.sort((p, q) => rank(q) - rank(p) || (q.version || 0) - (p.version || 0))[0] || null;
}
VIEWS.jobcards = {
  mod: 'merchant', render(param) {
    const edit = can('merchant', 'edit');
    if (param && edit && JC_UI.pick !== param) { JC_UI.pick = param; JC_UI.form = true; }
    const bs = brandScope(); const rows = Store.all('job_cards').filter(j => brandOk(j.brand, bs)).sort((a2, b2) => b2.no < a2.no ? -1 : 1).filter(j => JC_UI.f === 'all' || (JC_UI.f === 'open' ? j.status !== 'Closed' : j.status === 'Closed'));
    let h = subTitle('Job Card', 'format: ZF-0001') + '<div class="toolbar">' + seg('f', [{ v: 'open', l: 'Open' }, { v: 'closed', l: 'Closed' }, { v: 'all', l: 'All' }], JC_UI.f) + '<span class="grow"></span>' + (edit ? newBtn('New job card', 'jc-new') : '') + '</div>';
    if (JC_UI.form && edit) h += jcForm();
    h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>JC No</th><th>JC Date</th><th>Order</th><th>Brand</th><th>Article</th><th>Style</th><th>Colour</th><th class="num">Qty</th><th>Material</th><th>Corrections</th><th>Status</th><th>By</th><th></th></tr>' +
      (rows.length ? rows.map(j => {
        const oc = (j.corrections || []).filter(x => !x.resolved).length;
        const L = j.lines || []; const req = L.reduce((s2, l) => s2 + num(l.required), 0);
        const iss = L.reduce((s2, l) => s2 + Math.min(num(l.required), issuedToJc(j.no, l.material)), 0);
        const ready = req ? Math.round(iss / req * 100) : null;
        let row = '<tr class="click" data-act="jc-toggle" data-id="' + esc(j.id) + '"><td><b>' + esc(j.no) + '</b></td><td>' + fmtD(j.at) + '</td><td>' + esc(j.order_no || '') + '</td><td>' + esc(j.brand) + '</td><td>' + esc(j.article) + '</td><td>' + esc(j.style || '') + '</td><td>' + esc(j.colour || '') + '</td><td class="num">' + qtyFmt(j.qty) + '</td>' +
          '<td>' + (ready == null ? '<span class="late-txt small">No BOM</span>' : '<span class="' + (ready >= 100 ? 'st Done' : 'small') + '">' + ready + '% issued</span>') + '</td>' +
          '<td>' + (oc ? '<span class="late-txt">' + oc + ' open</span>' : (j.corrections || []).length ? (j.corrections || []).length : '—') + '</td><td>' + stHtml(j.status === 'Closed' ? 'Done' : 'Pending').replace('>Done<', '>Closed<').replace('>Pending<', '>Open<') + '</td>' +
          '<td>' + esc(j.by || '') + '</td><td class="right">' + (edit && j.status !== 'Closed' ? '<button class="btn sm" data-act="jc-close" data-id="' + esc(j.id) + '" data-confirm="Close JC?">Close</button>' : '') + '</td></tr>';
        if (JC_UI.open === j.id) row += '<tr class="inline-form"><td colspan="13">' + jcDetail(j) + '</td></tr>';
        return row;
      }).join('') : '<tr><td colspan="13" class="empty">No job cards</td></tr>') + '</table></div>';
    setMain(h);
    onSeg(e => {
      if (e.target.dataset.seg === 'f') { JC_UI.f = e.detail; VIEWS.jobcards.render(); return; }
    });
    if (JC_UI.form) jcFormWire();
    if (param && JC_UI.form && $('#jfJc') && !$('#jfJc').value) { const i2 = $('#jfJc'); i2.value = String(param).toUpperCase(); i2.dispatchEvent(new Event('change', { bubbles: true })); }
  }
};
function jcDetail(j) {
  // Screen view mirrors the printed Job Card exactly; procurement numbers follow below.
  let h = jcDocHtml(j);
  const L = j.lines || [];
  if (!L.length) h += '<div class="muted small" style="margin:6px 0">No BOM was found — create the BOM in Development, then recreate the JC.</div>';
  if (L.length) {
    h += '<h2>Material Status</h2><table style="max-width:860px;margin:4px 0"><tr><th>Item</th><th>Code</th><th class="num">Req.Qty</th><th class="num">PO raised</th><th class="num">Transit</th><th class="num">Reserved</th><th class="num">Issued (net)</th><th class="num">Balance to issue</th></tr>' +
      L.map(l => { const issd = issuedToJc(j.no, l.material); const pen = Math.max(0, num(l.required) - issd); const m = matBy(l.material) || {}; return '<tr><td>' + esc(m.name || l.material) + '</td><td>' + esc(l.material) + '</td><td class="num">' + qtyFmt(l.required) + '</td><td class="num">' + qtyFmt(l.po_raised) + '</td><td class="num muted">' + qtyFmt(transitOf(l.material)) + '</td><td class="num">' + qtyFmt(reservedOf(l.material, j.no)) + '</td><td class="num">' + qtyFmt(issd) + '</td><td class="num ' + (pen ? 'late-txt' : '') + '">' + (pen ? qtyFmt(pen) : '—') + '</td></tr>'; }).join('') + '</table>';
  }
  const pp = pptOf(j.brand, j.article);
  h += '<div class="toolbar noprint" style="margin:8px 0 2px"><button class="btn sm primary" data-act="print-jc" data-id="' + esc(j.id) + '">Print Job Card</button>' +
    (pp ? '<button class="btn sm" data-act="ppt-open" data-p="' + esc(pp.path) + '">Packaging PPT</button>' : '<span class="small late-txt">Packaging PPT missing</span>') + '</div>';
  return h;
}
function jcForm() {
  // JC picker: every open order line's JC number that has no job card yet
  const used = new Set(Store.all('job_cards').map(j => norm(j.no)));
  const bs = brandScope(); const picks = Store.all('orders').filter(o => brandOk(o.customer_name, bs) && orderState(o).open)
    .flatMap(o => (o.lines || []).filter(l => l.jc_no && !used.has(norm(l.jc_no)))
      .map(l => '<option value="' + esc(l.jc_no) + '">' + esc(o.customer_name + ' · ' + l.article + (l.colour ? ' ' + l.colour : '') + ' · ' + qtyFmt(l.qty)) + '</option>')).join('');
  return '<div class="card"><div class="card-b"><datalist id="dlJcPick">' + picks + '</datalist>' +
    '<input type="hidden" id="jfOrd"><input type="hidden" id="jfLine"><input type="hidden" id="jfNo">' +
    '<div class="jcdoc"><div class="jcban">JOB CARD</div><div class="jcmid">' +
    '<div class="jcl"><table class="jckv" id="jfDetails">' + jcfDetailRows() + '</table></div>' +
    '<label class="jcph jcph-form" title="Click to add the product photo"><span id="jfPhotoTag">PRODUCT PHOTO</span><input type="file" id="jfPhoto" accept="image/*" style="display:none"></label>' +
    '<div class="jcr"><table id="jfSizes" class="jcszt"><tr class="hd"><th>Order No</th><th>Order Date</th><th>SIZE</th><th>Act.Ord</th><th>With 2% Extra</th></tr>' +
    Array.from({ length: 10 }, (x, i) => jcfSizeRow('', '', i === 3 ? 'status' : i === 5 ? 'rem' : '')).join('') +
    '<tr id="jfSzTotal" class="tt"><td></td><td>Total</td><td></td><td id="jfActT">0</td><td id="jfExtT">0</td></tr></table>' +
    '<div class="noprint" style="margin-top:4px"><a class="small" data-act="jcf-size">+ size row</a> <span id="jfSzMsg" class="small"></span></div></div></div></div>' +
    '<h2>Material Requirements BOM</h2><div class="toolbar"><a class="small" data-act="jcf-bomrow">+ Add</a><a class="small" data-act="jcf-paste">Bulk Paste</a><span id="jfBomTag" class="muted small"></span></div>' +
    '<div id="jfPasteBox" class="hidden" style="margin-bottom:6px"><textarea id="jfPaste" rows="5" class="mono" placeholder="PROCESS | SECTION | ITEM NAME | NORMS | SUPPLIER  (one row per line; separate with Tab or | — Excel/Sheets paste works directly. Item name alone also works.)"></textarea> <button class="btn sm" data-act="jcf-paste-go">Import</button></div>' +
    dlMat('dlMatJc') + dlVendor() +
    '<div class="jcdoc"><table id="jfBom" class="jcbom"><tr class="hd"><th style="width:36px">Sr No</th><th style="width:100px">Process</th><th style="width:110px">Section</th><th style="width:120px">Item Category</th><th>Item Name</th><th style="width:90px">Item Code</th><th style="width:60px">Uom</th><th style="width:85px">Norms</th><th style="width:90px">Required Qty</th><th style="width:90px" title="Free stock right now — this much gets reserved for this job card on save">Free now</th><th style="width:150px">Supplier</th><th style="width:26px"></th></tr></table></div>' +
    '</div><div class="card-f"><button class="btn primary" data-save data-act="jc-save">Submit Job Card</button><button class="btn" data-act="jc-new">Close</button><span id="njMsg" class="small"></span></div></div>';
}
function jcfSizeRow(size, act, sp) {
  const c0 = sp === 'rem' ? '<input id="jfRem" autocomplete="off">'
    : sp === 'status' ? '<select id="jfStatus"><option value="NA">NA</option><option>ONLINE</option><option>OFFLINE</option></select>' : '';
  return '<tr data-szrow><td data-c0>' + c0 + '</td><td data-c1></td><td><input data-sz="size" value="' + esc(size || '') + '"></td><td><input data-sz="act" type="number" min="0" value="' + esc(act || '') + '"></td><td data-sz-ext></td></tr>';
}
// Left details table; row 1 holds the JC picker — selecting a JC number fills the whole document
function jcfDetailRows(o, l, jc) {
  o = o || {}; l = l || {};
  const mean = (l.sizes && l.sizes.length) ? l.sizes[Math.floor((l.sizes.length - 1) / 2)].size : '';
  const rows = [['JOB CARD', '<input id="jfJc" list="dlJcPick" placeholder="Select JC No…" value="' + esc(jc || '') + '" autocomplete="off">'],
    ['Date', esc(o.order_date ? fmtD(o.order_date) : '')], ['Brand', esc(o.customer_name || '')], ['Style Name', esc(l.style || '')], ['Colour', esc(l.colour || '')], ['Gender', esc(l.gender || '')],
    ['Category', esc(o.category || '')], ['Last/Tooling', esc(o.tooling_no || '')], ['Mean Size', esc(mean)], ['Article', esc(l.article || '')], ['Size Run', esc(l.size_run || l.size || '')], ['Style Code/No.', o.id ? 'NA' : '']];
  return rows.map(([k, v], i) => '<tr><td class="k">' + k + '</td><td class="v' + (i === 0 ? ' b' : '') + '">' + v + '</td></tr>').join('');
}
// Mirror the printed size panel: Order No/Date on row 1, channel on row 4, packing (highlighted)
// on row 6, and filler rows so the box always holds at least 10 lines.
function jcfDecorate() {
  if (!$('#jfSizes')) return;
  const o = Store.all('orders').find(x => norm(x.no) === norm(($('#jfOrd') || {}).value || '')) || {};
  const li = num(($('#jfLine') || {}).value); const l = o.lines ? jcOrderLine(o, li) : {};
  // the packaging PPT of this article must be there before the job card can be made
  const msg = $('#njMsg');
  if (msg && l && l.article) { const pp = pptOf(o.customer_name, l.article); msg.innerHTML = pp ? '<span class="ok-txt">Packaging PPT: ' + esc(pp.name) + '</span>' : '<span class="late-txt">Packaging PPT for ' + esc(l.article) + ' is not uploaded yet — the job card cannot be saved until it is (Merchant → Packaging PPT).</span>'; }
  $$('#jfSizes tr[data-szrow]').forEach((tr, i) => {
    const c0 = $('[data-c0]', tr), c1 = $('[data-c1]', tr);
    c1.textContent = ''; c0.classList.remove('hl'); c1.classList.remove('hl');
    if (i === 5) {
      // remarks are typed right here, in the highlighted packing cell — same as the print
      const inp = $('#jfRem', c0);
      if (inp) inp.placeholder = l.pack ? l.pack.toUpperCase() + ' PACKING' : 'REMARKS…';
      c0.classList.add('hl'); c1.classList.add('hl');
      return;
    }
    if (i === 3) {
      // the channel/status dropdown lives here; NA shows the order's channel, same as the print
      const st = $('#jfStatus', c0);
      if (st && st.options[0]) st.options[0].text = (o.channel || 'NA').toUpperCase();
      return;
    }
    c0.textContent = '';
    if (i === 0) { c0.textContent = ($('#jfNo') || {}).value || ''; c1.textContent = o.order_date ? fmtD(o.order_date) : ''; }
  });
}
document.addEventListener('input', e => { if (e.target.id === 'jfRem' && window.JCF) JCF.rem = e.target.value; });
// item names typed in a BOM / job card must be in the Item master exactly — "Pen 2" for "Pen" is refused, not dropped
function badItemRows(trs, sel) {
  return trs.map((tr, i) => { const v = ($(sel, tr) || {}).value || ''; return v.trim() && !matBy(v) ? 'row ' + (i + 1) + ' "' + v.trim() + '"' : ''; }).filter(Boolean);
}
function jcfBomRow(l) {
  l = l || {}; const m = matBy(l.material) || {};
  // a size-wise line is tied to one size of the order and takes that size's quantity
  const z = String(l.size || m.size || '');
  return '<tr data-bomrow' + (z ? ' data-size="' + esc(z) + '"' : '') + '><td class="c" data-idx></td><td><input data-b="process" value="' + esc(l.process || '') + '"></td><td><input data-b="section" value="' + esc(l.section || '') + '"></td><td><input data-b="category" list="dlCatJc" value="' + esc(l.category || m.group || '') + '"></td>' +
    (z ? '<td><div class="jcnamecell"><input data-b="mat" list="dlMatJc" value="' + esc(m.name || l.material || '') + '"><span class="szbadge">Size ' + esc(z) + '</span></div></td>'
      : '<td><input data-b="mat" list="dlMatJc" value="' + esc(m.name || l.material || '') + '"></td>') + '<td class="c muted" data-b-code>' + esc(l.material || '') + '</td><td class="c muted" data-b-uom>' + esc(l.uom || m.uom || '') + '</td>' +
    '<td><input data-b="norms" type="number" min="0" step="any" class="right" value="' + esc(l.norms || l.qty || '') + '"></td><td class="c" data-b-req>0</td><td class="c" data-b-free></td><td>' + vendorSel('data-b="supplier"', l.supplier || '') + '</td><td class="c"><a data-act="jcf-bom-del" title="Remove">×</a></td></tr>';
}
// required qty = the order qty itself (no extra), shared over the sizes as entered
function jcExtraSplit(acts) {
  const tot = acts.reduce((a, v) => a + Math.max(0, num(v)), 0); const want = Math.ceil(tot - 1e-9);
  const raw = acts.map(v => Math.max(0, num(v))); const base = raw.map(v => Math.floor(v + 1e-9)); let left = want - base.reduce((a, v) => a + v, 0);
  raw.map((v, i) => ({ i, f: v - base[i] })).filter(x => acts[x.i] > 0).sort((a, b) => b.f - a.f).forEach(x => { if (left > 0) { base[x.i] += 1; left--; } });
  return base.map((v, i) => acts[i] > 0 ? v : 0);
}
/* ---- size-wise items on a job card ----
   A sole or a silicon patta is a different item for every shoe size. Put one on a job card and it
   opens into one line per size of the order, each taking that size's own quantity. A size the order
   does not have cannot be put on the card at all. */
function jcfSizedExpand(tr, mt) {
  const zs = jcfSizeNow();
  if (!zs.length) { flash('Fill the size rows first — a size-wise item takes its quantity from the order sizes.', 'err'); return false; }
  const runs = zs.map(z => String(z.size));
  // the order's size run decides: a sole for a size this order does not make has no business here
  if (!runs.some(x => x === String(mt.size))) {
    flash('Size ' + esc(mt.size) + ' is not in this order — it runs ' + esc(runs.join(', ')) + '.', 'err');
    return false;
  }
  const missing = runs.filter(z => !sizeSibling(mt.size_key, z));
  if (missing.length) {
    flash('This item has no size ' + esc(missing.join(', ')) + '. Make the missing size(s) in Development → Item Creation first.', 'err');
    return false;
  }
  const keep = {
    process: $('[data-b="process"]', tr).value.trim(), section: $('[data-b="section"]', tr).value.trim(),
    category: $('[data-b="category"]', tr).value.trim() || mt.group || '',
    norms: num($('[data-b="norms"]', tr).value) || 1, supplier: $('[data-b="supplier"]', tr).value.trim()
  };
  // one line per size, in size order, each already pointing at that size's own item
  const html = runs.map(z => { const sib = sizeSibling(mt.size_key, z); return jcfBomRow(Object.assign({}, keep, { material: sib.code, uom: sib.uom, size: z })); }).join('');
  tr.insertAdjacentHTML('afterend', html);
  tr.remove();
  flash(runs.length + ' size(s) added for ' + esc(mt.size_base || mt.name) + ' — quantity comes from each size of the order.');
  return true;
}
// a line already tied to a size must keep pointing at that size's item
function jcfSizedCheck(tr, mt) {
  const z = tr.dataset.size;
  if (String(mt.size || '') === String(z)) return true;
  flash('This line is for size ' + esc(z) + '. Pick the size ' + esc(z) + ' item, or remove the line.', 'err');
  return false;
}
// a BOM loaded from Development may name a size-wise item: open it into the order's sizes
function jcfExpandAll() {
  let n = 0;
  $$('#jfBom tr[data-bomrow]').forEach(tr => {
    if (tr.dataset.size) return;
    const mt = matBy($('[data-b="mat"]', tr).value);
    if (!mt || !isSizedMat(mt)) return;
    const zs = jcfSizeNow().map(z => String(z.size));
    if (!zs.length || zs.some(z => !sizeSibling(mt.size_key, z))) return;
    const keep = {
      process: $('[data-b="process"]', tr).value.trim(), section: $('[data-b="section"]', tr).value.trim(),
      category: $('[data-b="category"]', tr).value.trim() || mt.group || '',
      norms: num($('[data-b="norms"]', tr).value) || 1, supplier: $('[data-b="supplier"]', tr).value.trim()
    };
    tr.insertAdjacentHTML('afterend', zs.map(z => { const sib = sizeSibling(mt.size_key, z); return jcfBomRow(Object.assign({}, keep, { material: sib.code, uom: sib.uom, size: z })); }).join(''));
    tr.remove(); n++;
  });
  return n;
}
// the size rows as they stand, each with its own quantity
function jcfSizeNow() {
  const rows = $$('#jfSizes tr[data-szrow]');
  const exs = jcExtraSplit(rows.map(tr => num($('[data-sz="act"]', tr).value)));
  return rows.map((tr, n) => ({ size: $('[data-sz="size"]', tr).value.trim().toUpperCase(), act: num($('[data-sz="act"]', tr).value), ext: exs[n] })).filter(z => z.size && z.act > 0);
}
function jcfRecalc() {
  let act = 0, ext = 0;
  const rows = $$('#jfSizes tr[data-szrow]'); const exs = jcExtraSplit(rows.map(tr => num($('[data-sz="act"]', tr).value)));
  rows.forEach((tr, n) => { const a2 = num($('[data-sz="act"]', tr).value); const e2 = exs[n]; $('[data-sz-ext]', tr).textContent = a2 ? qtyFmt(e2) : ''; act += a2; ext += a2 ? e2 : 0; });
  $('#jfActT').textContent = qtyFmt(act); $('#jfExtT').textContent = qtyFmt(ext);
  const o = Store.all('orders').find(x => norm(x.no) === norm(($('#jfOrd') || {}).value || ''));
  const li = num(($('#jfLine') || {}).value); const oq = o ? num(jcOrderLine(o, li).qty) : 0;
  $('#jfSzMsg').innerHTML = oq && act !== oq ? '<span class="late-txt">Act total ' + qtyFmt(act) + ' ≠ order qty ' + qtyFmt(oq) + '</span>' : (oq ? '<span class="st Done">Act = order qty</span>' : '');
  const zn = jcfSizeNow();
  $$('#jfBom tr[data-bomrow]').forEach((tr, i2) => {
    $('[data-idx]', tr).textContent = i2 + 1;
    const n = num($('[data-b="norms"]', tr).value);
    const z = tr.dataset.size;
    const basis = z ? ((zn.find(x => String(x.size) === String(z)) || {}).ext || 0) : ext;
    const reqQ = n && basis ? qWhole(n * basis) : 0; $('[data-b-req]', tr).textContent = qtyFmt(reqQ);
    const fc = $('[data-b-free]', tr); if (fc) { const mt = matBy($('[data-b="mat"]', tr).value); const fr = mt && typeof mtFreeNow === 'function' ? mtFreeNow(mt.code) : 0; fc.innerHTML = mt ? '<span class="' + (fr >= reqQ && reqQ > 0 ? 'ok-txt' : fr > 0 ? 'pend-txt' : 'late-txt') + '">' + qtyFmt(fr) + '</span>' : ''; }
  });
  jcfDecorate();
  return { act, ext };
}
function jcFormWire() {
  const m = $('#main');
  m.insertAdjacentHTML('beforeend', '<datalist id="dlCatJc">' + itemCats().map(c => '<option>' + c + '</option>').join('') + '</datalist>');
  m.addEventListener('input', e => { if (e.target.closest('#jfSizes') || e.target.closest('#jfBom')) jcfRecalc(); });
  m.addEventListener('change', e => {
    if (e.target.id === 'jfJc') {
      const jc = e.target.value.trim().toUpperCase();
      const o = Store.all('orders').find(x => (x.lines || []).some(l2 => norm(l2.jc_no) === norm(jc)));
      if (!o) { if (jc) flash('No open order line has JC ' + esc(jc) + '.', 'err'); return; }
      if (Store.all('job_cards').some(x => norm(x.no) === norm(jc))) { flash('Job card ' + esc(jc) + ' already exists.', 'err'); return; }
      $('#jfOrd').value = o.no;
      $('#jfLine').value = o.lines.findIndex(l2 => norm(l2.jc_no) === norm(jc));
      $('#jfNo').value = jc;
      // the details table holds this very input, so let the change event finish before it is rebuilt
      setTimeout(jcfFillFromOrder, 0);
    }
    if (e.target.id === 'jfPhoto') readImg(e.target.files[0], src => { JCF.photo = src; $('#jfPhotoTag').innerHTML = '<img src="' + src + '">'; });
    if (e.target.dataset.b === 'mat') {
      const mt = matBy(e.target.value); const tr = e.target.closest('tr');
      if (mt) { e.target.value = mt.name; $('[data-b-code]', tr).textContent = mt.code; $('[data-b-uom]', tr).textContent = mt.uom; const c = $('[data-b="category"]', tr); if (!c.value) c.value = mt.group || ''; }
      else { $('[data-b-code]', tr).textContent = ''; $('[data-b-uom]', tr).textContent = ''; }
      // A size-wise item opens into every size of the order; one already on a size just has to match it.
      // The row is replaced, so this waits for the change event to finish — removing the field being
      // edited from under the browser upsets it.
      if (mt && isSizedMat(mt)) {
        setTimeout(() => {
          if (!tr.isConnected) return;
          const ok = tr.dataset.size ? jcfSizedCheck(tr, mt) : jcfSizedExpand(tr, mt);
          if (!ok && !tr.dataset.size && tr.isConnected) { $('[data-b="mat"]', tr).value = ''; $('[data-b-code]', tr).textContent = ''; $('[data-b-uom]', tr).textContent = ''; }
          jcfRecalc();
        }, 0);
        return;
      }
      jcfRecalc();
    }
  });
  JCF = { photo: '', rem: '' };
  excelGrid($('#jfBom'), { rowSel: 'tr[data-bomrow]', addRow: () => $('#jfBom').insertAdjacentHTML('beforeend', jcfBomRow()), importText: jcfImportText });
  m.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && $('#jfBom')) { e.preventDefault(); ACTIONS['jc-save'](); } });
  jcfRecalc();
}
function jcfFillFromOrder() {
  const o = Store.all('orders').find(x => norm(x.no) === norm($('#jfOrd').value)); if (!o) return;
  const li = num($('#jfLine').value); const l = jcOrderLine(o, li);
  if ($('#jfNo')) $('#jfNo').value = l.jc_no || jcNo();
  $('#jfDetails').innerHTML = jcfDetailRows(o, l, l.jc_no || jcNo());
  // sizes go into the fixed rows (extra rows only beyond 10)
  const szl = (l.sizes && l.sizes.length) ? l.sizes : [{ size: l.size || '', qty: l.qty || '' }];
  while ($$('#jfSizes tr[data-szrow]').length < szl.length) $('#jfSzTotal').insertAdjacentHTML('beforebegin', jcfSizeRow('', '', false));
  $$('#jfSizes tr[data-szrow]').forEach((tr, i) => {
    $('[data-sz="size"]', tr).value = szl[i] ? szl[i].size : '';
    $('[data-sz="act"]', tr).value = szl[i] ? (szl[i].qty || '') : '';
  });
  // BOM auto-load
  const b = jcBomFor(l.article, l.colour, o.customer_name || o.brand || '', l.style || '');
  $$('#jfBom tr[data-bomrow]').forEach(tr => tr.remove());
  if (b) { b.lines.forEach(x => $('#jfBom').insertAdjacentHTML('beforeend', jcfBomRow(x))); $('#jfBomTag').textContent = 'Auto-loaded from BOM (' + (b.brand ? b.brand + ' · ' : '') + b.article + (b.colour ? ' ' + b.colour : '') + ' v' + b.version + ', ' + b.lines.length + ' items)'; if (!JCF.photo && phHas('boms', b)) phGet('boms', b.id).then(ph => { if (ph && !JCF.photo) { JCF.photo = ph; const t = $('#jfPhotoTag'); if (t) t.innerHTML = '<img src="' + ph + '">'; } }); }
  else { $('#jfBom').insertAdjacentHTML('beforeend', jcfBomRow()); $('#jfBomTag').textContent = ''; flash('No approved Development BOM for this article — fill the rows manually, or get the BOM approved by the Development Head.', 'err'); }
  const grew = jcfExpandAll();   // size-wise items open into one line per size of this order
  if (grew) $('#jfBomTag').textContent += (($('#jfBomTag').textContent ? ' · ' : '') + grew + ' size-wise item(s) opened per size');
  jcfRecalc();
}
ACTIONS['jcf-size'] = () => { $('#jfSzTotal').insertAdjacentHTML('beforebegin', jcfSizeRow()); jcfRecalc(); };
ACTIONS['jcf-size-del'] = el => { el.closest('tr').remove(); jcfRecalc(); };
ACTIONS['jcf-bomrow'] = () => { $('#jfBom').insertAdjacentHTML('beforeend', jcfBomRow()); jcfRecalc(); };
ACTIONS['jcf-bom-del'] = el => { el.closest('tr').remove(); jcfRecalc(); };
ACTIONS['jcf-paste'] = () => $('#jfPasteBox').classList.toggle('hidden');
function jcfImportText(text) {
  let ok = 0, bad = [], badSup = [];
  const matOf = c => Store.all('materials').find(x => norm(x.name) === norm(c) || norm(x.code) === norm(c));
  text.split(/\r?\n/).forEach(line => {
    const cells = line.split(/\t|\s*\|\s*/).map(x => x.trim());
    if (!cells.join('')) return;
    // find the item-name cell; cells before it are Process, Section; after it Norms (number) and Supplier
    const mi = cells.findIndex(c => c && matOf(c));
    if (mi < 0) { bad.push(cells.find(Boolean) || line.trim()); return; }
    const m = matOf(cells[mi]);
    const before = cells.slice(0, mi), after = cells.slice(mi + 1);
    const isNum = c => /^\d*\.?\d+$/.test(c);
    const ni = after.findIndex(isNum);
    $('#jfBom').insertAdjacentHTML('beforeend', jcfBomRow({
      process: before[0] || '', section: before[1] || '',
      material: m.code, uom: m.uom,
      norms: ni >= 0 ? after[ni] : '',
      supplier: supplierOf(after.find((c, k) => k !== ni && c && !isNum(c)) || '', badSup)
    })); ok++;
  });
  if (ok) $$('#jfBom tr[data-bomrow]').forEach(tr => { if (!$('[data-b="mat"]', tr).value.trim() && !$('[data-b="norms"]', tr).value) tr.remove(); });
  jcfRecalc();
  flash(ok + ' items imported.' + (bad.length ? ' Not matched: ' + esc(bad.join(', ')) : '') + (badSup.length ? ' Supplier left blank, not in Vendors: ' + esc(Array.from(new Set(badSup)).join(', ')) : ''), (bad.length || badSup.length) ? 'err' : '');
}
ACTIONS['jcf-paste-go'] = () => { $('#jfPasteBox').classList.add('hidden'); jcfImportText($('#jfPaste').value); };
ACTIONS['jc-new'] = () => { JC_UI.form = !JC_UI.form; VIEWS.jobcards.render(); };
ACTIONS['jc-toggle'] = (el, ev) => { if (ev.target.closest('button')) return; JC_UI.open = JC_UI.open === el.dataset.id ? null : el.dataset.id; VIEWS.jobcards.render(); };
ACTIONS['jc-save'] = () => {
  if (!requirePerm('merchant', 'edit')) return;
  const o = Store.all('orders').find(x => norm(x.no) === norm($('#jfOrd').value));
  if (!o || $('#jfLine').value === '') { $('#njMsg').innerHTML = '<span class="late-txt">Select a JC No in the JOB CARD field first.</span>'; return; }
  const l = jcOrderLine(o, num($('#jfLine').value));
  const badItem = badItemRows($$('#jfBom tr[data-bomrow]'), '[data-b="mat"]');
  if (badItem.length) { $('#njMsg').innerHTML = '<span class="late-txt">Not in the Item master: ' + esc(badItem.join(', ')) + ' — select the item from the list; names cannot be typed or changed here.</span>'; return; }
  // a job card needs the article's packaging PPT
  if (!pptOf(o.customer_name, l.article)) { $('#njMsg').innerHTML = '<span class="late-txt">Packaging PPT for ' + esc(l.article) + ' is not uploaded yet — Merchant → Packaging PPT. The job card can be made once it is there.</span>'; return; }
  const { act, ext } = jcfRecalc();
  if (act !== num(l.qty)) { $('#njMsg').innerHTML = '<span class="late-txt">Act.Ord total (' + qtyFmt(act) + ') must equal order qty (' + qtyFmt(l.qty) + ').</span>'; return; }
  const acts = $$('#jfSizes tr[data-szrow]').map(tr => num($('[data-sz="act"]', tr).value)); const exs = jcExtraSplit(acts);
  const sizes = $$('#jfSizes tr[data-szrow]').map((tr, n) => ({ size: $('[data-sz="size"]', tr).value.trim().toUpperCase(), act: acts[n], extra: exs[n] })).filter(x => x.act > 0);
  const dupJc = Store.all('job_cards').find(x => norm(x.order_no) === norm(o.no) && (norm(x.no) === norm(l.jc_no || '') || (norm(x.article) === norm(l.article) && norm(x.colour || '') === norm(l.colour || ''))));
  if (dupJc) { $('#njMsg').innerHTML = '<span class="late-txt">This order line already has job card ' + esc(dupJc.no) + '.</span>'; return; }
  const lines = $$('#jfBom tr[data-bomrow]').map(tr => {
    const m = matBy($('[data-b="mat"]', tr).value); const n = num($('[data-b="norms"]', tr).value);
    const z = tr.dataset.size || '';
    const basis = z ? ((sizes.find(x => String(x.size) === String(z)) || {}).extra || 0) : ext;
    return m && n > 0 ? { process: $('[data-b="process"]', tr).value.trim(), section: $('[data-b="section"]', tr).value.trim(), category: $('[data-b="category"]', tr).value.trim() || m.group || '', material: m.code, uom: m.uom, norms: n, size: z, required: qWhole(n * basis), supplier: $('[data-b="supplier"]', tr).value.trim(), po_raised: 0 } : null;
  }).filter(Boolean);
  const badNorm = $$('#jfBom tr[data-bomrow]').some(tr => matBy($('[data-b="mat"]', tr).value) && num($('[data-b="norms"]', tr).value) <= 0);
  if (badNorm) { $('#njMsg').innerHTML = '<span class="late-txt">Norms must be greater than 0 for every item.</span>'; return; }
  if (!lines.length) { $('#njMsg').innerHTML = '<span class="late-txt">At least one BOM item (from the master) is required.</span>'; return; }
  const badSup = badSuppliers(lines); if (badSup.length) { $('#njMsg').innerHTML = '<span class="late-txt">Supplier not in Vendors master: ' + esc(badSup.join(', ')) + ' — select a vendor from the list.</span>'; return; }
  if (typeof mtBookLines === 'function') mtBookLines(lines);   // Reserved: what is free now, after every earlier job card
  const wantNo = (($('#jfNo') || {}).value || l.jc_no || '').trim();
  const useNo = wantNo && !Store.all('job_cards').some(x => norm(x.no) === norm(wantNo)) ? wantNo : jcNo();
  const j = Store.put('job_cards', {
    id: uid(), no: useNo, order_no: o.no, brand: o.customer_name, article: l.article, style: l.style || '', colour: l.colour || '', gender: l.gender || '', category: o.category,
    qty: act, sizes, lines, photo: JCF.photo || '', line_status: (($('#jfStatus') || {}).value || 'NA'), remarks: (($('#jfRem') || {}).value || '').trim(),
    status: 'Open', corrections: [], by: ME.name, at: nowIso()
  });
  audit('jc.create', j.no, o.no + ' · ' + l.article + ' × ' + act + ' · ' + lines.length + ' materials');
  // reserve stays where it was booked: only open stock is taken (no re-share by Needed By)
  const bomNote = jcSyncBom(j, o, l);
  // WhatsApp: job card PDF to the merchandiser, reservation to Store, short items to Purchase
  const shortTxt = lines.map(x => ({ x, s: num(x.required) - stockOf(x.material) })).filter(y => y.s > 1e-9).map(y => ((matBy(y.x.material) || {}).name || y.x.material) + ' short ' + qtyFmt(y.s) + ' ' + (y.x.uom || '')).join('; ');
  waSend('jc_created', j.id, false, { short: shortTxt });
  pptJcMail(j);   // the job card PDF and the packaging PPT go to the brand merchant together
  JC_UI.form = false; JCF = null;
  const full = lines.filter(l => num(l.reserved) + 1e-9 >= num(l.required)).length, part = lines.filter(l => num(l.reserved) > 1e-9 && num(l.reserved) + 1e-9 < num(l.required)).length;
  flash(esc(j.no) + ' created — ' + lines.length + ' items. Reserved from stock: ' + full + ' in full, ' + part + ' in part, ' + (lines.length - full - part) + ' nothing (to order).' + (bomNote ? ' ' + bomNote : ''));
  VIEWS.jobcards.render();
};
/* An item changed or added on the job card goes onto the article's approved BOM at once, so the next job card
   and every cost takes the real item. A line is matched by Section + Category; a swap changes its material,
   a new row is added; nothing is removed from the BOM. Every change is written in the BOM's change_log and the audit. */
function jcSyncBom(j, o, l) {
  const b = jcBomFor(l.article, l.colour, o.customer_name || o.brand || '', l.style || ''); if (!b) return '';
  const key = x => norm((x.section || '') + '|' + (x.category || ''));
  const changes = []; const B = b.lines || [];
  (j.lines || []).forEach(x => {
    if (B.some(y => norm(y.material) === norm(x.material))) return;                       // the item is on the BOM already
    const m = matBy(x.material) || {};
    // a swapped line: same section + category (the item's group when a category is missing), its own item not on the job card
    const cand = B.filter(y => !(j.lines || []).some(z => norm(z.material) === norm(y.material)));
    const grp = y => norm(y.category || (matBy(y.material) || {}).group || '');
    const row = cand.find(y => key(y) === key(x)) || cand.find(y => norm(y.section || '') === norm(x.section || '') && grp(y) === norm(x.category || m.group || ''));
    if (row) { changes.push({ at: nowIso(), by: ME.name, jc: j.no, section: x.section || '', from: row.material, to: x.material, what: 'item changed on the job card' }); row.material = x.material; row.uom = x.uom || m.uom || row.uom; row.price = num(m.price); if (x.supplier) row.supplier = x.supplier; }
    else { changes.push({ at: nowIso(), by: ME.name, jc: j.no, section: x.section || '', from: '', to: x.material, what: 'item added on the job card' }); B.push({ process: x.process || '', section: x.section || '', category: x.category || m.group || '', material: x.material, uom: x.uom || m.uom || '', qty: num(x.norms), price: num(m.price), supplier: x.supplier || '', remark: '' }); }
  });
  if (!changes.length) return '';
  b.lines = B; b.cogs = r3(B.reduce((s, y) => s + num(y.qty) * num(y.price), 0)); b.change_log = (b.change_log || []).concat(changes); Store.put('boms', b);
  const nm = c => ((matBy(c) || {}).name || c);
  audit('bom.item_change', b.article + ' v' + b.version, changes.map(c => (c.section ? c.section + ': ' : '') + (c.from ? nm(c.from) + ' (' + c.from + ') → ' : '+ ') + nm(c.to) + ' (' + c.to + ')').join('; ') + ' · from job card ' + j.no);
  return 'BOM v' + b.version + ' updated: ' + changes.length + ' item(s) changed as on this job card.';
}
ACTIONS['jc-close'] = el => { const j = Store.get('job_cards', el.dataset.id); if ((j.corrections || []).some(c => !c.resolved)) { flash('Resolve open corrections first.', 'err'); return; } j.status = 'Closed'; Store.put('job_cards', j); audit('jc.close', j.no, ''); VIEWS.jobcards.render(); };

// Job Card Correction: change a saved job card — add / remove an item, change norms, supplier, process, section,
// category or the remark. Saved at once; every change is logged (old → new) with the reason, by whom and when.
const JCC_UI = { id: '' };
function jcExt(j) { const e = (j.sizes || []).reduce((a, x) => a + num(x.extra), 0); return e || Math.ceil(num(j.qty)); }
function jccRow(l, oi, j) {
  l = l || {}; const m = matBy(l.material) || {};
  const iss = j && l.material ? issuedToJc(j.no, l.material) : 0;
  return '<tr data-jccrow data-oi="' + (oi == null ? '' : oi) + '"><td class="c" data-idx></td><td><input data-c="process" value="' + esc(l.process || '') + '"></td><td><input data-c="section" value="' + esc(l.section || '') + '"></td><td><input data-c="category" value="' + esc(l.category || m.group || '') + '"></td>' +
    '<td><input data-c="mat" list="dlMatJcc" value="' + esc(m.name || l.material || '') + '"></td><td class="c muted" data-c-code>' + esc(l.material || '') + '</td><td class="c muted" data-c-uom>' + esc(l.uom || m.uom || '') + '</td>' +
    '<td><input data-c="norms" type="number" min="0" step="any" class="right" value="' + esc(l.norms != null ? l.norms : '') + '"></td><td class="c" data-c-req>' + (l.required != null ? qtyFmt(l.required) : '') + '</td><td class="c muted">' + (iss ? qtyFmt(iss) : '') + '</td>' +
    '<td>' + vendorSel('data-c="supplier"', l.supplier || '') + '</td><td class="c">' + (iss > 0 ? '' : '<a data-act="jcc-del" title="Remove">×</a>') + '</td></tr>';
}
VIEWS.jccorrection = {
  mod: 'merchant', render() {
    const edit = can('merchant', 'edit');
    const bs = brandScope(); const open = Store.all('job_cards').filter(j => j.status !== 'Closed' && brandOk(j.brand, bs)).sort((a, b) => String(a.no).localeCompare(String(b.no)));
    if (JCC_UI.id && !open.some(j => j.id === JCC_UI.id)) JCC_UI.id = '';
    const j = JCC_UI.id ? Store.get('job_cards', JCC_UI.id) : null;
    let h = '';
    if (edit) {
      h += '<div class="card"><div class="card-b"><div class="row"><label>Job Card *<select id="jccJc"><option value="">— select —</option>' + open.map(x => '<option value="' + esc(x.id) + '"' + (x.id === JCC_UI.id ? ' selected' : '') + '>' + esc(x.no + ' · ' + (x.brand || '') + ' · ' + (x.article || '') + (x.colour ? ' · ' + x.colour : '')) + '</option>').join('') + '</select></label>' +
        (j ? '<label>Order<input value="' + esc(j.order_no || '') + '" readonly></label><label>Qty (with extra)<input value="' + qtyFmt(num(j.qty)) + ' (' + qtyFmt(jcExt(j)) + ')" readonly></label>' : '') + '</div>';
      if (j) {
        h += dlMat('dlMatJcc') + '<div class="jcdoc" style="margin-top:10px"><table id="jccBom" class="jcbom"><tr class="hd"><th style="width:36px">Sr No</th><th style="width:100px">Process</th><th style="width:110px">Section</th><th style="width:120px">Item Category</th><th>Item Name</th><th style="width:90px">Item Code</th><th style="width:60px">Uom</th><th style="width:85px">Norms</th><th style="width:90px">Required Qty</th><th style="width:80px">Issued</th><th style="width:160px">Supplier</th><th style="width:26px"></th></tr>' +
          (j.lines || []).map((l, oi) => jccRow(l, oi, j)).join('') + '</table></div><a class="small" data-act="jcc-addrow">+ Add item</a>' +
          '<div class="row" style="margin-top:10px"><label style="grid-column:span 2">Remark<input id="jccRem" value="' + esc(j.remarks || '') + '"></label><label style="grid-column:span 2">Reason for correction *<input id="jccWhy" maxlength="300"></label></div>';
      }
      h += '</div>' + (j ? '<div class="card-f"><button class="btn primary" data-act="jcc-save">Save correction</button><span id="jccMsg" class="small"></span></div>' : '') + '</div>';
    }
    // history: every correction, newest first
    const hist = [];
    Store.all('job_cards').filter(x => brandOk(x.brand, bs)).forEach(x => (x.corrections || []).forEach(c => hist.push({ j: x, c })));
    hist.sort((a, b) => (b.c.at || '') < (a.c.at || '') ? -1 : 1);
    h += '<div class="tbl-wrap"><table><tr><th>JC No</th><th>Brand</th><th>Article</th><th>Colour</th><th>Date</th><th>By</th><th>Reason</th><th>Changes</th></tr>' +
      (hist.length ? hist.map(x => '<tr><td><b>' + esc(x.j.no) + '</b></td><td>' + esc(x.j.brand || '') + '</td><td>' + esc(x.j.article || '') + '</td><td>' + esc(x.j.colour || '') + '</td><td class="nowrap">' + fmtDT(x.c.at) + '</td><td>' + esc(x.c.by || '') + '</td><td>' + esc(x.c.note || '') + '</td><td style="white-space:normal;min-width:280px">' + (x.c.changes || []).map(esc).join('<br>') + '</td></tr>').join('')
        : '<tr><td colspan="8" class="empty">No corrections yet</td></tr>') + '</table></div>';
    const m = setMain(h);
    const recalc = () => {
      if (!j) return; const ext = jcExt(j);
      $$('#jccBom tr[data-jccrow]').forEach((tr, i) => { $('[data-idx]', tr).textContent = i + 1; const n = num($('[data-c="norms"]', tr).value); $('[data-c-req]', tr).textContent = n ? qtyFmt(Math.ceil(n * ext * 1000) / 1000) : '0'; });
    };
    m.addEventListener('change', e => {
      if (e.target.id === 'jccJc') { JCC_UI.id = e.target.value; VIEWS.jccorrection.render(); return; }
      if (e.target.dataset.c === 'mat') {
        const mt = matBy(e.target.value); const tr = e.target.closest('tr');
        if (mt) { e.target.value = mt.name; $('[data-c-code]', tr).textContent = mt.code; $('[data-c-uom]', tr).textContent = mt.uom || ''; const c = $('[data-c="category"]', tr); if (!c.value) c.value = mt.group || ''; }
        else { $('[data-c-code]', tr).textContent = ''; $('[data-c-uom]', tr).textContent = ''; }
      }
      recalc();
    });
    m.addEventListener('input', e => { if (e.target.dataset.c === 'norms') recalc(); });
    recalc();
  }
};
ACTIONS['jcc-addrow'] = () => { const j = Store.get('job_cards', JCC_UI.id); $('#jccBom').insertAdjacentHTML('beforeend', jccRow(null, null, j)); $$('#jccBom tr[data-jccrow]').forEach((tr, i) => { $('[data-idx]', tr).textContent = i + 1; }); const r = $$('#jccBom tr[data-jccrow]').pop(); $('[data-c="mat"]', r).focus(); };
ACTIONS['jcc-del'] = el => { el.closest('tr').remove(); $$('#jccBom tr[data-jccrow]').forEach((tr, i) => { $('[data-idx]', tr).textContent = i + 1; }); };
ACTIONS['jcc-save'] = el => {
  if (!requirePerm('merchant', 'edit')) return;
  const j = Store.get('job_cards', JCC_UI.id); if (!j || j.status === 'Closed') return;
  const msg = t => { $('#jccMsg').innerHTML = '<span class="late-txt">' + esc(t) + '</span>'; };
  const why = $('#jccWhy').value.trim();
  const ext = jcExt(j), old = j.lines || [];
  const rows = $$('#jccBom tr[data-jccrow]').map(tr => ({ tr, oi: tr.dataset.oi === '' ? null : +tr.dataset.oi, mat: matBy($('[data-c="mat"]', tr).value), name: $('[data-c="mat"]', tr).value.trim(), norms: num($('[data-c="norms"]', tr).value), process: $('[data-c="process"]', tr).value.trim(), section: $('[data-c="section"]', tr).value.trim(), category: $('[data-c="category"]', tr).value.trim(), supplier: $('[data-c="supplier"]', tr).value.trim() }))
    .filter(r => r.name || r.oi != null);
  const bad = rows.find(r => !r.mat); if (bad) return msg((bad.name || 'A row') + ' is not in the Item master — select an item from the list.');
  const zero = rows.find(r => !(r.norms > 0)); if (zero) return msg(zero.mat.code + ': norms must be more than 0.');
  const sup = badSuppliers(rows.map(r => ({ supplier: r.supplier }))); if (sup.length) return msg('Supplier not in Vendors master: ' + sup.join(', '));
  const keys = rows.map(r => norm(r.section + '|' + r.mat.code)); const dup = keys.find((k, i) => keys.indexOf(k) !== i); if (dup) return msg('The same item is twice in the same section — remove one.');
  if (!rows.length) return msg('At least one item is needed.');
  // removed items: not allowed once material is issued to this job card
  const keptOld = new Set(rows.filter(r => r.oi != null).map(r => r.oi));
  const removed = old.map((l, oi) => ({ l, oi })).filter(x => !keptOld.has(x.oi));
  const blocked = removed.find(x => issuedToJc(j.no, x.l.material) > 0); if (blocked) return msg(blocked.l.material + ' is already issued to this job card — it cannot be removed (change norms instead).');
  const changes = [];
  const lbl = { process: 'Process', section: 'Section', category: 'Category', supplier: 'Supplier' };
  const lines = rows.map(r => {
    const req = qWhole(r.norms * ext);
    const base = r.oi != null ? Object.assign({}, old[r.oi]) : { po_raised: 0 };
    const o = r.oi != null ? old[r.oi] : null;
    if (o && norm(o.material) !== norm(r.mat.code)) { changes.push('Item ' + o.material + ' → ' + r.mat.code); base.po_raised = 0; }
    if (!o) changes.push('Added ' + r.mat.code + ' (' + r.mat.name + ') · norms ' + r.norms + ' · req ' + qtyFmt(req) + (r.supplier ? ' · ' + r.supplier : ''));
    else {
      if (num(o.norms) !== r.norms) changes.push(r.mat.code + ': norms ' + o.norms + ' → ' + r.norms + ' (req ' + qtyFmt(o.required) + ' → ' + qtyFmt(req) + ')');
      Object.keys(lbl).forEach(k => { const ov = String(k === 'category' ? (o.category || (matBy(o.material) || {}).group || '') : (o[k] || '')); if (ov !== r[k]) changes.push(r.mat.code + ': ' + lbl[k] + ' ' + (ov || '—') + ' → ' + (r[k] || '—')); });
    }
    return Object.assign(base, { process: r.process, section: r.section, category: r.category || r.mat.group || '', material: r.mat.code, uom: r.mat.uom || '', norms: r.norms, required: req, supplier: r.supplier });
  });
  if (typeof mtRebookLines === 'function') mtRebookLines(j, lines);   // Reserved follows the new Required; the extra, if any, from free stock
  removed.forEach(x => changes.push('Removed ' + x.l.material + ' (' + ((matBy(x.l.material) || {}).name || '') + ')'));
  const rem = $('#jccRem').value.trim(); if (rem !== (j.remarks || '')) changes.push('Remark ' + (j.remarks || '—') + ' → ' + (rem || '—'));
  if (!changes.length) return msg('Nothing changed.');
  if (!why) return msg('Write the reason for the correction.');
  el.disabled = true;
  j.lines = lines; j.remarks = rem;
  j.corrections = (j.corrections || []).concat([{ at: nowIso(), by: ME.name, note: why, changes, resolved: true }]);
  Store.put('job_cards', j); audit('jc.correction', j.no, why + ' — ' + changes.join('; '));
  // reserve stays where it was booked: only open stock is taken (no re-share by Needed By)
  flash(esc(j.no) + ' corrected — ' + changes.length + ' change(s) saved.'); VIEWS.jccorrection.render();
};

/* ================= STORE ================= */
const ISS_UI = { form: false, ret: false };
function pendingIssues() { return Store.all('issues').filter(i => i.status === 'Pending'); }
VIEWS.issuance = {
  mod: 'store', render() {
    const edit = can('store', 'edit'); const appr = canApproveIssue(); const U = ISS_UI;
    const pend = pendingIssues();
    const open = Store.all('requisitions').filter(r => reqIsOpen(r)).sort((a, b) => String(a.no).localeCompare(String(b.no)));
    if (!U.tab || !['iss', 'approve', 'ret', 'lr', 'reg'].includes(U.tab)) U.tab = 'iss';
    let h = '<div class="tabs">' + [['iss', 'Issuance (' + open.length + ')'], ['approve', 'Issue Approvals (' + pend.length + ')'], ['ret', 'Material Return'], ['lr', 'Line Rejection'], ['reg', 'Issue Register']].map(([k, l]) => '<a data-act="iss-tab" data-t="' + k + '" class="' + (U.tab === k ? 'on' : '') + '">' + l + '</a>').join('') + '</div>';

    if (U.tab === 'approve') {
      h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>No</th><th>Date</th><th>Req No</th><th>JC / Dept</th><th>Process</th><th>Line</th><th>Picker Name</th><th>Item Name</th><th>Item Code</th><th class="num">Req Qty</th><th class="num">Issue Qty</th><th>Issue Source</th><th>Issued To</th><th>Issue Type</th><th>Sent By</th><th>Sent At</th>' + (appr ? '<th></th>' : '') + '</tr>' +
        (pend.length ? pend.map(i => '<tr><td><b>' + esc(i.no) + '</b>' + (i.type === 'return' ? '<div class="small ok-txt">Return</div>' : i.type === 'line_reject' ? '<div class="small late-txt">Line Reject</div>' : i.type === 'scrap' ? '<div class="small late-txt">Write-off</div>' : '') + '</td><td>' + fmtD(i.date) + '</td><td>' + esc(i.req_no || '') + '</td><td>' + esc(i.to_jc || '') + '</td><td>' + esc(i.process || '') + '</td><td>' + esc(i.line || '') + '</td><td>' + esc(i.picker || '') + '</td><td>' + esc((matBy(i.material) || {}).name || '') + '</td><td>' + esc(i.material) + '</td><td class="num">' + (i.req_qty != null ? qtyFmt(i.req_qty) : '') + '</td><td class="num">' + qtyFmt(i.qty) + '</td><td>' + esc(i.source || 'AUTO') + '</td><td>' + esc(i.to_dept || '') + '</td><td>' + esc(i.issue_type || 'Regular') + '</td><td>' + esc(i.by) + '</td><td class="nowrap">' + fmtDT(i.at) + '</td>' +
          (appr ? '<td class="right nowrap"><button class="btn sm primary" data-act="iss-approve" data-id="' + esc(i.id) + '">Approve</button> <button class="btn sm" data-act="iss-amend" data-id="' + esc(i.id) + '">Amend</button> <button class="btn sm ghost danger" data-act="iss-deny" data-id="' + esc(i.id) + '">Reject</button></td>' : '') + '</tr>').join('') : '<tr><td colspan="17" class="empty">No issue approvals pending</td></tr>') + '</table></div>';
    }

    if (U.tab === 'iss') {
      if (U.req && !open.some(r => r.id === U.req)) U.req = '';
      const r0 = U.req ? Store.get('requisitions', U.req) : null;
      const people = Store.all('users').filter(u => u.active !== false).map(u => u.name).sort();
      h += '<div class="card"><div class="card-b"><div class="row"><label>Requisition Slip *<select id="irReq"' + (edit ? '' : ' disabled') + '><option value="">— select —</option>' + open.map(r => '<option value="' + esc(r.id) + '"' + (r.id === U.req ? ' selected' : '') + '>' + esc(r.no + ' · ' + (r.jc_no || r.dept) + ' · ' + (r.line || '') + ' · ' + (r.picker || r.by)) + '</option>').join('') + '</select></label>' +
        '<label>Process<input value="' + esc(r0 ? r0.process || '' : '') + '" readonly></label><label>Line<input value="' + esc(r0 ? r0.line || '' : '') + '" readonly></label><label>Picker Name<input value="' + esc(r0 ? r0.picker || '' : '') + '" readonly></label>' +
        '<label>Issued To *<select id="irTo">' + selOpts(people, U.to || '') + '</select></label>' +
        '<label>Issue Type *<select id="irType">' + ['Regular', 'Sample'].map(x => '<option' + (x === (U.type || 'Regular') ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></label></div>' +
        '<div class="tbl-wrap" style="margin-top:8px"><table class="bomflat nopage" id="irTable"><tr><th class="num">#</th><th>Item Name</th><th>UOM</th><th class="num">Req Qty</th><th>Rack</th><th class="num">RESERVED STOCK</th><th class="num">OPEN STOCK</th><th>Issue Source</th><th class="num">Issue Qty</th><th>If short, why</th></tr>' +
        (!r0 ? '<tr><td colspan="10" class="empty">Select a Requisition Slip</td></tr>' : r0.lines.map((l, i) => {
          const m = matBy(l.material) || {}; const left = lineLeft(r0, l);
          const rs = r0.jc_no ? reservedOf(l.material, r0.jc_no) : 0; const os = openStockOf(l.material);
          const rack = m.rack || ((Store.all('grns').slice().reverse().flatMap(g => g.lines || []).find(x => norm(x.material) === norm(l.material) && x.rack) || {}).rack || '');
          return '<tr data-irow data-mat="' + esc(l.material) + '" data-left="' + left + '" data-rs="' + rs + '" data-os="' + os + '"><td class="num">' + (i + 1) + '</td><td>' + esc(m.name || l.material) + '</td><td>' + esc(m.uom || '') + '</td><td class="num">' + qtyFmt(left) + '</td><td>' + esc(rack) + '</td><td class="num">' + qtyFmt(rs) + '</td><td class="num">' + qtyFmt(os) + '</td>' +
            '<td><select data-isrc' + (left <= 0 ? ' disabled' : '') + '><option value="AUTO">Auto</option>' + (r0.jc_no ? '<option value="RSJW">Reserved</option>' : '') + '<option value="OPEN">Open</option></select></td><td><input class="qty right" type="number" min="0" step="any" data-iq value="' + (left > 0 ? Math.min(left, rs + os) : '') + '"' + (left <= 0 ? ' disabled' : '') + '></td>' +
            '<td><select data-iwhy' + (left <= 0 || Math.min(left, rs + os) >= left - 1e-9 ? ' disabled' : '') + '><option value="">—</option><option value="not_found">Stock not found</option><option value="tomorrow">Rest tomorrow</option><option value="damaged">Material damaged</option></select></td></tr>';
        }).join('')) + '</table></div></div>' +
        (r0 ? amendRows(r0) : '') +
        (edit ? '<div class="card-f"><button class="btn primary" data-act="ir-save"' + (r0 ? '' : ' disabled') + '>Issue</button>' + (r0 ? '<button class="btn ghost danger" data-act="req-reject" data-id="' + esc(r0.id) + '" data-confirm="Reject this slip?">Reject slip</button>' : '') + '<span id="irMsg" class="small"></span></div>' : '') + '</div>';
    }

    if (U.tab === 'ret') {
      if (edit) h += '<div class="panel" style="margin-bottom:10px">' + dlMat('dlMatRt') + '<datalist id="dlJc3">' + Store.all('job_cards').map(j => '<option value="' + esc(j.no) + '">').join('') + '</datalist>' +
        '<div class="row"><label>Job Card *<select id="rtJc">' + selOpts(Store.all('job_cards').map(j => j.no).sort(), '') + '</select></label><label>Material *<select id="rtMat"><option value="">— select —</option>' + Store.all('materials').slice().sort((a2, b2) => String(a2.name).localeCompare(String(b2.name))).map(m => '<option value="' + esc(m.code) + '">' + esc(m.name + ' · ' + m.code) + '</option>').join('') + '</select></label><label>Return Qty *<input id="rtQty" type="number" min="0" style="width:100px"></label><label>Returned By *<select id="rtBy">' + selOpts(Store.all('users').filter(u => u.active !== false).map(u => u.name).sort(), ME.name) + '</select></label><label style="flex:1">Remark<input id="rtRem"></label><button class="btn primary" data-act="ret-save">Return to stock</button><span id="rtMsg" class="small"></span></div></div>';
      h += issueTable(Store.all('issues').filter(i => i.type === 'return').slice().sort((a2, b2) => (b2.at || '') < (a2.at || '') ? -1 : 1));
    }
    if (U.tab === 'lr') {
      if (edit) h += '<div class="panel" style="margin-bottom:10px">' + dlMat('dlMatLr') + dlVendor() + '<datalist id="dlJc4">' + Store.all('job_cards').map(j => '<option value="' + esc(j.no) + '">').join('') + '</datalist>' +
        '<div class="row"><label>Job Card *<select id="lrJc">' + selOpts(Store.all('job_cards').map(j => j.no).sort(), '') + '</select></label><label>Material *<select id="lrMat"><option value="">— select —</option>' + Store.all('materials').slice().sort((a2, b2) => String(a2.name).localeCompare(String(b2.name))).map(m => '<option value="' + esc(m.code) + '">' + esc(m.name + ' · ' + m.code) + '</option>').join('') + '</select></label><label>Rejected Qty *<input id="lrQty" type="number" min="0" step="any"></label>' +
        '<label>Reason<select id="lrWhy">' + LR_REASONS.map(x => '<option>' + x + '</option>').join('') + '</select></label>' +
        '<label>Condition' + seg('lrCond', [{ v: 'used', l: 'Used — not returnable' }, { v: 'unused', l: 'Unused — back to vendor' }], 'used') + '</label>' +
        '<label>Vendor<select id="lrVen">' + selOpts(vendorNames(), '') + '</select></label><label>Remark<input id="lrRem"></label>' +
        '<button class="btn primary" data-act="lr-save">Save line rejection</button><span id="lrMsg" class="small"></span></div></div>';
      h += issueTable(Store.all('issues').filter(i => i.type === 'line_reject' || i.type === 'scrap').slice().sort((a2, b2) => (b2.at || '') < (a2.at || '') ? -1 : 1));
    }

    if (U.tab === 'reg') h += issueTable(Store.all('issues').filter(i => i.status !== 'Pending').slice().sort((a2, b2) => (b2.at || '') < (a2.at || '') ? -1 : 1));

    const mm = setMain(h);
    mm.addEventListener('input', e => { const tr = e.target.closest && e.target.closest('tr[data-irow]'); if (!tr || e.target.dataset.iq == null) return; const w = $('[data-iwhy]', tr); if (w) { w.disabled = num(e.target.value) >= num(tr.dataset.left) - 1e-9; if (w.disabled) w.value = ''; } });
    mm.addEventListener('change', e => { const t = e.target; if (t.id === 'irReq') { ISS_UI.req = t.value; VIEWS.issuance.render(); } else if (t.id === 'irTo') ISS_UI.to = t.value; else if (t.id === 'irType') ISS_UI.type = t.value; });
  }
};
function amendRows(r) {
  const a = Store.all('issues').filter(i => i.req_no === r.no && (i.status === 'Amend' || i.status === 'Rejected'));
  if (!a.length) return '';
  return '<div class="tbl-wrap" style="margin:8px 16px"><table class="bomflat nopage"><tr><th>Issue No</th><th>Item Name</th><th class="num">Issue Qty</th><th>Decision</th><th>Reason</th><th>By</th><th>At</th></tr>' +
    a.map(i => '<tr><td>' + esc(i.no) + '</td><td>' + esc((matBy(i.material) || {}).name || i.material) + '</td><td class="num">' + qtyFmt(i.qty) + '</td><td><span class="st ' + (i.status === 'Amend' ? 'Pending' : 'Late') + '">' + (i.status === 'Amend' ? 'Amend' : 'Rejected') + '</span></td><td>' + esc(i.decision_note || '') + '</td><td>' + esc(i.decided_by || i.approved_by || '') + '</td><td class="nowrap">' + fmtDT(i.decided_at || '') + '</td></tr>').join('') + '</table></div>';
}
function issueTable(list) {
  return '<div class="tbl-wrap"><table><tr><th>No</th><th>Date</th><th>Type</th><th>Req No</th><th>Job Card</th><th>Process</th><th>Line</th><th>Picker Name</th><th>Item Name</th><th>Item Code</th><th class="num">Req Qty</th><th class="num">Qty</th><th>Issue Source</th><th>Issued To</th><th>Issue Type</th><th>Status</th><th>Issued By</th><th>Issued At</th><th>Approved / Decided By</th><th>Approved / Decided At</th><th></th></tr>' +
    (list.length ? list.map(i => '<tr><td><b>' + esc(i.no) + '</b></td><td class="nowrap">' + fmtD(i.date) + '</td><td>' + (i.type === 'return' ? 'Return' : i.type === 'line_reject' ? '<span class="late-txt">Line Reject</span>' : i.type === 'scrap' ? 'Write-off' : 'Issue') + '</td><td>' + esc(i.req_no || '') + '</td><td>' + esc(i.to_jc || '') + '</td><td>' + esc(i.process || '') + '</td><td>' + esc(i.line || '') + '</td><td>' + esc(i.picker || '') + '</td><td>' + esc((matBy(i.material) || {}).name || '') + '</td><td>' + esc(i.material) + '</td><td class="num">' + (i.req_qty != null ? qtyFmt(i.req_qty) : '') + '</td><td class="num">' + qtyFmt(i.qty) + '</td><td>' + esc(i.type ? '' : i.source || 'AUTO') + '</td><td>' + esc(i.to_dept || '') + '</td><td>' + esc(i.type ? '' : i.issue_type || 'Regular') + '</td><td><span class="st ' + (i.status === 'Approved' ? 'Done' : i.status === 'Pending' || i.status === 'Amend' ? 'Pending' : 'Cancelled') + '">' + esc(i.status || 'Approved') + '</span></td><td>' + esc(i.by) + '</td><td class="nowrap">' + fmtDT(i.at) + '</td><td>' + esc(i.approved_by || i.decided_by || '') + '</td><td class="nowrap">' + fmtDT(i.approved_at || i.decided_at || '') + '</td><td class="right"><button class="btn sm ghost" data-act="print-iss" data-id="' + esc(i.id) + '">Print</button></td></tr>').join('') : '<tr><td colspan="22" class="empty">No records</td></tr>') + '</table></div>';
}
ACTIONS['iss-tab'] = el => { ISS_UI.tab = el.dataset.t; VIEWS.issuance.render(); };
ACTIONS['lr-save'] = () => {
  if (!requirePerm('store', 'edit')) return;
  const jc = $('#lrJc').value.trim(); const m = matBy($('#lrMat').value); const qty = num($('#lrQty').value);
  const returnable = segVal($('[data-seg="lrCond"]')) === 'unused';
  if (!jc || !m || qty <= 0) { $('#lrMsg').innerHTML = '<span class="late-txt">JC, material and qty are required.</span>'; return; }
  const net = issuedToJc(jc, m.code);
  if (qty > net + 1e-9) { $('#lrMsg').innerHTML = '<span class="late-txt">Net issued to ' + esc(jc) + ' is only ' + qtyFmt(net) + ' — cannot reject more.</span>'; return; }
  const j = jcBy(jc); const jl = j ? (j.lines || []).find(l => norm(l.material) === norm(m.code)) : null;
  const vendor = returnable ? ($('#lrVen').value.trim() || (jl && jl.supplier) || '') : '';
  if (returnable && !vendor) { $('#lrMsg').innerHTML = '<span class="late-txt">Vendor is required for material that goes back to the vendor.</span>'; return; }
  const i = Store.put('issues', { id: uid(), no: nextNo('issues', 'ISS'), date: todayYmd(), type: 'line_reject', material: m.code, qty, to_jc: jc, returnable, vendor, reason: $('#lrWhy').value, remark: $('#lrRem').value.trim(), status: 'Pending', by: ME.name, at: nowIso() });
  audit('issue.line_reject', i.no, m.code + ' × ' + qty + ' ← ' + jc + (returnable ? ' (returnable to ' + vendor + ')' : ' (not returnable)') + ' · waiting for approval');
  flash('Line rejection sent for approval (Issue Approvals).'); VIEWS.issuance.render();
};
const LR_REASONS = ['Defective material', 'Damaged in production', 'Wrong cutting', 'Colour / shade mismatch', 'Size mismatch', 'Other'];
ACTIONS['ir-save'] = () => {
  if (!requirePerm('store', 'edit')) return;
  const msg = t => { $('#irMsg').innerHTML = '<span class="late-txt">' + t + '</span>'; };
  const r = Store.get('requisitions', ISS_UI.req); if (!r || !reqIsOpen(r)) { msg('Select a Requisition Slip.'); return; }
  const to = $('#irTo').value; const typ = $('#irType').value || 'Regular';
  if (!to) { msg('Select Issued To.'); return; }
  const out = []; let bad = '';
  $$('#irTable tr[data-irow]').forEach(tr => {
    if (!$('[data-iq]', tr) || $('[data-iq]', tr).disabled) return;
    const q = num(($('[data-iq]', tr) || {}).value); const whyEarly = (($('[data-iwhy]', tr) || {}).value || '');
    if (q <= 0 && !whyEarly) return;   // nothing issued and no reason given: the line is simply not being issued now
    const src = $('[data-isrc]', tr).value; const left = num(tr.dataset.left); const rs = num(tr.dataset.rs); const os = num(tr.dataset.os);
    const avail = src === 'RSJW' ? rs : src === 'OPEN' ? os : rs + os;
    const why = (($('[data-iwhy]', tr) || {}).value || '');
    if (q > left + 1e-9) bad = bad || tr.dataset.mat + ': more than Req Qty.';
    else if (q > avail + 1e-9) bad = bad || tr.dataset.mat + ': stock is only ' + qtyFmt(avail) + '.';
    else if (q < left - 1e-9 && !why) bad = bad || tr.dataset.mat + ': less than asked — say why (stock not found / rest tomorrow / damaged).';
    else out.push({ material: tr.dataset.mat, qty: q, source: src, why, gap: r3(left - q) });
  });
  if (bad) { msg(esc(bad)); return; }
  if (!out.some(x => x.qty > 0 || x.why)) { msg('Enter an Issue Qty.'); return; }
  const slipNo = r.no + '/' + (new Set(Store.all('issues').filter(i => i.req_no === r.no && i.slip_no).map(i => i.slip_no)).size + 1);
  out.filter(x => x.qty > 0).forEach(x => Store.put('issues', { id: uid(), no: nextNo('issues', 'ISS'), slip_no: slipNo, req_qty: num((r.lines.find(l => norm(l.material) === norm(x.material)) || {}).qty), date: todayYmd(), material: x.material, qty: x.qty, source: x.source, to_jc: r.jc_no || '', to_dept: to, process: r.process || '', line: r.line || '', picker: r.picker || '', issue_type: typ, req_no: r.no, status: 'Pending', by: ME.name, at: nowIso() }));
  // less than asked: the reason decides what happens next
  out.filter(x => x.why && x.gap > 1e-9).forEach(x => {
    const m = matBy(x.material) || {}; const nm = m.name || x.material;
    if (x.why === 'not_found') { if (typeof stockAdjNew === 'function') stockAdjNew(x.material, -x.gap, 'Stock not found at issue · ' + r.no + (r.jc_no ? ' · ' + r.jc_no : ''), 'issue', r.no); }
    else if (x.why === 'tomorrow') { if (typeof autoTask === 'function') autoTask('Issue balance — ' + nm + ' × ' + qtyFmt(x.gap) + ' (' + r.no + (r.jc_no ? ' · ' + r.jc_no : '') + ')', autoDoer('issue_balance', 'STORE'), 1, { kind: 'issue_balance', ref: r.no, party: r.jc_no || r.dept || '' }, 'Issue'); }
    audit('req.short_issue', r.no, x.material + ' asked ' + qtyFmt(x.qty + x.gap) + ', issued ' + qtyFmt(x.qty) + ' · ' + ({ not_found: 'stock not found', tomorrow: 'rest tomorrow', damaged: 'material damaged' })[x.why]);
  });
  r.status = r.lines.every(l => lineLeft(r, l) <= 1e-9) ? 'Sent for Approval' : 'Part Sent'; Store.put('requisitions', r);
  audit('req.issue', r.no, out.filter(x => x.qty > 0).map(x => x.material + '×' + x.qty).join(', ') + ' → ' + to);
  ISS_UI.req = ''; flash(esc(r.no) + ': ' + out.length + ' item(s) sent for issue approval.'); VIEWS.issuance.render();
};
function canApproveIssue() { return isAdminRole() || can('issue_approve', 'edit'); }
function reqRefresh(reqNo) {
  const req = Store.all('requisitions').find(r => norm(r.no) === norm(reqNo)); if (!req || !reqIsOpen(req)) return;
  if (Store.all('issues').some(x => x.req_no === req.no && x.status === 'Pending')) return;
  const done = req.lines.every(l => lineOpen(req, l) <= 1e-9);
  req.status = done ? 'Issued' : req.lines.some(l => reqIssued(req.no, l.material) > 0) ? 'Part Issued' : 'Pending';
  if (done) { req.issued_by = ME.name; req.issued_at = nowIso(); }
  Store.put('requisitions', req);
}
ACTIONS['iss-approve'] = el => {
  if (!canApproveIssue()) { flash('Only the Store Incharge can approve an issue.', 'err'); return; }
  const i = Store.get('issues', el.dataset.id); if (i.status !== 'Pending') return;
  if (i.by === ME.name && !isSuperAdmin()) { flash('You entered ' + esc(i.no) + ' — someone else must approve it.', 'err'); return; }
  if (i.type === 'return' || i.type === 'line_reject') {   // comes back from a job card: never more than what was issued to it
    const net = issuedToJc(i.to_jc, i.material); if (num(i.qty) > net + 1e-9) { flash('Net issued to ' + esc(i.to_jc) + ' is only ' + qtyFmt(net) + ' — reject or amend.', 'err'); return; }
  } else if (i.type === 'scrap') {
    const have = stockMaps().rejScrap[norm(i.material)] || 0; if (num(i.qty) > have + 1e-9) { flash('Only ' + qtyFmt(have) + ' is in rejection stock — reject or amend.', 'err'); return; }
  } else {
  const avail = i.source === 'OPEN' ? openStockOf(i.material) : i.source === 'RSJW' ? reservedOf(i.material, i.to_jc) : (openStockOf(i.material) + (i.to_jc ? reservedOf(i.material, i.to_jc) : 0));
  if (num(i.qty) > avail) { flash('Stock is now only ' + qtyFmt(avail) + ' — send it back for amendment or reject.', 'err'); return; }
  }
  if (i.to_jc && i.source !== 'OPEN' && !['return', 'line_reject', 'scrap'].includes(i.type)) {
    let need = num(i.qty);
    Store.all('rsjw').filter(r => norm(r.jc_no) === norm(i.to_jc) && norm(r.material) === norm(i.material)).forEach(r => {
      if (need <= 0) return; const take = Math.min(need, num(r.qty)); r.qty = num(r.qty) - take; need -= take;
      if (r.qty <= 0.0001) Store.del('rsjw', r.id); else Store.put('rsjw', r);
    });
  }
  i.status = 'Approved'; i.approved_by = ME.name; i.approved_at = nowIso(); Store.put('issues', i);
  if (i.req_no) reqRefresh(i.req_no);
  audit('issue.approve', i.no, (i.type && i.type !== 'issue' ? i.type + ' · ' : '') + i.material + ' × ' + qtyFmt(i.qty)); flash(esc(i.no) + ' approved — ' + (i.type === 'return' ? 'stock added back.' : i.type === 'line_reject' ? 'moved to rejection stock.' : i.type === 'scrap' ? 'written off.' : 'stock deducted.')); VIEWS.issuance.render();
};
// Amend = back to store to correct and issue again; Reject = this item will not be issued on the slip
function issDecide(id, kind) {
  if (!canApproveIssue()) { flash('Only the Store Incharge can do this.', 'err'); return; }
  const i = Store.get('issues', id); if (!i || i.status !== 'Pending') return;
  const old = $('#idDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'idDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg"><div class="dlg-h">' + (kind === 'amend' ? 'Send for amendment' : 'Reject') + ' · ' + esc(i.no) + '</div><table class="jckv"><tr><td class="k">Item</td><td class="v">' + esc((matBy(i.material) || {}).name || i.material) + ' · ' + qtyFmt(i.qty) + '</td></tr><tr><td class="k">Reason *</td><td class="v"><textarea id="idWhy" rows="3"></textarea></td></tr></table>' +
    '<div class="dlg-f"><span id="idMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-id-cancel>Cancel</button><button class="btn ' + (kind === 'amend' ? 'primary' : 'danger') + '" data-id-ok>' + (kind === 'amend' ? 'Send for amendment' : 'Reject') + '</button></div></div>';
  document.body.appendChild(d); $('#idWhy').focus();
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-id-cancel]')) { d.remove(); return; }
    if (!ev.target.closest('[data-id-ok]')) return;
    const why = $('#idWhy').value.trim(); if (!why) { $('#idMsg').textContent = 'Write the reason.'; return; }
    i.status = kind === 'amend' ? 'Amend' : 'Rejected'; i.decision_note = why; i.decided_by = ME.name; i.decided_at = nowIso(); Store.put('issues', i);
    if (kind === 'reject' && i.req_no) { const req = Store.all('requisitions').find(r => norm(r.no) === norm(i.req_no)); const l = req && req.lines.find(x => norm(x.material) === norm(i.material)); if (l && reqSent(req.no, l.material) <= reqIssued(req.no, l.material) + 1e-9) { l.closed = true; l.closed_note = why; l.closed_by = ME.name; l.closed_at = nowIso(); Store.put('requisitions', req); } }
    if (i.req_no) reqRefresh(i.req_no);
    audit(kind === 'amend' ? 'issue.amend' : 'issue.reject', i.no, why); d.remove();
    flash(esc(i.no) + (kind === 'amend' ? ' sent back to Store for amendment.' : ' rejected.')); VIEWS.issuance.render();
  });
}
// the approver amends the issue qty himself; it stays with him for approval (it does not go back to Store)
ACTIONS['iss-amend'] = el => {
  if (!canApproveIssue()) { flash('Only the Store Incharge can do this.', 'err'); return; }
  const i = Store.get('issues', el.dataset.id); if (!i || i.status !== 'Pending') return;
  formDialog('Amend ' + i.no + ' · ' + ((matBy(i.material) || {}).name || i.material), [{ k: 'qty', l: 'Issue Qty', type: 'number', value: i.qty, req: true }, { k: 'why', l: 'What was amended', type: 'textarea', req: true }], 'Save amendment', v => {
    if (num(v.qty) > num(i.qty) + 1e-9) return 'Qty can only be reduced (it is ' + qtyFmt(i.qty) + ').';
    i.amend_log = (i.amend_log || []).concat([{ at: nowIso(), by: ME.name, remark: v.why + ' (qty ' + qtyFmt(i.qty) + ' → ' + qtyFmt(v.qty) + ')', stage: 'Amended at issuance approval' }]);
    i.qty = num(v.qty); Store.put('issues', i); if (i.req_no) reqRefresh(i.req_no);
    audit('issue.amend', i.no, 'qty ' + qtyFmt(v.qty) + ' · ' + v.why); flash(esc(i.no) + ' amended — approve it now.'); VIEWS.issuance.render();
  });
};
ACTIONS['iss-deny'] = el => issDecide(el.dataset.id, 'reject');
ACTIONS['ret-save'] = () => {
  if (!requirePerm('store', 'edit')) return;
  const jc = $('#rtJc').value.trim(); const m = matBy($('#rtMat').value); const qty = num($('#rtQty').value);
  if (!jc || !m || qty <= 0) { $('#rtMsg').innerHTML = '<span class="late-txt">JC, material and qty are required.</span>'; return; }
  const net = issuedToJc(jc, m.code);
  if (qty > net) { $('#rtMsg').innerHTML = '<span class="late-txt">Net issued to this JC is only ' + qtyFmt(net) + ' — cannot return more.</span>'; return; }
  const i = Store.put('issues', { id: uid(), no: nextNo('issues', 'ISS'), date: todayYmd(), type: 'return', material: m.code, qty, to_jc: jc, status: 'Pending', by: ME.name, returned_by: ($('#rtBy') ? $('#rtBy').value.trim() : '') || '', at: nowIso(), remark: $('#rtRem').value.trim() });
  audit('issue.return', i.no, m.code + ' × ' + qty + ' ← ' + jc + ' · waiting for approval'); flash('Return sent for approval (Issue Approvals) — stock goes up once approved.'); VIEWS.issuance.render();
};
ACTIONS['req-reject'] = el => { const r = Store.get('requisitions', el.dataset.id); r.status = 'Rejected'; Store.put('requisitions', r); audit('req.reject', r.no, ''); VIEWS.issuance.render(); };

/* Stock View: cards on top (items in stock, inventory value, categories, low stock, dead stock); a card filters the list.
   Value = stock × the item's approved price (items without a price are counted apart). Dead stock = in stock but not moved
   (no GRN, issue or opening entry) for settings.dead_stock_days (default 90) days. */
function stockLastMove() {
  const last = {}; const put = (code, d) => { const k = norm(code || ''); d = String(d || '').slice(0, 10); if (!k || !d) return; if (!last[k] || d > last[k]) last[k] = d; };
  Store.all('grns').forEach(g => (g.lines || []).forEach(l => put(l.material, g.date || g.at)));
  Store.all('issues').forEach(i => { if ((i.lines || []).length) i.lines.forEach(l => put(l.material, i.date || i.at)); else put(i.material, i.date || i.at); });
  Store.all('opening_stock').forEach(o => put(o.material, o.date || o.at));
  return last;
}
VIEWS.stock = {
  mod: 'store', render() {
    const { stk } = stockMaps(); const sq = norm(VIEWS.stock.q || '').split(/\s+/).filter(Boolean);
    const deadDays = num(settings().dead_stock_days) || 90; const cut = ymdOf(new Date(Date.now() - deadDays * 86400000));
    const lastMv = stockLastMove();
    const all = Store.all('materials').map(m => { const q = stk[norm(m.code)] || 0; const pr = num(m.price); const lm = lastMv[norm(m.code)] || '';
      return { m, q, pr, val: q > 0 && pr > 0 ? q * pr : 0, lm, low: num(m.min_level) > 0 && q < num(m.min_level), dead: q > 0 && (!lm || lm < cut) }; });
    const inStock = all.filter(x => x.q > 0);
    const value = inStock.reduce((a, x) => a + x.val, 0), noPrice = inStock.filter(x => !(x.pr > 0)).length;
    const cats = new Set(inStock.map(x => norm(x.m.group || ''))).size, catsAll = new Set(all.map(x => norm(x.m.group || ''))).size;
    const lowL = all.filter(x => x.low), deadL = all.filter(x => x.dead); const deadVal = deadL.reduce((a, x) => a + x.val, 0);
    // total qty in stock, per unit (pairs, pcs, kgs … cannot be added together)
    const byUom = {}; inStock.forEach(x => { const u = String(x.m.uom || '—').toUpperCase(); byUom[u] = (byUom[u] || 0) + x.q; });
    const uomList = Object.entries(byUom).sort((a, b) => b[1] - a[1]);
    const qtyAll = inStock.reduce((a, x) => a + x.q, 0);
    const F = VIEWS.stock.f || '';
    const rows = all.filter(x => (F === 'stock' ? x.q > 0 : F === 'low' ? x.low : F === 'dead' ? x.dead : F === 'noprice' ? x.q > 0 && !(x.pr > 0) : true))
      .filter(x => !sq.length || sq.every(w => norm([x.m.code, x.m.name, x.m.group, x.m.item_type, x.m.rack, x.m.uom].join(' ')).includes(w))).sort((a, b) => a.m.code.localeCompare(b.m.code));
    const card = (f, l, v, sub, cls) => '<a class="dk-c' + (f && F === f ? ' on' : '') + '" data-act="stk-f" data-f="' + f + '"><span class="l">' + l + '</span><span class="v ' + (cls || '') + '">' + v + '</span><span class="s">' + sub + '</span></a>';
    const kpi = '<div class="dk">' +
      card('stock', 'Total Items', qtyFmt(inStock.length), 'in stock · ' + qtyFmt(all.length) + ' in item master') +
      card('', 'Current Stock Qty', qtyFmt(Math.round(qtyAll * 100) / 100), uomList.length ? uomList.slice(0, 3).map(([u, q]) => qtyFmt(Math.round(q * 100) / 100) + ' ' + esc(u)).join(' · ') + (uomList.length > 3 ? ' · +' + (uomList.length - 3) + ' more' : '') : 'nothing in stock') +
      card(noPrice ? 'noprice' : '', 'Inventory Value', '₹' + money(Math.round(value)), noPrice ? (noPrice === inStock.length ? 'None of the ' + noPrice + ' items in stock has a price yet — click to see them' : (inStock.length - noPrice) + ' items valued · ' + noPrice + ' without price (click)') : 'stock × approved price', noPrice ? 'pend-txt' : '') +
      card('', 'Total Categories', qtyFmt(cats), 'in stock · ' + qtyFmt(catsAll) + ' in item master') +
      card('low', 'Low Stock', qtyFmt(lowL.length), 'below the Min Level', lowL.length ? 'late-txt' : '') +
      card('dead', 'Dead Stock', qtyFmt(deadL.length), 'no movement for ' + deadDays + ' days' + (deadVal ? ' · ₹' + money(Math.round(deadVal)) : ''), deadL.length ? 'pend-txt' : '') + '</div>';
    setMain(kpi + '<div class="toolbar"><input id="stkQ" type="search" placeholder="🔍 Search item code, name, category, rack…" value="' + esc(VIEWS.stock.q || '') + '" style="flex:1;min-width:220px;max-width:520px"><span class="muted small">' + rows.length + ' item(s)' + (F ? ' · ' + ({ stock: 'in stock', low: 'low stock', dead: 'dead stock', noprice: 'in stock without a price — use Price to ask for it' })[F] + ' <a data-act="stk-f" data-f="">show all</a>' : '') + '</span><span class="grow"></span><button class="btn" data-act="stock-csv">⬇ CSV</button></div>' +
      '<div class="tbl-wrap"><table><tr><th class="nofilter">Photo</th><th>Item Code</th><th>Item Name</th><th>Category</th><th>UOM</th><th>Rack</th><th class="num">Min Level</th><th class="num">Stock</th><th class="num">Price ₹</th><th class="num">Value ₹</th><th>Last movement</th><th>Status</th><th></th></tr>' +
      (rows.length ? rows.map(x => '<tr' + (x.low ? ' style="background:#fdf3f3"' : x.q <= 0 ? ' class="muted"' : '') + '><td>' + matThumb(x.m) + '</td><td><b>' + esc(x.m.code) + '</b></td><td>' + esc(x.m.name) + '</td><td>' + esc(x.m.group || '') + '</td><td>' + esc(x.m.uom || '') + '</td><td>' + esc(x.m.rack || '') + '</td>' +
        '<td class="num">' + (num(x.m.min_level) > 0 ? qtyFmt(x.m.min_level) : '') + '</td><td class="num"><b>' + qtyFmt(x.q) + '</b></td><td class="num">' + poRateCell(x.m.code) + '</td><td class="num">' + (x.val ? money(Math.round(x.val)) : '') + '</td>' +
        '<td class="nowrap">' + (x.lm ? fmtD(x.lm) : '<span class="muted">—</span>') + '</td>' +
        '<td>' + (x.low ? '<span class="st Late">Low stock</span>' : x.dead ? '<span class="st Pending">Dead stock</span>' : x.q > 0 ? '<span class="st Done">In stock</span>' : '<span class="st Waiting">Nil</span>') + '</td><td>' + (typeof prCanAsk === 'function' && prCanAsk() && !prPending(x.m.code) ? '<button class="btn sm" data-act="pr-ask" data-c="' + esc(x.m.code) + '">Price</button>' : '') + '</td></tr>').join('')
        : '<tr><td colspan="13" class="empty">No items</td></tr>') + '</table></div>');
    VIEWS.stock.rows = rows;
    const qi = $('#stkQ'); if (qi) qi.addEventListener('input', () => { VIEWS.stock.q = qi.value; clearTimeout(VIEWS.stock.t); VIEWS.stock.t = setTimeout(() => { VIEWS.stock.render(); const i = $('#stkQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); });
  }
};
ACTIONS['stk-f'] = el => { VIEWS.stock.f = el.dataset.f === VIEWS.stock.f ? '' : (el.dataset.f || ''); VIEWS.stock.render(); };
ACTIONS['stock-csv'] = () => downloadCsv('stock-' + todayYmd() + '.csv', [['Material', 'Name', 'Group', 'UOM', 'Stock', 'Price', 'Value', 'Last movement', 'Status']].concat((VIEWS.stock.rows || []).map(x => [x.m.code, x.m.name, x.m.group, x.m.uom, x.q, x.pr || '', x.val ? Math.round(x.val) : '', x.lm || '', x.low ? 'Low stock' : x.dead ? 'Dead stock' : x.q > 0 ? 'In stock' : 'Nil'])));

VIEWS.rejstock = {
  mod: 'store', render() {
    const { rej, rejLine, rejScrap, rtvx } = stockMaps(); const edit = can('store', 'edit');
    const list = mp => Object.entries(mp).filter(([, q]) => q > 0.0001).map(([k, q]) => ({ m: matBy(k) || { code: k.toUpperCase(), name: '', uom: '' }, q }));
    const g = list(rej);
    const codes = Array.from(new Set(Object.keys(rejLine).concat(Object.keys(rejScrap)))).filter(k => (rejLine[k] || 0) > 0.0001 || (rejScrap[k] || 0) > 0.0001);
    let h = subTitle('Rejection Stock') +
      '<h2 style="margin-top:0">GRN rejection</h2><div class="tbl-wrap"><table><tr><th>Material</th><th>Name</th><th>UOM</th><th class="num">Rejected qty</th><th></th></tr>' +
      (g.length ? g.map(x => '<tr><td><b>' + esc(x.m.code) + '</b></td><td>' + esc(x.m.name) + '</td><td>' + esc(x.m.uom || '') + '</td><td class="num late-txt">' + qtyFmt(x.q) + '</td><td class="right">' + (edit ? '<a href="#/rtv">RTV \u2192</a>' : '') + '</td></tr>').join('') : '<tr><td colspan="5" class="empty">No GRN rejection stock</td></tr>') + '</table></div>' +
      '<h2>Line rejection</h2><div class="tbl-wrap"><table><tr><th>Material</th><th>Name</th><th>UOM</th><th class="num">Unused (returnable)</th><th class="num">Used (not returnable)</th><th></th></tr>' +
      (codes.length ? codes.map(k => { const m = matBy(k) || { code: k.toUpperCase(), name: '', uom: '' }; const a = rejLine[k] || 0, b = rejScrap[k] || 0;
        return '<tr><td><b>' + esc(m.code) + '</b></td><td>' + esc(m.name) + '</td><td>' + esc(m.uom || '') + '</td><td class="num">' + (a > 0.0001 ? qtyFmt(a) : '\u2014') + '</td><td class="num late-txt">' + (b > 0.0001 ? qtyFmt(b) : '\u2014') + '</td>' +
          '<td class="right nowrap">' + (edit && a > 0.0001 ? '<a href="#/rtv">RTV \u2192</a> ' : '') + (edit && b > 0.0001 ? '<button class="btn sm ghost" data-act="scrap-open" data-c="' + esc(m.code) + '">Write off</button>' : '') + '</td></tr>' +
          (VIEWS.rejstock.scrap === m.code ? '<tr class="inline-form"><td colspan="6"><div class="row"><label>Write-off qty * (max ' + qtyFmt(b) + ')<input id="scQty" type="number" min="0" step="any" value="' + b + '"></label><label>Remark<input id="scRem" placeholder="e.g. scrapped / sold as waste"></label><button class="btn primary sm" data-act="scrap-save" data-c="' + esc(m.code) + '" data-max="' + b + '">Write off</button></div></td></tr>' : ''); }).join('')
        : '<tr><td colspan="6" class="empty">No line rejection stock</td></tr>') + '</table></div>';
    const xs = []; Store.all('grns').filter(g2 => !g2.hold).forEach(g2 => (g2.lines || []).forEach(l => { if (l.excess_status === 'Rejected' && num(l.excess) > 0) xs.push({ g: g2, l }); }));
    const xret = {}; Store.all('rtvs').filter(r => r.source === 'excess').forEach(r => { const k = norm(r.vendor + '|' + r.material); xret[k] = (xret[k] || 0) + num(r.qty); });
    h += '<h2>Excess RTV stock</h2><div class="tbl-wrap"><table><tr><th>GRN No</th><th>GRN Date</th><th>Vendor</th><th>Invoice No</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Excess Rejected</th><th>Rejected By</th><th class="num">Balance to Return</th><th></th></tr>' +
      (xs.length ? xs.map(({ g: g2, l }) => { const k = norm(g2.vendor + '|' + l.material); const back = Math.min(num(l.excess), xret[k] || 0); xret[k] = Math.max(0, (xret[k] || 0) - num(l.excess)); const m = matBy(l.material) || {}; const bal = num(l.excess) - back;
        return '<tr><td><b>' + esc(g2.no) + '</b></td><td>' + fmtD(g2.date) + '</td><td>' + esc(g2.vendor) + '</td><td>' + esc(g2.invoice || '') + '</td><td>' + esc(l.material) + '</td><td>' + esc(m.name || '') + '</td><td>' + esc(m.uom || '') + '</td><td class="num">' + qtyFmt(l.excess) + '</td><td>' + esc(l.excess_by || '') + '</td><td class="num late-txt">' + qtyFmt(bal) + '</td><td class="right">' + (edit && bal > 0.0001 ? '<a href="#/rtv">RTV \u2192</a>' : '') + '</td></tr>'; }).join('')
        : '<tr><td colspan="11" class="empty">No excess RTV stock</td></tr>') + '</table></div>';
    const log = Store.all('issues').filter(i => i.type === 'line_reject').slice().sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1).slice(0, 20);
    h += '<h2>Recent line rejections</h2><div class="tbl-wrap"><table><tr><th>No</th><th>Date</th><th>Job Card</th><th>Material</th><th class="num">Qty</th><th>Reason</th><th>Condition</th><th>Vendor</th><th>By</th></tr>' +
      (log.length ? log.map(i => '<tr><td><b>' + esc(i.no) + '</b></td><td class="nowrap">' + fmtD(i.date) + '</td><td>' + esc(i.to_jc || '') + '</td><td>' + esc(i.material) + '</td><td class="num">' + qtyFmt(i.qty) + '</td><td>' + esc(i.reason || '') + '</td><td>' + (i.returnable ? 'Unused \u2014 back to vendor' : 'Used \u2014 not returnable') + '</td><td>' + esc(i.vendor || '') + '</td><td>' + esc(i.by) + '</td></tr>').join('') : '<tr><td colspan="9" class="empty">No line rejections yet</td></tr>') + '</table></div>';
    setMain(h);
  }
};
ACTIONS['scrap-open'] = el => { VIEWS.rejstock.scrap = VIEWS.rejstock.scrap === el.dataset.c ? null : el.dataset.c; VIEWS.rejstock.render(); };
ACTIONS['scrap-save'] = el => {
  if (!requirePerm('store', 'edit')) return;
  const qty = num($('#scQty').value); if (qty <= 0 || qty > num(el.dataset.max) + 1e-9) { flash('Write-off qty must be between 0 and ' + qtyFmt(num(el.dataset.max)) + '.', 'err'); return; }
  const i = Store.put('issues', { id: uid(), no: nextNo('issues', 'ISS'), date: todayYmd(), type: 'scrap', material: el.dataset.c, qty, remark: $('#scRem').value.trim(), status: 'Pending', by: ME.name, at: nowIso() });
  audit('rejection.writeoff', i.no, el.dataset.c + ' × ' + qty + ' · waiting for approval'); VIEWS.rejstock.scrap = null; flash('Write-off sent for approval (Issue Approvals).'); VIEWS.rejstock.render();
};

const RTV_UI = { form: false };
const RTV_REASONS = ['Rejection Return', 'Excess Return', 'Quality Issue', 'Wrong Material', 'Damaged'];
VIEWS.rtv = {
  mod: 'store', render() {
    const edit = can('store', 'edit');
    const { rej } = stockMaps();
    let h = subTitle('Rejection RTV — Return To Vendor') + '<div class="toolbar"><span class="grow"></span>' + (edit ? newBtn('New RTV', 'rtv-new') : '') + '</div>';
    if (RTV_UI.form && edit) {
      // vendor-wise rejection sources from GRNs
      const srcRows = [];
      Store.all('grns').filter(g => !g.hold).forEach(g => g.lines.forEach(l => { if (num(l.rejected) > 0) srcRows.push({ vendor: g.vendor, material: l.material, invoice: g.invoice, date: g.date, qty: num(l.rejected), source: 'grn' }); if (l.excess_status === 'Rejected' && num(l.excess) > 0) srcRows.push({ vendor: g.vendor, material: l.material, invoice: g.invoice, date: g.date, qty: num(l.excess), source: 'excess' }); }));
      Store.all('issues').filter(i => i.type === 'line_reject' && i.returnable && i.vendor).forEach(i => srcRows.push({ vendor: i.vendor, material: i.material, invoice: 'LINE ' + (i.to_jc || ''), date: i.date, qty: num(i.qty), source: 'line' }));
      const returned = {};
      Store.all('rtvs').forEach(r => { const k = norm(r.vendor + '|' + r.material + '|' + (r.source || 'grn')); returned[k] = (returned[k] || 0) + num(r.qty); });
      const avail = srcRows.map(r => { const k = norm(r.vendor + '|' + r.material + '|' + r.source); const take = Math.min(r.qty, Math.max(0, r.qty - (returned[k] || 0))); returned[k] = Math.max(0, (returned[k] || 0) - r.qty); return Object.assign({}, r, { avail: take }); }).filter(r => r.avail > 0);
      const vendors = Array.from(new Set(avail.map(r => r.vendor)));
      const sel = RTV_UI.vendor || vendors[0] || '';
      h += '<div class="card"><div class="card-b"><div class="row">' +
        '<label>Vendor *<select id="rvVen">' + (vendors.length ? vendors.map(v => '<option' + (v === sel ? ' selected' : '') + '>' + esc(v) + ' (' + avail.filter(r => r.vendor === v).length + ')</option>').join('') : '<option value="">No rejection stock</option>') + '</select></label>' +
        '<label>Reason<select id="rvWhy">' + RTV_REASONS.map(x => '<option>' + x + '</option>').join('') + '</select></label>' +
        '<label>Vehicle No<input id="rvVeh" placeholder="HR-26-XX-1234"></label><label>Driver Name<input id="rvDrv"></label><label style="flex:1">Remarks<input id="rvRem" placeholder="Optional remarks (printed on NRGP)"></label></div>' +
        '<table style="margin-top:8px;max-width:820px"><tr><th>#</th><th>Item</th><th>Code</th><th>Invoice</th><th>UOM</th><th>Date</th><th class="num">Rejected Qty</th><th class="num" style="width:110px">Return Qty</th></tr>' +
        avail.filter(r => r.vendor === sel).map((r, i) => '<tr data-rvrow data-mat="' + esc(r.material) + '" data-inv="' + esc(r.invoice) + '" data-src="' + r.source + '" data-max="' + r.avail + '"><td class="muted">' + (i + 1) + '</td><td>' + esc((matBy(r.material) || {}).name || '') + '</td><td>' + esc(r.material) + '</td><td>' + esc(r.invoice) + '</td><td>' + esc((matBy(r.material) || {}).uom || '') + '</td><td class="nowrap">' + fmtD(r.date) + '</td><td class="num late-txt">' + qtyFmt(r.avail) + '</td><td><input class="qty right" type="number" min="0" max="' + r.avail + '" step="any" data-rvq value="' + r.avail + '"></td></tr>').join('') +
        '</table></div><div class="card-f"><button class="btn primary" data-act="rtv-save">Create RTV &amp; Generate NRGP</button><span id="rvMsg" class="small"></span></div></div>';
    }
    const rows = Store.all('rtvs').slice().sort((a2, b2) => b2.no < a2.no ? -1 : 1);
    h += '<div class="tbl-wrap"><table><tr><th>NRGP</th><th>Date</th><th>Vendor</th><th>Item</th><th>Code</th><th class="num">Qty</th><th>Invoice</th><th>Reason</th><th>Vehicle</th><th>By</th><th></th></tr>' +
      (rows.length ? rows.map(r => '<tr><td><b>' + esc(r.no) + '</b></td><td class="nowrap">' + fmtD(r.date) + '</td><td>' + esc(r.vendor) + '</td><td>' + esc((matBy(r.material) || {}).name || '') + '</td><td>' + esc(r.material) + '</td><td class="num">' + qtyFmt(r.qty) + '</td><td>' + esc(r.invoice || '') + '</td><td class="small">' + esc(r.reason || '') + '</td><td>' + esc(r.vehicle || '') + '</td><td>' + esc(r.by) + '</td><td class="right"><button class="btn sm ghost" data-act="nrgp-print" data-id="' + esc(r.id) + '">NRGP</button></td></tr>').join('') : '<tr><td colspan="11" class="empty">No RTVs</td></tr>') + '</table></div>';
    setMain(h);
    const v = $('#rvVen'); if (v) v.addEventListener('change', e => { RTV_UI.vendor = e.target.value.replace(/ \(\d+\)$/, ''); VIEWS.rtv.render(); });
  }
};
ACTIONS['rtv-new'] = () => { RTV_UI.form = !RTV_UI.form; RTV_UI.vendor = null; VIEWS.rtv.render(); };
ACTIONS['rtv-save'] = () => {
  if (!requirePerm('store', 'edit')) return;
  const ven = ($('#rvVen').value || '').replace(/ \(\d+\)$/, '');
  const rows = $$('tr[data-rvrow]').map(tr => ({ material: tr.dataset.mat, invoice: tr.dataset.inv, source: tr.dataset.src || 'grn', qty: num($('[data-rvq]', tr).value), max: num(tr.dataset.max) })).filter(r => r.qty > 0);
  if (!ven || !rows.length) { $('#rvMsg').innerHTML = '<span class="late-txt">Vendor and return qty are required.</span>'; return; }
  const over = rows.find(r => r.qty > r.max + 1e-9);
  if (over) { $('#rvMsg').innerHTML = '<span class="late-txt">' + esc(over.material) + ': cannot return more than the rejected qty.</span>'; return; }
  const why = $('#rvWhy').value, veh = $('#rvVeh').value.trim(), drv = $('#rvDrv').value.trim(), rem = $('#rvRem').value.trim();
  const ids = rows.map(r => Store.put('rtvs', { id: uid(), no: fyNo('rtvs', 'NRGP', 4), date: todayYmd(), vendor: ven, material: r.material, uom: (matBy(r.material) || {}).uom || '', qty: r.qty, invoice: r.invoice, source: r.source, reason: why, vehicle: veh, driver: drv, remarks: rem, by: ME.name }).id);
  audit('rtv.create', Store.get('rtvs', ids[0]).no, ven + ' · ' + rows.map(r => r.material + '×' + r.qty).join(', ') + ' · ' + why);
  RTV_UI.form = false; flash('RTV created for ' + rows.length + ' item(s) — print the NRGP.'); VIEWS.rtv.render();
  ACTIONS['nrgp-print']({ dataset: { id: ids[0] } });
};
ACTIONS['nrgp-print'] = el => {
  const r = Store.get('rtvs', el.dataset.id); if (!r) return;
  const sib = Store.all('rtvs').filter(x => x.vendor === r.vendor && x.date === r.date && x.reason === r.reason && x.vehicle === r.vehicle);
  const v = vendorBy(r.vendor) || {};
  const w = nxDocWin();
  w.document.write('<html><head><title>' + esc(r.no) + '</title><style>body{font:13px/1.5 system-ui;margin:30px;color:#111}table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #999;padding:5px 8px;text-align:left}h2{margin:0}small{color:#555}</style></head><body>' +
    '<div style="display:flex;justify-content:space-between"><div><h2>' + esc(settings().company || '') + '</h2><small>' + esc(settings().address || '') + (settings().gstin ? ' · GSTIN ' + esc(settings().gstin) : '') + '</small></div>' +
    '<div style="text-align:right"><h2>Non-Returnable Gate Pass (NRGP)</h2><small>Ref: ' + esc(r.no) + ' · ' + fmtD(r.date) + '</small></div></div>' +
    '<p><b>Vendor:</b> ' + esc(r.vendor) + (v.address ? ', ' + esc(v.address) : '') + (v.gstin ? '<br>GSTIN: ' + esc(v.gstin) : '') + (v.mobile ? ' · Mob: ' + esc(v.mobile) : '') + '</p>' +
    '<table><tr><th>S.No</th><th>Item Description</th><th>Item Code</th><th>Invoice Ref</th><th>UOM</th><th>Qty</th></tr>' +
    sib.map((x, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc((matBy(x.material) || {}).name || '') + '</td><td>' + esc(x.material) + '</td><td>' + esc(x.invoice || '') + '</td><td>' + esc(x.uom) + '</td><td>' + qtyFmt(x.qty) + '</td></tr>').join('') +
    '<tr><td colspan="5" style="text-align:right"><b>Total Quantity:</b></td><td><b>' + qtyFmt(sib.reduce((s2, x) => s2 + num(x.qty), 0)) + '</b></td></tr></table>' +
    '<p>Reason / Purpose: ' + esc(r.reason || '') + '<br>Vehicle No: ' + esc(r.vehicle || '') + '<br>Driver Name: ' + esc(r.driver || '') + '<br>Remarks: ' + esc(r.remarks || '') + '</p>' +
    '<p><small>Declaration: Goods are being returned to the vendor and are non-returnable against this gate pass.</small></p>' +
    '<p style="margin-top:40px">Prepared By: ' + esc(r.by) + ' _____________ &nbsp;&nbsp;&nbsp; Authorised Signatory _____________</p>' +
    '<script>window.print()</' + 'script></body></html>');
  w.document.close();
};

VIEWS.materials = {
  mod: 'masters', render() {
    masterView({
      col: 'materials', mod: 'masters', title: 'Materials', view: VIEWS.materials, sort: 'code', paste: true,
      cols: [{ k: 'code', l: 'Item Code', w: 100, upper: true, ph: 'auto' }, { k: 'name', l: 'Item Name', ph: 'Item name' },
        { k: 'group', l: 'Category', opts: () => [''].concat(itemCats()).map(v => ({ v, l: v || '—' })) },
        { k: 'uom', l: 'UOM', opts: () => UOMS.map(v => ({ v, l: v })) },
        { k: 'rack', l: 'Rack No.', w: 80, upper: true },
        { k: 'gst', l: 'GST %', type: 'number', w: 70 }, { k: 'hsn', l: 'HSN', w: 90 },
        { k: 'min_level', l: 'Min level', type: 'number', w: 80 }],
      defaults: { uom: 'PCS' },
      beforeAdd: d => { if (!String(d.code || '').trim()) d.code = itemCodeAuto(d.group); },
      validate: d => (!String(d.name || '').trim() ? 'Item name is required.' : Store.all('materials').some(x => x.id !== d.id && d.code && norm(x.code) === norm(d.code)) ? 'Code exists.' : ''),
      canDelete: d => isSuperAdmin(),
      inUse: d => { const w = itemUsedWhere(d.code); return w ? d.code + ' is used in: ' + w + ' — cannot delete.' : ''; }
    });
  }
};

/* ================= DEVELOPMENT: BOM ================= */
/* The half-made BOM lives in this browser (per user) while it is being typed: a sync, a wrong click or a reload
   does not lose it. It is offered back on the BOM screen and goes when the BOM is saved or discarded. */
const bomDraftKey = () => 'nx_bom_draft_' + ((typeof ME !== 'undefined' && ME && ME.id) || 'x');
let BOM_DRAFT_T = 0;
function bomDraftCollect() {
  const v = id => { const el = $('#' + id); return el ? String(el.value || '').trim() : ''; };
  const rows = bomRows().map(r => ({ process: r.process || '', section: r.section || '', category: r.category || '', material: r.material || r.item || '', qty: r.qty, supplier: r.supplier || '', remark: r.remark || '' }))
    .filter(r => r.material || r.qty || r.section || r.category);
  const d = { at: nowIso(), brand: v('nbBrand'), article: v('nbArt'), style: v('nbStyle'), colour: v('nbCol'), gender: v('nbGen'), category: v('nbCat'), run: v('nbRun'), mould: v('nbMould'), remark: v('nbRem'), rows };
  const ph = (window.NBF || {}).photo || ''; if (ph && ph.length < 1500000) d.photo = ph;
  return d;
}
const bomDraftHas = d => !!(d && (d.brand || d.article || (d.rows || []).length));
function bomDraftSave() { try { if (curView().v !== 'bom' || !$('#nbSheet')) return; const d = bomDraftCollect(); if (bomDraftHas(d)) localStorage.setItem(bomDraftKey(), JSON.stringify(d)); else localStorage.removeItem(bomDraftKey()); } catch (e) { console.warn(e); } }
function bomDraftQueue() { clearTimeout(BOM_DRAFT_T); BOM_DRAFT_T = setTimeout(bomDraftSave, 400); }
function bomDraftLoad() { try { const d = JSON.parse(localStorage.getItem(bomDraftKey()) || 'null'); return bomDraftHas(d) ? d : null; } catch (e) { return null; } }
function bomDraftClear() { clearTimeout(BOM_DRAFT_T); try { localStorage.removeItem(bomDraftKey()); } catch (e) { } }
ACTIONS['bom-draft-discard'] = () => { bomDraftClear(); const b = $('#nbDraftBar'); if (b) b.remove(); flash('Draft discarded.'); };
ACTIONS['bom-draft-restore'] = () => {
  const d = bomDraftLoad(); if (!d) return;
  const set = (id, val) => { const el = $('#' + id); if (el) el.value = val || ''; };
  const br = $('#nbBrand'); if (br) { if (d.brand && !Array.from(br.options).some(o => o.value === d.brand)) br.insertAdjacentHTML('beforeend', '<option>' + esc(d.brand) + '</option>'); br.value = d.brand || ''; br.dispatchEvent(new Event('change', { bubbles: true })); }
  const ar = $('#nbArt'); if (ar && d.article) { if (!Array.from(ar.options).some(o => o.value === d.article)) ar.insertAdjacentHTML('beforeend', '<option value="' + esc(d.article) + '">' + esc(d.article) + '</option>'); ar.disabled = false; ar.value = d.article; }
  const sty = $('#nbStyle'); if (sty) sty.innerHTML = styleOpts(d.style || ''); set('nbCol', d.colour); set('nbGen', d.gender); set('nbCat', d.category); set('nbRun', d.run); set('nbMould', d.mould); set('nbRem', d.remark);
  if (d.photo) { window.NBF = window.NBF || {}; NBF.photo = d.photo; const t = $('#nbPhotoTag'); if (t) t.innerHTML = '<img src="' + d.photo + '">'; }
  bomSetRows(d.rows || []); const b = $('#nbDraftBar'); if (b) b.remove(); MAIN_DIRTY = true;
  flash('Draft restored — ' + (d.rows || []).length + ' row(s). Check it and Save BOM.');
};
VIEWS.bom = {
  mod: 'development', render(param) {
    const edit = can('development', 'edit');
    if (!edit) { go('boms'); return; }
    const brands = Store.all('customers').map(c => c.name);
    const kvIn = (id, list, ph) => '<input id="' + id + '"' + (list ? ' list="' + list + '"' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' autocomplete="off">';
    // punched-order lines that still need a BOM (a BOM for the same brand+article+style
    // with the same colour — or blank colour = all colours — counts as made)
    const pend = [];
    const bs = brandScope(); Store.all('orders').filter(o => brandOk(o.customer_name, bs)).forEach(o => (o.lines || []).forEach(l => {
      const key = norm(o.customer_name + '|' + l.article + '|' + (l.style || '') + '|' + (l.colour || ''));
      if (pend.some(p => p.key === key)) return;
      const has = Store.all('boms').some(b2 => norm(b2.brand || '') === norm(o.customer_name) && norm(b2.article) === norm(l.article) &&
        norm(b2.style || '') === norm(l.style || '') && (!String(b2.colour || '').trim() || norm(b2.colour) === norm(l.colour || '')));
      if (!has) pend.push({ key, brand: o.customer_name, article: l.article, style: l.style || '', colour: l.colour || '', gender: l.gender || '', category: o.category || '', run: l.size_run || l.size || '', mould: o.tooling_no || '' });
    }));
    const pendBrands = Array.from(new Set(pend.map(p => p.brand)));
    let h = subTitle('Development BOM') + '<div class="card"><div class="card-b">' + dlMat('dlMatB') + dlVendor() + bomPickLists() +
      '<datalist id="dlCatJc2">' + itemCats().map(x => '<option>' + x + '</option>').join('') + '</datalist><datalist id="dlCatB">' + fieldOptions('category').map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>' +
      '<div class="jcdoc"><div class="jcban">BILL OF MATERIALS</div><div class="jcmid">' +
      '<div class="jcl"><table class="jckv">' +
      '<tr><td class="k">Brand *</td><td><select id="nbBrand"><option value="">Select brand…</option>' + pendBrands.map(x => '<option>' + esc(x) + '</option>').join('') + '</select></td></tr>' +
      '<tr><td class="k">Article Name *</td><td><select id="nbArt" disabled><option value="">—</option></select></td></tr>' +
      '<tr><td class="k">Style Name</td><td><select id="nbStyle">' + styleOpts('') + '</select></td></tr>' +
      '<tr><td class="k">Colour Wise</td><td>' + kvIn('nbCol', '', 'blank = all colours') + '</td></tr>' +
      '<tr><td class="k">Gender</td><td><select id="nbGen"><option value=""></option>' + GENDERS_().map(g => '<option>' + g + '</option>').join('') + '</select></td></tr>' +
      '<tr><td class="k">Category</td><td>' + kvIn('nbCat', 'dlCatB') + '</td></tr>' +
      '<tr><td class="k">Size Run</td><td>' + kvIn('nbRun', '', 'e.g. 6X10') + '</td></tr>' +
      '<tr><td class="k">Last (Mould No)</td><td>' + kvIn('nbMould') + '</td></tr>' +
      '<tr><td class="k">Date</td><td>' + fmtD(new Date()) + '</td></tr></table></div>' +
      '<div class="jcph-wrap"><label class="jcph jcph-form" title="Click to add the product photo"><span id="nbPhotoTag">PRODUCT PHOTO</span><input type="file" id="nbPhoto" accept="image/*" style="display:none"></label>' +
      '<div class="jcrem"><span class="k">REMARK</span><input id="nbRem"></div></div></div>' +
      '<div class="toolbar" style="margin-top:10px"><a class="small" data-act="bom-line">+ Add Row</a><a class="small" data-act="bom-paste-t">Bulk Paste</a>' +
      '<label class="small" style="flex-direction:row;align-items:center;gap:4px">Copy items from <select id="nbCopy" style="height:26px"><option value="">—</option>' + Store.all('boms').map(x => '<option value="' + esc(x.id) + '">' + esc(x.article + (x.colour ? ' · ' + x.colour : '') + ' v' + x.version) + '</option>').join('') + '</select></label><span class="grow"></span><span id="nbRmc" class="small"></span></div>' +
      '<div id="nbPasteBox" class="hidden"><textarea id="nbPaste" rows="5" class="mono" placeholder="PROCESS | SECTION | CATEGORY | ITEM NAME | NORMS | PRICE | SUPPLIER | REMARK  (Tab or | separated — Excel/Sheets paste works directly; you can also paste straight into the table below)"></textarea> <button class="btn sm" data-act="bom-paste-go">Import</button></div>' +
      '<div id="nbSheet" class="bom-sheet"></div><div class="small muted" style="margin-top:4px">Works like Excel: click and drag to select, type to overwrite, Ctrl+C / Ctrl+V to and from Excel, right click for more, F1 for all keys. Item Code, UOM, Price and Cost fill themselves.</div></div>' +
      '</div><div class="card-f"><button class="btn primary" data-act="bom-save">Save BOM</button><span id="nbMsg" class="small"></span></div></div>';
    setMain(h);
    const m = $('#main'); window.NBF = { photo: '' };
    const dr = bomDraftLoad();
    if (dr) m.insertAdjacentHTML('afterbegin', '<div class="panel" id="nbDraftBar" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>Unsaved BOM</b> from ' + fmtDT(dr.at) + (dr.brand || dr.article ? ' · ' + esc([dr.brand, dr.article, dr.colour].filter(Boolean).join(' · ')) : '') + ' · ' + (dr.rows || []).length + ' row(s)<span class="grow"></span><button class="btn sm primary" data-act="bom-draft-restore">Restore</button><button class="btn sm" data-act="bom-draft-discard">Discard</button></div>');
    m.addEventListener('input', bomDraftQueue); m.addEventListener('change', bomDraftQueue);
    m.addEventListener('change', e => {
      if (e.target.id === 'nbPhoto') readImg(e.target.files[0], src => { NBF.photo = src; $('#nbPhotoTag').innerHTML = '<img src="' + src + '">'; });
      if (e.target.id === 'nbCopy' && e.target.value) { const src = Store.get('boms', e.target.value); bomSetRows(src.lines || []); bomDraftQueue(); }
      if (e.target.id === 'nbBrand') {
        const sel = $('#nbArt'); const mine = pend.filter(p => p.brand === e.target.value);
        sel.disabled = !mine.length;
        sel.innerHTML = '<option value="">' + (mine.length ? 'Select article…' : 'All BOMs made for this brand') + '</option>' +
          mine.map(p => '<option value="' + esc(p.article) + '" data-k="' + esc(p.key) + '">' + esc([p.article, p.style, p.colour, p.gender, p.category].filter(Boolean).join(' · ')) + '</option>').join('');
        ['nbStyle', 'nbCol', 'nbCat', 'nbRun', 'nbMould'].forEach(id => { $('#' + id).value = ''; }); $('#nbGen').value = '';
      }
      if (e.target.id === 'nbArt') {
        const opt = e.target.selectedOptions[0]; const p = pend.find(x => x.key === (opt ? opt.dataset.k : ''));
        if (p) { $('#nbStyle').innerHTML = styleOpts(p.style); $('#nbCol').value = p.colour; $('#nbGen').value = p.gender; $('#nbCat').value = p.category; $('#nbRun').value = p.run; $('#nbMould').value = p.mould; }
      }
    });
    m.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); ACTIONS['bom-save'](); } });
    bomSheet([]);
    $('#nbBrand').focus();
    // #/bom/<brand>|<article>: the form opens on that article (from a flow step or a job card)
    if (param && param.includes('|')) {
      const [b, a] = param.split('|'); const br = $('#nbBrand');
      if (b && Array.from(br.options).some(x => x.value === b)) { br.value = b; br.dispatchEvent(new Event('change', { bubbles: true })); const ar = $('#nbArt'); const opt = Array.from(ar.options).find(x => norm(x.value) === norm(a)); if (opt) { ar.value = opt.value; ar.dispatchEvent(new Event('change', { bubbles: true })); } else flash('A BOM for ' + esc(a) + ' is already made — pick the article by hand if a new version is wanted.'); }
      else flash('No pending article for ' + esc(b) + ' — every BOM is made.');
    }
  }
};
// the processes and sections already written on earlier BOMs, so the same words keep being used
/* ---- BOM Sections: every section belongs to one process. Kept as a master (Settings › BOM Sections);
   this list is the fallback until the master has rows. ---- */
const BOM_SEC_DEFAULT = [['VAMP', 'CUTTING'], ['LINING', 'CUTTING'], ['FOAM', 'CUTTING'], ['THREAD', 'CLOSING'], ['SOLE', 'PACKING'], ['SIZE LABEL', 'CLOSING'], ['PRINTING COLOR', 'CUTTING'], ['UPPER', 'CLOSING'], ['QTR STREP', 'CUTTING'], ['HF/PRINTING', 'CLOSING'], ['UPPER THREAD 1', 'CLOSING'], ['UPPER THREAD 2', 'CLOSING'], ['LINING THREAD', 'CLOSING'], ['TOE R/F', 'CUTTING'], ['COUNTER STIFFNER', 'CUTTING'], ['SOCKS', 'PACKING'], ['LACE', 'PACKING'], ['BOBBIN THREAD', 'CLOSING'], ['STROBEL THREAD', 'PACKING'], ['STROBEL', 'CUTTING'], ['EYESTAY', 'PACKING'], ['TONGUE', 'CLOSING'], ['COLLAR FOAM', 'CUTTING'], ['COMPOUND', 'MOULDING'], ['COUNTER', 'CUTTING'], ['TOP EYELET', 'CUTTING'], ['TONGUE FOAM', 'CUTTING'], ['COLLAR', 'CUTTING'], ['TOE', 'CUTTING'], ['COLLAR LINING', 'CUTTING'], ['TONGUE LINING', 'CUTTING'], ['TONGUE LOOP', 'CUTTING'], ['SYNTHETIC', 'CUTTING'], ['FABRIC', 'CUTTING'], ['SILICON', 'CLOSING'], ['JIBBITZ', 'PACKING'], ['FOXING', 'PACKING']];
function bomSections() {
  const rows = Store.all('bom_sections').filter(r => r.section).map(r => ({ section: String(r.section).trim().toUpperCase(), process: String(r.process || '').trim().toUpperCase() }));
  return (rows.length ? rows : BOM_SEC_DEFAULT.map(([section, process]) => ({ section, process }))).sort((a, b) => a.section.localeCompare(b.section));
}
function bomProcesses() { return Array.from(new Set(bomSections().map(r => r.process).filter(Boolean))).sort(); }
function bomProcessOf(section) { const r = bomSections().find(x => x.section === String(section || '').trim().toUpperCase()); return r ? r.process : ''; }
function bomSel(nb, list, v) {
  v = String(v || '').trim().toUpperCase(); const os = list.slice(); if (v && !os.includes(v)) os.unshift(v);
  return '<select data-nb="' + nb + '"><option value="">' + (nb === 'section' ? 'Section…' : 'Process…') + '</option>' + os.map(o => '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>';
}
VIEWS.bomsections = {
  mod: 'settings', render() {
    masterView({
      col: 'bom_sections', mod: 'settings', title: 'BOM Sections', view: VIEWS.bomsections, sort: 'section', paste: true,
      cols: [{ k: 'section', l: 'Section', upper: true, ph: 'e.g. VAMP' }, { k: 'process', l: 'Process', opts: () => [''].concat(Array.from(new Set(bomProcesses().concat(['CUTTING', 'CLOSING', 'PACKING', 'MOULDING']))).sort()).map(v => ({ v, l: v || '—' })) }],
      normalize: d => { d.section = String(d.section || '').trim().toUpperCase(); d.process = String(d.process || '').trim().toUpperCase(); },
      validate: d => !d.section ? 'Section is required.' : !d.process ? 'Pick the process.' : Store.all('bom_sections').some(x => x.id !== d.id && norm(x.section) === norm(d.section)) ? 'Section exists.' : '',
      inUse: d => Store.all('boms').some(b => (b.lines || []).some(l => norm(l.section) === norm(d.section))) ? 'Section is used in a BOM — rename it instead.' : ''
    });
    if (!Store.all('bom_sections').length) $('#main').insertAdjacentHTML('beforeend', '<div class="small muted" style="margin-top:8px">No rows yet — the BOM is using the built-in list of ' + BOM_SEC_DEFAULT.length + ' sections. ' + (can('settings', 'edit') ? '<a data-act="bs-seed">Load it here</a> to edit it.' : '') + '</div>');
  }
};
ACTIONS['bs-seed'] = () => { if (!requirePerm('settings', 'edit')) return; BOM_SEC_DEFAULT.forEach(([section, process]) => Store.put('bom_sections', { id: 'bs_' + section.toLowerCase().replace(/[^a-z0-9]+/g, '_'), section, process })); audit('bom_sections.seed', '', BOM_SEC_DEFAULT.length + ' sections loaded'); VIEWS.bomsections.render(); };
function bomPickLists() {
  const P = new Set(), S = new Set();
  Store.all('boms').forEach(b => (b.lines || []).forEach(l => { if (l.process) P.add(String(l.process).trim().toUpperCase()); if (l.section) S.add(String(l.section).trim().toUpperCase()); }));
  const opts = set => Array.from(set).sort().map(v => '<option>' + esc(v) + '</option>').join('');
  return '<datalist id="dlProcB">' + opts(P) + '</datalist><datalist id="dlSecB">' + opts(S) + '</datalist>';
}
// the item list of one row shows only the items of that row's category
function bomMatList(cat) {
  const dl = $('#dlMatB'); if (!dl) return;
  const list = Store.all('materials').filter(m => !cat || norm(m.group) === norm(cat));
  dl.innerHTML = list.map(m => '<option value="' + esc(m.code) + '">' + esc(m.name + ' · ' + m.uom) + '</option>').join('');
}
/* ---- the BOM lines are an Excel-like sheet (the same one as Production / Dispatch). One row = one BOM line:
   Process, Section, Category, Item Name, Norms, Supplier, Remark are typed; Item Code, UOM, Price and Cost fill themselves.
   Same rules as before: a section sets its process, an item must be of the row's category, the price is the approved one. */
let BOM_GRID = null;
const bomRows = () => (BOM_GRID ? BOM_GRID.rows() : []).filter(r => [r.process, r.section, r.category, r.item, r.qty, r.supplier, r.remark].some(v => String(v == null ? '' : v).trim() !== ''));
const bomMatOf = v => { v = String(v || '').trim(); return v ? Store.all('materials').find(x => norm(x.name) === norm(v) || norm(x.code) === norm(v)) || null : null; };
function bomRowFrom(l) {
  l = l || {}; const m = matBy(l.material) || bomMatOf(l.material) || null;
  return { id: uid(), process: String(l.process || '').toUpperCase(), section: String(l.section || '').toUpperCase(), category: l.category || (m ? m.group || '' : ''),
    item: m ? m.name : (l.material || ''), material: m ? m.code : '', qty: l.qty == null || l.qty === '' ? '' : num(l.qty), supplier: l.supplier || '', remark: l.remark || '' };
}
const bomPlain = r => ({ process: r.process, section: r.section, category: r.category, material: r.material || r.item, qty: r.qty, supplier: r.supplier, remark: r.remark });
function bomSheet(lines) {
  const host = $('#nbSheet'); if (!host) return;
  const rows = (lines || []).map(bomRowFrom);
  BOM_GRID = sheetGrid(host, {
    freeze: 0, minRows: Math.max(15, rows.length + 5), rows,
    blank: () => ({ id: uid(), process: '', section: '', category: '', item: '', material: '', qty: '', supplier: '', remark: '' }),
    cols: [
      { key: 'process', label: 'Process *', w: 110, choices: () => bomProcesses() },
      { key: 'section', label: 'Section *', w: 130, choices: () => bomSections().map(r => r.section) },
      { key: 'category', label: 'Category', w: 130, choices: () => itemCats() },
      { key: 'item', label: 'Item Name *', w: 320, wrap: true, choices: () => Store.all('materials').flatMap(m => [m.name, m.code]).filter(Boolean) },
      { key: 'material', label: 'Item Code', w: 95, ro: true },
      { key: 'uom', label: 'UOM', w: 60, ro: true, fmt: r => (matBy(r.material) || {}).uom || '' },
      { key: 'qty', label: 'Norms *', w: 80, type: 'number', num: true },
      { key: 'price', label: 'Price', w: 80, ro: true, num: true, fmt: r => { const m = matBy(r.material); return m && num(m.price) > 0 ? num(m.price) : ''; } },
      { key: 'cost', label: 'Cost', w: 90, ro: true, num: true, fmt: r => { const m = matBy(r.material); const c = m ? num(r.qty) * num(m.price) : 0; return c ? Math.round(c * 100) / 100 : ''; } },
      { key: 'supplier', label: 'Supplier', w: 170, choices: () => Store.all('vendors').map(v => String(v.name || '').trim()).filter(Boolean) },
      { key: 'remark', label: 'Remark', w: 160 }
    ],
    onEdit: (row, key, val) => {
      if (key === 'section') { const p = bomProcessOf(val); if (p) row.process = p; }
      if (key === 'item') {
        const m = bomMatOf(val);
        if (!m) { row.material = ''; return; }
        if (row.category && norm(m.group) !== norm(row.category)) { flash(esc(m.name) + ' is a ' + esc(m.group) + ' item — this row is ' + esc(row.category) + '. Change the category or pick a ' + esc(row.category) + ' item.', 'err'); row.item = ''; row.material = ''; return; }
        row.item = m.name; row.material = m.code; if (!row.category) row.category = m.group || '';
      }
      if (key === 'category') { const m = matBy(row.material); if (m && val && norm(m.group) !== norm(val)) { row.item = ''; row.material = ''; } }
    },
    onDirty: () => { bomRecalc(); bomDraftQueue(); MAIN_DIRTY = true; setTimeout(() => BOM_GRID && BOM_GRID.redraw(), 0); }
  });
  bomRecalc();
}
function bomSetRows(lines) { bomSheet(lines); }
function bomRecalc() {
  const rows = bomRows();
  let rmc = 0; rows.forEach(r => { const m = matBy(r.material); if (m) rmc += num(r.qty) * num(m.price); });
  const noPrice = rows.filter(r => r.material && !(num((matBy(r.material) || {}).price) > 0)).map(r => r.material);
  $('#nbRmc').innerHTML = (rmc ? '<b>Total RMC/Pair: ₹' + money(rmc) + '</b>' : '') +
    (noPrice.length ? '<div class="small late-txt">' + noPrice.length + ' item(s) have no approved price yet — ask for it and the COGS fills itself once the Super Admin approves. <button class="btn sm" data-act="bom-ask-price" data-c="' + esc(noPrice.join(',')) + '">Ask price</button></div>' : '');
}
ACTIONS['bom-ask-price'] = el => { const codes = String(el.dataset.c || '').split(',').filter(Boolean); if (codes.length && typeof prDialog === 'function') prDialog(codes, 'BOM', '', 'Price for BOM items'); };
ACTIONS['bom-line'] = () => { if (BOM_GRID) bomSheet(bomRows().map(bomPlain).concat(Array.from({ length: 10 }, () => ({})))); };
ACTIONS['bom-paste-t'] = () => $('#nbPasteBox').classList.toggle('hidden');
function bomImportText(text) {
  let ok = 0, bad = [], badSup = []; const added = [];
  const matOf = c => Store.all('materials').find(x => norm(x.name) === norm(c) || norm(x.code) === norm(c));
  const isNum = c => /^\d*\.?\d+$/.test(c);
  text.split(/\r?\n/).forEach(line => {
    const cells = line.split(/\t|\s*\|\s*/).map(x => x.trim());
    if (!cells.join('')) return;
    // the item-name cell anchors the row; before it: [Process, Section, Category] (right-aligned),
    // after it: numbers = Norms then Price, texts = Supplier then Remark
    const mi = cells.findIndex(c => c && matOf(c));
    if (mi < 0) { bad.push(cells.find(Boolean) || line.trim()); return; }
    const m = matOf(cells[mi]);
    const before = cells.slice(0, mi), after = cells.slice(mi + 1);
    const nums = [], txts = [];
    after.forEach(c => { if (c === '') return; if (isNum(c)) nums.push(c); else txts.push(c); });
    added.push(({
      process: before.length >= 3 ? before[before.length - 3] : '',
      section: before.length >= 2 ? before[before.length - 2] : '',
      category: before.length >= 1 ? before[before.length - 1] : (m.group || ''),
      material: m.code, uom: m.uom, qty: nums[0] || '', price: m.price || '',
      supplier: supplierOf(txts[0] || '', badSup), remark: txts[1] || ''
    })); ok++;
  });
  if (ok) { bomSheet(bomRows().filter(r => r.item || r.qty).map(bomPlain).concat(added)); bomDraftQueue(); }
  flash(ok + ' items imported.' + (bad.length ? ' Not matched: ' + esc(bad.join(', ')) : '') + (badSup.length ? ' Supplier left blank, not in Vendors: ' + esc(Array.from(new Set(badSup)).join(', ')) : ''), (bad.length || badSup.length) ? 'err' : '');
}
ACTIONS['bom-paste-go'] = () => { $('#nbPasteBox').classList.add('hidden'); bomImportText($('#nbPaste').value); };
ACTIONS['bom-save'] = () => {
  if (!requirePerm('development', 'edit')) return;
  const brand = $('#nbBrand').value.trim(); const artIn = $('#nbArt').value.trim().toUpperCase();
  const art = (Store.all('items').find(i => norm(i.code) === norm(artIn) || norm(i.name) === norm(artIn)) || { code: artIn }).code;
  const style = $('#nbStyle').value.trim(), col = $('#nbCol').value.trim(), gen = $('#nbGen').value, cat = $('#nbCat').value.trim();
  const badItem = bomRows().filter(r => String(r.item || '').trim() && !bomMatOf(r.item)).map(r => r.item);
  if (badItem.length) { $('#nbMsg').innerHTML = '<span class="late-txt">Not in the Item master: ' + esc(badItem.join(', ')) + ' — select the item from the list; names cannot be typed or changed here.</span>'; return; }
  const lines = bomRows().map(r => {
    const m = matBy(r.material) || bomMatOf(r.item);
    return m ? { process: String(r.process || '').trim(), section: String(r.section || '').trim(), category: String(r.category || '').trim() || m.group || '', material: m.code, uom: m.uom, qty: num(r.qty), price: num(m.price), supplier: String(r.supplier || '').trim(), remark: String(r.remark || '').trim() } : null;
  }).filter(l => l && l.qty > 0);
  if (!brand || !art || !lines.length) { $('#nbMsg').innerHTML = '<span class="late-txt">Brand, Article and at least one item line (Norms > 0) are required.</span>'; return; }
  const bad = m2 => { $('#nbMsg').innerHTML = '<span class="late-txt">' + m2 + '</span>'; };
  if (!((window.NBF || {}).photo)) return bad('Add the product photo — a BOM is not saved without it.');
  const noProc = lines.map((l, i) => !l.process ? i + 1 : 0).filter(Boolean);
  if (noProc.length) return bad('Process is required on every line — row ' + noProc.join(', ') + '.');
  const noSec = lines.map((l, i) => !l.section ? i + 1 : 0).filter(Boolean);
  if (noSec.length) return bad('Section is required on every line — row ' + noSec.join(', ') + '.');
  const offCat = lines.filter(l => { const m = matBy(l.material); return m && l.category && norm(m.group) !== norm(l.category); });
  if (offCat.length) return bad('Item not in its row\'s category: ' + esc(offCat.map(l => (matBy(l.material) || {}).name + ' (' + l.category + ')').join(', ')) + '.');
  const badSup = badSuppliers(lines); if (badSup.length) { $('#nbMsg').innerHTML = '<span class="late-txt">Supplier not in Vendors master: ' + esc(badSup.join(', ')) + ' — select a vendor from the list.</span>'; return; }
  const dupKey = lines.map(l => norm(l.section + '|' + l.material)).filter((x, i, a2) => a2.indexOf(x) !== i);
  if (dupKey.length) { $('#nbMsg').innerHTML = '<span class="late-txt">Duplicate Section + Item — remove it.</span>'; return; }
  const ver = Store.all('boms').filter(b2 => norm(b2.article) === norm(art) && norm(b2.brand || '') === norm(brand) && norm(b2.style || '') === norm(style) && norm(b2.colour || '') === norm(col)).reduce((mx, b2) => Math.max(mx, b2.version), 0) + 1;
  const b2 = Store.put('boms', { id: uid(), brand, article: art, style, colour: col, gender: gen, category: cat, size_run: $('#nbRun').value.trim(), mould_no: $('#nbMould').value.trim(), photo: (window.NBF || {}).photo || '', remark: $('#nbRem').value.trim().toUpperCase(), version: ver, lines, status: 'Pending', by: ME.name, at: nowIso() });
  bomDraftClear();
  audit('bom.create', art + ' v' + ver, brand + (col ? ' · ' + col : '') + ' · ' + lines.length + ' items · RMC ₹' + money(lines.reduce((s2, l) => s2 + l.qty * l.price, 0)));
  flash('BOM saved: ' + esc(art) + ' v' + ver + (ver > 1 ? ' (new version)' : '') + ' — waiting for the Development Head\'s approval.'); go('boms');
};
/* ---- BOM approval: the Development Head makes a BOM Final; until then no job card takes it ---- */
ACTIONS['bom-approve'] = el => {
  const b = Store.get('boms', el.dataset.id); if (!b) return;
  if (!canApproveBom()) { flash('Only the Development Head can approve a BOM.', 'err'); return; }
  if (!window.NX_BULK && !el.direct) { bomApproveAsk(b); return; }
  b.status = 'Final'; b.approved_by = ME.name; b.approved_at = nowIso(); Store.put('boms', b);
  audit('bom.approve', b.article + ' v' + b.version, (b.brand || '') + (b.colour ? ' · ' + b.colour : '') + ' · ' + b.lines.length + ' items');
  flash(esc(b.article) + ' v' + b.version + ' approved — job cards will take this BOM now.'); VIEWS.boms.render();
};
ACTIONS['bom-reject'] = el => {
  const b = Store.get('boms', el.dataset.id); if (!b) return;
  if (!canApproveBom()) { flash('Only the Development Head can reject a BOM.', 'err'); return; }
  reasonDialog('Reject BOM ' + b.article + ' v' + b.version, 'Reject', why => { b.status = 'Rejected'; b.reject_why = why; b.rejected_by = ME.name; b.rejected_at = nowIso(); Store.put('boms', b); audit('bom.reject', b.article + ' v' + b.version, why); flash('BOM rejected.'); VIEWS.boms.render(); return ''; }, true);
};
/* ---- Amend a pending BOM at approval: the approver (or Development) corrects the lines in place; it stays Pending ---- */
function bomAmRow(l) {
  const m = matBy(l.material) || {};
  return '<tr data-bam><td><input data-f="process" value="' + esc(l.process || '') + '" list="dlBamProc" style="width:90px"></td><td><input data-f="section" value="' + esc(l.section || '') + '" style="width:110px"></td>' +
    '<td><input data-f="material" value="' + esc(l.material || '') + '" list="dlBamMat" style="width:95px"><div class="small muted" data-nm>' + esc(m.name || '') + '</div></td>' +
    '<td><input data-f="qty" type="number" step="any" value="' + esc(l.qty == null ? '' : l.qty) + '" style="width:80px"></td><td data-uom>' + esc(m.uom || l.uom || '') + '</td>' +
    '<td><input data-f="price" type="number" step="any" value="' + esc(l.price == null ? '' : l.price) + '" style="width:70px"></td>' +
    '<td><input data-f="supplier" value="' + esc(l.supplier || '') + '" list="dlVen" style="width:140px"></td><td><input data-f="remark" value="' + esc(l.remark || '') + '" style="width:90px"></td>' +
    '<td><button type="button" class="btn sm ghost" data-bam-del title="Take this line out">✕</button></td></tr>';
}
function bomDlgClose(id) { const x = document.getElementById(id); if (x && x.parentNode) x.parentNode.removeChild(x); }
ACTIONS['bom-amend'] = el => {
  const b = Store.get('boms', el.dataset.id); if (!b) return;
  if (b.status !== 'Pending') { flash('Only a pending BOM can be amended.', 'err'); return; }
  if (!(canApproveBom() || can('development', 'edit'))) { flash('You cannot amend a BOM.', 'err'); return; }
  bomDlgClose('bamDlg');
  const procs = Array.from(new Set(Store.all('boms').flatMap(x => (x.lines || []).map(l => l.process)).filter(Boolean)));
  const d = document.createElement('div'); d.id = 'bamDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg" style="width:min(1100px,97vw)"><div class="dlg-h">Amend BOM — ' + esc([b.brand, b.article, b.colour].filter(Boolean).join(' · ')) + ' v' + esc(b.version || 1) + '</div>' +
    '<div class="small muted" style="margin-bottom:6px">Correct the items here. The BOM stays <b>Pending</b>; approve it after the correction. Item = item code (pick from the list).</div>' +
    dlMat('dlBamMat') + dlVendor() + '<datalist id="dlBamProc">' + procs.map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>' +
    '<div class="tbl-wrap" style="max-height:60vh"><table class="bomflat"><thead><tr><th>Process</th><th>Section</th><th>Item</th><th class="num">Norms</th><th>UOM</th><th class="num">Price</th><th>Supplier</th><th>Remark</th><th></th></tr></thead><tbody id="bamBody">' +
    (b.lines || []).map(bomAmRow).join('') + '</tbody></table></div>' +
    '<div class="toolbar" style="margin-top:6px"><button type="button" class="btn sm" data-bam-add>+ Add line</button><span class="grow"></span><label class="small">Why amended <input id="bamWhy" placeholder="e.g. wrong colour patta" style="width:260px"></label></div>' +
    '<div class="dlg-f"><span id="bamMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-bam-cancel>Cancel</button><button class="btn primary" data-bam-ok>Save amendment</button></div></div>';
  document.body.appendChild(d);
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape') bomDlgClose('bamDlg'); });
  d.addEventListener('input', ev => {
    const i = ev.target; if (i.dataset.f !== 'material') return; const tr = i.closest('tr'); const m = matBy(i.value.trim());
    tr.querySelector('[data-nm]').textContent = m ? m.name : (i.value.trim() ? 'not in item master' : ''); tr.querySelector('[data-uom]').textContent = m ? m.uom || '' : '';
    const pr = tr.querySelector('[data-f=price]'); if (m && !num(pr.value)) pr.value = m.price || '';
  });
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-bam-cancel]')) { bomDlgClose('bamDlg'); return; }
    if (ev.target.closest('[data-bam-del]')) { const tr = ev.target.closest('tr'); tr.parentNode.removeChild(tr); return; }
    if (ev.target.closest('[data-bam-add]')) { const last = (b.lines || []).slice(-1)[0] || {}; d.querySelector('#bamBody').insertAdjacentHTML('beforeend', bomAmRow({ process: last.process || '', section: '' })); return; }
    if (!ev.target.closest('[data-bam-ok]')) return;
    const bad = t => { d.querySelector('#bamMsg').textContent = t; };
    const lines = []; let err = '';
    Array.from(d.querySelectorAll('tr[data-bam]')).forEach((tr, i) => {
      const v = k => (tr.querySelector('[data-f=' + k + ']').value || '').trim();
      if (!v('material') && !v('qty')) return;
      const m = matBy(v('material'));
      if (!m) { err = err || 'Row ' + (i + 1) + ': item "' + v('material') + '" is not in the item master.'; return; }
      if (!(num(v('qty')) > 0)) { err = err || 'Row ' + (i + 1) + ': norms must be more than 0.'; return; }
      if (!v('process') || !v('section')) { err = err || 'Row ' + (i + 1) + ': process and section are required.'; return; }
      const prev = (b.lines || []).find(l => norm(l.material) === norm(m.code) && norm(l.section || '') === norm(v('section'))) || {};
      lines.push(Object.assign({}, prev, { process: v('process').toUpperCase(), section: v('section').toUpperCase(), category: m.group || prev.category || '', material: m.code, qty: num(v('qty')), uom: m.uom || prev.uom || '', price: num(v('price')), supplier: v('supplier'), remark: v('remark').toUpperCase() }));
    });
    if (err) return bad(err);
    if (!lines.length) return bad('A BOM needs at least one line.');
    const bs = badSuppliers(lines); if (bs.length) return bad('Supplier not in Vendors master: ' + bs.join(', '));
    const key = l => norm(l.section + '|' + l.material);
    const dup = lines.map(key).filter((x, i, a) => a.indexOf(x) !== i); if (dup.length) return bad('Same item twice in the same section — take one out.');
    const was = new Map((b.lines || []).map(l => [key(l), l])), now = new Map(lines.map(l => [key(l), l]));
    const ch = [];
    lines.forEach(l => { const o = was.get(key(l)); if (!o) ch.push('+ ' + l.material + ' ' + l.qty + ' ' + l.uom); else ['qty', 'price', 'supplier', 'process', 'remark'].forEach(f => { if (String(o[f] == null ? '' : o[f]) !== String(l[f] == null ? '' : l[f])) ch.push(l.material + ' ' + f + ': ' + (o[f] == null ? '' : o[f]) + ' → ' + (l[f] == null ? '' : l[f])); }); });
    (b.lines || []).forEach(l => { if (!now.has(key(l))) ch.push('− ' + l.material); });
    if (!ch.length) return bad('Nothing changed.');
    const why = (d.querySelector('#bamWhy').value || '').trim();
    b.lines = lines; b.amend_log = (b.amend_log || []).concat([{ by: ME.name, at: nowIso(), why, changes: ch.slice(0, 60) }]); Store.put('boms', b);
    audit('bom.amend', b.article + ' v' + b.version, (b.colour ? b.colour + ' · ' : '') + ch.length + ' change(s)' + (why ? ' · ' + why : '') + ': ' + ch.slice(0, 12).join('; '));
    bomDlgClose('bamDlg'); flash('BOM amended — ' + ch.length + ' change(s). It is still Pending: approve it when it is right.'); VIEWS.boms.render();
  });
};
/* ---- Approve asks first: "Confirm approve" approves at once; "AI check" has the AI look at items and norms
   (not prices) against another colour of the same article, then the approver approves or amends ---- */
function bomApproveAsk(b) {
  bomDlgClose('baiDlg');
  const d = document.createElement('div'); d.id = 'baiDlg'; d.className = 'dlg-back';
  const title = esc([b.brand, b.article, b.colour].filter(Boolean).join(' · ')) + ' v' + esc(b.version || 1);
  const ai = typeof aiOk === 'function' && aiOk() && CLOUD && !DEMO;
  const shell = (inner, checked) => '<div class="dlg" style="width:min(620px,95vw)"><div class="dlg-h">Approve BOM — ' + title + '</div><div style="max-height:60vh;overflow:auto">' + inner + '</div>' +
    '<div class="dlg-f"><span class="grow"></span><button class="btn" data-bai-close>Cancel</button>' +
    (checked && (canApproveBom() || can('development', 'edit')) ? '<button class="btn" data-bai-amend>Amend</button>' : '') +
    (!checked && ai ? '<button class="btn" data-bai-check>✨ AI check</button>' : '') +
    '<button class="btn primary" data-bai-ok>Confirm approve</button></div></div>';
  d.innerHTML = shell('<p>' + (b.lines || []).length + ' items. Approve now, or let the AI check the items and norms first' + (ai ? '' : ' (AI is not available for you)') + '.</p>', false);
  document.body.appendChild(d);
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape') bomDlgClose('baiDlg'); });
  d.addEventListener('click', async ev => {
    if (ev.target.closest('[data-bai-close]')) { bomDlgClose('baiDlg'); return; }
    if (ev.target.closest('[data-bai-ok]')) { bomDlgClose('baiDlg'); ACTIONS['bom-approve']({ dataset: { id: b.id }, direct: true }); return; }
    if (ev.target.closest('[data-bai-amend]')) { bomDlgClose('baiDlg'); ACTIONS['bom-amend']({ dataset: { id: b.id } }); return; }
    if (!ev.target.closest('[data-bai-check]')) return;
    d.innerHTML = shell('<div class="muted" style="padding:12px">AI is checking the items and norms…</div>', true);
    try {
      const r = await aiCall({ action: 'bomcheck', id: b.id });
      const u = r.usage || {}; const inr = ((u.input || 0) * 0.10 + (u.output || 0) * 0.50) / 1e6 * 90;
      d.innerHTML = shell('<div class="anx-card" style="max-width:none">' + aiMd(r.answer || '') + '</div><div class="small muted" style="margin-top:6px">AI checked items and norms only (not prices) · ≈ ₹' + inr.toFixed(3) + ' · AI can make mistakes.</div>', true);
    } catch (e) { d.innerHTML = shell('<div class="late-txt" style="padding:12px">' + esc(e.message) + '</div>', true); }
  });
}
/* ---- Suppliers on a BOM can change later; every open job card made from it follows ---- */
ACTIONS['bom-suppliers'] = el => {
  const b = Store.get('boms', el.dataset.id); if (!b || !requirePerm('development', 'edit')) return;
  const body = '<div class="small muted" style="margin-bottom:8px">' + esc(b.article) + ' v' + b.version + (b.brand ? ' · ' + esc(b.brand) : '') + (b.colour ? ' · ' + esc(b.colour) : '') + '. The new supplier goes on this BOM and on every open job card of this article.</div>' +
    '<div class="tbl-wrap"><table><tr><th>Item</th><th>Section</th><th>Supplier</th></tr>' + b.lines.map((l, i) => '<tr><td>' + esc((matBy(l.material) || {}).name || l.material) + '</td><td>' + esc(l.section || '') + '</td><td>' + vendorSel('data-bsup="' + i + '"', l.supplier || '') + '</td></tr>').join('') + '</table></div>';
  lpDialog('Change suppliers', body, 'Save suppliers', d => {
    const changes = []; b.lines.forEach((l, i) => { const v = ($('[data-bsup="' + i + '"]', d) || { value: l.supplier }).value.trim(); if (v !== (l.supplier || '')) { changes.push({ material: l.material, from: l.supplier || '', to: v }); l.supplier = v; } });
    if (!changes.length) return 'Nothing changed.';
    const bad = badSuppliers(b.lines); if (bad.length) return 'Supplier not in Vendors master: ' + bad.join(', ');
    b.supplier_log = (b.supplier_log || []).concat(changes.map(c => Object.assign({ by: ME.name, at: nowIso() }, c))); Store.put('boms', b);
    // open job cards of this article (same brand; same colour when the BOM names one) follow
    let jcs = 0, lines = 0;
    Store.all('job_cards').filter(j => j.status !== 'Closed' && norm(j.article) === norm(b.article) && (!b.brand || norm(j.brand) === norm(b.brand)) && (!b.colour || norm(j.colour || '') === norm(b.colour))).forEach(j => {
      let n = 0; (j.lines || []).forEach(l => { const c = changes.find(x => norm(x.material) === norm(l.material)); if (c && (l.supplier || '') !== c.to) { l.supplier = c.to; n++; } });
      if (n) { Store.put('job_cards', j); jcs++; lines += n; }
    });
    audit('bom.suppliers', b.article + ' v' + b.version, changes.map(c => c.material + ': ' + (c.from || '—') + ' → ' + c.to).join('; ') + (jcs ? ' · ' + lines + ' line(s) on ' + jcs + ' job card(s) updated' : ''));
    flash('Suppliers saved' + (jcs ? ' — ' + jcs + ' open job card(s) updated too.' : '.')); VIEWS.boms.render(); return '';
  });
};
VIEWS.boms = {
  mod: 'development', render() {
    const byKey = {};
    const bs = brandScope(); Store.all('boms').filter(b2 => brandOk(b2.brand, bs)).forEach(b2 => { const k = norm(b2.article + '|' + (b2.brand || '') + '|' + (b2.style || '') + '|' + (b2.colour || '')); if (!byKey[k] || byKey[k].version < b2.version) byKey[k] = b2; });
    const rows = Object.values(byKey).sort((a2, b3) => a2.article.localeCompare(b3.article));
    setMain(subTitle('Created BOMs', 'latest version per article+brand+style+colour') + '<div class="toolbar"><span class="grow"></span>' + (can('development', 'edit') ? '<a class="btn primary" href="#/bom">+ Make BOM</a>' : '') + '</div>' +
      '<div class="tbl-wrap"><table class="bomflat"><tr><th>Brand</th><th>Article</th><th>Style</th><th>Colour</th><th>Gender</th><th>Ver</th><th class="num">Sr</th><th>Process</th><th>Section</th><th>Category</th><th>Item Name</th><th>Item Code</th><th>UOM</th><th class="num">Norms</th><th class="num">Price</th><th class="num">Cost</th><th class="num">COGS/pair</th><th>Supplier</th><th>Remark</th><th>Date</th><th>Status</th><th class="noprint"></th></tr>' +
      (rows.length ? rows.map(b2 => b2.lines.map((l, i) => '<tr' + (i === 0 ? ' class="bomfirst"' : '') + (b2.status === 'Pending' ? ' style="background:#fffbe6"' : b2.status === 'Rejected' ? ' class="muted"' : '') + '><td>' + esc(b2.brand || '') + '</td><td><b>' + esc(b2.article) + '</b></td><td>' + esc(b2.style || '') + '</td><td>' + esc(b2.colour || '') + '</td><td>' + esc(b2.gender || '') + '</td><td>v' + b2.version + '</td><td class="num">' + (i + 1) + '</td><td>' + esc(l.process || '') + '</td><td>' + esc(l.section || '') + '</td><td>' + esc(l.category || '') + '</td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.material) + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + l.qty + '</td><td class="num">' + (l.price ? money(l.price) : '') + '</td><td class="num">' + (l.price ? money(num(l.qty) * num(l.price)) : '') + '</td><td class="num">' + (i === 0 ? '<b>' + money(bomCogsOf(b2)) + '</b>' + (bomNoPrice(b2).length ? '<div class="small late-txt">' + bomNoPrice(b2).length + ' no price</div>' : '') : '') + '</td><td>' + esc(l.supplier || '') + '</td><td>' + esc(l.remark || '') + '</td><td>' + fmtD(b2.at) + '</td><td>' + (i === 0 ? '<span class="st ' + (b2.status === 'Pending' ? 'Pending' : b2.status === 'Rejected' ? 'Late' : 'Done') + '">' + esc(b2.status || 'Final') + '</span>' + (b2.approved_by ? '<div class="small muted">' + esc(b2.approved_by) + ' · ' + fmtD(b2.approved_at) + '</div>' : b2.reject_why ? '<div class="small late-txt">' + esc(b2.reject_why) + '</div>' : '') : '') + '</td>' +
          '<td class="noprint nowrap right">' + (i === 0 ? ((b2.status === 'Pending' && canApproveBom() ? '<button class="btn sm primary" data-act="bom-approve" data-id="' + esc(b2.id) + '">Approve</button> <button class="btn sm" data-act="bom-reject" data-id="' + esc(b2.id) + '">Reject</button> ' : '') + (b2.status === 'Pending' && (canApproveBom() || can('development', 'edit')) ? '<button class="btn sm" data-act="bom-amend" data-id="' + esc(b2.id) + '">Amend</button> ' : '') + (can('development', 'edit') && b2.status !== 'Rejected' ? '<button class="btn sm ghost" data-act="bom-suppliers" data-id="' + esc(b2.id) + '">Suppliers</button> ' : '') + '<button class="btn sm ghost" data-act="print-bom" data-id="' + esc(b2.id) + '">Print</button>') : '') + '</td></tr>').join('')).join('') : '<tr><td colspan="22" class="empty">No BOMs yet</td></tr>') + '</table></div>');
  }
};

/* ================= PRODUCTION ================= */
const REQ_UI = { form: false, method: 'jc', jc: '', dept: '', cons: [] };
const reqIsOpen = r => !['Issued', 'Rejected', 'Closed'].includes(r.status);
function staleReqs() { return Store.all('requisitions').filter(r => r.status === 'Pending' && (Date.now() - new Date(r.date + 'T00:00')) > 24 * 3600000); }
// qty of a slip line issued (approved) / sent to store (pending + approved)
function reqIssued(reqNo, code) { return Store.all('issues').filter(i => i.req_no === reqNo && norm(i.material) === norm(code) && i.status === 'Approved' && !i.type).reduce((s2, i) => s2 + num(i.qty), 0); }
function reqSent(reqNo, code) { return Store.all('issues').filter(i => i.req_no === reqNo && norm(i.material) === norm(code) && (i.status === 'Pending' || i.status === 'Approved') && !i.type).reduce((s2, i) => s2 + num(i.qty), 0); }
// stock already held by open slips (not yet issued) and by pending direct issues
function reqHeld(code) {
  let q = 0;
  Store.all('requisitions').filter(reqIsOpen).forEach(r => (r.lines || []).forEach(l => { if (norm(l.material) === norm(code)) q += lineOpen(r, l); }));
  Store.all('issues').filter(i => i.status === 'Pending' && !i.req_no && norm(i.material) === norm(code)).forEach(i => { q += num(i.qty); });
  return q;
}
function lineOpen(r, l) { return l.closed ? 0 : Math.max(0, num(l.qty) - reqIssued(r.no, l.material)); }
function lineLeft(r, l) { return l.closed ? 0 : Math.max(0, num(l.qty) - reqSent(r.no, l.material)); }
function freeStock(code) { return Math.max(0, stockOf(code) - reqHeld(code) - (typeof adjPending === 'function' ? adjPending(code) : 0) - (typeof kitHeld === 'function' ? kitHeld(code) : 0)); }
// JC qty still to be asked for: required − issued − already on an open slip
function jcOpenReqQty(jc, code) { return Store.all('requisitions').filter(r => reqIsOpen(r) && norm(r.jc_no) === norm(jc)).reduce((s2, r) => s2 + (r.lines || []).filter(l => norm(l.material) === norm(code)).reduce((a, l) => a + lineOpen(r, l), 0), 0); }
function reqJcRows(jc, proc) {
  const j = jcBy(jc); if (!j) return [];
  return (j.lines || []).filter(l => !proc || !String(l.process || '').trim() || norm(l.process) === norm(proc)).map(l => {
    const pend = Math.max(0, num(l.required) - issuedToJc(j.no, l.material) - jcOpenReqQty(j.no, l.material));
    const free = freeStock(l.material);
    return { material: l.material, uom: l.uom || (matBy(l.material) || {}).uom || '', pend, free, cap: Math.min(pend, free) };
  }).filter(x => x.pend > 0.0001);
}
const reqProcs = () => { const j = REQ_UI.method === 'jc' && REQ_UI.jc ? jcBy(REQ_UI.jc) : null; const fromJc = j ? Array.from(new Set((j.lines || []).map(l => String(l.process || '').trim()).filter(Boolean))) : []; return fromJc.length ? fromJc : optList('process'); };
const reqPR = () => '<label>Process *<select id="nrProc">' + selOpts(reqProcs(), REQ_UI.process || '') + '</select></label>';
const reqLP = () => '<label>Line *<select id="nrLine">' + selOpts(optList('prod_line'), REQ_UI.line || '') + '</select></label><label>Picker Name *<input id="nrPick" autocomplete="off" placeholder="Type the picker name" value="' + esc(REQ_UI.picker || '') + '"></label>';   // typed by hand
const consumables = () => Store.all('materials').filter(m => /consumable/i.test(m.group || '')).sort((a, b) => String(a.name).localeCompare(String(b.name)));
function reqCoverage(reqQty, stock) { return stock >= reqQty ? '<span class="st Done">Covered</span>' : stock > 0 ? '<span class="st Pending">' + qtyFmt(stock) + ' only</span>' : '<span class="st Late">No stock</span>'; }
VIEWS.requisition = {
  mod: 'production', render() {
    const edit = can('production', 'edit'); const U = REQ_UI;
    let h = '';
    const stale = staleReqs();
    if (stale.length) h += '<div class="panel" style="border-left:3px solid var(--late);margin-bottom:10px"><b>' + stale.length + ' slip(s) pending for 24h+</b> <a href="#/issuance">Issuance →</a></div>';
    h += '<div class="toolbar"><span class="grow"></span>' + (edit ? newBtn('New requisition', 'req-new') : '') + '</div>';
    if (U.form && edit) {
      h += '<div class="card"><div class="card-b"><div class="row"><label>Method *<select id="nrMethod"><option value="jc">Job Card</option><option value="cons"' + (U.method === 'cons' ? ' selected' : '') + '>Consumable Items</option></select></label>';
      if (U.method === 'jc') {
        h += '<label>Job Card *<select id="nrJc"><option value="">— select —</option>' + Store.all('job_cards').filter(j => j.status !== 'Closed').sort((a, b) => String(a.no).localeCompare(String(b.no))).map(j => '<option value="' + esc(j.no) + '"' + (norm(j.no) === norm(U.jc) ? ' selected' : '') + '>' + esc(j.no + ' · ' + (j.brand || '') + ' · ' + (j.article || '')) + '</option>').join('') + '</select></label>';
        h += reqPR() + reqLP() + '<label>Requested By<input value="' + esc(ME.name) + '" readonly></label></div>';
        const rows = U.jc && U.process ? reqJcRows(U.jc, U.process) : [];
        h += '<div class="tbl-wrap" style="margin-top:8px"><table class="bomflat nopage" id="nrTable"><tr><th>Item Name</th><th>UOM</th><th class="num">Req Qty</th><th class="num">Stock</th><th>Coverage</th><th class="num">Requisition Qty</th></tr>' +
          (!U.jc || !U.process ? '<tr><td colspan="6" class="empty">Select a Job Card and Process</td></tr>' : rows.length ? rows.map(x => '<tr data-rrow data-mat="' + esc(x.material) + '" data-cap="' + x.cap + '"><td>' + esc((matBy(x.material) || {}).name || x.material) + '</td><td>' + esc(x.uom) + '</td><td class="num">' + qtyFmt(x.pend) + '</td><td class="num">' + qtyFmt(x.free) + '</td><td>' + reqCoverage(x.pend, x.free) + '</td><td><input class="qty right" type="number" min="0" max="' + x.cap + '" step="any" data-rq' + (x.free <= 0 ? ' disabled' : '') + '></td></tr>').join('') : '<tr><td colspan="6" class="empty">Nothing pending for this Job Card</td></tr>') + '</table></div>';
        if (rows.some(x => x.cap > 0)) h += '<button class="btn sm" data-act="req-fill" style="margin-top:6px">Fill All Pending Qty</button>';
      } else {
        h += '<label>Department *<select id="nrDept">' + selOpts(deptList(), U.dept || ME.department || '') + '</select></label>' + reqPR() + reqLP() + '<label>Requested By<input value="' + esc(ME.name) + '" readonly></label></div>';
        const cons = consumables();
        h += '<div class="tbl-wrap" style="margin-top:8px"><table class="bomflat nopage" id="nrTable"><tr><th>Item Name</th><th>UOM</th><th class="num">Stock</th><th>Coverage</th><th class="num">Requisition Qty</th><th></th></tr>' +
          (U.cons.length ? U.cons.map((c, i) => { const m = matBy(c.material); const free = m ? freeStock(m.code) : 0; return '<tr data-crow="' + i + '"><td><select data-cmat><option value="">— select —</option>' + cons.map(x => '<option value="' + esc(x.code) + '"' + (m && x.code === m.code ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></td><td>' + esc(m ? m.uom : '') + '</td><td class="num">' + (m ? qtyFmt(free) : '') + '</td><td>' + (m ? reqCoverage(num(c.qty) || 0.0001, free) : '') + '</td><td><input class="qty right" type="number" min="0" step="any" data-cq value="' + esc(c.qty || '') + '"' + (m && free <= 0 ? ' disabled' : '') + '></td><td><button class="btn ghost sm" data-act="req-cdel" data-i="' + i + '">×</button></td></tr>'; }).join('') : '<tr><td colspan="6" class="empty">Add an item</td></tr>') + '</table></div><a class="small" data-act="req-cadd">+ Add item</a>';
      }
      h += '</div><div class="card-f"><button class="btn primary" data-act="req-save">Generate Requisition Slip</button><span id="nrMsg" class="small"></span></div></div>';
    }
    const rows = Store.all('requisitions').slice().sort((a2, b2) => b2.no < a2.no ? -1 : 1);
    h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Req No</th><th>Date</th><th>Method</th><th>JC / Dept</th><th>Process</th><th>Line</th><th>Picker Name</th><th class="num">Sr</th><th>Item Name</th><th>Item Code</th><th class="num">Qty</th><th class="num">Issued</th><th>Status</th><th>Raised By</th><th>Issued By</th><th></th></tr>' +
      (rows.length ? rows.map(r => r.lines.map((l, i) => '<tr' + (i === 0 ? ' class="bomfirst"' : '') + '><td><b>' + esc(r.no) + '</b></td><td>' + fmtD(r.date) + '</td><td>' + (r.method === 'cons' ? 'Consumable Items' : 'Job Card') + '</td><td>' + esc(r.jc_no || r.dept) + '</td><td>' + esc(r.process || '') + '</td><td>' + esc(r.line || '') + '</td><td>' + esc(r.picker || '') + '</td><td class="num">' + (i + 1) + '</td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.material) + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td class="num">' + qtyFmt(reqIssued(r.no, l.material)) + '</td><td><span class="st ' + (r.status === 'Issued' ? 'Done' : r.status === 'Rejected' ? 'Late' : 'Pending') + '">' + esc(r.status) + '</span></td><td>' + esc(r.by) + '</td><td>' + esc(r.issued_by || '') + '</td><td class="right">' + (i === 0 ? '<button class="btn sm ghost" data-act="print-req" data-id="' + esc(r.id) + '">Print Slip</button>' : '') + '</td></tr>').join('')).join('') : '<tr><td colspan="16" class="empty">No requisitions</td></tr>') + '</table></div>';
    setMain(h);
    const m = $('#main');
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'nrMethod') { U.method = t.value; U.jc = ''; U.cons = []; VIEWS.requisition.render(); }
      else if (t.id === 'nrJc') { U.jc = t.value; U.process = ''; VIEWS.requisition.render(); }
      else if (t.id === 'nrDept') U.dept = t.value;
      else if (t.id === 'nrLine') U.line = t.value;
      else if (t.id === 'nrProc') { U.process = t.value; if (U.method === 'jc') VIEWS.requisition.render(); }
      else if (t.id === 'nrPick') U.picker = t.value;
      else if (t.dataset.cmat != null) { const i = +t.closest('tr').dataset.crow; if (U.cons.some((c, k) => k !== i && c.material === t.value)) { flash('Item already added.', 'err'); t.value = U.cons[i].material || ''; return; } U.cons[i].material = t.value; VIEWS.requisition.render(); }
    });
    m.addEventListener('input', e => { if (e.target.dataset.cq != null) U.cons[+e.target.closest('tr').dataset.crow].qty = e.target.value; });
  }
};
ACTIONS['req-fill'] = () => { $$('#nrTable tr[data-rrow] [data-rq]').forEach(inp => { if (!inp.disabled) inp.value = inp.closest('tr').dataset.cap; }); };
ACTIONS['req-cadd'] = () => { REQ_UI.cons.push({ material: '', qty: '' }); VIEWS.requisition.render(); };
ACTIONS['req-cdel'] = el => { REQ_UI.cons.splice(+el.dataset.i, 1); VIEWS.requisition.render(); };
ACTIONS['req-new'] = () => { REQ_UI.form = !REQ_UI.form; REQ_UI.jc = ''; REQ_UI.cons = []; VIEWS.requisition.render(); };
ACTIONS['req-save'] = () => {
  if (!requirePerm('production', 'edit')) return;
  const U = REQ_UI; const msg = t => { $('#nrMsg').innerHTML = '<span class="late-txt">' + t + '</span>'; };
  const stale = staleReqs();
  if (stale.length && !canApprove()) { msg(esc(stale[0].no) + ' has been pending for 24h — Store must issue or reject it first.'); return; }
  const lines = []; let bad = '';
  U.line = $('#nrLine').value; U.picker = String($('#nrPick').value || '').trim(); U.process = $('#nrProc').value;
  if (!U.process) { msg('Select the Process.'); return; }
  if (!U.line || !U.picker) { msg('Select the Line and type the Picker Name.'); return; }
  if (U.method === 'jc') {
    if (!jcBy(U.jc)) { msg('Select a Job Card.'); return; }
    if (typeof kitOf === 'function' && U.process && kitOf(U.jc, U.process)) { msg('This process has kit ' + esc(kitOf(U.jc, U.process).no) + ' — BOM items go out with the kit, not on a requisition slip.'); return; }
    const fresh = Object.fromEntries(reqJcRows(U.jc, U.process).map(x => [norm(x.material), x]));
    $$('#nrTable tr[data-rrow]').forEach(tr => {
      const q = num(($('[data-rq]', tr) || {}).value); if (q <= 0) return;
      const x = fresh[norm(tr.dataset.mat)];
      if (!x || x.free <= 0) { bad = bad || tr.dataset.mat + ': no stock.'; return; }
      if (q > x.cap + 1e-9) { bad = bad || tr.dataset.mat + ': max ' + qtyFmt(x.cap) + '.'; return; }
      lines.push({ material: x.material, qty: q, req: x.pend, stock: x.free });
    });
  } else {
    const dept = $('#nrDept').value; if (!dept) { msg('Select the department.'); return; }
    U.dept = dept;
    U.cons.forEach(c => { const m = matBy(c.material); const q = num(c.qty); if (!m || q <= 0) return; const free = freeStock(m.code); if (free <= 0) { bad = bad || m.name + ': no stock.'; return; } if (q > free + 1e-9) { bad = bad || m.name + ': only ' + qtyFmt(free) + ' free.'; return; } lines.push({ material: m.code, qty: q, stock: free }); });
  }
  if (bad) { msg(esc(bad)); return; }
  if (!lines.length) { msg('Enter a requisition qty for at least one item.'); return; }
  const r = Store.put('requisitions', { id: uid(), no: nextNo('requisitions', 'REQ'), date: todayYmd(), method: U.method, jc_no: U.method === 'jc' ? U.jc : '', dept: U.method === 'jc' ? 'Production' : U.dept, process: U.process, line: U.line, picker: U.picker, lines, status: 'Pending', by: ME.name, at: nowIso() });
  audit('req.create', r.no, (r.jc_no || r.dept) + ' · ' + lines.map(l => l.material + '×' + l.qty).join(', '));
  waSend('requisition', r.id, false, { link: location.origin + location.pathname + '#/issuance' }); U.form = false; U.jc = ''; U.cons = [];
  flash('<b>' + esc(r.no) + '</b> created — sent to Store issuance.'); VIEWS.requisition.render();
};

/* ================= PRODUCTION REPORT ================= */
const PR_UI = { form: false, jc: '', stage: '', qty: {}, remark: '', open: null };
// a job card can be reported only once material has been issued to it
function jcHasIssue(no) { return Store.all('issues').some(i => i.status === 'Approved' && i.type !== 'return' && i.type !== 'line_reject' && i.type !== 'scrap' && [i.to_jc, i.jc, i.jc_no].some(x => x && norm(x) === norm(no))); }
function prodJcs() { return Store.all('job_cards').filter(x => x.status !== 'Closed' && jcHasIssue(x.no)).sort((a, b) => String(a.no).localeCompare(String(b.no))); }
// stages run in the order of the Stage list: a stage can never go beyond what the stage before it has produced (per size)
function prodLimit(j, stage, size, act) {
  const st = optList('prod_stage'); const k = st.indexOf(stage);
  return k > 0 ? Math.min(num(act), prodDone(j.no, st[k - 1], size)) : num(act);
}
function prodDone(jc, stage, size) { return Store.all('prod_reports').filter(p => norm(p.jc_no) === norm(jc) && p.stage === stage).reduce((a, p) => a + (p.sizes || []).filter(x => String(x.size) === String(size)).reduce((b, x) => b + num(x.qty), 0), 0); }
VIEWS.prodreport = {
  mod: 'production', render() {
    const edit = can('production', 'edit'); const U = PR_UI;
    let h = '<div class="toolbar"><span class="grow"></span>' + (edit ? newBtn('Production report', 'pr-new') : '') + '</div>';
    if (U.form && edit) {
      const j = U.jc ? jcBy(U.jc) : null; const o = j ? Store.all('orders').find(x => norm(x.no) === norm(j.order_no)) || {} : {};
      h += '<div class="card"><div class="card-b"><div class="row"><label>Job Card *<input id="prJc" list="dlPrJc" autocomplete="off" value="' + esc(U.jc || '') + '"><datalist id="dlPrJc">' + prodJcs().map(x => '<option value="' + esc(x.no) + '">' + esc((x.brand || '') + ' · ' + (x.article || '') + (x.colour ? ' · ' + x.colour : '')) + '</option>').join('') + '</datalist></label>' +
        '<label>Category<input value="' + esc(j ? j.category || o.category || '' : '') + '" readonly></label><label>Brand<input value="' + esc(j ? j.brand || '' : '') + '" readonly></label><label>Article<input value="' + esc(j ? j.article || '' : '') + '" readonly></label><label>Colour<input value="' + esc(j ? j.colour || '' : '') + '" readonly></label>' +
        '<label>Stage *<select id="prStage">' + selOpts(optList('prod_stage'), U.stage) + '</select></label></div>';
      const sizes = j ? (j.sizes || []) : [];
      h += '<div class="tbl-wrap" style="margin-top:8px"><table class="bomflat nopage nofilter" id="prTable"><tr><th>Size</th><th class="num">Order Qty</th><th class="num">Produced till now (' + esc(U.stage || 'stage') + ')</th><th class="num">' + (U.stage && optList('prod_stage').indexOf(U.stage) > 0 ? 'Done at ' + esc(optList('prod_stage')[optList('prod_stage').indexOf(U.stage) - 1]) : 'Previous stage') + '</th><th class="num">Balance</th><th class="num">Quantity produced (this report)</th></tr>' +
        (!j ? '<tr><td colspan="6" class="empty">Select a Job Card</td></tr>' : !sizes.length ? '<tr><td colspan="6" class="empty">This Job Card has no size breakup</td></tr>' : sizes.map(z => {
          const tgt = num(z.act); const done = U.stage ? prodDone(j.no, U.stage, z.size) : 0; const lim = U.stage ? prodLimit(j, U.stage, z.size, tgt) : tgt; const bal = Math.max(0, lim - done);
          return '<tr data-prs="' + esc(z.size) + '" data-bal="' + bal + '"><td><b>' + esc(z.size) + '</b></td><td class="num">' + qtyFmt(tgt) + '</td><td class="num">' + qtyFmt(done) + '</td><td class="num">' + (U.stage && optList('prod_stage').indexOf(U.stage) > 0 ? qtyFmt(prodDone(j.no, optList('prod_stage')[optList('prod_stage').indexOf(U.stage) - 1], z.size)) : '—') + '</td><td class="num">' + qtyFmt(bal) + '</td><td><input class="qty right" type="number" min="0" step="1" data-prq value="' + esc(U.qty[z.size] || '') + '"' + (U.stage && bal > 0 ? ' max="' + bal + '"' : ' disabled') + '></td></tr>';
        }).join('') + '<tr class="tot"><td>Total</td><td class="num">' + qtyFmt(sizes.reduce((a, z) => a + num(z.act), 0)) + '</td><td class="num">' + (U.stage ? qtyFmt(sizes.reduce((a, z) => a + prodDone(j.no, U.stage, z.size), 0)) : '') + '</td><td></td><td></td><td class="num" id="prTot">' + qtyFmt(Object.values(U.qty).reduce((a, v) => a + num(v), 0)) + '</td></tr>') + '</table></div>' +
        '<label style="margin-top:8px">Remark<textarea id="prRem" rows="2">' + esc(U.remark) + '</textarea></label>' +
        '</div><div class="card-f"><button class="btn primary" data-act="pr-save">Save report</button><span id="prMsg" class="small"></span></div></div>';
    }
    // one line per job card: every stage shows Actual / Plan (plan = job card qty); click a line for the size-wise view
    const reps = Store.all('prod_reports');
    const stages = optList('prod_stage').concat(Array.from(new Set(reps.map(p => p.stage))).filter(x => x && !optList('prod_stage').includes(x)));
    const jcs = Store.all('job_cards').filter(j => reps.some(p => norm(p.jc_no) === norm(j.no)) || (j.status !== 'Closed' && jcHasIssue(j.no)));
    const list = jcs.map(j => { const rs = reps.filter(p => norm(p.jc_no) === norm(j.no)).sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1); return { j, rs, last: rs[0] || null }; })
      .sort((a, b) => ((b.last && b.last.at) || '') < ((a.last && a.last.at) || '') ? -1 : ((b.last && b.last.at) || '') > ((a.last && a.last.at) || '') ? 1 : String(b.j.no).localeCompare(String(a.j.no)));
    const plan = j => (j.sizes || []).reduce((a, z) => a + num(z.act), 0) || num(j.qty);
    const done = (rs, st, size) => rs.filter(p => p.stage === st).reduce((a, p) => a + (p.sizes || []).filter(x => size == null || String(x.size) === String(size)).reduce((b, x) => b + num(x.qty), 0), 0);
    const pa = (act, pl) => { const pct = pl ? Math.min(100, Math.round(act / pl * 100)) : 0; const cls = act <= 0 ? 'pa-0' : act >= pl ? 'pa-done' : 'pa-part';
      return '<div class="pa ' + cls + '"><span class="pa-v"><b>' + qtyFmt(act) + '</b><i>/</i>' + qtyFmt(pl) + '</span><span class="pa-bar"><span style="width:' + pct + '%"></span></span></div>'; };
    h += '<div class="tbl-wrap"><table class="prgrid"><tr><th>Last Report</th><th>Job Card</th><th>Category</th><th>Brand</th><th>Article</th><th>Colour</th><th class="num">Order Qty</th>' + stages.map(st => '<th class="c">' + esc(st) + '<span class="pa-h">Actual / Plan</span></th>').join('') + '</tr>' +
      (list.length ? list.map(x => {
        const j = x.j, pl = plan(j), open = PR_UI.open === j.id;
        let row = '<tr class="click' + (open ? ' pr-open' : '') + '" data-act="pr-toggle" data-id="' + esc(j.id) + '"><td class="nowrap">' + (x.last ? fmtDT(x.last.at) : '<span class="muted">Not started</span>') + '</td><td><b>' + esc(j.no) + '</b></td><td>' + esc(j.category || (Store.all('orders').find(o => norm(o.no) === norm(j.order_no)) || {}).category || (x.last && x.last.category) || '') + '</td><td>' + esc(j.brand || '') + '</td><td>' + esc(j.article || '') + '</td><td>' + esc(j.colour || '') + '</td><td class="num">' + qtyFmt(pl) + '</td>' +
          stages.map(st => '<td>' + pa(done(x.rs, st), pl) + '</td>').join('') + '</tr>';
        if (open) {
          const sizes = (j.sizes || []).length ? j.sizes : [{ size: '—', act: pl }];
          row += '<tr class="inline-form"><td colspan="' + (7 + stages.length) + '"><div class="pr-detail">' +
            '<table class="pr-sz"><tr><th>Size</th><th class="num">Order Qty</th>' + stages.map(st => '<th class="c">' + esc(st) + '</th>').join('') + '</tr>' +
            sizes.map(z => '<tr><td><b>' + esc(z.size) + '</b></td><td class="num">' + qtyFmt(num(z.act)) + '</td>' + stages.map(st => '<td>' + pa(done(x.rs, st, (j.sizes || []).length ? z.size : null), num(z.act)) + '</td>').join('') + '</tr>').join('') +
            '<tr class="tot"><td>Total</td><td class="num">' + qtyFmt(pl) + '</td>' + stages.map(st => '<td>' + pa(done(x.rs, st), pl) + '</td>').join('') + '</tr></table>' +
            (x.rs.length ? '<table class="pr-sz" style="margin-top:12px"><tr><th>Date &amp; Time</th><th>Stage</th><th>Size-wise Qty</th><th class="num">Total</th><th>Remark</th><th>Reported By</th></tr>' +
              x.rs.map(p => '<tr><td class="nowrap">' + fmtDT(p.at) + '</td><td>' + esc(p.stage) + '</td><td>' + (p.sizes || []).filter(s2 => num(s2.qty) > 0).map(s2 => esc(s2.size) + ': <b>' + qtyFmt(s2.qty) + '</b>').join(' · ') + '</td><td class="num"><b>' + qtyFmt(p.total || (p.sizes || []).reduce((a, s2) => a + num(s2.qty), 0)) + '</b></td><td>' + esc(p.remark || '') + '</td><td>' + esc(p.by || '') + '</td></tr>').join('') + '</table>' : '<div class="muted small" style="margin-top:8px">No production reported yet</div>') +
            '</div></td></tr>';
        }
        return row;
      }).join('') : '<tr><td colspan="' + (7 + stages.length) + '" class="empty">No job cards</td></tr>') + '</table></div>';
    const m = setMain(h);
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'prJc') { const ok = prodJcs().find(x => norm(x.no) === norm(t.value)); U.jc = ok ? ok.no : ''; U.qty = {}; if (!ok && t.value.trim()) flash(esc(t.value) + ' is not an open job card with material issued — select one from the list.', 'err'); VIEWS.prodreport.render(); }
      else if (t.id === 'prStage') { U.stage = t.value; U.qty = {}; VIEWS.prodreport.render(); }
    });
    m.addEventListener('input', e => {
      if (e.target.dataset.prq != null) { U.qty[e.target.closest('tr').dataset.prs] = e.target.value; const tt = $('#prTot'); if (tt) tt.textContent = qtyFmt(Object.values(U.qty).reduce((a, v) => a + num(v), 0)); }
      if (e.target.id === 'prRem') U.remark = e.target.value;
    });
  }
};
ACTIONS['pr-toggle'] = (el, ev) => { if (ev && ev.target.closest('button,a,input,select')) return; PR_UI.open = PR_UI.open === el.dataset.id ? null : el.dataset.id; VIEWS.prodreport.render(); };
ACTIONS['pr-new'] = () => { Object.assign(PR_UI, { form: !PR_UI.form, jc: '', stage: '', qty: {}, remark: '' }); VIEWS.prodreport.render(); };
ACTIONS['pr-save'] = () => {
  if (!requirePerm('production', 'edit')) return;
  const U = PR_UI; const msg = t => { $('#prMsg').innerHTML = '<span class="late-txt">' + t + '</span>'; };
  const j = prodJcs().find(x => norm(x.no) === norm(U.jc || ($('#prJc') || {}).value || '')); if (!j) { msg('Select a Job Card from the list (only open job cards with material issued).'); return; }
  if (!U.stage) { msg('Select the Stage.'); return; }
  let bad = ''; const sizes = [];
  const stList = optList('prod_stage'); const prev = stList[stList.indexOf(U.stage) - 1];
  $$('#prTable tr[data-prs]').forEach(tr => {
    const q = num(($('[data-prq]', tr) || {}).value); if (q <= 0) return;
    const z = (j.sizes || []).find(x => String(x.size) === String(tr.dataset.prs)) || {};
    const left = Math.max(0, prodLimit(j, U.stage, tr.dataset.prs, z.act) - prodDone(j.no, U.stage, tr.dataset.prs));
    if (q > left + 1e-9) bad = bad || 'Size ' + tr.dataset.prs + ': only ' + qtyFmt(left) + ' can be reported at ' + U.stage + (prev ? ' (' + prev + ' has done ' + qtyFmt(prodDone(j.no, prev, tr.dataset.prs)) + ')' : '') + '.';
    sizes.push({ size: tr.dataset.prs, qty: q });
  });
  if (bad) { msg(esc(bad)); return; }
  if (!sizes.length) { msg('Enter the quantity produced for at least one size.'); return; }
  const o = Store.all('orders').find(x => norm(x.no) === norm(j.order_no)) || {};
  const p = Store.put('prod_reports', { id: uid(), no: nextNo('prod_reports', 'PRD'), at: nowIso(), date: todayYmd(), jc_no: j.no, order_no: j.order_no || '', category: j.category || o.category || '', brand: j.brand || '', article: j.article || '', colour: j.colour || '', stage: U.stage, sizes, total: sizes.reduce((a, x) => a + x.qty, 0), remark: String(U.remark || '').trim(), by: ME.name });
  audit('prod.report', p.no, j.no + ' · ' + U.stage + ' · ' + p.total);
  if (!Store.all('issues').some(i => i.status === 'Approved' && [i.jc, i.to_jc, i.jc_no].some(x => x && norm(x) === norm(j.no)))) waSend('prod_no_material', p.id);
  Object.assign(U, { form: false, jc: '', stage: '', qty: {}, remark: '' }); flash(esc(p.no) + ' saved — ' + qtyFmt(p.total) + ' pcs at ' + esc(p.stage) + '.'); VIEWS.prodreport.render();
};

VIEWS.prodtracker = {
  mod: 'production', render() {
    const rows = fmsDocs().filter(o => o.kind === 'jc').map(o => ({ o, st: orderState(o), r: resolveOrder(o) })).filter(x => x.st.open && x.r);
    const ids = ['material', 'production', 'qc'];
    setMain('<div class="tbl-wrap"><table><tr><th rowspan="2">Order</th><th rowspan="2">Brand</th><th rowspan="2" class="num">Qty</th>' + ['Material', 'Production', 'QC'].map(n => '<th colspan="4" class="c">' + n + '</th>').join('') + '<th rowspan="2">Current Step</th><th rowspan="2" class="num">Delay</th></tr><tr>' + ids.map(() => '<th>Status</th><th>Planned</th><th>Actual</th><th class="num">Delay</th>').join('') + '</tr>' +
      (rows.length ? rows.map(x => {
        const cell = id => { const s = x.r.steps[id]; if (!s || s.status === 'N/A') return '<td>N/A</td><td></td><td></td><td></td>'; return '<td><span class="st ' + stCls(s.status) + '">' + s.status + '</span></td><td>' + (s.planned ? fmtDT(s.planned) : '') + '</td><td>' + (s.actual ? fmtDT(s.actual) : '') + '</td><td class="num late-txt">' + (s.delayMinutes ? fmtDelay(s.delayMinutes) : '') + '</td>'; };
        return '<tr class="click" data-act="go" data-v="order" data-p="' + esc(x.o.id) + '"><td><b>' + esc(x.o.no) + '</b></td><td>' + esc(x.o.customer_name) + '</td><td class="num">' + qtyFmt(orderTotals(x.o).qty) + '</td>' + ids.map(cell).join('') + '<td>' + (x.st.cur ? esc(x.st.cur.name) : '') + '</td><td class="num late-txt">' + (x.st.cur ? fmtDelay(x.st.cur.delayMinutes) : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="17" class="empty">No open orders</td></tr>') + '</table></div>');
  }
};

/* ================= MRS: one row per material (same numbers as Net Requirement); click a row for its POs ================= */
VIEWS.mrs = {
  mod: 'production', render() {
    const rows = netReqRows(); VIEWS.mrs.rows = rows;
    setMain('<div class="tbl-wrap"><table><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Total JC Requirement</th><th class="num">Stock</th><th class="num">Open PO</th><th class="num">Min Level</th><th class="num">Net Requirement</th></tr>' +
      (rows.length ? rows.map(r => '<tr class="click" data-act="mrs-open" data-m="' + esc(r.material) + '"><td><b>' + esc(r.material) + '</b></td><td>' + esc(r.name) + '</td><td>' + esc(r.uom) + '</td><td class="num">' + qtyFmt(r.demand) + '</td><td class="num">' + qtyFmt(r.stock) + '</td><td class="num">' + qtyFmt(r.openPo) + '</td><td class="num">' + (r.min ? qtyFmt(r.min) : '') + '</td><td class="num"><b' + (r.net > 0 ? ' class="late-txt"' : '') + '>' + qtyFmt(r.net) + '</b></td></tr>').join('')
        : '<tr><td colspan="8" class="empty">No open requirement</td></tr>') + '</table></div>');
  }
};
function mrsDetail(code) {
  const r = (VIEWS.mrs.rows || netReqRows()).find(x => norm(x.material) === norm(code)) || { material: code, name: (matBy(code) || {}).name || '', uom: (matBy(code) || {}).uom || '', jcs: [], demand: 0, stock: Math.max(0, stockOf(code)), openPo: 0, min: 0, net: 0 };
  const pos = Store.all('purchase_orders').filter(p => !p.cancelled && p.approval !== 'Rejected').flatMap(p => (p.lines || []).filter(l => norm(l.material) === norm(code)).map(l => ({ p, l })))
    .sort((a, b) => (b.p.date || '') < (a.p.date || '') ? -1 : 1);
  const today = todayYmd();
  const k = (l, v, c) => '<div class="sxk"><b class="' + (c || '') + '">' + v + '</b><i>' + l + '</i></div>';
  return '<div class="plm mrsm"><div class="plm-hd"><div><span class="plm-jc">' + esc(r.material) + '</span><span class="plm-meta">' + esc(r.name) + (r.uom ? ' · ' + esc(r.uom) : '') + '</span></div><div class="plm-r"><button class="btn sm ghost" data-act="mrs-close">✕</button></div></div><div class="sxm-b">' +
    '<div class="mrs-k">' + k('Total JC Requirement', qtyFmt(r.demand)) + k('Stock', qtyFmt(r.stock)) + k('Open PO', qtyFmt(r.openPo)) + k('Min Level', r.min ? qtyFmt(r.min) : '—') + k('Net Requirement', qtyFmt(r.net), r.net > 0 ? 'late-txt' : 'done-txt') + '</div>' +
    '<div class="dcard"><div class="dh3">Purchase orders<span class="n">' + pos.length + '</span></div><div class="tbl-wrap"><table class="nopage"><tr><th>PO No</th><th>PO Date</th><th>Vendor</th><th>Brand</th><th class="num">PO Qty</th><th class="num">Received</th><th class="num">Balance</th><th>Delivery Date</th><th>Status</th></tr>' +
    (pos.length ? pos.map(({ p, l }) => { const bal = poLinePending(p, l); const st = poStatus(p); const late = bal > 0 && p.expected && p.expected < today && st !== 'Pending Approval';
      return '<tr><td><b>' + poLink(p.no) + '</b></td><td class="nowrap">' + fmtD(p.date) + '</td><td>' + esc(p.vendor) + '</td><td>' + esc(l.brand || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td class="num">' + qtyFmt(recvOf(p, l)) + '</td><td class="num' + (bal > 0 ? ' pend-txt' : '') + '">' + qtyFmt(bal) + '</td><td class="nowrap' + (late ? ' late-txt' : '') + '">' + fmtD(p.expected) + '</td><td><span class="st ' + poStCls(bal <= 0 && st !== 'Pending Approval' ? 'Received' : st) + '">' + (bal <= 0 && st !== 'Pending Approval' ? 'Received' : st) + '</span></td></tr>'; }).join('')
      : '<tr><td colspan="9" class="empty">No PO for this item</td></tr>') + '</table></div></div>' +
    '<div class="dcard"><div class="dh3">Job cards / requirements<span class="n">' + r.jcs.length + '</span></div><div class="tbl-wrap"><table class="nopage"><tr><th>JC / Req No</th><th>Brand</th><th>Article</th><th>Colour</th><th>Supplier</th><th class="num">Balance to issue</th></tr>' +
    (r.jcs.length ? r.jcs.map(x => '<tr><td><b>' + esc(x.jc) + '</b></td><td>' + esc(x.brand || '') + '</td><td>' + esc(x.article || '') + '</td><td>' + esc(x.colour || '') + '</td><td>' + esc(x.supplier || '') + '</td><td class="num">' + qtyFmt(x.bal) + '</td></tr>').join('') : '<tr><td colspan="6" class="empty">No open job card needs this item</td></tr>') + '</table></div></div></div></div>';
}
ACTIONS['mrs-open'] = el => {
  ACTIONS['mrs-close']();
  const d = document.createElement('div'); d.id = 'mrsModal'; d.className = 'dlg-back plm-back'; d.innerHTML = mrsDetail(el.dataset.m);
  d.addEventListener('click', e => { if (e.target === d) ACTIONS['mrs-close'](); }); document.body.appendChild(d);
};
ACTIONS['mrs-close'] = () => { const m = $('#mrsModal'); if (m) m.remove(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') ACTIONS['mrs-close'](); });
window.addEventListener('hashchange', () => ACTIONS['mrs-close']());

/* ================= ACCOUNTS ================= */
VIEWS.invoices = {
  mod: 'accounts', render() {
    const edit = can('accounts', 'edit');
    const rows = Store.all('dispatches').filter(d => !d.cancelled).sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
    const pend = rows.filter(d => d.payment !== 'Received');
    let h = subTitle('Invoices') + '<div class="kpis">' +
      '<div><b>' + rows.length + '</b><span>Total invoices</span></div>' +
      '<div><b class="' + (pend.length ? 'late-txt' : '') + '">' + pend.length + '</b><span>Payment pending</span></div>' +
      '<div><b>' + rows.filter(d => (d.date || '').startsWith(todayYmd().slice(0, 7))).length + '</b><span>This month</span></div></div>';
    h += '<div class="tbl-wrap"><table><tr><th>Invoice</th><th>Date</th><th>Dispatch</th><th>Order</th><th>Brand</th><th class="num">Qty</th><th>Payment</th>' + (edit ? '<th></th>' : '') + '</tr>' +
      (rows.length ? rows.map(d => { const o = Store.get('orders', d.order_id) || {}; const paid = d.payment === 'Received'; return '<tr><td><b>' + esc(d.invoice_no) + '</b></td><td class="nowrap">' + fmtD(d.date) + '</td><td>' + esc(d.no) + '</td><td><a href="#/order/' + esc(d.order_id) + '">' + esc(o.no || '') + '</a></td><td>' + esc(o.customer_name || '') + '</td><td class="num">' + qtyFmt(d.lines.reduce((s, l) => s + num(l.qty), 0)) + '</td><td><span class="st ' + (paid ? 'Done' : 'Pending') + '">' + (paid ? 'Received' : 'Pending') + '</span></td>' +
        (edit ? '<td class="right">' + (paid ? '' : '<button class="btn sm" data-act="pay-mark" data-id="' + esc(d.id) + '">Mark received</button>') + '</td>' : '') + '</tr>'; }).join('') : '<tr><td colspan="8" class="empty">No invoices yet — invoices appear here after dispatch</td></tr>') + '</table></div>';
    setMain(h);
  }
};
ACTIONS['pay-mark'] = el => { if (!requirePerm('accounts', 'edit')) return; const d = Store.get('dispatches', el.dataset.id); d.payment = 'Received'; d.payment_by = ME.name; d.payment_at = nowIso(); Store.put('dispatches', d); audit('invoice.paid', d.invoice_no, d.no); flash(esc(d.invoice_no) + ' payment received.'); VIEWS.invoices.render(); };

/* ================= OPERATIONS: tickets ================= */
/* Payroll tickets, grievances (→ HR) and suggestions (the Super Admin assigns who works on them) — read from Payroll through nx-hr */
function tktPayrollHtml() {
  if (typeof hrtRows !== 'function') return '';
  const L = hrtRows().slice(); const sa = isSuperAdmin();
  if (!L.length) return '<div class="panel empty">' + (HRT.err ? 'Payroll could not be read: ' + esc(HRT.err) : HRT.busy || !HRT.list ? 'Loading from Payroll…' : 'No Payroll tickets, grievances or suggestions in the last 120 days.') + '</div>';
  const open = t => /OPEN|REVIEW|PROGRESS|PENDING/.test(t.status);
  const rank = t => (t.kind === 'suggestion' && !t.doer && open(t) ? 0 : open(t) ? 1 : 2);
  L.sort((a, b) => rank(a) - rank(b) || String(b.created_at).localeCompare(String(a.created_at)));
  const tk = new Map(allTasks().filter(x => String(x.key).startsWith('hrt|')).map(x => [x.key.slice(4), x]));
  const unas = L.filter(t => t.kind === 'suggestion' && !t.doer && open(t)).length;
  return (unas ? '<div class="panel" style="border-left:4px solid var(--warn,#d97706);margin-bottom:10px"><b>' + unas + ' suggestion(s) waiting for you to assign</b> — ' + (sa ? 'press Assign to choose who works on it; it becomes their task (3 working days from then).' : 'the Super Admin assigns them.') + '</div>' : '') +
    '<div class="tbl-wrap"><table class="bomflat"><tr><th>No</th><th>Type</th><th>Subject</th><th>Details</th><th>Raised by</th><th>Raised</th><th>Doer</th><th>Due</th><th>Status</th><th></th></tr>' +
    L.map(t => { const x = tk.get(t.no); const ty = hrtKind(t);
      return '<tr' + (open(t) ? '' : ' class="muted"') + '><td class="nowrap"><b>' + esc(t.no) + '</b></td><td>' + esc(ty) + '</td><td>' + esc(t.subject || '') + '</td><td class="small" style="max-width:380px;white-space:normal">' + esc(t.details || '') + '</td>' +
        '<td>' + esc(t.by || '') + '</td><td class="nowrap">' + fmtDT(t.created_at) + '</td><td>' + (t.doer ? esc(t.doer) : '<span class="late-txt">Not assigned</span>') + '</td>' +
        '<td class="nowrap">' + (x && x.planned ? fmtDT(x.planned) : '') + '</td><td>' + (x ? '<span class="st ' + (x.done ? (x.late ? 'Late' : 'Done') : x.late ? 'Late' : 'Pending') + '">' + esc(x.status) + '</span>' : '<span class="st Waiting">' + esc(t.status || '') + '</span>') + '</td>' +
        '<td class="right">' + (sa && open(t) && t.kind !== 'ticket' ? '<button class="btn sm' + (t.doer ? ' ghost' : '') + '" data-act="hrt-assign" data-no="' + esc(t.no) + '">' + (t.doer ? 'Reassign' : 'Assign') + '</button>' : '') + '</td></tr>'; }).join('') + '</table></div>' +
    '<div class="small muted" style="margin-top:6px">Read from Payroll every 5 minutes. Tickets and grievances are closed in Payroll; a closed grievance / suggestion leaves this list.</div>';
}
ACTIONS['hrt-assign'] = el => {
  if (!isSuperAdmin()) return flash('Only a Super Admin assigns Payroll suggestions.', 'err');
  const t = hrtRows().find(x => x.no === el.dataset.no); if (!t) return;
  const doers = Array.from(new Set(Store.all('users').filter(u => u.active !== false && u.doer).map(u => String(u.doer).toUpperCase()))).sort();
  formDialog((t.doer ? 'Reassign ' : 'Assign ') + t.no + ' · ' + (t.subject || ''), [{ k: 'x', type: 'html', value: '<div class="small muted" style="max-width:460px">' + esc(t.details || '') + '</div>' }, { k: 'doer', l: 'Who works on it', type: 'select', options: [''].concat(doers), value: t.doer || '', req: true }], 'Save', v => {
    if (!v.doer) return 'Pick who works on it.';
    const st = settings(); st.hr_tickets = Object.assign({}, st.hr_tickets || {}); st.hr_tickets.assign = Object.assign({}, st.hr_tickets.assign || {});
    st.hr_tickets.assign[t.no] = { doer: v.doer, at: nowIso(), by: ME.name }; Store.setSettings(st);
    audit('payroll.assign', t.no, (t.subject || '') + ' → ' + v.doer);
    t.doer = v.doer; t.assigned_at = st.hr_tickets.assign[t.no].at; t.assigned = true; AT_CACHE.t = 0;
    flash(esc(t.no) + ' assigned to ' + esc(v.doer) + ' — it is now their task (3 working days).'); setTimeout(() => hrtLoad(true), 1500); VIEWS.tickets.render();
  });
};
function ticketEscalated(t) { return t.status !== 'Closed' && (t.priority === 'Critical' || (Date.now() - new Date(t.at)) > 48 * 3600000); }
const TKT_UI = { f: 'open', form: false };
VIEWS.tickets = {
  mod: 'tickets', render() {
    const edit = can('tickets', 'edit'); const sa = isSuperAdmin();
    const all = Store.all('tickets').slice().sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
    const nAcc = all.filter(t => t.status === 'Pending approval').length;
    let h = subTitle('Tickets') + '<div class="toolbar">' + seg('f', [{ v: 'all', l: 'Tickets' }, { v: 'payroll', l: 'Payroll' }, { v: 'stats', l: 'By person' }], TKT_UI.f === 'stats' || TKT_UI.f === 'payroll' ? TKT_UI.f : (TKT_UI.f = 'all')) +
      '<span class="grow"></span>' + (edit ? newBtn('Raise ticket', 'home-ticket') : '') + '</div>';
    if (TKT_UI.f === 'payroll') { setMain(h + tktPayrollHtml()); onSeg(e => { if (e.target.dataset.seg === 'f') { TKT_UI.f = e.detail; VIEWS.tickets.render(); } }); return; }
    if (TKT_UI.f === 'stats') {
      // who raises how many of which type
      const by = {}; all.forEach(t => { const k = t.by || '—'; const r = by[k] || (by[k] = { by: k, n: 0 }); r.n++; r[tktType(t)] = (r[tktType(t)] || 0) + 1; });
      const rows = Object.values(by).sort((a, b) => b.n - a.n || a.by.localeCompare(b.by));
      const top = r => { let best = '', n = 0; TKT_ABOUT.forEach(k => { if ((r[k] || 0) > n) { n = r[k]; best = k; } }); return best; };
      h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Raised by</th>' + TKT_ABOUT.map(k => '<th class="num">' + esc(k) + '</th>').join('') + '<th class="num">Total</th><th>Most raised</th></tr>' +
        (rows.length ? rows.map(r => '<tr><td><b>' + esc(r.by) + '</b></td>' + TKT_ABOUT.map(k => '<td class="num">' + (r[k] || '') + '</td>').join('') + '<td class="num"><b>' + r.n + '</b></td><td>' + esc(top(r)) + '</td></tr>').join('') +
          '<tr class="bomfirst"><td><b>Total</b></td>' + TKT_ABOUT.map(k => '<td class="num"><b>' + rows.reduce((a, r) => a + (r[k] || 0), 0) + '</b></td>').join('') + '<td class="num"><b>' + all.length + '</b></td><td></td></tr>'
          : '<tr><td colspan="' + (TKT_ABOUT.length + 3) + '" class="empty">No tickets</td></tr>') + '</table></div>';
      setMain(h);
      onSeg(e => { if (e.target.dataset.seg === 'f') { TKT_UI.f = e.detail; VIEWS.tickets.render(); } });
      return;
    }
    const rows = all.filter(t => (TKT_UI.f === 'all' || (TKT_UI.f === 'open' ? t.status !== 'Closed' : TKT_UI.f === 'acc' ? t.status === 'Pending approval' : TKT_UI.f === 'esc' ? ticketEscalated(t) : t.status === 'Closed')));
    h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Ticket</th><th>Type</th><th>Reference</th><th>Subject</th><th>Detail</th><th>Dept</th><th>Priority</th><th>Raised By</th><th>Age</th><th>Assigned to</th><th>Due</th><th>Escalated</th><th>Status</th><th>Result</th><th>Last Comment</th><th>Comment By</th>' + (edit ? '<th>Comment</th><th></th>' : '') + '</tr>' +
      (rows.length ? rows.map(t => {
        const esc48 = ticketEscalated(t); const age = Math.floor((Date.now() - new Date(t.at)) / 3600000);
        const last = (t.comments || []).slice(-1)[0]; const acc = !!t.access; const pend = t.status === 'Pending approval';
        const acts = pend ? (sa ? '<button class="btn sm primary" data-act="tkt-approve" data-id="' + esc(t.id) + '">Approve</button> <button class="btn sm danger" data-act="tkt-reject" data-id="' + esc(t.id) + '">Reject</button>' : '<span class="muted small">With Super Admin</span>')
          : t.status !== 'Closed' ? '<button class="btn sm" data-act="tkt-assign" data-id="' + esc(t.id) + '">' + (t.assignee ? 'Re-assign' : 'Assign') + '</button> <button class="btn sm" data-act="tkt-comment" data-id="' + esc(t.id) + '">Add</button> ' + (t.status === 'Open' ? '<button class="btn sm" data-act="tkt-status" data-id="' + esc(t.id) + '" data-s="In Progress">Start</button> ' : '') + '<button class="btn sm primary" data-act="tkt-status" data-id="' + esc(t.id) + '" data-s="Closed">Close</button>' : '';
        return '<tr><td><b>' + esc(t.no) + '</b></td><td>' + esc(tktType(t)) + '</td><td>' + esc(t.ref || '') + '</td><td>' + esc(t.subject) + '</td><td>' + esc(t.detail || '') + '</td><td>' + esc(t.dept) + '</td><td class="' + (t.priority === 'Critical' ? 'late-txt' : t.priority === 'High' ? '' : 'muted') + '">' + esc(t.priority) + '</td><td>' + esc(t.by) + '</td><td class="nowrap">' + (age < 48 ? age + 'h' : Math.floor(age / 24) + 'd') + '</td>' +
          '<td>' + esc(t.assignee || (pend ? 'SUPER ADMIN' : '')) + '</td><td class="nowrap' + (t.due && t.status !== 'Closed' && new Date(t.due) < new Date() ? ' late-txt' : '') + '">' + (t.due ? fmtDT(t.due) : '') + '</td>' +
          '<td>' + (esc48 ? '<span class="late-txt">Yes</span>' : '') + '</td><td><span class="st ' + (t.status === 'Closed' ? 'Done' : t.status === 'In Progress' || pend ? 'Pending' : 'Late') + '">' + esc(t.status) + '</span></td><td' + (t.result === 'Rejected' ? ' class="late-txt"' : '') + '>' + esc(t.result || '') + '</td><td>' + (last ? esc(last.note) : '') + '</td><td>' + (last ? esc(last.by) : '') + '</td>' +
          (edit ? '<td>' + (t.status !== 'Closed' && !pend ? '<input data-tk-note style="width:140px">' : '') + '</td><td class="right nowrap">' + (acc && !pend ? '' : acts) + '</td>' : '') + '</tr>';
      }).join('') : '<tr><td colspan="18" class="empty">No tickets</td></tr>') + '</table></div>';
    setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'f') { TKT_UI.f = e.detail; VIEWS.tickets.render(); } });
  }
};
ACTIONS['tkt-comment'] = el => { const note = $('[data-tk-note]', el.closest('tr')).value.trim(); if (!note) return; const t = Store.get('tickets', el.dataset.id); t.comments = t.comments || []; t.comments.push({ at: nowIso(), by: ME.name, note }); Store.put('tickets', t); VIEWS.tickets.render(); };
ACTIONS['tkt-status'] = el => { const t = Store.get('tickets', el.dataset.id); if (!t || t.status === 'Pending approval') return; t.status = el.dataset.s; if (el.dataset.s === 'Closed') { t.closed_by = ME.name; t.closed_at = nowIso(); } Store.put('tickets', t); audit('ticket.' + el.dataset.s.toLowerCase().replace(' ', ''), t.no, ''); VIEWS.tickets.render(); };

/* ================= Vendors master ================= */
const VND_UI = { nogst: false };
ACTIONS['vnd-nogst'] = () => { VND_UI.nogst = !VND_UI.nogst; VIEWS.vendors.render(); };
VIEWS.vendors = {
  mod: 'purchase', render() {
    masterView({
      col: 'vendors', mod: 'purchase', title: 'Vendors', view: VIEWS.vendors, sort: 'name', paste: false, noAdd: true,
      rowCls: d => !String(d.gstin || '').trim() ? 'nogst' : '', rowFilter: d => !VND_UI.nogst || !String(d.gstin || '').trim(),
      cols: [{ k: 'name', l: 'Vendor Name', lock: true }, { k: 'address', l: 'Address', lock: true, wrap: 260 }, { k: 'city', l: 'City', w: 110, lock: true }, { k: 'state', l: 'State', w: 130, lock: true }, { k: 'pin', l: 'PIN', w: 80, lock: true }, { k: 'gstin', l: 'GST No', w: 160, lock: true }, { k: 'pan', l: 'PAN', w: 110, lock: true, noPaste: true }, { k: 'gst_status', l: 'GST check', w: 120, lock: true, noPaste: true, fmt: v => v || 'not checked' }, { k: 'email', l: 'Email ID', w: 180, ok: d => venEmailOk(d) }, { k: 'mobile', l: 'Mobile No.', w: 120, ok: d => venMobileOk(d) }, { k: 'qc_required', l: 'QC Report', w: 90, opts: () => [{ v: '', l: 'No' }, { v: 'Yes', l: 'Yes' }] }],
      emailKey: 'email',
      // the state comes from the GST No (first 2 digits)
      normalize: (d, k) => { d.gstin = String(d.gstin || '').trim().toUpperCase(); const st = gstState(d.gstin); if (st && !gstinError(d.gstin) && k !== 'state') d.state = st; d.pan = gstPan(d.gstin); d.pin = String(d.pin || '').replace(/\D/g, '').slice(0, 6); d.mobile = String(d.mobile || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''); d.email = String(d.email || '').trim().toLowerCase(); },
      validate: d => uniq('vendors', 'name', 'Vendor')(d) || gstinError(d.gstin) || (d.gstin && d.state && gstState(d.gstin) !== d.state ? 'State does not match the GST No (' + d.gstin.slice(0, 2) + ' = ' + gstState(d.gstin) + ').' : '') || mobileError(d.mobile) || emailSyntaxError(d.email),
      inUse: d => Store.all('purchase_orders').some(p => norm(p.vendor) === norm(d.name)) ? 'Vendor has POs — cannot delete.' : '',
      // one lookup per row: it fills the address and flags a cancelled GST, and never renames the
      // vendor by itself — POs, GRNs and BOMs carry the vendor's name, so a rename is the user's call
      verifyContacts: true,
      extra: d => (CLOUD && can('purchase', 'edit') && (d.email || d.mobile) && !(venEmailOk(d) && venMobileOk(d)) ? '<button class="btn sm" data-act="ven-verify" data-id="' + esc(d.id) + '" title="Send a mail and a WhatsApp to check them">Verify</button> ' : '') +
        (d.gstin && !gstinError(d.gstin) && can('purchase', 'edit') ? '<button class="btn ghost sm" data-act="gst-fill" data-id="' + esc(d.id) + '" title="Fill the address from the GST No">GST</button> ' : '')
    });
    if (CLOUD && can('purchase', 'edit')) {
      const tb = $('#main .toolbar');
      const noG = Store.all('vendors').filter(x => !String(x.gstin || '').trim()).length;
      if (tb) tb.insertAdjacentHTML('beforeend', '<button class="btn' + (VND_UI.nogst ? ' primary' : '') + '" data-act="vnd-nogst">No GST No · ' + noG + '</button><span class="muted small">' + gstLeft().length + ' still to verify</span>' +
        '<button class="btn" data-act="gst-verify" title="Name, address, city, state, PIN and PAN of every vendor from the GST portal">⟳ Update all from GST · ' + gstAll().length + '</button>' + (venBulkList().length ? '<button class="btn" data-act="ven-verify-all" title="Email + mobile check for every vendor that has both and is not verified yet">✓ Verify email &amp; mobile · ' + venBulkList().length + '</button>' : '') + '<button class="btn primary" data-act="gst-new">+ GST se vendor</button>');
    }
  }
};
// a vendor checked on GST before the PIN code was read: one more lookup fills the PIN (and the city / PIN at the end of the address)
function gstNoPin() { return Store.all('vendors').filter(v => v.gstin && !gstinError(v.gstin) && v.gst_checked_at && !/^[1-9][0-9]{5}$/.test(String(v.pin || ''))); }
ACTIONS['gst-pin'] = () => {
  if (!requirePerm('purchase', 'edit')) return;
  const left = gstNoPin(); if (!left.length) { flash('Every checked vendor has its PIN code.'); return; }
  formDialog('Fill PIN code from GST', [
    { k: 'n', l: 'How many now', type: 'number', value: Math.min(left.length, 50), req: true },
    { k: 'note', l: 'Note', type: 'static', value: left.length + ' vendor(s) have no PIN code. Each lookup costs one credit of the GST service (the same as Verify on GST). The vendor name is kept as it is.' }
  ], 'Start', v => { const n = Math.max(1, Math.min(num(v.n) || 1, left.length)); gstVerifyRun(left.slice(0, n), false); return ''; });
};
// a vendor still to be checked: it has a GST No of its own and no answer from the service yet
function gstAll() { return Store.all('vendors').filter(v => v.gstin && !gstinError(v.gstin)); }
function gstLeft() { return Store.all('vendors').filter(v => v.gstin && !gstinError(v.gstin) && !v.gst_checked_at); }
// one vendor against the GST record: the address, state and status come back, the name never changes by itself
async function gstVerifyOne(v, debug) {
  const { err, d } = await gstLookup(v.gstin, debug);
  if (err) { v.gst_error = err; v.gst_checked_at = ''; Store.put('vendors', v); return { err }; }
  const was = { address: v.address || '', state: v.state || '' };
  v.gst_name = d.name || ''; v.gst_legal_name = d.legal_name || ''; v.gst_status = d.status || 'Active';
  v.gst_registered_on = d.registered_on || ''; v.gst_type = d.type || '';
  v.gst_checked_at = nowIso(); v.gst_checked_by = ME.name; v.gst_error = '';
  if (d.address) v.address = d.address;
  if (d.pincode) v.pin = d.pincode;
  if (d.city) v.city = d.city;
  if (d.state) v.state = d.state;
  v.pan = d.pan || gstPan(v.gstin);
  Store.put('vendors', v);
  const changed = [];
  if (norm(was.address) !== norm(v.address)) changed.push('address');
  if (norm(was.state) !== norm(v.state)) changed.push('state');
  const nameDiff = d.name && norm(d.name) !== norm(v.name);
  audit('vendors.gst_verify', v.name, v.gstin + ' · ' + (d.status || 'Active') + (changed.length ? ' · filled ' + changed.join(', ') : '') + (nameDiff ? ' · GST record says ' + d.name : ''));
  return { d, changed, nameDiff, cancelled: !!d.cancelled };
}
// every vendor, as many at a time as you say — one credit per number, so it asks first
ACTIONS['gst-verify'] = () => {
  if (!requirePerm('purchase', 'edit')) return;
  const all = gstAll(), left = gstLeft(); const bad = Store.all('vendors').filter(v => v.gstin_raw && !v.gstin);
  if (!all.length) { flash('No vendor has a usable GST No.', 'err'); return; }
  const optAll = 'All vendors with a GST No (' + all.length + ')', optLeft = 'Only not checked yet (' + left.length + ')';
  formDialog('Update vendors from the GST portal', [
    { k: 'which', l: 'Which vendors', type: 'select', options: left.length ? [optAll, optLeft] : [optAll], value: optAll },
    { k: 'rename', l: 'Vendor name', type: 'select', options: ['Use the name on the GST record', 'Keep our name'], value: 'Use the name on the GST record' },
    { k: 'note', l: 'What happens', type: 'static', value: 'Name, address, city, state, PIN and PAN come from the GST record. Each vendor costs one credit of the GST service; about 1 vendor a second (' + all.length + ' ≈ ' + Math.ceil(all.length * 1.15 / 60) + ' min) — keep this tab open.' +
      (bad.length ? ' ' + bad.length + ' vendor(s) have a GST No that is not usable — they are left out.' : '') }
  ], 'Start', v => {
    gstVerifyRun(v.which === optLeft ? left : all, v.rename !== 'Keep our name');
    return '';
  });
};
async function gstVerifyRun(list, useGstName) {
  let ok = 0, fail = 0; const cancelled = [], renamed = [], errs = [], kept = [];
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    emailBusy(true, 'Updating from the GST portal — ' + (i + 1) + ' of ' + list.length + ' · ' + ok + ' done' + (fail ? ' · ' + fail + ' failed' : '') + ' — now: ' + v.name + '. Keep this tab open.');
    let r = await gstVerifyOne(v);
    // the provider allows 60 checks a minute: on its rate limit, wait the seconds it asks for and try the same vendor again
    for (let tries = 0; r.err && /rate limit/i.test(r.err) && tries < 4; tries++) {
      const secs = (num((String(r.err).match(/retry after (\d+)/i) || [])[1]) || 10) + 2;
      emailBusy(true, 'GST service asked to slow down — waiting ' + secs + ' s, then ' + v.name + ' again (' + (i + 1) + ' of ' + list.length + ')…');
      await new Promise(res => setTimeout(res, secs * 1000)); r = await gstVerifyOne(v);
    }
    if (r.err) { fail++; errs.push(v.name + ': ' + r.err); if (fail >= 3 && ok === 0) break; }
    else { ok++; if (r.cancelled) cancelled.push(v.name + ' (' + v.gst_status + ')');
      if (r.nameDiff) { if (useGstName) { const rn = vendorRename(v, v.gst_name); if (rn) renamed.push(rn); else kept.push(v.name + ' (' + v.gst_name + ' is already another vendor)'); } else renamed.push(v.name + ' → ' + v.gst_name); } }
    await new Promise(res => setTimeout(res, 1100));   // stays under 60 a minute
  }
  emailBusy(false);
  audit('vendors.gst_verify_run', '', list.length + ' asked · ' + ok + ' verified · ' + fail + ' failed');
  const left = gstLeft().length;
  flash('<b>' + ok + ' verified</b>' + (fail ? ', ' + fail + ' failed' : '') + '. ' + left + ' still to go.' +
    (cancelled.length ? '<br><span class="late-txt">GST not active: ' + esc(cancelled.slice(0, 10).join(', ')) + (cancelled.length > 10 ? ' and ' + (cancelled.length - 10) + ' more' : '') + '</span>' : '') +
    (renamed.length ? '<br>' + (useGstName ? renamed.length + ' vendor name(s) set from the GST record.' : 'GST record has a different name for ' + renamed.length + ' vendor(s) — see the Real/GST columns.') : '') +
    (kept.length ? '<br><span class="late-txt">Not renamed (name taken): ' + esc(kept.slice(0, 5).join(', ')) + (kept.length > 5 ? ' and ' + (kept.length - 5) + ' more' : '') + '</span>' : '') +
    (errs.length ? '<br>' + esc(errs.slice(0, 3).join(' | ')) : ''), (fail || cancelled.length) ? 'err' : '');
  VIEWS.vendors.render();
}
// rename a vendor to the name on its GST record, and move every place that names it (BOM / job card supplier,
// item sourcing). POs, inwards and GRNs keep the name they were made with. Returns 'old → new', or '' if the name is taken.
function vendorRename(v, to) {
  to = String(to || '').trim(); const from = v.name; if (!to || norm(to) === norm(from)) return '';
  if (Store.all('vendors').some(x => x.id !== v.id && norm(x.name) === norm(to))) return '';
  const fix = (col, fn) => Store.all(col).forEach(d => { if (fn(d)) Store.put(col, d); });
  const lines = d => { let ch = false; (d.lines || []).forEach(l => { if (norm(l.supplier || '') === norm(from)) { l.supplier = to; ch = true; } }); return ch; };
  fix('boms', lines); fix('job_cards', lines);
  fix('materials', m => { let ch = false; ['vendor', 'supplier'].forEach(k => { if (m[k] && norm(m[k]) === norm(from)) { m[k] = to; ch = true; } }); return ch; });
  v.name_before = v.name_before || from; v.name = to; Store.put('vendors', v);
  audit('vendors.rename', from, from + ' → ' + to + ' (name on the GST record)'); return from + ' → ' + to;
}
// the lookup itself: the GST number goes to the nx-gst function, the provider key stays there
async function gstLookup(gstin, debug) {
  if (!CLOUD || !SB) return { err: 'GST lookup works only when you are signed in to the cloud.' };
  try {
    const { data, error } = await SB.functions.invoke('nx-gst', { body: { gstin, debug: !!debug } });
    let msg = data && data.error;
    if (error) { msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { } }
    return msg ? { err: msg } : { d: data };
  } catch (e) { return { err: e.message }; }
}
function gstLine(d) {
  return [d.legal_name && 'Legal name: ' + d.legal_name, d.trade_name && 'Trade name: ' + d.trade_name,
    d.status && 'Status: ' + d.status, d.type, d.registered_on && 'Registered ' + d.registered_on].filter(Boolean).join(' · ');
}
// a new vendor straight from a GST No
ACTIONS['gst-new'] = () => {
  if (!requirePerm('purchase', 'edit')) return;
  formDialog('New vendor from GST No', [{ k: 'g', l: 'GST No', req: true }]
    .concat(isSuperAdmin() ? [{ k: 'dbg', l: 'Also show the service reply', type: 'select', options: ['No', 'Yes'], value: 'No' }] : []), 'Look up', v => {
      const g = String(v.g || '').trim().toUpperCase(); const bad = gstinError(g);
      if (bad) return bad;
      if (Store.all('vendors').some(x => norm(x.gstin) === norm(g))) return 'This GST No is already on a vendor.';
      gstNewGo(g, v.dbg === 'Yes');       // the dialog closes; the answer comes back as the next dialog
      return '';
    });
};
async function gstNewGo(g, debug) {
  flash('Looking up ' + esc(g) + '…');
  const { err, d } = await gstLookup(g, debug);
  if (err) { flash(esc(err), 'err'); return; }
  audit('vendors.gst_lookup', g, gstLine(d) || 'no details');
  if (d && d.raw) { const t = document.createElement('div'); t.className = 'dlg-back'; t.innerHTML = '<div class="dlg"><div class="dlg-h">Service reply for ' + esc(g) + '</div><div style="padding:10px"><textarea class="mono" rows="18" style="width:100%" readonly>' + esc(JSON.stringify(d.raw, null, 1)) + '</textarea></div><div class="dlg-f"><span class="grow"></span><button class="btn" data-fx-cancel>Close</button></div></div>'; document.body.appendChild(t); t.addEventListener('click', ev => { if (ev.target.closest('[data-fx-cancel]')) t.remove(); }); }
  formDialog('Vendor from ' + g, [
    { k: 'found', l: 'GST record', type: 'static', value: gstLine(d) || 'no details came back' },
    { k: 'nm', l: 'Vendor Name', type: 'static', value: d.name || '—' },
    { k: 'ad', l: 'Address', type: 'static', value: d.address || '—' },
    { k: 'ct', l: 'City', type: 'static', value: d.city || '—' },
    { k: 'st', l: 'State', type: 'static', value: d.state || '—' },
    { k: 'pn', l: 'PIN Code', type: 'static', value: d.pincode || '—' },
    { k: 'email', l: 'Email ID', value: '' }, { k: 'mobile', l: 'Mobile No.', value: '' }
  ], 'Save vendor', w => {
    if (!d.name) return 'The GST record has no name — this GST No cannot be added.';
    const doc = { id: uid(), name: String(d.name || '').trim(), address: String(d.address || '').trim(), city: String(d.city || '').trim(), pin: String(d.pincode || '').replace(/\D/g, '').slice(0, 6), gstin: g, pan: gstPan(g), state: d.state || gstState(g) || '', email: String(w.email || '').trim().toLowerCase(), mobile: String(w.mobile || '').replace(/\D/g, ''), qc_required: '' };
    const e2 = uniq('vendors', 'name', 'Vendor')(doc) || mobileError(doc.mobile) || emailSyntaxError(doc.email);
    if (e2) return e2;
    Store.put('vendors', doc); audit('vendors.create', doc.name, g + ' · from GST lookup' + (d.cancelled ? ' · GST CANCELLED' : ''));
    flash('Vendor <b>' + esc(doc.name) + '</b> saved.' + (d.cancelled ? ' <span class="late-txt">This GST No is ' + esc(d.status) + '.</span>' : ''), d.cancelled ? 'err' : '');
    VIEWS.vendors.render();
    return '';
  });
}
// an existing vendor: fill the address and state, say what the GST record calls it, never rename on its own
ACTIONS['gst-fill'] = async el => {
  if (!requirePerm('purchase', 'edit')) return;
  const v = Store.get('vendors', el.dataset.id); if (!v) return;
  el.disabled = true; flash('Looking up ' + esc(v.gstin) + '…');
  const { err, d } = await gstLookup(v.gstin); el.disabled = false;
  if (err) { flash(esc(err), 'err'); return; }
  audit('vendors.gst_lookup', v.gstin, v.name + ' — ' + (gstLine(d) || 'no details'));
  const changed = [];
  if (d.address && norm(d.address) !== norm(v.address || '')) { v.address = d.address; changed.push('address'); }
  if (d.pincode && d.pincode !== v.pin) { v.pin = d.pincode; changed.push('PIN ' + d.pincode); }
  if (d.city && d.city !== v.city) { v.city = d.city; changed.push('city'); }
  if (d.state && d.state !== v.state) { v.state = d.state; changed.push('state'); }
  if (!v.pan) { v.pan = d.pan || gstPan(v.gstin); changed.push('PAN'); }
  if (changed.length) { Store.put('vendors', v); audit('vendors.edit', v.name, 'From GST lookup: ' + changed.join(', ')); }
  const nameDiff = d.name && norm(d.name) !== norm(v.name);
  flash((changed.length ? 'Filled: ' + esc(changed.join(', ')) + '. ' : 'Nothing to change. ') + esc(gstLine(d)) +
    (nameDiff ? '<br>GST record says <b>' + esc(d.name) + '</b> — the name here is kept, because POs and GRNs carry it. Change it by hand if you want.' : '') +
    (d.cancelled ? '<br><span class="late-txt">This GST No is ' + esc(d.status) + ' — do not raise a new PO on it.</span>' : ''), d.cancelled ? 'err' : '');
  VIEWS.vendors.render();
};


ACTIONS['rsv-open'] = el => { VIEWS.stock.rsv = VIEWS.stock.rsv === el.dataset.c ? null : el.dataset.c; VIEWS.stock.render(); };
ACTIONS['rsv-save'] = el => {
  if (!requirePerm('store', 'edit')) return;
  const code = el.dataset.c; const jc = $('#rsvJc').value.trim(); const qty = num($('#rsvQty').value);
  if (!jc || !jcBy(jc)) { $('#rsvMsg').innerHTML = '<span class="late-txt">Select a valid JC.</span>'; return; }
  if (qty <= 0 || qty > openStockOf(code)) { $('#rsvMsg').innerHTML = '<span class="late-txt">Open stock is only ' + qtyFmt(openStockOf(code)) + '.</span>'; return; }
  Store.put('rsjw', { id: uid(), jc_no: jc, material: code, qty, by: ME.name, at: nowIso() });
  audit('stock.reserve', jc, code + ' × ' + qtyFmt(qty)); VIEWS.stock.rsv = null; flash(qtyFmt(qty) + ' ' + esc(code) + ' reserved for ' + esc(jc) + '.'); VIEWS.stock.render();
};

// vendor sheet: check the email and mobile of one vendor (a mail and a WhatsApp), the server marks them verified
// vendors with both an email and a mobile where either is not verified yet
function venBulkList() { return Store.all('vendors').filter(v => String(v.email || '').trim() && String(v.mobile || '').trim() && !(venEmailOk(v) && venMobileOk(v))); }
// all of them together: many checks run at the same time (each one waits up to ~45 s for the mail bounce / WhatsApp delivery)
ACTIONS['ven-verify-all'] = async el => {
  if (!requirePerm('purchase', 'edit') || (el && el.disabled)) return;
  const list = venBulkList(); if (!list.length) return flash('Nothing to verify.');
  if (!confirm('Check ' + list.length + ' vendor(s)? Each gets one short mail and one WhatsApp. It takes about ' + Math.max(1, Math.ceil(list.length / 15) * 45 / 60 | 0) + '–' + Math.ceil(list.length / 15 * 50 / 60 + 1) + ' min.')) return;
  if (el) el.disabled = true;
  let done = 0, ok = 0; const bad = []; const t0 = Date.now();
  const show = () => emailBusy(true, 'Verifying vendors — ' + done + ' of ' + list.length + ' done · ' + ok + ' verified' + (bad.length ? ' · ' + bad.length + ' failed' : '') + ' (' + Math.round((Date.now() - t0) / 1000) + ' s)…');
  show(); const tick = setInterval(show, 1000);
  const queue = list.slice();
  const worker = async () => { while (queue.length) { const v = queue.shift(); let why = ''; try { why = await venVerify(v, v.email, v.mobile, null); } catch (e) { why = e.message; } done++; if (why) bad.push(v.name + ': ' + why); else ok++; } };
  await Promise.all(Array.from({ length: Math.min(15, list.length) }, worker));
  clearInterval(tick); emailBusy(false); if (el) el.disabled = false;
  audit('vendors.verify_all', 'Vendors', ok + ' verified, ' + bad.length + ' failed');
  VIEWS.vendors.render();
  flash(ok + ' vendor(s) verified.' + (bad.length ? ' ' + bad.length + ' not verified (shown in red) — correct the email / mobile: ' + esc(bad.slice(0, 5).join(' · ')) + (bad.length > 5 ? ' …' : '') : ''), bad.length ? 'err' : '');
};
ACTIONS['ven-verify'] = async el => {
  const v = Store.get('vendors', el.dataset.id); if (!v || !requirePerm('purchase', 'edit')) return;
  if (!v.email || !v.mobile) { vendorDialog(v); return; }
  emailBusy(true, 'Checking ' + v.name + ' — a mail to ' + v.email + ' and a WhatsApp to ' + v.mobile + ' (up to a minute)…');
  const why = await venVerify(v, v.email, v.mobile, null); emailBusy(false);
  if (why) flash(esc(v.name) + ' — ' + esc(why) + '. Correct the email / mobile and check again.', 'err'); else flash(esc(v.name) + ': email and mobile verified.');
  VIEWS.vendors.render();
};
