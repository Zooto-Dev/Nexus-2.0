/* Nexus 2.0 — RFD & Dispatch tracker: the dispatch workbook, every sheet a real spreadsheet (sheet.js).
   Sheets (tabs along the bottom): RFD Receipts (finished goods handed over by production, one row per size),
   Dispatch Entries (built by itself from RFD Receipts, one row per article, where each bill is dispatched size-wise), Bill Register (one row per size per bill)
   (one row per brand + sales order + article + colour), Size Balance and Dashboard.
   A job card number fills brand, sales order, article, colour and size-wise order qty from the order; anything
   typed over them wins. Rows group on brand + sales order + article + colour, compared without case or extra
   spaces, so a spelling difference in case or spacing does not split a group. */
'use strict';

const DT_UI = { tab: 'RFD', q: '', from: '', to: '', logFrom: '', logTo: '' };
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
  const sSum = Object.values(sizes).reduce((a, q) => a + q, 0);
  return { brand: (j && j.brand) || (o && (o.brand || o.customer_name)) || '', so: (o && o.buyer_po) || '', article: (j && j.article) || l.article || '',
    colour: (j && j.colour) || l.colour || '', sizes, qty: num(j && j.qty) || sSum || num(l.qty) };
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
    if (!G.has(k)) G.set(k, { k, brand: dtEff(r, 'brand'), so: dtEff(r, 'so'), article: dtEff(r, 'article'), colour: dtEff(r, 'colour'), jcs: new Set(), order: 0, rfd: 0, disp: 0, first: '', lastDisp: '', await: 0, invoices: new Set(), sizes: new Map() });
    const g = G.get(k); if (dtHas(r.jc_no)) g.jcs.add(dtJc(r.jc_no)); return g; };
  const sz = (g, r) => { const s = dtSize(r.size) || '—'; const key = g.k + '#' + s;
    if (!S.has(key)) { const x = { g, size: s, order: null, rfd: 0, disp: 0, await: 0 }; S.set(key, x); g.sizes.set(s, x); } return S.get(key); };
  rfAll().forEach(r => {
    const g = grp(r); if (!g) return; const s = sz(g, r);
    s.rfd += dtRecvQty(r);
    if (!dtRecvd(r)) s.await += num(r.rfd_qty);
    const oq = dtOrderQty(r); if (oq !== '') s.order = Math.max(s.order || 0, num(oq));   // the same size received twice is one order qty, not two
    const rd = dtRecvd(r) ? String(r.received_at || '').slice(0, 10) || r.date : '';
    if (rd && (!g.first || rd < g.first)) g.first = rd;
  });
  deAll().forEach(r => {
    const g = grp(r); if (!g) return; const s = sz(g, r);
    s.disp += num(r.qty);
    if (r.date && r.date > g.lastDisp) g.lastDisp = r.date;
    if (dtHas(r.invoice_no)) g.invoices.add(dtTxt(r.invoice_no));
  });
  // Order Qty comes straight from the job card(s) of the row — every size, not only the sizes that have an RFD receipt
  G.forEach(g => {
    let tot = 0, have = false; const per = {};
    g.jcs.forEach(jc => { const i = dtOrderInfo(jc); if (!i) return; if (i.qty) { have = true; tot += i.qty; } Object.entries(i.sizes).forEach(([sz0, q]) => { per[sz0] = (per[sz0] || 0) + q; }); });
    if (have) { g.jcOrder = r3(tot); Object.entries(per).forEach(([sz0, q]) => { sz(g, { size: sz0 }).order = q; }); }
  });
  G.forEach(g => {
    g.sizes.forEach(s => { g.order += num(s.order); g.rfd += s.rfd; g.disp += s.disp; g.await += s.await; }); g.await = r3(g.await);
    g.order = g.jcOrder != null ? g.jcOrder : r3(g.order); g.rfd = r3(g.rfd); g.disp = r3(g.disp);
    g.orderBal = g.order > 0 ? r3(g.order - g.rfd) : '';
    g.dispBal = g.order > 0 ? r3(g.order - g.disp) : '';
    g.rfdBal = r3(g.rfd - g.disp);
    g.status = g.rfd <= 0 && g.disp <= 0 ? (g.await > 0 ? 'AWAITING RECEIPT' : 'NO RFD') : g.rfdBal < 0 ? 'OVER-DISPATCH' : g.rfdBal === 0 ? 'DISPATCHED' : g.disp > 0 ? 'PART DISPATCH' : 'PENDING';
    g.days = g.rfdBal > 0 && g.first ? Math.max(0, Math.round((new Date(todayYmd()) - new Date(g.first)) / 864e5)) : 0;
  });
  S.forEach(s => {
    s.rfd = r3(s.rfd); s.disp = r3(s.disp);
    s.orderBal = s.order ? r3(s.order - s.rfd) : '';
    s.dispBal = s.order ? r3(s.order - s.disp) : '';
    s.rfdBal = r3(s.rfd - s.disp);
    s.status = !s.order ? 'NO ORDER QTY' : s.orderBal > 0 ? 'PENDING' : s.orderBal === 0 ? 'COMPLETE' : 'EXCESS RFD';
  });
  return { G, S };
}
const DT_ST_CLS = { 'AWAITING RECEIPT': 'cf-orange', 'OVER-DISPATCH': 'cf-red', PENDING: 'cf-yellow', 'PART DISPATCH': 'cf-blue', DISPATCHED: 'cf-green', COMPLETE: 'cf-green', 'EXCESS RFD': 'cf-red', 'NO RFD': 'cf-grey', 'NO ORDER QTY': 'cf-grey' };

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

/* ---- 1. RFD: Production hands goods over (Production → Production Report → RFD Handover); the pairs count only once
   someone from Dispatch marks the row Received (RFD Receipts here), with the pairs actually counted ---- */
