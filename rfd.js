/* Nexus 2.0 — RFD & Dispatch tracker: the dispatch workbook, every sheet a real spreadsheet (sheet.js).
   Sheets (tabs along the bottom): RFD Receipts (finished goods handed over by production, one row per size),
   Dispatch Entries (one row per size per load, with the invoice and transport details), Dispatch Summary
   (one row per brand + sales order + article + colour), Size Balance and Dashboard.
   A job card number fills brand, sales order, article, colour and size-wise order qty from the order; anything
   typed over them wins. Rows group on brand + sales order + article + colour, compared without case or extra
   spaces, so a spelling difference in case or spacing does not split a group. */
'use strict';

const DT_UI = { tab: 'RFD', q: '', from: '', to: '' };
const rfAll = () => Store.all('rfd_receipts').filter(r => !r.cancelled);
const deAll = () => Store.all('dispatch_entries').filter(r => !r.cancelled);
const DT_DOCS = ['LR / GR', 'E-Way Bill', 'AWB', 'Delivery Challan', 'Other'];
const dtDepts = () => (typeof pmDepts === 'function' ? pmDepts() : ['PACKING']).concat(['OTHER']);
const dtTxt = v => String(v == null ? '' : v).trim();
const dtHas = v => dtTxt(v) !== '';
const dtJc = v => (typeof pmJc === 'function' ? pmJc(v) : dtTxt(v).toUpperCase());
const dtSize = v => dtTxt(v).toUpperCase();
const dtSort = L => L.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.created_at || a.id || '').localeCompare(String(b.created_at || b.id || '')));

// what the order behind a job card says: brand, buyer PO (sales order), article, colour and size-wise order qty
function dtOrderInfo(jc) {
  jc = dtJc(jc); if (!jc) return null;
  const o = Store.all('orders').find(x => (x.lines || []).some(l => norm(l.jc_no) === norm(jc)));
  const j = typeof jcBy === 'function' ? jcBy(jc) : null;
  if (!o && !j) return null;
  const l = o ? (o.lines || []).find(x => norm(x.jc_no) === norm(jc)) || {} : {};
  const sizes = {}; (l.sizes || []).forEach(s => { if (dtHas(s.size)) sizes[dtSize(s.size)] = num(s.qty); });
  return { brand: (j && j.brand) || (o && (o.brand || o.customer_name)) || '', so: (o && o.buyer_po) || '', article: (j && j.article) || l.article || '',
    colour: (j && j.colour) || l.colour || '', sizes };
}
// a field as the sheet sees it: typed wins, else from the job card's order, else from an RFD row of the same job card
function dtEff(r, k) {
  if (dtHas(r[k])) return dtTxt(r[k]);
  if (!dtHas(r.jc_no)) return '';
  const i = dtOrderInfo(r.jc_no); if (i && dtHas(i[k])) return dtTxt(i[k]);
  const rf = rfAll().find(x => x !== r && norm(dtJc(x.jc_no)) === norm(dtJc(r.jc_no)) && dtHas(x[k]));
  return rf ? dtTxt(rf[k]) : '';
}
const dtGroupKey = r => { const p = ['brand', 'so', 'article', 'colour'].map(k => norm(dtEff(r, k)).replace(/\s+/g, ' ')); return p[0] || p[1] || p[2] ? p.join('|') : ''; };
const dtOrderQty = r => { if (dtHas(r.order_qty)) return num(r.order_qty); const i = dtOrderInfo(r.jc_no); const q = i && i.sizes[dtSize(r.size)]; return q == null ? '' : q; };

