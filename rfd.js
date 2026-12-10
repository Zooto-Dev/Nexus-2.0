/* Nexus 2.0 — RFD & Dispatch tracker: the dispatch workbook, every sheet a real spreadsheet (sheet.js).
   Sheets (tabs along the bottom): RFD Receipts (finished goods handed over by production, one row per size),
   Dispatch Entries (built by itself from RFD Receipts, one row per article, where each bill is dispatched size-wise), Bill Register (one row per size per bill)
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

/* ---- 2. Bill Register: one row per size per bill ---- */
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

/* ---- 3. Dispatch Entries (the workbook's combined sheet): one row per group. Order Balance opens the size-wise detail, Dispatched Qty the bills,
   and + Dispatch records a bill with its qty size by size ---- */
function summaryTab(host) {
  const { G } = dtBookC(); const q = norm(DT_UI.q);
  const rows = Array.from(G.values()).filter(g => !q || [g.brand, g.so, g.article, g.colour, Array.from(g.jcs).join(' '), Array.from(g.invoices).join(' ')].some(x => norm(x).includes(q)))
    .sort((a, b) => (b.days - a.days) || String(a.brand).localeCompare(String(b.brand)))
    .map(g => ({ id: g.k, brand: g.brand, so: g.so, jcs: Array.from(g.jcs).join(', '), article: g.article, colour: g.colour, order: g.order || '', rfd: g.rfd, orderBal: g.orderBal, disp: g.disp, rfdBal: g.rfdBal, status: g.status, days: g.days, last: g.lastDisp, bills: dtBills(g.k).length || '' }));
  const c = (key, label, w, x) => Object.assign({ key, label, w, ro: true }, x && x.num ? { show: qtyFmt } : {}, x || {});
  DT_GRID = sheetGrid(host, { keep: (DT_KEEP.SUMMARY = DT_KEEP.SUMMARY || {}), freeze: 1, minRows: 1, rows, blank: () => ({ id: uid() }),
    cols: [c('brand', 'Customer / Brand', 120), c('so', 'Sales Order No.', 130), c('jcs', 'Job Card(s)', 100), c('article', 'Article / Style', 190), c('colour', 'Colour', 100),
      c('order', 'Order Qty', 84, { num: true }), c('rfd', 'RFD Qty', 80, { num: true }),
      c('orderBal', 'Order Balance', 100, { num: true, onClick: r => r.brand && dtSizeDialog(r.id), cls: r => num(r.orderBal) > 0 ? 'cf-yellow' : r.orderBal === 0 ? 'cf-green' : '' }),
      c('disp', 'Dispatched Qty', 104, { num: true, onClick: r => r.brand && dtBillsDialog(r.id) }),
      c('rfdBal', 'RFD Balance', 90, { num: true, cls: r => r.rfdBal < 0 ? 'cf-red' : '' }),
      c('status', 'Status', 116, { cls: r => DT_ST_CLS[r.status] || '' }), c('days', 'Days Pending', 92, { num: true, cls: r => r.days > 3 ? 'cf-red' : '' }),
      c('last', 'Last Dispatch', 100, { type: 'date' }), c('bills', 'Bills', 56, { num: true, onClick: r => r.brand && dtBillsDialog(r.id) }),
      { key: '_go', label: 'Dispatch', ro: true, btn: true, w: 100, fmt: r => r.brand ? '+ Dispatch' : '', onClick: r => { if (r.brand) dtDispatchDialog(r.id); } }] });
}