const dtRecvd = r => !!r.received;
const dtRecvQty = r => dtRecvd(r) ? num(dtHas(r.received_qty) ? r.received_qty : r.rfd_qty) : 0;
const dtProdCan = () => can('production', 'edit');
function rfdCols(mode) {
  const prod = mode === 'prod';
  const base = [{ key: 'date', label: 'Handover Date', type: 'date', w: 104 }].concat(dtNameCols(), [
    { key: 'dept', label: 'From Production Dept.', w: 130, choices: dtDepts },
    { key: 'order_qty', label: 'Order Qty (Pairs)', type: 'number', num: true, w: 104, fmt: r => { const q = dtOrderQty(Object.assign({}, r, { order_qty: '' })); return q === '' ? '' : q; } },
    { key: 'rfd_qty', label: 'RFD Qty (Pairs)', type: 'number', num: true, w: 100, cls: r => dtHas(r.rfd_qty) && dtHas(dtOrderQty(r)) && num(r.rfd_qty) > num(dtOrderQty(r)) ? 'cf-orange' : '' },
    { key: 'remarks', label: 'Remarks / Location', w: 180 }
  ]);
  const recvCols = [
    dtAuto('Dispatch Receipt', r => !dtHas(r.rfd_qty) && !dtRecvd(r) ? '' : dtRecvd(r) ? 'Received · ' + (r.received_by || '') + ' · ' + fmtD(String(r.received_at || '').slice(0, 10)) : 'Awaiting receipt', 220,
      { cls: r => dtRecvd(r) ? 'cf-green' : dtHas(r.rfd_qty) ? 'cf-yellow' : '' }),
    { key: 'received_qty', label: 'Received Qty (Pairs)', type: 'number', num: true, w: 116, ro: prod, roIf: r => !dtRecvd(r), roMsg: 'Mark the row received first.',
      fmt: r => dtRecvd(r) ? num(r.rfd_qty) : '', cls: r => dtRecvd(r) && dtHas(r.received_qty) && num(r.received_qty) !== num(r.rfd_qty) ? 'cf-orange' : '' }
  ];
  if (prod) return base.concat(recvCols);
  // the Dispatch view: what Production entered is read-only here; Dispatch marks it received
  return base.map(c => Object.assign({}, c, { ro: true, choices: null, list: null })).concat(recvCols, [
    { key: '_rcv', label: 'Receive', ro: true, btn: true, w: 104, fmt: r => !dtHas(r.rfd_qty) ? '' : dtRecvd(r) ? (isSuperAdmin() ? '↶ Undo' : '') : '✓ Receive',
      cls: r => dtRecvd(r) ? 'sh-btn-x' : '', onClick: r => dtToggleReceipt(r) }
  ]);
}
function dtToggleReceipt(r) {
  if (!dtCanEdit()) { flash('Only the Dispatch team marks goods received.', 'err'); return; }
  const doc = Store.get('rfd_receipts', r.id); if (!doc || !dtHas(doc.rfd_qty)) return;
  if (doc.received) {
    if (!isSuperAdmin()) return;
    const was = doc.received_qty;
    Store.put('rfd_receipts', Object.assign({}, doc, { received: false, received_qty: '', received_by: '', received_at: '' }));
    audit('rfd.unreceive', doc.jc_no || doc.article, (doc.brand || '') + ' · ' + (doc.article || '') + ' · size ' + (doc.size || '') + ' — receipt of ' + (was || doc.rfd_qty) + ' undone');
  } else {
    Store.put('rfd_receipts', Object.assign({}, doc, { received: true, received_qty: num(doc.rfd_qty), received_by: ME.name, received_at: nowIso() }));
    audit('rfd.receive', doc.jc_no || doc.article, (doc.brand || '') + ' · ' + (doc.so || '') + ' · ' + (doc.article || '') + ' · ' + (doc.colour || '') + ' · size ' + (doc.size || '') + ' — ' + doc.rfd_qty + ' pairs received');
  }
  DT_BOOK = null; VIEWS.rfd.render();
}
function dtReceiveAll() {
  if (!dtCanEdit()) { flash('Only the Dispatch team marks goods received.', 'err'); return; }
  const L = rfAll().filter(r => !r.received && dtHas(r.rfd_qty) && dtRange(r) && dtFind(r));
  if (!L.length) { flash('Nothing waiting to be received in this view.'); return; }
  if (!confirm('Mark ' + L.length + ' row(s), ' + qtyFmt(r3(L.reduce((s, r) => s + num(r.rfd_qty), 0))) + ' pairs, as received with the qty Production entered?')) return;
  const at = nowIso();
  L.forEach(doc => Store.put('rfd_receipts', Object.assign({}, doc, { received: true, received_qty: num(doc.rfd_qty), received_by: ME.name, received_at: at })));
  audit('rfd.receive_all', 'RFD', L.length + ' row(s) received, ' + r3(L.reduce((s, r) => s + num(r.rfd_qty), 0)) + ' pairs');
  DT_BOOK = null; VIEWS.rfd.render(); flash(L.length + ' row(s) marked received.');
}
function rfdTab(host, mode) {
  const prod = mode === 'prod';
  const rows = dtSort(rfAll().filter(r => dtRange(r) && dtFind(r))).map(r => Object.assign({}, r));
  const canEd = prod ? dtProdCan() : dtCanEdit();
  const col = 'rfd_receipts';
  const opts = {
    freeze: 1, keep: (DT_KEEP[prod ? 'PRODRFD' : 'RFD'] = DT_KEEP[prod ? 'PRODRFD' : 'RFD'] || {}), minRows: prod ? 60 : 1,
    onFind: () => { const q = $(prod ? '#prQ' : '#dtQ'); if (q) { q.focus(); q.select(); } },
    onEdit: row => { row.jc_no = dtJc(row.jc_no); },
    onDirty: canEd ? dtDirty : null, locked: canEd ? '' : (prod ? 'This sheet is view-only for you — typing is not saved.' : dtLock()),
    // once Dispatch has received a row it is a fact: Production can no longer change it (the Super Admin can)
    rowLocked: prod ? (r => dtRecvd(Store.get(col, r.id) || r) && !isSuperAdmin()) : null,
    rowLockMsg: 'Received by Dispatch — this row can no longer be changed here. Ask the Super Admin.',
    onDeleteRows: prod ? (list => { if (!dtProdCan()) return; list.forEach(r => { const d = Store.get(col, r.id); if (d && (!d.received || isSuperAdmin())) Store.del(col, r.id); }); RES_CACHE.clear(); audit('rfd.rows_delete', 'RFD', list.length + ' row(s) deleted'); dtTag(0, 0); }) : null,
    cols: rfdCols(mode), rows,
    blank: () => ({ id: uid(), date: '', brand: '', so: '', jc_no: '', article: '', colour: '', size: '', dept: '', order_qty: '', rfd_qty: '', remarks: '' })
  };
  DT_GRID = sheetGrid(host, opts);
  DT_SAVE = prod
    ? () => dtStore(col, DT_GRID,
      r => { if (![r.date, r.brand, r.so, r.jc_no, r.article, r.colour, r.size, r.dept, r.order_qty, r.rfd_qty, r.remarks].some(dtHas)) return false;
        return (r.date && dtGroupKey(r) && dtHas(r.size) && dtHas(r.rfd_qty)) ? true : 'bad'; },
      r => Object.assign({ date: r.date || '', dept: dtTxt(r.dept), order_qty: dtHas(r.order_qty) ? num(r.order_qty) : '', rfd_qty: dtHas(r.rfd_qty) ? num(r.rfd_qty) : '', remarks: dtTxt(r.remarks) }, dtNameSave(r)))
    // the Dispatch view writes only the counted qty of a received row
    : () => dtStore(col, DT_GRID, r => Store.get(col, r.id) ? true : false, r => ({ received_qty: dtHas(r.received_qty) ? num(r.received_qty) : num(r.rfd_qty) }));
}