/* ---- the sheet's sums: per group and per group + size ---- */
// one calculation per screen draw, not one per cell; cleared on every save and every redraw of the screen
let DT_BOOK = null;
const dtBookC = () => DT_BOOK || (DT_BOOK = dtBook());
function dtBook() {
  const G = new Map(), S = new Map();
  const grp = r => { const k = dtGroupKey(r); if (!k) return null;
    if (!G.has(k)) G.set(k, { k, brand: dtEff(r, 'brand'), so: dtEff(r, 'so'), article: dtEff(r, 'article'), colour: dtEff(r, 'colour'), jcs: new Set(), order: 0, rfd: 0, disp: 0, first: '', lastDisp: '', invoices: new Set(), sizes: new Map() });
    const g = G.get(k); if (dtHas(r.jc_no)) g.jcs.add(dtJc(r.jc_no)); return g; };
  const sz = (g, r) => { const s = dtSize(r.size) || '—'; const key = g.k + '#' + s;
    if (!S.has(key)) { const x = { g, size: s, order: null, rfd: 0, disp: 0 }; S.set(key, x); g.sizes.set(s, x); } return S.get(key); };
  rfAll().forEach(r => {
    const g = grp(r); if (!g) return; const s = sz(g, r);
    s.rfd += num(r.rfd_qty);
    const oq = dtOrderQty(r); if (oq !== '') s.order = Math.max(s.order || 0, num(oq));   // the same size received twice is one order qty, not two
    if (r.date && (!g.first || r.date < g.first)) g.first = r.date;
  });
  deAll().forEach(r => {
    const g = grp(r); if (!g) return; const s = sz(g, r);
    s.disp += num(r.qty);
    if (r.date && r.date > g.lastDisp) g.lastDisp = r.date;
    if (dtHas(r.invoice_no)) g.invoices.add(dtTxt(r.invoice_no));
  });
  G.forEach(g => {
    g.sizes.forEach(s => { g.order += num(s.order); g.rfd += s.rfd; g.disp += s.disp; });
    g.order = r3(g.order); g.rfd = r3(g.rfd); g.disp = r3(g.disp);
    g.orderBal = g.order > 0 ? r3(g.order - g.rfd) : '';
    g.rfdBal = r3(g.rfd - g.disp);
    g.status = g.rfd <= 0 && g.disp <= 0 ? 'NO RFD' : g.rfdBal < 0 ? 'OVER-DISPATCH' : g.rfdBal === 0 ? 'DISPATCHED' : g.disp > 0 ? 'PART DISPATCH' : 'PENDING';
    g.days = g.rfdBal > 0 && g.first ? Math.max(0, Math.round((new Date(todayYmd()) - new Date(g.first)) / 864e5)) : 0;
  });
  S.forEach(s => {
    s.rfd = r3(s.rfd); s.disp = r3(s.disp);
    s.orderBal = s.order ? r3(s.order - s.rfd) : '';
    s.rfdBal = r3(s.rfd - s.disp);
    s.status = !s.order ? 'NO ORDER QTY' : s.orderBal > 0 ? 'PENDING' : s.orderBal === 0 ? 'COMPLETE' : 'EXCESS RFD';
  });
  return { G, S };
}
const DT_ST_CLS = { 'OVER-DISPATCH': 'cf-red', PENDING: 'cf-yellow', 'PART DISPATCH': 'cf-blue', DISPATCHED: 'cf-green', COMPLETE: 'cf-green', 'EXCESS RFD': 'cf-red', 'NO RFD': 'cf-grey', 'NO ORDER QTY': 'cf-grey' };