// the bills of a group: dispatch rows that share an invoice (and date), sizes listed
function dtBills(k) {
  const M = new Map();
  deAll().filter(r => dtGroupKey(r) === k).forEach(r => {
    const key = norm(r.invoice_no) + '|' + (r.date || '');
    if (!M.has(key)) M.set(key, { date: r.date || '', invoice: dtTxt(r.invoice_no), doc: [dtTxt(r.doc_type), dtTxt(r.doc_no)].filter(Boolean).join(' '), vehicle: dtTxt(r.vehicle), transporter: dtTxt(r.transporter), destination: dtTxt(r.destination), remarks: dtTxt(r.remarks), sizes: new Map(), total: 0 });
    const b = M.get(key); const s = dtSize(r.size) || '—'; b.sizes.set(s, r3((b.sizes.get(s) || 0) + num(r.qty))); b.total = r3(b.total + num(r.qty));
  });
  return Array.from(M.values()).sort((a, b) => String(a.date).localeCompare(String(b.date)));
}
const dtSizeOrder = (a, b) => (isFinite(+a) && isFinite(+b) ? +a - +b : String(a).localeCompare(String(b)));
function dtDlg(id, title, body, foot) {
  const old = document.getElementById(id); if (old) old.remove();
  const d = document.createElement('div'); d.id = id; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg" style="max-width:880px;width:min(880px,calc(100vw - 16px))"><div class="dlg-h">' + title + '</div>' + body +
    '<div class="dlg-f"><span class="dt-msg small late-txt"></span><span class="grow"></span>' + (foot || '') + '<button class="btn" data-x>Close</button></div></div>';
  document.body.appendChild(d);
  // Escape closes the dialog wherever the focus is
  const esc_ = e => { if (e.key === 'Escape' && document.body.contains(d)) { e.stopPropagation(); d.remove(); } };
  const gone = new MutationObserver(() => { if (!document.body.contains(d)) { document.removeEventListener('keydown', esc_, true); gone.disconnect(); } });
  gone.observe(document.body, { childList: true });
  document.addEventListener('keydown', esc_, true);
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) d.remove(); });
  const first = d.querySelector('[data-x]'); if (first) first.focus();
  return d;
}
const dtGroupTitle = g => esc(g.brand) + ' · ' + esc(g.so || '—') + ' · ' + esc(g.article) + ' · ' + esc(g.colour);
function dtSizeTable(g) {
  const L = Array.from(g.sizes.values()).sort((a, b) => dtSizeOrder(a.size, b.size));
  const t = { order: 0, rfd: 0, disp: 0 }; L.forEach(s => { t.order += num(s.order); t.rfd += s.rfd; t.disp += s.disp; });
  const cell = (v, cls) => '<td class="num' + (cls ? ' ' + cls : '') + '">' + (v === '' || v == null ? '' : qtyFmt(v)) + '</td>';
  return '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Size</th><th class="num">Order Qty</th><th class="num">RFD Received</th><th class="num">Order Balance</th><th class="num">Dispatched</th><th class="num">RFD Balance</th><th>Status</th></tr>' +
    L.map(s => '<tr><td><b>' + esc(s.size) + '</b></td>' + cell(s.order) + cell(s.rfd) + cell(s.orderBal, num(s.orderBal) > 0 ? 'cf-yellow' : s.orderBal === 0 ? 'cf-green' : s.orderBal !== '' ? 'cf-red' : '') +
      cell(s.disp) + cell(s.rfdBal, s.rfdBal < 0 ? 'cf-red' : s.rfdBal === 0 ? 'cf-green' : '') + '<td class="' + (DT_ST_CLS[s.status] || '') + '">' + esc(s.status) + '</td></tr>').join('') +
    '<tr class="tt"><td><b>TOTAL</b></td>' + cell(r3(t.order) || '') + cell(r3(t.rfd)) + cell(t.order ? r3(t.order - t.rfd) : '') + cell(r3(t.disp)) + cell(r3(t.rfd - t.disp)) + '<td></td></tr></table></div>';
}
function dtBillsTable(k) {
  const B = dtBills(k);
  if (!B.length) return '<div class="small muted" style="padding:6px 0">No bills yet</div>';
  return '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Date</th><th>Invoice</th><th>Transport doc</th><th>Vehicle</th><th>Transporter</th><th>Destination</th><th>Size-wise qty</th><th class="num">Total</th></tr>' +
    B.map(b => '<tr><td>' + fmtD(b.date) + '</td><td><b>' + esc(b.invoice || '—') + '</b></td><td>' + esc(b.doc) + '</td><td>' + esc(b.vehicle) + '</td><td>' + esc(b.transporter) + '</td><td>' + esc(b.destination) + '</td><td>' +
      Array.from(b.sizes.entries()).sort((x, y) => dtSizeOrder(x[0], y[0])).map(([s, q]) => '<span class="dt-chip">' + esc(s) + ': <b>' + qtyFmt(q) + '</b></span>').join(' ') + '</td><td class="num"><b>' + qtyFmt(b.total) + '</b></td></tr>').join('') +
    '<tr class="tt"><td colspan="7"><b>' + B.length + ' bill(s)</b></td><td class="num"><b>' + qtyFmt(r3(B.reduce((s, b) => s + b.total, 0))) + '</b></td></tr></table></div>';
}
function dtSizeDialog(k) {
  const g = dtBook().G.get(k); if (!g) return;
  const d = dtDlg('dtSizeDlg', 'Size-wise balance — ' + dtGroupTitle(g), dtSizeTable(g) + '<div class="dlg-h" style="font-size:14px;margin-top:14px">Bills</div>' + dtBillsTable(k),
    dtCanEdit() ? '<button class="btn primary" data-go>+ Dispatch</button>' : '');
  const go = d.querySelector('[data-go]'); if (go) go.addEventListener('click', () => { d.remove(); dtDispatchDialog(k); });
}
function dtBillsDialog(k) {
  const g = dtBook().G.get(k); if (!g) return;
  const d = dtDlg('dtBillDlg', 'Bills — ' + dtGroupTitle(g), dtBillsTable(k) + '<div class="dlg-h" style="font-size:14px;margin-top:14px">Size-wise balance</div>' + dtSizeTable(g),
    dtCanEdit() ? '<button class="btn primary" data-go>+ Dispatch</button>' : '');
  const go = d.querySelector('[data-go]'); if (go) go.addEventListener('click', () => { d.remove(); dtDispatchDialog(k); });
}
// one bill: the load's details once, then how many pairs of each size went
function dtDispatchDialog(k) {
  if (!dtCanEdit()) { flash('You do not have edit access to Dispatch.', 'err'); return; }
  const g = dtBook().G.get(k); if (!g) return;
  const L = Array.from(g.sizes.values()).sort((a, b) => dtSizeOrder(a.size, b.size));
  const trs = Array.from(new Set(deAll().map(x => dtTxt(x.transporter)).filter(Boolean)));
  const f = (label, html) => '<label class="dt-f"><span>' + label + '</span>' + html + '</label>';
  const body = '<div class="dt-form">' +
    f('Dispatch Date *', '<input type="date" data-k="date" value="' + todayYmd() + '">') + f('Invoice Number *', '<input data-k="invoice_no" placeholder="e.g. ZF/0701/2026-27">') +
    f('Transport Doc Type', '<select data-k="doc_type"><option value=""></option>' + DT_DOCS.map(x => '<option>' + esc(x) + '</option>').join('') + '</select>') + f('Transport Document No.', '<input data-k="doc_no">') +
    f('Transporter Name', '<input data-k="transporter" list="dlDtTr2"><datalist id="dlDtTr2">' + trs.map(t => '<option value="' + esc(t) + '">').join('') + '</datalist>') + f('Vehicle Number', '<input data-k="vehicle" style="text-transform:uppercase">') +
    f('Destination', '<input data-k="destination">') + f('Remarks / LR / POD', '<input data-k="remarks">') + '</div>' +
    '<div class="dlg-h" style="font-size:14px;margin-top:12px;display:flex;align-items:center">Pairs dispatched in this bill, size-wise<span class="grow"></span><button class="btn sm" data-fill>Fill RFD balance</button></div>' +
    '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Size</th><th class="num">Order Qty</th><th class="num">RFD Received</th><th class="num">Already Dispatched</th><th class="num">RFD Balance</th><th class="num" style="width:130px">This Bill</th></tr>' +
    L.map((s, i) => '<tr><td><b>' + esc(s.size) + '</b></td><td class="num">' + (s.order ? qtyFmt(s.order) : '') + '</td><td class="num">' + qtyFmt(s.rfd) + '</td><td class="num">' + qtyFmt(s.disp) + '</td><td class="num' + (s.rfdBal < 0 ? ' cf-red' : '') + '">' + qtyFmt(s.rfdBal) +
      '</td><td class="num"><input type="number" min="0" step="1" inputmode="numeric" data-i="' + i + '" style="width:110px;text-align:right"></td></tr>').join('') +
    '<tr class="tt"><td colspan="5"><b>Total this bill</b></td><td class="num"><b class="dt-tot">0</b></td></tr></table></div>' +
    '<div class="dlg-h" style="font-size:14px;margin-top:14px">Bills so far</div>' + dtBillsTable(k);
  const d = dtDlg('dtDispDlg', 'New dispatch — ' + dtGroupTitle(g), body, '<button class="btn primary" data-save>Save bill</button>');
  const ins = Array.from(d.querySelectorAll('input[data-i]'));
  const tot = () => { let t = 0; ins.forEach((x, i) => { const v = num(x.value); t += v; x.closest('td').classList.toggle('cf-orange', v > Math.max(0, L[i].rfdBal)); }); d.querySelector('.dt-tot').textContent = qtyFmt(r3(t)); };
  ins.forEach(x => x.addEventListener('input', tot));
  d.querySelector('[data-fill]').addEventListener('click', () => { ins.forEach((x, i) => { x.value = L[i].rfdBal > 0 ? L[i].rfdBal : ''; }); tot(); });
  d.querySelector('[data-k="invoice_no"]').focus();
  d.querySelector('[data-save]').addEventListener('click', () => {
    const v = {}; d.querySelectorAll('[data-k]').forEach(x => { v[x.dataset.k] = x.value.trim(); });
    const msg = d.querySelector('.dt-msg');
    if (!v.date) { msg.textContent = 'Enter the dispatch date.'; return; }
    if (!v.invoice_no) { msg.textContent = 'Enter the invoice number.'; return; }
    const qty = ins.map((x, i) => ({ s: L[i], q: num(x.value) })).filter(x => x.q > 0);
    if (!qty.length) { msg.textContent = 'Enter the pairs of at least one size.'; return; }
    const over = qty.filter(x => x.q > Math.max(0, x.s.rfdBal));
    if (over.length && !confirm('More than the RFD balance for size ' + over.map(x => x.s.size).join(', ') + '. Save anyway?')) return;
    if (dtBills(k).some(b => norm(b.invoice) === norm(v.invoice_no)) && !confirm('Invoice ' + v.invoice_no + ' already has pairs for this article. Add these to it?')) return;
    const jc = g.jcs.size === 1 ? Array.from(g.jcs)[0] : '';
    qty.forEach(x => Store.put('dispatch_entries', { id: uid(), date: v.date, brand: g.brand, so: g.so, jc_no: jc, article: g.article, colour: g.colour, size: x.s.size === '—' ? '' : x.s.size, qty: x.q,
      invoice_no: v.invoice_no, doc_type: v.doc_type, doc_no: v.doc_no, transporter: v.transporter, vehicle: v.vehicle.toUpperCase(), destination: v.destination, remarks: v.remarks }));
    const total = r3(qty.reduce((s, x) => s + x.q, 0));
    audit('dispatch.bill', v.invoice_no, g.brand + ' · ' + g.so + ' · ' + g.article + ' · ' + g.colour + ' — ' + qty.map(x => x.s.size + ':' + x.q).join(', ') + ' = ' + total + ' pairs');
    DT_BOOK = null; d.remove(); flash('Bill ' + esc(v.invoice_no) + ' saved — ' + qtyFmt(total) + ' pairs in ' + qty.length + ' size(s).'); VIEWS.rfd.render();
  });
}