/* ---- 2. Bill Register: one row per size per bill ---- */
function dispTab(host) {
  const rows = dtSort(deAll().filter(r => dtRange(r) && dtFind(r))).map(r => Object.assign({}, r));
  const sizeBal = r => { const k = dtGroupKey(r); if (!k || !dtHas(r.size)) return ''; const s = dtBookC().S.get(k + '#' + dtSize(r.size)); return s ? s.rfdBal : ''; };
  DT_GRID = sheetGrid(host, Object.assign(dtOpts('dispatch_entries', 1), {
    cols: [{ key: 'date', label: 'Dispatch Date', type: 'date', w: 104 }, { key: 'report_no', label: 'Report No.', w: 120, ro: true }].concat(dtNameCols(), [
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

/* ---- 3. Dispatch Entries (the workbook's combined sheet): one row per group. Production Balance opens the size-wise detail, Dispatched Qty the bills,
   and + Dispatch records a bill with its qty size by size ---- */
function summaryTab(host) {
  const { G } = dtBookC(); const q = norm(DT_UI.q);
  const rows = Array.from(G.values()).filter(g => !q || [g.brand, g.so, g.article, g.colour, Array.from(g.jcs).join(' '), Array.from(g.invoices).join(' ')].some(x => norm(x).includes(q)))
    .sort((a, b) => (b.days - a.days) || String(a.brand).localeCompare(String(b.brand)))
    .map(g => ({ id: g.k, brand: g.brand, so: g.so, jcs: Array.from(g.jcs).join(', '), article: g.article, colour: g.colour, order: g.order || '', await: g.await || '', rfd: g.rfd, orderBal: g.orderBal, disp: g.disp, dispBal: g.dispBal, rfdBal: g.rfdBal, status: g.status, days: g.days, last: g.lastDisp, bills: dtBills(g.k).length || '' }));
  const c = (key, label, w, x) => Object.assign({ key, label, w, ro: true }, x && x.num ? { show: qtyFmt } : {}, x || {});
  DT_GRID = sheetGrid(host, { keep: (DT_KEEP.SUMMARY = DT_KEEP.SUMMARY || {}), freeze: 1, minRows: 1, rows, blank: () => ({ id: uid() }),
    cols: [c('brand', 'Customer / Brand', 120), c('so', 'Sales Order No.', 130), c('jcs', 'Job Card(s)', 100), c('article', 'Article / Style', 190), c('colour', 'Colour', 100),
      c('order', 'Order Qty', 84, { num: true }), c('await', 'Awaiting Receipt', 104, { num: true, cls: r => num(r.await) > 0 ? 'cf-orange' : '' }), c('rfd', 'RFD Received', 96, { num: true }),
      c('orderBal', 'Production Balance', 100, { num: true, onClick: r => r.brand && dtSizeDialog(r.id), cls: r => num(r.orderBal) > 0 ? 'cf-yellow' : r.orderBal === 0 ? 'cf-green' : '' }),
      c('disp', 'Dispatched Qty', 104, { num: true, onClick: r => r.brand && dtBillsDialog(r.id) }),
      c('dispBal', 'Dispatch Balance', 110, { num: true, cls: r => num(r.dispBal) > 0 ? 'cf-yellow' : r.dispBal === 0 ? 'cf-green' : r.dispBal !== '' && r.dispBal != null ? 'cf-red' : '' }),
      c('rfdBal', 'RFD Balance', 90, { num: true, cls: r => r.rfdBal < 0 ? 'cf-red' : '' }),
      c('status', 'Status', 116, { cls: r => DT_ST_CLS[r.status] || '' }), c('days', 'Days Pending', 92, { num: true, cls: r => r.days > 3 ? 'cf-red' : '' }),
      c('last', 'Last Dispatch', 100, { type: 'date' }), c('bills', 'Bills', 56, { num: true, onClick: r => r.brand && dtBillsDialog(r.id) }),
      { key: '_go', label: 'Dispatch', ro: true, btn: true, w: 100, fmt: r => r.brand ? '+ Dispatch' : '', onClick: r => { if (r.brand) dtDispatchDialog(r.id); } }] });
}

// the bills of a group: dispatch rows that share an invoice (and date), sizes listed
function dtBills(k) {
  const M = new Map();
  deAll().filter(r => dtGroupKey(r) === k).forEach(r => {
    const key = r.report_no ? 'R|' + r.report_no : norm(r.invoice_no) + '|' + (r.date || '');
    if (!M.has(key)) M.set(key, { report: dtTxt(r.report_no), date: r.date || '', invoice: dtTxt(r.invoice_no), doc: [dtTxt(r.doc_type), dtTxt(r.doc_no)].filter(Boolean).join(' '), vehicle: dtTxt(r.vehicle), transporter: dtTxt(r.transporter), destination: dtTxt(r.destination), remarks: dtTxt(r.remarks), sizes: new Map(), total: 0 });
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
  if (num(g.order) > 0) t.order = num(g.order);   // the job card total, also when the order has no size break-up
  const cell = (v, cls) => '<td class="num' + (cls ? ' ' + cls : '') + '">' + (v === '' || v == null ? '' : qtyFmt(v)) + '</td>';
  return '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Size</th><th class="num">Order Qty</th><th class="num">RFD Received</th><th class="num">Production Balance</th><th class="num">Dispatched</th><th class="num">Dispatch Balance</th><th class="num">RFD Balance</th><th>Status</th></tr>' +
    L.map(s => '<tr><td><b>' + esc(s.size) + '</b></td>' + cell(s.order) + cell(s.rfd) + cell(s.orderBal, num(s.orderBal) > 0 ? 'cf-yellow' : s.orderBal === 0 ? 'cf-green' : s.orderBal !== '' ? 'cf-red' : '') +
      cell(s.disp) + cell(s.dispBal, num(s.dispBal) > 0 ? 'cf-yellow' : s.dispBal === 0 ? 'cf-green' : s.dispBal !== '' ? 'cf-red' : '') + cell(s.rfdBal, s.rfdBal < 0 ? 'cf-red' : s.rfdBal === 0 ? 'cf-green' : '') + '<td class="' + (DT_ST_CLS[s.status] || '') + '">' + esc(s.status) + '</td></tr>').join('') +
    '<tr class="tt"><td><b>TOTAL</b></td>' + cell(r3(t.order) || '') + cell(r3(t.rfd)) + cell(t.order ? r3(t.order - t.rfd) : '') + cell(r3(t.disp)) + cell(t.order ? r3(t.order - t.disp) : '') + cell(r3(t.rfd - t.disp)) + '<td></td></tr></table></div>';
}
function dtBillsTable(k) {
  const B = dtBills(k);
  if (!B.length) return '<div class="small muted" style="padding:6px 0">No bills yet</div>';
  return '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Date</th><th>Report</th><th>Invoice</th><th>Transport doc</th><th>Vehicle</th><th>Transporter</th><th>Destination</th><th>Size-wise qty</th><th class="num">Total</th></tr>' +
    B.map(b => '<tr><td>' + fmtD(b.date) + '</td><td>' + esc(b.report || '') + '</td><td><b>' + (b.invoice ? esc(b.invoice) : '<span class="cf-chip cf-yellow">pending</span>') + '</b></td><td>' + esc(b.doc) + '</td><td>' + esc(b.vehicle) + '</td><td>' + esc(b.transporter) + '</td><td>' + esc(b.destination) + '</td><td>' +
      Array.from(b.sizes.entries()).sort((x, y) => dtSizeOrder(x[0], y[0])).map(([s, q]) => '<span class="dt-chip">' + esc(s) + ': <b>' + qtyFmt(q) + '</b></span>').join(' ') + '</td><td class="num"><b>' + qtyFmt(b.total) + '</b></td></tr>').join('') +
    '<tr class="tt"><td colspan="8"><b>' + B.length + ' dispatch(es)</b></td><td class="num"><b>' + qtyFmt(r3(B.reduce((s, b) => s + b.total, 0))) + '</b></td></tr></table></div>';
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
/* ---- Dispatch report flow: + Dispatch makes a numbered Dispatch Report (PDF) for the pairs leaving, mails it to
   the accounts person chosen, with the brand's merchant and the sender in CC (not the CEO), and gives that person the
   task "Make invoice for <report>". When that task is done, the dispatch person chosen gets "Please fill the
   pending details"; opening it brings up the invoice and transport form, and saving it closes the task. ---- */
const drAll = () => Store.all('dispatch_reports').filter(r => !r.cancelled);
const dtUser = id => Store.get('users', id) || null;
const dtUserByName = n => Store.all('users').find(u => u.active !== false && norm(u.name) === norm(n)) || null;
const dtActiveUsers = () => Store.all('users').filter(u => u.active !== false && dtHas(u.name)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const dtRealMail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim()) && !/@nexus\.local$/i.test(String(e || ''));
const dtCeo = () => dtActiveUsers().find(u => /^kartik\b/i.test(u.name || '')) || dtActiveUsers().find(u => /\bCEO\b/i.test(u.designation || '')) || null;
const dtPref = (k, v) => { try { if (v === undefined) return localStorage.getItem('nx_dsp_' + k) || ''; localStorage.setItem('nx_dsp_' + k, v); } catch (e) { } return ''; };
function dtUserOpts(sel, prefer) {
  const L = dtActiveUsers(); const first = L.filter(prefer), rest = L.filter(u => !prefer(u));
  const o = u => '<option value="' + esc(u.id) + '"' + (u.id === sel ? ' selected' : '') + '>' + esc(u.name) + (u.department ? ' — ' + esc(pmCap ? pmCap(String(u.department)) : u.department) : '') + (dtRealMail(u.email) ? '' : ' (no email)') + '</option>';
  return '<option value=""></option>' + (first.length ? '<optgroup label="Suggested">' + first.map(o).join('') + '</optgroup>' : '') + '<optgroup label="Everyone">' + rest.map(o).join('') + '</optgroup>';
}

function dtDispatchDialog(k) {
  if (!dtCanEdit()) { flash('You do not have edit access to Dispatch.', 'err'); return; }
  const g = dtBook().G.get(k); if (!g) return;
  const L = Array.from(g.sizes.values()).sort((a, b) => dtSizeOrder(a.size, b.size));
  const merch = typeof brandPeople === 'function' ? dtUserByName(brandPeople(g.brand).merchant) : null;
  const ceo = null;   // the CEO is not copied on dispatch reports
  const ccNames = [merch && merch.name, ME && ME.name].filter(Boolean);
  const f = (label, html) => '<label class="dt-f"><span>' + label + '</span>' + html + '</label>';
  const body = '<div class="dt-form">' +
    f('Dispatch Date *', '<input type="date" data-k="date" value="' + todayYmd() + '">') +
    f('Invoice to be made by *', '<select data-k="invoice_by">' + dtUserOpts(dtPref('invoice_by'), u => /ACCOUNT/i.test(u.department || '')) + '</select>') +
    f('Pending details to be filled by *', '<select data-k="details_by">' + dtUserOpts(dtPref('details_by'), u => /DISPATCH/i.test(u.department || '')) + '</select>') +
    f('Remarks', '<input data-k="remarks" placeholder="optional">') + '</div>' +
    '<div class="small muted" style="margin:6px 0 0">The report is mailed to the invoice maker with <b>CC: ' + esc(ccNames.join(', ') || '—') + '</b>' + (merch ? '' : ' (no merchant found for ' + esc(g.brand) + ' in CDB)') + '.</div>' +
    '<div class="dlg-h" style="font-size:14px;margin-top:12px;display:flex;align-items:center">Pairs in this dispatch, size-wise<span class="grow"></span><button class="btn sm" data-fill>Fill RFD balance</button></div>' +
    '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Size</th><th class="num">Order Qty</th><th class="num">RFD Received</th><th class="num">Already Dispatched</th><th class="num">RFD Balance</th><th class="num" style="width:130px">This Dispatch</th></tr>' +
    L.map((s, i) => '<tr><td><b>' + esc(s.size) + '</b></td><td class="num">' + (s.order ? qtyFmt(s.order) : '') + '</td><td class="num">' + qtyFmt(s.rfd) + '</td><td class="num">' + qtyFmt(s.disp) + '</td><td class="num' + (s.rfdBal < 0 ? ' cf-red' : '') + '">' + qtyFmt(s.rfdBal) +
      '</td><td class="num"><input type="number" min="0" step="1" inputmode="numeric" data-i="' + i + '" style="width:110px;text-align:right"></td></tr>').join('') +
    '<tr class="tt"><td colspan="5"><b>Total this dispatch</b></td><td class="num"><b class="dt-tot">0</b></td></tr></table></div>' +
    '<div class="dlg-h" style="font-size:14px;margin-top:14px">Dispatches so far</div>' + dtBillsTable(k);
  const d = dtDlg('dtDispDlg', 'New dispatch report — ' + dtGroupTitle(g), body, '<button class="btn primary" data-save>Create report &amp; send</button>');
  const ins = Array.from(d.querySelectorAll('input[data-i]'));
  const tot = () => { let t = 0; ins.forEach((x, i) => { const v = num(x.value); t += v; x.closest('td').classList.toggle('cf-orange', v > Math.max(0, L[i].rfdBal)); }); d.querySelector('.dt-tot').textContent = qtyFmt(r3(t)); };
  ins.forEach(x => x.addEventListener('input', tot));
  d.querySelector('[data-fill]').addEventListener('click', () => { ins.forEach((x, i) => { x.value = L[i].rfdBal > 0 ? L[i].rfdBal : ''; }); tot(); });
  if (ins[0]) ins[0].focus();
  d.querySelector('[data-save]').addEventListener('click', async ev => {
    const v = {}; d.querySelectorAll('[data-k]').forEach(x => { v[x.dataset.k] = x.value.trim(); });
    const msg = d.querySelector('.dt-msg');
    if (!v.date) { msg.textContent = 'Enter the dispatch date.'; return; }
    const qty = ins.map((x, i) => ({ s: L[i], q: num(x.value) })).filter(x => x.q > 0);
    if (!qty.length) { msg.textContent = 'Enter the pairs of at least one size.'; return; }
    const inv = dtUser(v.invoice_by), det = dtUser(v.details_by);
    if (!inv) { msg.textContent = 'Choose who makes the invoice.'; return; }
    if (!det) { msg.textContent = 'Choose who fills the pending details.'; return; }
    const over = qty.filter(x => x.q > Math.max(0, x.s.rfdBal));
    if (over.length && !confirm('More than the RFD balance for size ' + over.map(x => x.s.size).join(', ') + '. Create the report anyway?')) return;
    ev.target.disabled = true; ev.target.textContent = 'Creating…';
    dtPref('invoice_by', inv.id); dtPref('details_by', det.id);
    const rep = dtMakeReport(g, qty, v, inv, det, merch, ceo);
    d.remove(); DT_BOOK = null; VIEWS.rfd.render();
    dtPrintReport(rep, true);   // the report opens straight away in the popup
    flash('Dispatch Report ' + esc(rep.no) + ' created — ' + qtyFmt(rep.total) + ' pairs. Mailing it to ' + esc(inv.name) + '…');
    await dtMailReport(rep);
  });
}
function dtMakeReport(g, qty, v, inv, det, merch, ceo) {
  const no = fyNo('dispatch_reports', 'DR', 3);
  const id = uid(); const jc = g.jcs.size === 1 ? Array.from(g.jcs)[0] : '';
  const sizes = qty.map(x => ({ size: x.s.size === '—' ? '' : x.s.size, qty: x.q, order: x.s.order || '', rfd: x.s.rfd, before: x.s.disp, after: r3(x.s.rfdBal - x.q) }));
  const total = r3(qty.reduce((s, x) => s + x.q, 0));
  const rep = Store.put('dispatch_reports', { id, no, date: v.date, brand: g.brand, so: g.so, article: g.article, colour: g.colour, jcs: Array.from(g.jcs), sizes, total, remarks: v.remarks || '',
    invoice_by: inv.name, invoice_by_id: inv.id, details_by: det.name, details_by_id: det.id, merchant: merch ? merch.name : '', status: 'Invoice pending', by: ME.name });
  // the pairs count as dispatched from now; the invoice and transport details are filled on these rows later
  qty.forEach(x => Store.put('dispatch_entries', { id: uid(), date: v.date, brand: g.brand, so: g.so, jc_no: jc, article: g.article, colour: g.colour, size: x.s.size === '—' ? '' : x.s.size, qty: x.q,
    report_id: id, report_no: no, invoice_no: '', doc_type: '', doc_no: '', transporter: '', vehicle: '', destination: '', remarks: v.remarks || '' }));
  // the sales invoice is made right now; the task asks the invoice person to check it, send it to Tally and make the e-invoice
  const si = typeof siFromReport === 'function' ? siFromReport(rep) : null;
  autoTask((si && si.no ? 'Check invoice ' + si.no + ', send it to Tally and make the e-invoice — Dispatch Report ' : si ? 'Invoice is a DRAFT (' + si.why.join('; ') + ') — fix and finish it for Dispatch Report ' : 'Make invoice for Dispatch Report ') + no + ' — ' + g.brand + ' · ' + g.article + ' · ' + g.colour + ' (' + qtyFmt(total) + ' pairs)', inv.name, 0, { kind: 'dsp_invoice', report_id: id, report_no: no, src: 'dispatch' }, 'dispatch');
  audit('dispatch.report', no, g.brand + ' · ' + g.so + ' · ' + g.article + ' · ' + g.colour + ' — ' + sizes.map(s => s.size + ':' + s.qty).join(', ') + ' = ' + total + ' pairs · invoice by ' + inv.name + ' · details by ' + det.name);
  return rep;
}
// the report itself: one A4 page, letterhead, the order, the pairs of each size, signatures
function dtReportHtml(r) {
  const s = settings(); const tot = k => r3(r.sizes.reduce((a, x) => a + num(x[k]), 0));
  const td = 'border:1px solid #c9d1d9;padding:7px 10px', th = td + ';background:#0d3b4f;color:#fff;font-size:11px;text-transform:uppercase;letter-spacing:.05em';
  const kv = (k, v) => '<tr><td style="padding:5px 0;color:#5b6670;width:38%;font-size:11.5px;text-transform:uppercase;letter-spacing:.04em">' + esc(k) + '</td><td style="padding:5px 0;font-weight:600">' + esc(v || '—') + '</td></tr>';
  return '<div style="width:760px;padding:34px 38px;font:13px/1.45 Segoe UI,Helvetica,Arial,sans-serif;color:#16202b;background:#fff">' +
    '<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0d3b4f;padding-bottom:12px">' +
      '<div><div style="font-size:21px;font-weight:800;letter-spacing:.01em">' + esc(s.company || 'Zooto Fashion Pvt Ltd') + '</div><div style="color:#5b6670;font-size:11.5px;max-width:420px">' + esc(s.address || '') + (s.gstin ? '<br>GSTIN ' + esc(s.gstin) : '') + '</div></div>' +
      '<div style="text-align:right"><div style="font-size:17px;font-weight:800;letter-spacing:.08em;color:#0d3b4f">DISPATCH REPORT</div><div style="font-size:15px;font-weight:700;margin-top:2px">' + esc(r.no) + '</div><div style="color:#5b6670;font-size:12px">' + esc(fmtD(r.date)) + '</div></div></div>' +
    '<div style="display:flex;gap:30px;margin:16px 0 6px"><table style="flex:1;border-collapse:collapse">' + kv('Customer / Brand', r.brand) + kv('Sales Order No.', r.so) + kv('Job Card(s)', (r.jcs || []).join(', ')) + '</table>' +
      '<table style="flex:1;border-collapse:collapse">' + kv('Article / Style', r.article) + kv('Colour', r.colour) + kv('Merchant', r.merchant) + '</table></div>' +
    '<table style="width:100%;border-collapse:collapse;margin-top:12px"><tr><th style="' + th + ';text-align:left">Size</th><th style="' + th + ';text-align:right">Order Qty</th><th style="' + th + ';text-align:right">RFD Received</th><th style="' + th + ';text-align:right">Dispatched Before</th><th style="' + th + ';text-align:right;background:#0d7377">This Dispatch</th><th style="' + th + ';text-align:right">RFD Balance After</th></tr>' +
      r.sizes.map((x, i) => '<tr style="background:' + (i % 2 ? '#f6f8fa' : '#fff') + '"><td style="' + td + ';font-weight:700">' + esc(x.size || '—') + '</td><td style="' + td + ';text-align:right">' + (x.order === '' ? '' : qtyFmt(x.order)) + '</td><td style="' + td + ';text-align:right">' + qtyFmt(x.rfd) + '</td><td style="' + td + ';text-align:right">' + qtyFmt(x.before) + '</td><td style="' + td + ';text-align:right;font-weight:800;background:#e6f4f4">' + qtyFmt(x.qty) + '</td><td style="' + td + ';text-align:right">' + qtyFmt(x.after) + '</td></tr>').join('') +
      '<tr style="background:#eef2f5;font-weight:800"><td style="' + td + '">TOTAL</td><td style="' + td + ';text-align:right">' + (tot('order') ? qtyFmt(tot('order')) : '') + '</td><td style="' + td + ';text-align:right">' + qtyFmt(tot('rfd')) + '</td><td style="' + td + ';text-align:right">' + qtyFmt(tot('before')) + '</td><td style="' + td + ';text-align:right;background:#d3ecec;font-size:15px">' + qtyFmt(r.total) + '</td><td style="' + td + ';text-align:right">' + qtyFmt(tot('after')) + '</td></tr></table>' +
    '<div style="margin-top:14px;padding:10px 12px;border-left:4px solid #0d7377;background:#f3f8f8;font-size:12.5px">Total pairs in this dispatch: <b>' + qtyFmt(r.total) + '</b> in ' + r.sizes.length + ' size(s). ' +
      'Please prepare the tax invoice for the quantities above. The invoice number and transport details will be added to this dispatch once the invoice is made.' + (r.remarks ? '<br><b>Remarks:</b> ' + esc(r.remarks) : '') + '</div>' +
    '<table style="width:100%;border-collapse:collapse;margin-top:12px;font-size:12px"><tr>' +
      [['Invoice to be made by', r.invoice_by], ['Details to be filled by', r.details_by], ['Prepared by', r.by]].map(x => '<td style="padding:4px 0;color:#5b6670">' + esc(x[0]) + '<br><b style="color:#16202b">' + esc(x[1] || '—') + '</b></td>').join('') + '</tr></table>' +
    '<div style="display:flex;justify-content:space-between;margin-top:56px;font-size:11.5px;color:#333">' + ['Prepared By', 'Checked By (Dispatch Head)', 'Authorised Signatory'].map(x => '<div style="border-top:1px solid #333;padding:4px 18px 0;min-width:180px;text-align:center">' + x + '</div>').join('') + '</div>' +
    '<div style="margin-top:22px;color:#8a949e;font-size:10.5px;text-align:center">Generated by Nexus 2.0 on ' + esc(fmtDT(nowIso())) + ' · ' + esc(r.no) + '</div></div>';
}
async function dtReportPdf(r) {
  await waLib();
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-10000px;top:0;background:#fff';
  box.innerHTML = dtReportHtml(r); document.body.appendChild(box);
  try {
    const uri = await window.html2pdf().set({ margin: 8, image: { type: 'jpeg', quality: 0.96 }, html2canvas: { scale: 2, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(box.firstElementChild).outputPdf('datauristring');
    return uri.slice(uri.indexOf('base64,') + 7);
  } finally { box.remove(); }
}
function dtPrintReport(r, noPrint) {
  const w = nxDocWin(); if (!w) { flash('Allow pop-ups to print the report.', 'err'); return; }
  w.document.write('<html><head><title>' + esc(r.no) + '</title><style>@media print{body{margin:0}}</style></head><body style="margin:0;background:#fff">' + dtReportHtml(r) + (noPrint ? '' : '<script>setTimeout(function(){window.print()},300)</' + 'script>') + '</body></html>');
  w.document.close();
}
async function dtMailReport(r, resend) {
  const inv = dtUser(r.invoice_by_id) || dtUserByName(r.invoice_by); const to = inv && dtRealMail(inv.email) ? String(inv.email).trim() : '';
  const ccU = [dtUserByName(r.merchant), ME && (dtUser(ME.id) || ME)].filter(Boolean);   // not the CEO
  const cc = Array.from(new Set(ccU.map(u => String(u.email || '').trim().toLowerCase()).filter(e => dtRealMail(e) && e !== to.toLowerCase()))).join(',');
  const sizes = r.sizes.map(s => (s.size || '—') + ': ' + qtyFmt(s.qty)).join(', ');
  const body = 'Dear ' + (r.invoice_by || 'Sir / Madam') + ',\n\n' +
    'Please find attached Dispatch Report ' + r.no + ' dated ' + fmtD(r.date) + '.\n\n' +
    'Customer / Brand : ' + r.brand + '\nSales Order No.  : ' + (r.so || '-') + '\nArticle / Style  : ' + r.article + '\nColour           : ' + r.colour + '\nJob Card(s)      : ' + ((r.jcs || []).join(', ') || '-') + '\n' +
    'Pairs            : ' + qtyFmt(r.total) + '  (' + sizes + ')\n\n' +
    'Kindly prepare the tax invoice for the above quantity. The task "Make invoice for Dispatch Report ' + r.no + '" has been assigned to you in Nexus; please mark it done once the invoice is made.\n\n' +
    (r.remarks ? 'Remarks: ' + r.remarks + '\n\n' : '') +
    'Regards,\n' + r.by + '\nDispatch — ' + (settings().company || 'Zooto Fashion Pvt Ltd');
  const mq = Store.put('mail_queue', { id: uid(), to, cc, subject: 'Dispatch Report ' + r.no + ' — ' + r.brand + ' · ' + r.article + ' · ' + r.colour + ' (' + qtyFmt(r.total) + ' pairs) — please make the invoice',
    body, ref: r.no, name: 'Nexus 2.0 — Dispatch', no_reply: true, attach_pdf: true, status: to ? 'queued' : 'no_recipient', error: to ? '' : (r.invoice_by || 'The invoice maker') + ' has no email in Users', at: nowIso(), by: ME.name });
  const rec = Store.get('dispatch_reports', r.id); if (rec) { rec.mail_id = mq.id; rec.mailed_at = nowIso(); Store.put('dispatch_reports', rec); }
  if (!to) { flash('Report ' + esc(r.no) + ' made and the task assigned, but not mailed — ' + esc(r.invoice_by) + ' has no email in Users.', 'err'); return; }
  try {
    const pdf = await dtReportPdf(r);
    await mailSend(mq.id, resend, { pdf, pdf_name: 'Dispatch_Report_' + String(r.no).replace(/[^A-Za-z0-9_-]/g, '_') + '.pdf' });
    const m2 = Store.get('mail_queue', mq.id) || {};
    if (m2.status === 'sent') flash('Dispatch Report ' + esc(r.no) + ' mailed to ' + esc(r.invoice_by) + (cc ? ' (CC ' + esc(cc) + ')' : '') + '.');
  } catch (e) { flash('Report made, but the mail did not go: ' + esc(e.message) + ' — use Resend mail in Dispatch Reports.', 'err'); }
}
// the invoice task is done: the dispatch person is asked for the pending details
function dspInvoiceDone(t) {
  const r = Store.get('dispatch_reports', t.report_id); if (!r || r.status !== 'Invoice pending') return;
  r.status = 'Details pending'; r.invoice_done_at = nowIso(); r.invoice_done_by = ME.name; Store.put('dispatch_reports', r);
  autoTask('Please fill the pending details — Dispatch Report ' + r.no + ' — ' + r.brand + ' · ' + r.article + ' (' + qtyFmt(r.total) + ' pairs)', r.details_by, 0, { kind: 'dsp_details', report_id: r.id, report_no: r.no, src: 'dispatch' }, 'dispatch');
  audit('dispatch.invoice_done', r.no, 'Invoice made by ' + ME.name + ' · details task to ' + r.details_by);
}
// opening the details task brings up the form; saving it closes the task
function dspDetailsFromTask(t, ymd) {
  const r = Store.get('dispatch_reports', t.report_id); if (!r) { flash('The dispatch report of this task was not found.', 'err'); return; }
  DT_UI.tab = 'REPORTS'; go('rfd'); setTimeout(() => dtDetailsDialog(r.id, t, ymd), 120);
}
function dtDetailsDialog(rid, task, ymd) {
  const r = Store.get('dispatch_reports', rid); if (!r) return;
  const canDo = isSuperAdmin() || (task ? clCanMark(task) : (dtCanEdit() || (ME && norm(ME.name) === norm(r.details_by))));
  if (!canDo) { flash('Only ' + esc(r.details_by) + ' or the Super Admin can fill these details.', 'err'); return; }
  const dd = r.details || {};
  const f = (label, html) => '<label class="dt-f"><span>' + label + '</span>' + html + '</label>';
  const trs = Array.from(new Set(deAll().map(x => dtTxt(x.transporter)).filter(Boolean)));
  const body = '<div class="small muted" style="margin-bottom:8px">' + esc(r.brand) + ' · ' + esc(r.so || '—') + ' · ' + esc(r.article) + ' · ' + esc(r.colour) + ' — <b>' + qtyFmt(r.total) + ' pairs</b> (' + r.sizes.map(s => esc(s.size || '—') + ': ' + qtyFmt(s.qty)).join(', ') + ')</div>' +
    '<div class="dt-form">' +
    f('Invoice Number *', '<input data-k="invoice_no" value="' + esc(dd.invoice_no || '') + '" placeholder="e.g. ZF/0701/2026-27">') +
    f('Transport Doc Type', '<select data-k="doc_type"><option value=""></option>' + DT_DOCS.map(x => '<option' + (x === dd.doc_type ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>') +
    f('Transport Document No.', '<input data-k="doc_no" value="' + esc(dd.doc_no || '') + '">') +
    f('Transporter Name', '<input data-k="transporter" list="dlDtTr3" value="' + esc(dd.transporter || '') + '"><datalist id="dlDtTr3">' + trs.map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>') +
    f('Vehicle Number', '<input data-k="vehicle" value="' + esc(dd.vehicle || '') + '" style="text-transform:uppercase">') +
    f('Destination', '<input data-k="destination" value="' + esc(dd.destination || '') + '">') +
    f('Remarks / LR / POD', '<input data-k="remarks" value="' + esc(dd.remarks || '') + '">') + '</div>';
  const d = dtDlg('dtDetDlg', 'Pending details — Dispatch Report ' + esc(r.no), body, '<button class="btn" data-pdf>View report</button><button class="btn primary" data-save>Save details</button>');
  d.querySelector('[data-k="invoice_no"]').focus();
  d.querySelector('[data-pdf]').addEventListener('click', () => dtPrintReport(r));
  d.querySelector('[data-save]').addEventListener('click', () => {
    const v = {}; d.querySelectorAll('[data-k]').forEach(x => { v[x.dataset.k] = x.value.trim(); }); v.vehicle = v.vehicle.toUpperCase();
    if (!v.invoice_no) { d.querySelector('.dt-msg').textContent = 'Enter the invoice number.'; return; }
    deAll().filter(x => x.report_id === r.id).forEach(x => Store.put('dispatch_entries', Object.assign({}, x, { invoice_no: v.invoice_no, doc_type: v.doc_type, doc_no: v.doc_no, transporter: v.transporter, vehicle: v.vehicle, destination: v.destination, remarks: v.remarks || x.remarks || '' })));
    const rec = Store.get('dispatch_reports', r.id); rec.details = v; rec.invoice_no = v.invoice_no; rec.status = 'Complete'; rec.details_at = nowIso(); rec.details_filled_by = ME.name; Store.put('dispatch_reports', rec);
    // the details task closes itself
    const tk = task || Store.all('checklist').find(x => x.kind === 'dsp_details' && x.report_id === r.id);
    if (tk && typeof clDoneKey === 'function') { const day = ymd || todayYmd(); tk.done = tk.done || {}; if (!tk.done[clDoneKey(tk, day)]) { tk.done[clDoneKey(tk, day)] = { at: nowIso(), by: ME.name, remark: 'Invoice ' + v.invoice_no }; tk.done_at = nowIso(); if (typeof clPin === 'function') clPin(tk); Store.put('checklist', tk); } }
    audit('dispatch.details', r.no, 'Invoice ' + v.invoice_no + (v.vehicle ? ' · ' + v.vehicle : '') + (v.transporter ? ' · ' + v.transporter : '') + (v.destination ? ' · ' + v.destination : ''));
    d.remove(); DT_BOOK = null; renderNav(); VIEWS.rfd.render(); flash('Details saved for ' + esc(r.no) + ' — invoice ' + esc(v.invoice_no) + '. The task is closed.');
  });
}

/* ---- Dispatch Reports: every report, its stage and its actions ---- */
const DR_ST_CLS = { 'Invoice pending': 'cf-yellow', 'Details pending': 'cf-blue', Complete: 'cf-green' };
function reportsHtml() {
  const q = norm(DT_UI.q);
  const L = drAll().filter(r => !q || [r.no, r.brand, r.so, r.article, r.colour, r.invoice_no, r.invoice_by, r.details_by].some(x => norm(x || '').includes(q))).sort((a, b) => String(b.no).localeCompare(String(a.no)));
  const mail = r => { const m = r.mail_id && Store.get('mail_queue', r.mail_id); return !m ? '<span class="muted">' + (r.mail_id ? 'mailed' : 'not mailed') + '</span>' : m.status === 'sent' ? '<span class="cf-chip cf-green">Sent</span>' : '<span class="cf-chip ' + (m.status === 'queued' ? 'cf-yellow' : 'cf-red') + '" title="' + esc(m.error || '') + '">' + esc(m.status) + '</span>'; };
  return '<div class="dt-dash"><div class="dt-card"><div class="dt-ch">Dispatch reports (' + L.length + ')</div>' + (L.length ?
    '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Report No.</th><th>Date</th><th>Brand</th><th>Sales Order</th><th>Article</th><th>Colour</th><th class="num">Pairs</th><th>Invoice by</th><th>Details by</th><th>Mail</th><th>Status</th><th>Invoice No.</th><th></th></tr>' +
    L.map(r => '<tr><td><b>' + esc(r.no) + '</b></td><td>' + fmtD(r.date) + '</td><td>' + esc(r.brand) + '</td><td>' + esc(r.so) + '</td><td>' + esc(r.article) + '</td><td>' + esc(r.colour) + '</td><td class="num"><b>' + qtyFmt(r.total) + '</b></td><td>' + esc(r.invoice_by) + '</td><td>' + esc(r.details_by) + '</td><td>' + mail(r) + '</td>' +
      '<td><span class="cf-chip ' + (DR_ST_CLS[r.status] || '') + '">' + esc(r.status) + '</span></td><td>' + esc(r.invoice_no || '') + '</td><td class="right" style="white-space:nowrap">' +
      '<button class="btn sm" data-drv="' + esc(r.id) + '">View</button> ' + (dtCanEdit() ? '<button class="btn sm" data-drm="' + esc(r.id) + '">Resend mail</button> ' : '') +
      (r.status !== 'Complete' && (isSuperAdmin() || dtCanEdit() || norm(ME.name) === norm(r.details_by)) ? '<button class="btn sm primary" data-drd="' + esc(r.id) + '">' + (r.status === 'Details pending' ? 'Fill details' : 'Fill details now') + '</button>' : '') + '</td></tr>').join('') + '</table></div>'
    : '<div class="small muted">No dispatch reports yet. Use + Dispatch on a row of Dispatch Entries.</div>') + '</div></div>';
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
// every dispatch in a date range, day by day and in the order it was entered: what left, when, on which report and invoice
function dtLogHtml() {
  const to = DT_UI.logTo || todayYmd(); const from = DT_UI.logFrom || ymdOf(new Date(new Date(to + 'T00:00:00').getTime() - 29 * 864e5));
  const L = deAll().filter(r => (r.date || '') >= from && (r.date || '') <= to)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const days = []; L.forEach(r => { let d = days[days.length - 1]; if (!d || d.date !== r.date) days.push(d = { date: r.date, rows: [] }); d.rows.push(r); });
  const tot = r3(L.reduce((a, r) => a + num(r.qty), 0));
  const tm = r => r.created_at ? new Date(r.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';
  const trn = r => [r.doc_type && r.doc_no ? r.doc_type + ' ' + r.doc_no : '', r.transporter, r.vehicle, r.destination].filter(Boolean).join(' · ');
  return '<div class="dt-card"><div class="dt-ch" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">Dispatch log — date and time wise<span class="grow"></span>' +
    '<label class="small">From <input type="date" id="dtLogFrom" value="' + esc(from) + '"></label><label class="small">To <input type="date" id="dtLogTo" value="' + esc(to) + '"></label></div>' +
    '<div class="dt-ts" style="margin-bottom:6px">' + L.length + ' line(s) · <b>' + qtyFmt(tot) + '</b> pairs from ' + esc(fmtD(from)) + ' to ' + esc(fmtD(to)) + '</div>' +
    (L.length ? '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Date</th><th>Entered at</th><th>Report No</th><th>Brand</th><th>Sales Order</th><th>Article</th><th>Colour</th><th>Size</th><th class="num">Pairs</th><th>Invoice No</th><th>Transport</th></tr>' +
      days.map(d => d.rows.map((r, i) => '<tr' + (i === 0 ? ' class="bomfirst"' : '') + '><td class="nowrap">' + (i === 0 ? '<b>' + esc(fmtD(d.date)) + '</b>' : '') + '</td><td class="nowrap">' + esc(tm(r)) + '</td><td>' + esc(r.report_no || '') + '</td><td>' + esc(r.brand || '') + '</td><td>' + esc(r.so || '') + '</td><td>' + esc(r.article || '') + '</td><td>' + esc(r.colour || '') + '</td><td>' + esc(r.size || '—') + '</td><td class="num">' + qtyFmt(r.qty) + '</td><td>' + esc(r.invoice_no || '') + '</td><td>' + esc(trn(r)) + '</td></tr>').join('') +
        '<tr class="tt"><td colspan="8"><b>Total ' + esc(fmtD(d.date)) + '</b></td><td class="num"><b>' + qtyFmt(r3(d.rows.reduce((a, r) => a + num(r.qty), 0))) + '</b></td><td colspan="2"></td></tr>').join('') +
      '<tr class="tt"><td colspan="8"><b>Grand total</b></td><td class="num"><b>' + qtyFmt(tot) + '</b></td><td colspan="2"></td></tr></table></div>'
      : '<div class="empty small">No dispatch between these dates.</div>') + '</div>';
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
      tile('Awaiting Receipt', qtyFmt(sum(g => g.await)), 'sent by Production, not yet received', sum(g => g.await) > 0 ? 'dt-warn-t' : 'dt-ok') +
      tile('Pending over 3 days', late.length, qtyFmt(r3(late.reduce((s, g) => s + g.rfdBal, 0))) + ' pairs', late.length ? 'dt-bad' : 'dt-ok') +
      tile('Over-dispatch', over.length, over.length ? 'look into these' : 'none', over.length ? 'dt-bad' : 'dt-ok') +
    '</div>' +
    '<div class="dt-row">' +
      '<div class="dt-card"><div class="dt-ch">Progress</div>' + bar('RFD received of order qty', rfd, order, qtyFmt(rfd) + ' of ' + qtyFmt(order) + ' pairs') + bar('Dispatched of RFD received', disp, rfd, qtyFmt(disp) + ' of ' + qtyFmt(rfd) + ' pairs') +
        '<div class="dt-ch" style="margin-top:14px">RFD stock waiting, by age</div><div class="dt-ages">' + ages.map(a => '<div class="dt-age ' + a.c + '"><div class="dt-tl">' + a.l + '</div><div class="dt-tv">' + qtyFmt(a.q) + '</div><div class="dt-ts">' + a.n + ' group(s)</div></div>').join('') + '</div></div>' +
      '<div class="dt-card"><div class="dt-ch">Pairs dispatched per day — last 14 days</div>' + dtBarChart(days) + '<div class="dt-ts">Hover a bar for the day and pairs. Total ' + qtyFmt(r3(days.reduce((s, d) => s + d.q, 0))) + ' pairs.</div></div>' +
    '</div>' + dtLogHtml() +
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
    const tabs = [{ v: 'RFD', l: 'RFD Receipts' }, { v: 'SUMMARY', l: 'Dispatch Entries' }, { v: 'REPORTS', l: 'Dispatch Reports' }, { v: 'DISPATCH', l: 'Bill Register' }, { v: 'DASH', l: 'Dashboard' }];
    if (param && tabs.some(t => norm(t.v) === norm(param))) DT_UI.tab = String(param).toUpperCase();
    if (!tabs.some(t => t.v === DT_UI.tab)) DT_UI.tab = 'RFD';
    const t = DT_UI.tab, input = t === 'RFD' || t === 'DISPATCH';
    DT_GRID = null; DT_SAVE = null;
    const jcs = Array.from(new Set(Store.all('orders').flatMap(o => (o.lines || []).map(l => l.jc_no)).filter(Boolean)));
    let h = '<div class="pm-bar">' +
      (input ? '<span class="small">From</span> <input type="date" id="dtFrom" value="' + esc(DT_UI.from) + '"> <span class="small">To</span> <input type="date" id="dtTo" value="' + esc(DT_UI.to) + '"> ' : '') +
      (t !== 'DASH' ? '<input id="dtQ" placeholder="Find brand, sales order, article, job card, invoice…" value="' + esc(DT_UI.q) + '" style="width:260px">' : '') +
      '<span class="grow"></span><span id="dtTag" class="small muted"></span> ' + (t === 'RFD' && dtCanEdit() ? '<button class="btn primary" data-rcvall>✓ Receive all waiting</button> ' : '') + '<button class="btn" onclick="window.print()">Print</button></div>';
    if (t === 'DISPATCH' && !dtCanEdit()) h += '<div class="small" style="margin:0 0 6px;padding:7px 10px;background:var(--pending-bg);border:1px solid var(--line);border-radius:5px"><b>View only.</b> You do not have edit access to Dispatch, so this sheet will not take typing. Ask the Super Admin for access.</div>';
    h += '<datalist id="dlDtJc">' + jcs.map(j => '<option value="' + esc(j) + '">').join('') + '</datalist>' +
      '<datalist id="dlDtTr">' + Array.from(new Set(deAll().map(x => dtTxt(x.transporter)).filter(Boolean))).map(x => '<option value="' + esc(x) + '">').join('') + '</datalist>';
    h += '<div id="dtBody" class="pm-body">' + (t === 'DASH' ? dashHtml() : t === 'REPORTS' ? reportsHtml() : '') + '</div>';
    h += '<div id="dtTabs" class="pm-tabs">' + tabs.map(x => '<button data-dtt="' + x.v + '" class="pm-tab' + (x.v === t ? ' on' : '') + '">' + esc(x.l) + '</button>').join('') +
      (input ? (t === 'RFD' ? '<span class="pm-hint">Production enters these in Production Report → RFD Handover · pairs count only after ✓ Receive · change Received Qty if fewer pairs came</span>' : '<span class="pm-hint">Every size of every bill · bills are made with + Dispatch in Dispatch Entries · saves automatically</span>') : t === 'SUMMARY' ? '<span class="pm-hint">Click Production Balance for sizes, Dispatched Qty for dispatches · + Dispatch makes a Dispatch Report and sends it for invoice</span>' : '') + '</div>';
    const m = setMain(h);
    dtFit();
    const host = $('#dtBody', m);
    if (t === 'RFD') rfdTab(host, 'disp'); else if (t === 'DISPATCH') dispTab(host); else if (t === 'SUMMARY') summaryTab(host);
    if (hadFocus && DT_GRID) DT_GRID.focus();
    dtFit();
    if (!DT_FIT_ON) { DT_FIT_ON = true; window.addEventListener('resize', dtFit); }
    m.addEventListener('click', e => {
      if (e.target.closest('[data-rcvall]')) { dtReceiveAll(); return; }
      const rv = e.target.closest('[data-drv]'); if (rv) { const r = Store.get('dispatch_reports', rv.dataset.drv); if (r) dtPrintReport(r); return; }
      const rm = e.target.closest('[data-drm]'); if (rm) { const r = Store.get('dispatch_reports', rm.dataset.drm); if (r) { flash('Sending ' + esc(r.no) + '…'); dtMailReport(r, true).then(() => VIEWS.rfd.render()); } return; }
      const rd = e.target.closest('[data-drd]'); if (rd) { dtDetailsDialog(rd.dataset.drd); return; }
      const gr = e.target.closest('[data-dtg]'); if (gr) { dtSizeDialog(gr.dataset.dtg); return; } const b = e.target.closest('[data-dtt]'); if (!b) return; dtFlush(); DT_UI.tab = b.dataset.dtt; VIEWS.rfd.render(); });
    m.addEventListener('change', e => {
      if (e.target.id === 'dtLogFrom') { DT_UI.logFrom = e.target.value; VIEWS.rfd.render(); return; }
      if (e.target.id === 'dtLogTo') { DT_UI.logTo = e.target.value; VIEWS.rfd.render(); return; }
      if (e.target.id === 'dtFrom') { DT_UI.from = e.target.value; VIEWS.rfd.render(); }
      else if (e.target.id === 'dtTo') { DT_UI.to = e.target.value; VIEWS.rfd.render(); }
    });
    let tm; m.addEventListener('input', e => {
      if (e.target.id !== 'dtQ') return;
      clearTimeout(tm); tm = setTimeout(() => { dtFlush(); DT_UI.q = e.target.value; VIEWS.rfd.render(); const i = $('#dtQ'); if (i) { i.focus(); i.selectionStart = i.value.length; } }, 350);
    });
  }
};


/* ---- Production → Production Report: RFD Handover (the sheet Production fills) beside the stage-wise report ---- */
const PR_TAB = { t: 'RFD' };
if (VIEWS.prodreport && !VIEWS.prodreport._stage) {
  VIEWS.prodreport._stage = VIEWS.prodreport.render;
  VIEWS.prodreport.render = function (param) {
    const bar = '<div id="prTabs" class="pm-tabs" style="margin-top:8px">' + [['RFD', 'RFD Handover'], ['STAGE', 'Stage-wise Report']].map(([v, l]) => '<button data-prt="' + v + '" class="pm-tab' + (PR_TAB.t === v ? ' on' : '') + '">' + l + '</button>').join('') +
      (PR_TAB.t === 'RFD' ? '<span class="pm-hint">Finished goods handed to Dispatch, one row per size · a job card fills brand, sales order, article, colour, order qty · Dispatch marks each row received</span>' : '') + '</div>';
    if (PR_TAB.t === 'STAGE') { VIEWS.prodreport._stage.call(this, param); $('#main').insertAdjacentHTML('beforeend', bar); return; }
    dtFlush(); DT_BOOK = null;
    const ae = document.activeElement; const hadFocus = !!(ae && ae.closest && ae.closest('#dtBody'));
    DT_GRID = null; DT_SAVE = null;
    const jcs = Array.from(new Set(Store.all('orders').flatMap(o => (o.lines || []).map(l => l.jc_no)).filter(Boolean)));
    let h = '<div class="pm-bar"><span class="small">From</span> <input type="date" id="dtFrom" value="' + esc(DT_UI.from) + '"> <span class="small">To</span> <input type="date" id="dtTo" value="' + esc(DT_UI.to) + '"> ' +
      '<input id="prQ" placeholder="Find brand, sales order, article, job card…" value="' + esc(DT_UI.q) + '" style="width:260px"><span class="grow"></span><span id="dtTag" class="small muted"></span> <button class="btn" onclick="window.print()">Print</button></div>';
    if (!dtProdCan()) h += '<div class="small" style="margin:0 0 6px;padding:7px 10px;background:var(--pending-bg);border:1px solid var(--line);border-radius:5px"><b>View only.</b> You do not have edit access to Production, so this sheet will not take typing.</div>';
    h += '<datalist id="dlDtJc">' + jcs.map(j => '<option value="' + esc(j) + '">').join('') + '</datalist>';
    h += '<div id="dtBody" class="pm-body"></div>' + bar.replace(' style="margin-top:8px"', '').replace('id="prTabs"', 'id="dtTabs"');
    const m = setMain(h);
    dtFit(); rfdTab($('#dtBody', m), 'prod'); if (hadFocus && DT_GRID) DT_GRID.focus(); dtFit();
    if (!DT_FIT_ON) { DT_FIT_ON = true; window.addEventListener('resize', dtFit); }
    m.addEventListener('change', e => {
      if (e.target.id === 'dtFrom') { DT_UI.from = e.target.value; VIEWS.prodreport.render(); }
      else if (e.target.id === 'dtTo') { DT_UI.to = e.target.value; VIEWS.prodreport.render(); }
    });
    let tm; m.addEventListener('input', e => {
      if (e.target.id !== 'prQ') return;
      clearTimeout(tm); tm = setTimeout(() => { dtFlush(); DT_UI.q = e.target.value; VIEWS.prodreport.render(); const i = $('#prQ'); if (i) { i.focus(); i.selectionStart = i.value.length; } }, 350);
    });
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-prt]'); if (!b) return;
    dtFlush(); PR_TAB.t = b.dataset.prt; VIEWS.prodreport.render();
  });
}