/* ---- grid plumbing (the planner's, for this workbook): only changed cells are written ---- */
let DT_GRID = null, DT_T = null, DT_SAVE = null, DT_PENDING = false;
const DT_KEEP = {};
const dtFlush = () => { clearTimeout(DT_T); if (DT_SAVE && DT_PENDING) { try { DT_SAVE(); } catch (e) { console.error(e); } } };
const dtDirty = () => { DT_PENDING = true; clearTimeout(DT_T); const tag = $('#dtTag'); if (tag) tag.textContent = 'saving…'; DT_T = setTimeout(() => { if (DT_SAVE) DT_SAVE(); }, 700); };
function dtTag(saved, bad) {
  const base = saved + ' row(s) saved' + (bad ? ' · ' + bad + ' incomplete (fix the red cells; the data is saved)' : '') + ' · ' + fmtDT(nowIso());
  const tag = $('#dtTag'); if (tag) tag.textContent = base;
  let tries = 0;
  const check = () => {
    const t2 = $('#dtTag'); if (!t2) return;
    const stuck = (typeof RETRY_Q !== 'undefined' && RETRY_Q.size) || 0;
    const pend = typeof pendingWrites !== 'undefined' ? pendingWrites : 0;
    if (stuck) t2.innerHTML = '<span class="late-txt"><b>Attention:</b> ' + stuck + ' row(s) not saved to the cloud — check the internet or your login, and keep this page open</span>';
    else if (pend > 0 && tries < 10) { t2.textContent = base + ' · saving to the cloud…'; tries++; setTimeout(check, 1500); }
    else if (!pend) t2.textContent = base + ' · saved to the cloud';
  };
  setTimeout(check, 1500);
}
function dtStore(col, grid, want, make) {
  DT_PENDING = false; let saved = 0;
  grid.takeTouched().forEach(({ row: r, keys }) => {
    const w = want(r); const ex = Store.get(col, r.id);
    if (w === false) { if (ex) { Store.del(col, r.id); saved++; } return; }
    const m = make(r);
    const doc = ex ? Object.assign({}, ex) : Object.assign({ id: r.id }, m);
    if (ex) Object.keys(m).forEach(k => { if (keys.has(k)) doc[k] = m[k]; });
    if (ex && Object.keys(m).every(k => JSON.stringify(doc[k]) === JSON.stringify(ex[k]))) return;
    Store.put(col, doc); saved++;
  });
  DT_BOOK = null; RES_CACHE.clear(); dtTag(saved, grid.rows().filter(r => want(r) === 'bad').length);
}
const dtCanEdit = () => can('dispatch', 'edit');
const dtLock = () => dtCanEdit() ? '' : 'This sheet is view-only for you — typing is not saved.';
const dtRange = r => (!DT_UI.from || !r.date || r.date >= DT_UI.from) && (!DT_UI.to || !r.date || r.date <= DT_UI.to);
const dtFind = r => { const q = norm(DT_UI.q); if (!q) return true; return ['brand', 'so', 'article', 'colour'].map(k => dtEff(r, k)).concat([r.jc_no, r.invoice_no, r.vehicle, r.transporter, r.destination, r.remarks]).some(x => norm(x || '').includes(q)); };
const dtAuto = (label, fn, w, x) => Object.assign({ key: '_' + label, label, ro: true, w: w || 100, fmt: fn }, x || {});
const dtNameCols = () => [
  { key: 'brand', label: 'Customer / Brand', w: 120, fmt: r => dtHas(r.jc_no) ? dtEff(Object.assign({}, r, { brand: '' }), 'brand') : '' },
  { key: 'so', label: 'Sales Order No.', w: 130, fmt: r => dtHas(r.jc_no) ? dtEff(Object.assign({}, r, { so: '' }), 'so') : '' },
  { key: 'jc_no', label: 'Job Card No.', w: 96, list: 'dlDtJc' },
  { key: 'article', label: 'Article / Style', w: 190, fmt: r => dtHas(r.jc_no) ? dtEff(Object.assign({}, r, { article: '' }), 'article') : '' },
  { key: 'colour', label: 'Colour', w: 100, fmt: r => dtHas(r.jc_no) ? dtEff(Object.assign({}, r, { colour: '' }), 'colour') : '' },
  { key: 'size', label: 'Size', w: 64 }
];
const dtNameSave = r => ({ brand: dtTxt(r.brand), so: dtTxt(r.so), jc_no: dtJc(r.jc_no), article: dtTxt(r.article), colour: dtTxt(r.colour), size: dtTxt(r.size) });
function dtOpts(col, freeze) {
  return {
    freeze, keep: (DT_KEEP[DT_UI.tab] = DT_KEEP[DT_UI.tab] || {}), minRows: 60,
    onFind: () => { const q = $('#dtQ'); if (q) { q.focus(); q.select(); } },
    onDeleteRows: list => { if (!dtCanEdit()) return; list.forEach(r => { if (Store.get(col, r.id)) Store.del(col, r.id); }); RES_CACHE.clear(); audit('dispatch.rows_delete', col, list.length + ' row(s) deleted'); dtTag(0, 0); },
    onEdit: row => { row.jc_no = dtJc(row.jc_no); },
    onDirty: dtCanEdit() ? dtDirty : null, locked: dtLock()
  };
}