/* ---- 4. Dashboard ---- */
function dtBarChart(days) {
  // pairs dispatched per day, last 14 days: one series, so one colour and no legend; hover a bar for its value
  const max = Math.max(1, ...days.map(d => d.q)); const W = 640, H = 180, pad = 28, bw = (W - pad) / days.length;
  const bars = days.map((d, i) => { const h = Math.round((d.q / max) * (H - 40)); const x = pad + i * bw + 3, y = H - 20 - h;
    return '<g><title>' + esc(fmtD(d.date)) + ': ' + qtyFmt(d.q) + ' pairs</title><rect x="' + (pad + i * bw) + '" y="0" width="' + bw + '" height="' + H + '" fill="transparent"></rect>' +
      (d.q > 0 ? '<rect x="' + x + '" y="' + y + '" width="' + (bw - 6) + '" height="' + h + '" rx="4" fill="var(--accent)"></rect>' : '<rect x="' + x + '" y="' + (H - 21) + '" width="' + (bw - 6) + '" height="1" fill="var(--line)"></rect>') +
      (d.q === max && d.q > 0 ? '<text x="' + (x + (bw - 6) / 2) + '" y="' + (y - 5) + '" text-anchor="middle" font-size="11" fill="var(--text)" font-weight="600">' + qtyFmt(d.q) + '</text>' : '') +
      '<text x="' + (x + (bw - 6) / 2) + '" y="' + (H - 5) + '" text-anchor="middle" font-size="10" fill="var(--muted)">' + d.date.slice(8, 10) + '</text></g>'; }).join('');
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Pairs dispatched per day, last 14 days" style="max-height:220px;display:block">' +
    '<line x1="' + pad + '" x2="' + W + '" y1="' + (H - 20) + '" y2="' + (H - 20) + '" stroke="var(--line)"></line>' + bars + '</svg>';
}
function dashHtml() {
  const { G } = dtBookC(); const L = Array.from(G.values());
  const sum = f => r3(L.reduce((s, g) => s + num(f(g)), 0));
  const today = todayYmd();
  const order = sum(g => g.order), rfd = sum(g => g.rfd), disp = sum(g => g.disp), pend = r3(rfd - disp);
  const todayDisp = r3(deAll().filter(r => r.date === today).reduce((s, r) => s + num(r.qty), 0));
  const todayRfd = r3(rfAll().filter(r => r.date === today).reduce((s, r) => s + num(r.rfd_qty), 0));
  const open = L.filter(g => g.status === 'PENDING' || g.status === 'PART DISPATCH');
  const over = L.filter(g => g.status === 'OVER-DISPATCH');
  const pct = (a, b) => b > 0 ? Math.min(100, Math.round(a * 100 / b)) : 0;
  const tile = (label, value, sub, cls) => '<div class="dt-tile' + (cls ? ' ' + cls : '') + '"><div class="dt-tl">' + esc(label) + '</div><div class="dt-tv">' + esc(value) + '</div>' + (sub ? '<div class="dt-ts">' + sub + '</div>' : '') + '</div>';
  const bar = (label, a, b, note) => '<div class="dt-prog"><div class="dt-pl"><span>' + esc(label) + '</span><b>' + pct(a, b) + '%</b></div><div class="dt-pb"><i style="width:' + pct(a, b) + '%"></i></div><div class="dt-ts">' + note + '</div></div>';
  // RFD stock still waiting, by age since the first RFD of its group
  const ages = [['0–3 days', 0, 3, ''], ['4–7 days', 4, 7, 'dt-warn'], ['8–15 days', 8, 15, 'dt-bad'], ['Over 15 days', 16, 1e9, 'dt-bad']].map(([l, a, b, c]) => {
    const gs = L.filter(g => g.rfdBal > 0 && g.days >= a && g.days <= b); return { l, c, n: gs.length, q: r3(gs.reduce((s, g) => s + g.rfdBal, 0)) }; });
  const days = []; for (let i = 13; i >= 0; i--) { const d = ymdOf(new Date(Date.now() - i * 864e5)); days.push({ date: d, q: r3(deAll().filter(r => r.date === d).reduce((s, r) => s + num(r.qty), 0)) }); }
  const brands = new Map(); L.forEach(g => { const k = g.brand || '—'; const b = brands.get(k) || { brand: k, order: 0, rfd: 0, disp: 0, open: 0 }; b.order += g.order; b.rfd += g.rfd; b.disp += g.disp; if (g.rfdBal > 0) b.open++; brands.set(k, b); });
  const BR = Array.from(brands.values()).sort((a, b) => (b.rfd - b.disp) - (a.rfd - a.disp));
  const late = L.filter(g => g.days > 3 && g.rfdBal > 0).sort((a, b) => b.days - a.days);
  const grpRow = (g, last) => '<tr class="click" data-dtg="' + esc(g.k) + '"><td>' + esc(g.brand) + '</td><td>' + esc(g.so) + '</td><td>' + esc(g.article) + '</td><td>' + esc(g.colour) + '</td><td class="num">' + qtyFmt(g.rfdBal) + '</td><td class="num">' + last(g) + '</td></tr>';
  return '<div class="dt-dash">' +
    '<div class="dt-tiles">' +
      tile('Order Qty', qtyFmt(order), L.length + ' order group(s)') + tile('RFD Received', qtyFmt(rfd), todayRfd ? '+' + qtyFmt(todayRfd) + ' today' : 'none today') +
      tile('Dispatched', qtyFmt(disp), todayDisp ? '+' + qtyFmt(todayDisp) + ' today' : 'none today') + tile('RFD Waiting to Dispatch', qtyFmt(pend), open.length + ' open group(s)', pend > 0 ? 'dt-hi' : '') +
      tile('Pending over 3 days', late.length, qtyFmt(r3(late.reduce((s, g) => s + g.rfdBal, 0))) + ' pairs', late.length ? 'dt-bad' : 'dt-ok') +
      tile('Over-dispatch', over.length, over.length ? 'look into these' : 'none', over.length ? 'dt-bad' : 'dt-ok') +
    '</div>' +
    '<div class="dt-row">' +
      '<div class="dt-card"><div class="dt-ch">Progress</div>' + bar('RFD received of order qty', rfd, order, qtyFmt(rfd) + ' of ' + qtyFmt(order) + ' pairs') + bar('Dispatched of RFD received', disp, rfd, qtyFmt(disp) + ' of ' + qtyFmt(rfd) + ' pairs') +
        '<div class="dt-ch" style="margin-top:14px">RFD stock waiting, by age</div><div class="dt-ages">' + ages.map(a => '<div class="dt-age ' + a.c + '"><div class="dt-tl">' + a.l + '</div><div class="dt-tv">' + qtyFmt(a.q) + '</div><div class="dt-ts">' + a.n + ' group(s)</div></div>').join('') + '</div></div>' +
      '<div class="dt-card"><div class="dt-ch">Pairs dispatched per day — last 14 days</div>' + dtBarChart(days) + '<div class="dt-ts">Hover a bar for the day and pairs. Total ' + qtyFmt(r3(days.reduce((s, d) => s + d.q, 0))) + ' pairs.</div></div>' +
    '</div>' +
    '<div class="dt-card"><div class="dt-ch">By brand</div>' + (BR.length ? '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Brand</th><th class="num">Order</th><th class="num">RFD</th><th class="num">Dispatched</th><th class="num">Waiting</th><th class="num">Open groups</th><th style="width:28%">Dispatched of RFD</th></tr>' +
      BR.map(b => '<tr><td><b>' + esc(b.brand) + '</b></td><td class="num">' + qtyFmt(r3(b.order)) + '</td><td class="num">' + qtyFmt(r3(b.rfd)) + '</td><td class="num">' + qtyFmt(r3(b.disp)) + '</td><td class="num">' + qtyFmt(r3(b.rfd - b.disp)) + '</td><td class="num">' + b.open + '</td><td><div class="dt-pb sm"><i style="width:' + pct(b.disp, b.rfd) + '%"></i></div><span class="dt-ts">' + pct(b.disp, b.rfd) + '%</span></td></tr>').join('') + '</table></div>' : '<div class="small muted">No data yet</div>') + '</div>' +
    '<div class="dt-row">' +
      '<div class="dt-card"><div class="dt-ch">Pending more than 3 days (' + late.length + ')</div>' + (late.length ? '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Brand</th><th>Sales Order</th><th>Article</th><th>Colour</th><th class="num">Waiting</th><th class="num">Days</th></tr>' + late.slice(0, 12).map(g => grpRow(g, x => '<span class="late-txt"><b>' + x.days + '</b></span>')).join('') + '</table></div>' : '<div class="small muted">None — nothing waiting over 3 days</div>') + '</div>' +
      '<div class="dt-card"><div class="dt-ch">Over-dispatch (' + over.length + ')</div>' + (over.length ? '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Brand</th><th>Sales Order</th><th>Article</th><th>Colour</th><th class="num">RFD Balance</th><th class="num">Dispatched</th></tr>' + over.map(g => grpRow(g, x => qtyFmt(x.disp))).join('') + '</table></div>' : '<div class="small muted">None</div>') + '</div>' +
    '</div>' +
    '<details class="dt-card"><summary class="dt-ch" style="cursor:pointer">Daily dispatch control — check before closing</summary><ol class="small" style="margin:8px 0 0 18px;line-height:1.7">' +
    ['Every handover from production is entered in RFD Receipts with brand, sales order, article, colour, size and RFD qty (a job card number fills the rest).',
      'Every load is entered as a bill with + Dispatch in Dispatch Entries, size by size, with its invoice and transport document.',
      'Dispatched qty never exceeds the RFD received for that size.', 'Physical RFD stock matches the open balances in Dispatch Entries.',
      'Every group pending more than 3 days and every over-dispatch is looked into.'].map(x => '<li>' + esc(x) + '</li>').join('') + '</ol></details></div>';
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
    // named as in the team's workbook: Dispatch Entries is the sheet that builds itself from RFD Receipts
    const tabs = [{ v: 'RFD', l: 'RFD Receipts' }, { v: 'SUMMARY', l: 'Dispatch Entries' }, { v: 'DISPATCH', l: 'Bill Register' }, { v: 'DASH', l: 'Dashboard' }];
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
      (input ? (t === 'RFD' ? '<span class="pm-hint">Every RFD row shows up in Dispatch Entries by itself · a job card fills brand, sales order, article, colour, order qty · saves automatically</span>' : '<span class="pm-hint">Every size of every bill · bills are made with + Dispatch in Dispatch Entries · saves automatically</span>') : t === 'SUMMARY' ? '<span class="pm-hint">Click Order Balance for sizes, Dispatched Qty for bills · + Dispatch records a bill size-wise</span>' : '') + '</div>';
    const m = setMain(h);
    dtFit();
    const host = $('#dtBody', m);
    if (t === 'RFD') rfdTab(host); else if (t === 'DISPATCH') dispTab(host); else if (t === 'SUMMARY') summaryTab(host);
    if (hadFocus && DT_GRID) DT_GRID.focus();
    dtFit();
    if (!DT_FIT_ON) { DT_FIT_ON = true; window.addEventListener('resize', dtFit); }
    m.addEventListener('click', e => { const gr = e.target.closest('[data-dtg]'); if (gr) { dtSizeDialog(gr.dataset.dtg); return; } const b = e.target.closest('[data-dtt]'); if (!b) return; dtFlush(); DT_UI.tab = b.dataset.dtt; VIEWS.rfd.render(); });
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