/* ---- 1. RFD Receipts ---- */
function rfdTab(host) {
  const rows = dtSort(rfAll().filter(r => dtRange(r) && dtFind(r))).map(r => Object.assign({}, r));
  DT_GRID = sheetGrid(host, Object.assign(dtOpts('rfd_receipts', 1), {
    cols: [{ key: 'date', label: 'Received Date', type: 'date', w: 104 }].concat(dtNameCols(), [
      { key: 'dept', label: 'From Production Dept.', w: 130, choices: dtDepts },
      { key: 'order_qty', label: 'Order Qty (Pairs)', type: 'number', num: true, w: 104, fmt: r => { const q = dtOrderQty(Object.assign({}, r, { order_qty: '' })); return q === '' ? '' : q; } },
      { key: 'rfd_qty', label: 'RFD Qty (Pairs)', type: 'number', num: true, w: 100, cls: r => dtHas(r.rfd_qty) && dtHas(dtOrderQty(r)) && num(r.rfd_qty) > num(dtOrderQty(r)) ? 'cf-orange' : '' },
      { key: 'remarks', label: 'Remarks / Location', w: 200 }
    ]),
    rows, blank: () => ({ id: uid(), date: '', brand: '', so: '', jc_no: '', article: '', colour: '', size: '', dept: '', order_qty: '', rfd_qty: '', remarks: '' })
  }));
  DT_SAVE = () => dtStore('rfd_receipts', DT_GRID,
    r => { if (![r.date, r.brand, r.so, r.jc_no, r.article, r.colour, r.size, r.dept, r.order_qty, r.rfd_qty, r.remarks].some(dtHas)) return false;
      return (r.date && dtGroupKey(r) && dtHas(r.size) && dtHas(r.rfd_qty)) ? true : 'bad'; },
    r => Object.assign({ date: r.date || '', dept: dtTxt(r.dept), order_qty: dtHas(r.order_qty) ? num(r.order_qty) : '', rfd_qty: dtHas(r.rfd_qty) ? num(r.rfd_qty) : '', remarks: dtTxt(r.remarks) }, dtNameSave(r)));
}

/* ---- 2. Dispatch Entries: one row per size per load ---- */
function dispTab(host) {
  const rows = dtSort(deAll().filter(r => dtRange(r) && dtFind(r))).map(r => Object.assign({}, r));
  const sizeBal = r => { const k = dtGroupKey(r); if (!k || !dtHas(r.size)) return ''; const s = dtBookC().S.get(k + '#' + dtSize(r.size)); return s ? s.rfdBal : ''; };
  DT_GRID = sheetGrid(host, Object.assign(dtOpts('dispatch_entries', 1), {
    cols: [{ key: 'date', label: 'Dispatch Date', type: 'date', w: 104 }].concat(dtNameCols(), [
      { key: 'qty', label: 'Dispatched Qty (Pairs)', type: 'number', num: true, w: 120 },
      dtAuto('RFD Balance (size)', r => { const v = sizeBal(r); return v === '' ? '' : qtyFmt(v); }, 110, { num: true, cls: r => { const v = sizeBal(r); return v === '' ? '' : v < 0 ? 'cf-red' : v === 0 ? 'cf-green' : ''; } }),
      { key: 'invoice_no', label: 'Invoice Number', w: 130 },
      { key: 'doc_type', label: 'Transport Doc Type', w: 120, choices: DT_DOCS },
      { key: 'doc_no', label: 'Transport Document No.', w: 140 },
      { key: 'transporter', label: 'Transporter Name', w: 140, list: 'dlDtTr' },
      { key: 'vehicle', label: 'Vehicle Number', w: 110 },
      { key: 'destination', label: 'Destination', w: 130 },
      { key: 'remarks', label: 'Remarks / LR / POD', w: 200 }
    ]),
    rows, blank: () => ({ id: uid(), date: '', brand: '', so: '', jc_no: '', article: '', colour: '', size: '', qty: '', invoice_no: '', doc_type: '', doc_no: '', transporter: '', vehicle: '', destination: '', remarks: '' })
  }));
  DT_SAVE = () => dtStore('dispatch_entries', DT_GRID,
    r => { if (![r.date, r.brand, r.so, r.jc_no, r.article, r.colour, r.size, r.qty, r.invoice_no, r.doc_no, r.transporter, r.vehicle, r.destination, r.remarks].some(dtHas)) return false;
      return (r.date && dtGroupKey(r) && dtHas(r.size) && dtHas(r.qty) && dtHas(r.invoice_no)) ? true : 'bad'; },
    r => Object.assign({ date: r.date || '', qty: dtHas(r.qty) ? num(r.qty) : '', invoice_no: dtTxt(r.invoice_no), doc_type: dtTxt(r.doc_type), doc_no: dtTxt(r.doc_no),
      transporter: dtTxt(r.transporter), vehicle: dtTxt(r.vehicle).toUpperCase(), destination: dtTxt(r.destination), remarks: dtTxt(r.remarks) }, dtNameSave(r)));
}

/* ---- 3. Dispatch Summary and 4. Size Balance: read-only sheets (filter, sort, copy) ---- */
function summaryTab(host) {
  const { G } = dtBookC(); const q = norm(DT_UI.q);
  const rows = Array.from(G.values()).filter(g => !q || [g.brand, g.so, g.article, g.colour, Array.from(g.jcs).join(' '), Array.from(g.invoices).join(' ')].some(x => norm(x).includes(q)))
    .sort((a, b) => (b.days - a.days) || String(a.brand).localeCompare(String(b.brand)))
    .map(g => ({ id: g.k, brand: g.brand, so: g.so, jcs: Array.from(g.jcs).join(', '), article: g.article, colour: g.colour, order: g.order || '', rfd: g.rfd, orderBal: g.orderBal, disp: g.disp, rfdBal: g.rfdBal, status: g.status, days: g.days, last: g.lastDisp, invoices: Array.from(g.invoices).join(', ') }));
  const c = (key, label, w, x) => Object.assign({ key, label, w, ro: true }, x && x.num ? { show: qtyFmt } : {}, x || {});
  DT_GRID = sheetGrid(host, { keep: (DT_KEEP.SUMMARY = DT_KEEP.SUMMARY || {}), freeze: 1, minRows: 1, rows, blank: () => ({ id: uid() }),
    cols: [c('brand', 'Customer / Brand', 120), c('so', 'Sales Order No.', 130), c('jcs', 'Job Card(s)', 110), c('article', 'Article / Style', 190), c('colour', 'Colour', 100),
      c('order', 'Order Qty', 84, { num: true }), c('rfd', 'RFD Qty', 80, { num: true }), c('orderBal', 'Order Balance', 96, { num: true, cls: r => num(r.orderBal) > 0 ? 'cf-yellow' : r.orderBal === 0 ? 'cf-green' : '' }),
      c('disp', 'Dispatched Qty', 100, { num: true }), c('rfdBal', 'RFD Balance', 90, { num: true, cls: r => r.rfdBal < 0 ? 'cf-red' : '' }),
      c('status', 'Status', 116, { cls: r => DT_ST_CLS[r.status] || '' }), c('days', 'Days Pending', 92, { num: true, cls: r => r.days > 3 ? 'cf-red' : '' }),
      c('last', 'Last Dispatch', 100, { type: 'date' }), c('invoices', 'Invoice(s)', 220)] });
}
function sizeTab(host) {
  const { S } = dtBookC(); const q = norm(DT_UI.q);
  const rows = Array.from(S.values()).filter(s => !q || [s.g.brand, s.g.so, s.g.article, s.g.colour, s.size].some(x => norm(x).includes(q)))
    .sort((a, b) => a.g.k.localeCompare(b.g.k) || (isFinite(+a.size) && isFinite(+b.size) ? +a.size - +b.size : a.size.localeCompare(b.size)))
    .map(s => ({ id: s.g.k + '#' + s.size, brand: s.g.brand, so: s.g.so, article: s.g.article, colour: s.g.colour, size: s.size, order: s.order == null ? '' : s.order, rfd: s.rfd, orderBal: s.orderBal, disp: s.disp, rfdBal: s.rfdBal, status: s.status }));
  const c = (key, label, w, x) => Object.assign({ key, label, w, ro: true }, x && x.num ? { show: qtyFmt } : {}, x || {});
  DT_GRID = sheetGrid(host, { keep: (DT_KEEP.SIZE = DT_KEEP.SIZE || {}), freeze: 1, minRows: 1, rows, blank: () => ({ id: uid() }), groupKey: r => [r.brand, r.so, r.article, r.colour].join('|'),
    cols: [c('brand', 'Customer / Brand', 120, { merge: true }), c('so', 'Sales Order No.', 130, { merge: true }), c('article', 'Article / Style', 190, { merge: true }), c('colour', 'Colour', 100, { merge: true }),
      c('size', 'Size', 64), c('order', 'Order Qty', 84, { num: true }), c('rfd', 'RFD Received', 96, { num: true }), c('orderBal', 'Order Balance', 96, { num: true }),
      c('disp', 'Dispatched', 90, { num: true }), c('rfdBal', 'RFD Balance', 90, { num: true, cls: r => r.rfdBal < 0 ? 'cf-red' : '' }), c('status', 'Status', 116, { cls: r => DT_ST_CLS[r.status] || '' })] });
}

/* ---- 5. Dashboard ---- */
function dashHtml() {
  const { G } = dtBookC(); const L = Array.from(G.values());
  const sum = f => r3(L.reduce((s, g) => s + num(f(g)), 0));
  const today = todayYmd();
  const todayDisp = r3(deAll().filter(r => r.date === today).reduce((s, r) => s + num(r.qty), 0));
  const tiles = [
    ['Total Order Qty (Pairs)', qtyFmt(sum(g => g.order))], ['Total RFD Received (Pairs)', qtyFmt(sum(g => g.rfd))], ['Total Dispatched (Pairs)', qtyFmt(sum(g => g.disp))],
    ['RFD Pending (Pairs)', qtyFmt(sum(g => g.rfd) - sum(g => g.disp))], ['Dispatched Today (Pairs)', qtyFmt(todayDisp)], ['RFD Entries (size-wise)', rfAll().length],
    ['Order Groups', L.length], ['Open Groups', L.filter(g => g.status === 'PENDING' || g.status === 'PART DISPATCH').length],
    ['Groups Pending > 3 Days', L.filter(g => g.days > 3 && g.rfdBal > 0).length], ['Over-Dispatch Exceptions', L.filter(g => g.status === 'OVER-DISPATCH').length]
  ];
  const late = L.filter(g => g.days > 3 && g.rfdBal > 0).sort((a, b) => b.days - a.days);
  const over = L.filter(g => g.status === 'OVER-DISPATCH');
  const list = (title, arr, extra) => '<div class="panel" style="margin-top:12px"><div class="dlg-h" style="font-size:14px">' + esc(title) + ' (' + arr.length + ')</div>' +
    (arr.length ? '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Brand</th><th>Sales Order</th><th>Article</th><th>Colour</th><th class="num">RFD Balance</th><th class="num">' + esc(extra[0]) + '</th></tr>' +
      arr.map(g => '<tr><td>' + esc(g.brand) + '</td><td>' + esc(g.so) + '</td><td>' + esc(g.article) + '</td><td>' + esc(g.colour) + '</td><td class="num">' + qtyFmt(g.rfdBal) + '</td><td class="num late-txt">' + esc(extra[1](g)) + '</td></tr>').join('') + '</table></div>'
      : '<div class="small muted">None</div>') + '</div>';
  return '<div class="pm-sheet" style="padding:12px;overflow:auto"><div class="dk" style="grid-template-columns:repeat(auto-fill,minmax(190px,1fr))">' +
    tiles.map(t => '<div class="dk-c"><div class="small muted">' + esc(t[0]) + '</div><div class="v" style="font-size:24px;font-weight:700">' + esc(t[1]) + '</div></div>').join('') + '</div>' +
    list('Groups pending more than 3 days', late, ['Days Pending', g => g.days]) + list('Over-dispatch exceptions', over, ['Dispatched', g => qtyFmt(g.disp)]) +
    '<div class="panel" style="margin-top:12px"><div class="dlg-h" style="font-size:14px">Daily dispatch control — check before closing</div><ol class="small" style="margin:6px 0 0 18px;line-height:1.7">' +
    ['Every handover from production is entered in RFD Receipts with brand, sales order, article, colour, size and RFD qty (a job card number fills the rest).',
      'Every load is entered in Dispatch Entries, one row per size, with the invoice and transport document on the same row.',
      'Dispatched qty never exceeds the RFD received for that size.', 'Physical RFD stock matches the open balances in Dispatch Summary.',
      'Every group pending more than 3 days and every over-dispatch is looked into.'].map(x => '<li>' + esc(x) + '</li>').join('') + '</ol></div></div>';
}

/* ---- the screen ---- */
function dtFit() {
  const h = $('#dtBody'); if (!h) return;
  const tabs = $('#dtTabs'); const top = h.getBoundingClientRect().top + window.scrollY;
  h.style.height = Math.max(260, window.innerHeight - top - (tabs ? tabs.offsetHeight : 0) - 4) + 'px';
}
let DT_FIT_ON = false;
VIEWS.rfd = {
  mod: 'dispatch', render(param) {
    dtFlush(); DT_BOOK = null;
    const ae = document.activeElement; const hadFocus = !!(ae && ae.closest && ae.closest('#dtBody'));
    const tabs = [{ v: 'RFD', l: 'RFD Receipts' }, { v: 'DISPATCH', l: 'Dispatch Entries' }, { v: 'SUMMARY', l: 'Dispatch Summary' }, { v: 'SIZE', l: 'Size Balance' }, { v: 'DASH', l: 'Dashboard' }];
    if (param && tabs.some(t => norm(t.v) === norm(param))) DT_UI.tab = String(param).toUpperCase();
    if (!tabs.some(t => t.v === DT_UI.tab)) DT_UI.tab = 'RFD';
    const t = DT_UI.tab, input = t === 'RFD' || t === 'DISPATCH';
    DT_GRID = null; DT_SAVE = null;
    const jcs = Array.from(new Set(Store.all('orders').flatMap(o => (o.lines || []).map(l => l.jc_no)).filter(Boolean)));
    let h = '<div class="pm-bar">' +
      (input ? '<span class="small">From</span> <input type="date" id="dtFrom" value="' + esc(DT_UI.from) + '"> <span class="small">To</span> <input type="date" id="dtTo" value="' + esc(DT_UI.to) + '"> ' : '') +
      (t !== 'DASH' ? '<input id="dtQ" placeholder="Find brand, sales order, article, job card, invoice…" value="' + esc(DT_UI.q) + '" style="width:260px">' : '') +
      '<span class="grow"></span><span id="dtTag" class="small muted"></span> <button class="btn" onclick="window.print()">Print</button></div>';
    if (input && !dtCanEdit()) h += '<div class="small" style="margin:0 0 6px;padding:7px 10px;background:var(--pending-bg);border:1px solid var(--line);border-radius:5px"><b>View only.</b> You do not have edit access to Dispatch, so this sheet will not take typing. Ask the Super Admin for access.</div>';
    h += '<datalist id="dlDtJc">' + jcs.map(j => '<option value="' + esc(j) + '">').join('') + '</datalist>' +
      '<datalist id="dlDtTr">' + Array.from(new Set(deAll().map(x => dtTxt(x.transporter)).filter(Boolean))).map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>';
    h += '<div id="dtBody" class="pm-body">' + (t === 'DASH' ? dashHtml() : '') + '</div>';
    h += '<div id="dtTabs" class="pm-tabs">' + tabs.map(x => '<button data-dtt="' + x.v + '" class="pm-tab' + (x.v === t ? ' on' : '') + '">' + esc(x.l) + '</button>').join('') +
      (input ? '<span class="pm-hint">Job card fills brand, sales order, article, colour and order qty · grey cells fill themselves · saves automatically</span>' : '<span class="pm-hint">Calculated from RFD Receipts and Dispatch Entries — nothing to type here</span>') + '</div>';
    const m = setMain(h);
    dtFit();
    const host = $('#dtBody', m);
    if (t === 'RFD') rfdTab(host); else if (t === 'DISPATCH') dispTab(host); else if (t === 'SUMMARY') summaryTab(host); else if (t === 'SIZE') sizeTab(host);
    if (hadFocus && DT_GRID) DT_GRID.focus();
    dtFit();
    if (!DT_FIT_ON) { DT_FIT_ON = true; window.addEventListener('resize', dtFit); }
    m.addEventListener('click', e => { const b = e.target.closest('[data-dtt]'); if (!b) return; dtFlush(); DT_UI.tab = b.dataset.dtt; VIEWS.rfd.render(); });
    m.addEventListener('change', e => {
      if (e.target.id === 'dtFrom') { DT_UI.from = e.target.value; VIEWS.rfd.render(); }
      else if (e.target.id === 'dtTo') { DT_UI.to = e.target.value; VIEWS.rfd.render(); }
    });
    let tm; m.addEventListener('input', e => {
      if (e.target.id !== 'dtQ') return;
      clearTimeout(tm); tm = setTimeout(() => { dtFlush(); DT_UI.q = e.target.value; VIEWS.rfd.render(); const i = $('#dtQ'); if (i) { i.focus(); i.selectionStart = i.value.length; } }, 350);
    });
  }
};
