/* ================= RGP — Returnable Gate Pass =================
   Material goes out to a vendor and comes back against the same RGP (e.g. raw material sent for uppers:
   the RGP carries the item the vendor makes and returns — "Upper 1", "Upper 2"… — for the pairs sent).
   1. Store makes the RGP: vendor, purpose, expected return date, items (item master only) and qty.
   2. Gate: the RGP shows under Gate Entry → RGP; the gate person only presses Verified when it goes out.
      From then the RGP is open (pending) and cannot change.
   3. When the material comes back: Gate Entry → RGP → select the RGP, enter the challan and the qty received
      per item. There is no invoice approval — it goes straight to GRN.
   4. GRN works as usual; the GRN adds the item to stock. The RGP closes when every item is received,
      or Store head closes it with a reason.
   Expected return date passed and not fully back → task "RGP Return" (doer PURNENDU by default), escalated like any task. */
const RGP_UI = { form: false, ven: '', purpose: '', exp: '', lines: [{ material: '', qty: '' }] };
const RGP_G = { rgp: '', f: {}, q: {}, photo: '' };   // gate: RGP coming back
const rgpAll = () => Store.all('rgps');
// the RGP as a PO for the GRN screen: one line per item, pending = sent − accepted on earlier GRNs
function rgpPo(iw) {
  const r = Store.get('rgps', iw.rgp_id) || { lines: [] };
  return { id: r.id || ('RGP-' + iw.id), no: r.no || iw.rgp_no || '', vendor: r.vendor || iw.vendor, approval: 'Approved', rgp: true, closed: !!r.closed,
    lines: (r.lines || []).map(l => ({ material: l.material, uom: l.uom || '', qty: num(l.qty), received: 0, rejected: 0, jc_no: '', brand: '', closed: !!r.closed })) };
}
const rgpRecv = (r, k) => grnRecvOf({ id: r.id, no: r.no }, r.lines[k], k);
const rgpPend = (r, k) => r.closed ? 0 : Math.max(0, r3(num(r.lines[k].qty) - rgpRecv(r, k)));
const rgpPendAll = r => r3((r.lines || []).reduce((a, l, k) => a + rgpPend(r, k), 0));
const rgpGateWaiting = r => Store.all('inwards').some(i => i.rgp_id === r.id && i.status === 'Pending GRN');
const rgpHeld = r => Store.all('grns').some(g => g.hold && g.po_id === r.id);
function rgpStatus(r) {
  if (r.closed) return r.verified_at ? 'Closed' : 'Cancelled';
  if (!r.verified_at) return 'Gate Pending';
  if (rgpPendAll(r) <= 1e-9) return 'Received';
  if (rgpGateWaiting(r) || rgpHeld(r)) return 'Back · GRN pending';
  return (r.lines || []).some((l, k) => rgpRecv(r, k) > 0) ? 'Partly Received' : 'Out';
}
const rgpDone = r => r.closed || (!!r.verified_at && rgpPendAll(r) <= 1e-9);
const rgpLate = r => !rgpDone(r) && !!r.verified_at && r.expected && r.expected < todayYmd();
const rgpOpenOut = () => rgpAll().filter(r => r.verified_at && !r.closed && rgpPendAll(r) > 1e-9);
const rgpStCls = s => s === 'Received' || s === 'Closed' ? 'Done' : s === 'Cancelled' ? 'Rejected' : s === 'Gate Pending' ? 'Pending' : 'Late';

VIEWS.rgp = {
  mod: 'store', render() {
    const edit = can('store', 'edit'); const U = RGP_UI;
    let h = '<div class="toolbar"><span class="small muted">Returnable Gate Pass — material goes out and comes back against the same RGP.</span><span class="grow"></span>' + (edit ? '<button class="btn ' + (U.form ? '' : 'primary') + '" data-act="rgp-new">' + (U.form ? 'Close' : '+ New RGP') + '</button>' : '') + '</div>';
    if (U.form && edit) {
      const vendors = Array.from(new Set(Store.all('vendors').map(v => String(v.name || '').trim()).filter(Boolean))).sort();
      const mats = Store.all('materials').filter(m => m.code).sort((a, b) => String(a.code).localeCompare(String(b.code)));
      const opt = (list, val, ph) => '<option value="">' + ph + '</option>' + list.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === val ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
      h += '<div class="card"><div class="card-b"><div class="inwform">' + kvTable([
        ['Vendor *', '<select id="rgVen">' + opt(vendors.map(v => [v, v]), U.ven, 'Select vendor…') + '</select>'],
        ['Purpose *', '<input id="rgPur" value="' + esc(U.purpose) + '" placeholder="e.g. Upper making">'],
        ['Expected Return Date *', '<input id="rgExp" type="date" min="' + todayYmd() + '" value="' + esc(U.exp) + '">']
      ]) + '<div></div></div>' +
        '<div class="tbl-wrap" style="margin-top:12px"><table class="nofilter nopage"><tr><th class="num">Sr</th><th>Item *</th><th>UOM</th><th class="num">Qty *</th><th></th></tr>' +
        U.lines.map((l, n) => '<tr data-rgl="' + n + '"><td class="num">' + (n + 1) + '</td><td><select data-rgm>' + opt(mats.map(m => [m.code, m.code + ' — ' + (m.name || '')]), l.material, 'Select item…') + '</select></td><td>' + esc((matBy(l.material) || {}).uom || '') + '</td><td><input class="qty" type="number" min="0" step="1" data-rgq value="' + esc(l.qty) + '"></td><td>' + (U.lines.length > 1 ? '<button class="btn ghost sm danger" data-act="rgp-line-del" data-n="' + n + '">×</button>' : '') + '</td></tr>').join('') +
        '</table></div><div style="margin-top:8px"><button class="btn sm" data-act="rgp-line-add">+ Add item</button> <span class="small muted">Only items from the item master. Make the item first (e.g. "Upper 1") if it is not there.</span></div>' +
        '</div><div class="card-f"><button class="btn primary" data-act="rgp-save">Create RGP</button><span id="rgMsg" class="small late-txt"></span></div></div>';
    }
    const rows = rgpAll().slice().sort((a, b) => String(b.at || b.date || '').localeCompare(String(a.at || a.date || '')));
    h += '<h2>RGP list</h2><div class="tbl-wrap"><table><tr><th>RGP No</th><th>Date</th><th>Vendor</th><th>Purpose</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Sent</th><th class="num">Received</th><th class="num">Pending</th><th>Expected Return</th><th>Status</th><th>Gate Out</th><th>Made By</th><th></th></tr>' +
      (rows.length ? rows.flatMap(r => { const st = rgpStatus(r); const late = rgpLate(r);
        return (r.lines || []).map((l, k) => '<tr' + (k === 0 ? ' class="bomfirst"' : '') + '><td><b>' + esc(r.no) + '</b></td><td class="nowrap">' + fmtD(r.date) + '</td><td>' + esc(r.vendor) + '</td><td>' + esc(r.purpose || '') + '</td><td><b>' + esc(l.material) + '</b></td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td class="num">' + qtyFmt(rgpRecv(r, k)) + '</td><td class="num">' + (rgpPend(r, k) ? '<b>' + qtyFmt(rgpPend(r, k)) + '</b>' : '') + '</td><td class="nowrap' + (late ? ' late-txt' : '') + '">' + fmtD(r.expected) + (late ? ' · late' : '') + '</td><td><span class="st ' + rgpStCls(st) + '">' + esc(st) + '</span>' + (r.closed ? '<div class="small muted">' + esc(r.closed_why || '') + '</div>' : '') + '</td><td class="nowrap">' + (r.verified_at ? esc(r.verified_by || '') + '<div class="small muted">' + fmtDT(r.verified_at) + '</div>' : '') + '</td><td>' + esc(r.by || '') + '</td><td class="nowrap">' +
          (k === 0 ? '<button class="btn ghost sm" data-act="rgp-print" data-id="' + esc(r.id) + '">Print</button>' + (edit && !rgpDone(r) && (canApprove() || isAdminRole()) ? ' <button class="btn ghost sm danger" data-act="rgp-close" data-id="' + esc(r.id) + '">' + (r.verified_at ? 'Close' : 'Cancel') + '</button>' : '') : '') + '</td></tr>');
      }).join('') : '<tr><td colspan="15" class="empty">No RGP yet</td></tr>') + '</table></div>';
    const m = setMain(h);
    m.addEventListener('change', e => {
      const t = e.target; const tr = t.closest && t.closest('tr[data-rgl]');
      if (t.id === 'rgVen') U.ven = t.value;
      if (t.id === 'rgExp') U.exp = t.value;
      if (tr && t.dataset.rgm != null) { U.lines[+tr.dataset.rgl].material = t.value; VIEWS.rgp.render(); }
    });
    m.addEventListener('input', e => {
      const t = e.target; const tr = t.closest && t.closest('tr[data-rgl]');
      if (t.id === 'rgPur') U.purpose = t.value;
      if (tr && t.dataset.rgq != null) U.lines[+tr.dataset.rgl].qty = t.value;
    });
  }
};
ACTIONS['rgp-new'] = () => { Object.assign(RGP_UI, { form: !RGP_UI.form, ven: '', purpose: '', exp: '', lines: [{ material: '', qty: '' }] }); VIEWS.rgp.render(); };
ACTIONS['rgp-line-add'] = () => { RGP_UI.lines.push({ material: '', qty: '' }); VIEWS.rgp.render(); };
ACTIONS['rgp-line-del'] = el => { RGP_UI.lines.splice(+el.dataset.n, 1); VIEWS.rgp.render(); };
ACTIONS['rgp-save'] = () => {
  if (!requirePerm('store', 'edit')) return;
  const U = RGP_UI; const msg = t => { const x = $('#rgMsg'); if (x) x.textContent = t; };
  const lines = U.lines.filter(l => l.material || String(l.qty).trim() !== '');
  if (!U.ven) return msg('Select the vendor.');
  if (!String(U.purpose || '').trim()) return msg('Write the purpose.');
  if (!U.exp) return msg('Select the expected return date.');
  if (U.exp < todayYmd()) return msg('Expected return date cannot be in the past.');
  if (!lines.length) return msg('Add at least one item.');
  for (const l of lines) {
    if (!l.material || !matBy(l.material)) return msg('Select the item on every line.');
    const q = num(l.qty); if (!(q > 0)) return msg(l.material + ': enter the qty.');
    if (q !== Math.floor(q)) return msg(l.material + ': qty must be a whole number.');
  }
  if (new Set(lines.map(l => norm(l.material))).size !== lines.length) return msg('The same item is twice — put it on one line.');
  const r = Store.put('rgps', { id: uid(), no: fyNo('rgps', 'RGP', 4), date: todayYmd(), at: nowIso(), vendor: U.ven, purpose: String(U.purpose).trim(), expected: U.exp,
    lines: lines.map(l => ({ material: l.material, uom: (matBy(l.material) || {}).uom || '', qty: num(l.qty) })), status: 'Gate Pending', by: ME.name });
  audit('rgp.create', r.no, r.vendor + ' · ' + r.lines.map(l => l.material + ' ' + qtyFmt(l.qty)).join(', ') + ' · return by ' + fmtD(r.expected) + ' · ' + r.purpose);
  Object.assign(U, { form: false, ven: '', purpose: '', exp: '', lines: [{ material: '', qty: '' }] });
  flash(esc(r.no) + ' created — the gate verifies it when the material goes out.'); VIEWS.rgp.render();
  ACTIONS['rgp-print']({ dataset: { id: r.id } });
};
ACTIONS['rgp-close'] = el => {
  if (!requirePerm('store', 'edit')) return; if (!(canApprove() || isAdminRole())) { flash('Only an approver can close an RGP.', 'err'); return; }
  const r = Store.get('rgps', el.dataset.id); if (!r || rgpDone(r)) return;
  if (rgpGateWaiting(r) || rgpHeld(r)) { flash('Material of ' + esc(r.no) + ' is at the gate / GRN — finish the GRN first.', 'err'); return; }
  const out = !!r.verified_at;
  formDialog((out ? 'Close ' : 'Cancel ') + r.no + ' · ' + r.vendor, [{ k: 'what', l: out ? 'Not coming back' : 'Items', type: 'static', value: r.lines.map((l, k) => l.material + ' ' + qtyFmt(out ? rgpPend(r, k) : l.qty) + ' ' + (l.uom || '')).join(', ') }, { k: 'why', l: 'Reason', type: 'textarea', req: true }], out ? 'Close RGP' : 'Cancel RGP', v => {
    r.closed = true; r.closed_why = v.why; r.closed_by = ME.name; r.closed_at = nowIso(); Store.put('rgps', r);
    audit(out ? 'rgp.close' : 'rgp.cancel', r.no, (out ? 'pending ' + r.lines.map((l, k) => l.material + ' ' + qtyFmt(rgpPend(r, k))).join(', ') + ' · ' : '') + v.why);
    flash(esc(r.no) + (out ? ' closed.' : ' cancelled.')); VIEWS.rgp.render();
  }, true);
};
ACTIONS['rgp-print'] = el => {
  const r = Store.get('rgps', el.dataset.id); if (!r) return;
  const v = vendorBy(r.vendor) || {}; const s = settings();
  const w = nxDocWin();
  w.document.write('<html><head><title>' + esc(r.no) + '</title><style>body{font:13px/1.5 system-ui;margin:30px;color:#111}table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #999;padding:5px 8px;text-align:left}h2{margin:0}small{color:#555}</style></head><body>' +
    '<div style="display:flex;justify-content:space-between"><div><h2>' + esc(s.company || '') + '</h2><small>' + esc(s.address || '') + (s.gstin ? ' · GSTIN ' + esc(s.gstin) : '') + '</small></div>' +
    '<div style="text-align:right"><h2>Returnable Gate Pass (RGP)</h2><small>RGP No: ' + esc(r.no) + ' · ' + fmtD(r.date) + '</small></div></div>' +
    '<p><b>Vendor:</b> ' + esc(r.vendor) + (v.address ? ', ' + esc(v.address) : '') + (v.gstin ? '<br>GSTIN: ' + esc(v.gstin) : '') + (v.mobile ? ' · Mob: ' + esc(v.mobile) : '') + '</p>' +
    '<table><tr><th>S.No</th><th>Item Description</th><th>Item Code</th><th>UOM</th><th>Qty</th></tr>' +
    r.lines.map((x, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc((matBy(x.material) || {}).name || '') + '</td><td>' + esc(x.material) + '</td><td>' + esc(x.uom || '') + '</td><td>' + qtyFmt(x.qty) + '</td></tr>').join('') +
    '<tr><td colspan="4" style="text-align:right"><b>Total Quantity:</b></td><td><b>' + qtyFmt(r.lines.reduce((a, x) => a + num(x.qty), 0)) + '</b></td></tr></table>' +
    '<p>Purpose: ' + esc(r.purpose || '') + '<br>Expected Return Date: <b>' + fmtD(r.expected) + '</b>' + (r.verified_at ? '<br>Gate out: ' + esc(r.verified_by || '') + ' · ' + fmtDT(r.verified_at) : '') + '</p>' +
    '<p><small>Declaration: These goods are sent on a returnable basis and must come back against this RGP number.</small></p>' +
    '<p style="margin-top:40px">Prepared By: ' + esc(r.by || '') + ' _____________ &nbsp;&nbsp;&nbsp; Authorised Signatory _____________</p>' +
    '<script>window.print()</' + 'script></body></html>');
  w.document.close();
};

/* ---------- Gate Entry → RGP ---------- */
function rgpGateHtml(segHtml) {
  const G = RGP_G; const F = G.f;
  const out = rgpAll().filter(r => !r.verified_at && !r.closed).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  let h = '<div class="card"><div class="card-b"><div class="inwform">' + kvTable([['Bill Type', segHtml]]) + '<div></div></div>' +
    '<h3 style="margin:14px 0 6px">RGP going out — verify at the gate</h3><div class="tbl-wrap"><table class="nofilter nopage"><tr><th>RGP No</th><th>Date</th><th>Vendor</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Qty</th><th>Expected Return</th><th>Made By</th><th></th></tr>' +
    (out.length ? out.flatMap(r => r.lines.map((l, k) => '<tr' + (k === 0 ? ' class="bomfirst"' : '') + '><td><b>' + esc(r.no) + '</b></td><td class="nowrap">' + fmtD(r.date) + '</td><td>' + esc(r.vendor) + '</td><td><b>' + esc(l.material) + '</b></td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td class="nowrap">' + fmtD(r.expected) + '</td><td>' + esc(r.by || '') + '</td><td>' + (k === 0 ? '<button class="btn primary sm" data-act="rgp-verify" data-id="' + esc(r.id) + '">Verified</button>' : '') + '</td></tr>')).join('') : '<tr><td colspan="10" class="empty">No RGP waiting to go out</td></tr>') + '</table></div>';
  const back = rgpOpenOut().filter(r => !rgpGateWaiting(r) && !rgpHeld(r));
  const r = back.find(x => x.id === G.rgp) || null; if (!r) G.rgp = '';
  h += '<h3 style="margin:18px 0 6px">RGP material coming back</h3>' +
    '<div class="inwform">' + kvTable([
      ['RGP No *', '<select id="rgiNo"><option value="">' + (back.length ? 'Select RGP…' : 'No open RGP') + '</option>' + back.map(x => '<option value="' + esc(x.id) + '"' + (x.id === G.rgp ? ' selected' : '') + '>' + esc(x.no + ' · ' + x.vendor + ' · return by ' + fmtD(x.expected)) + '</option>').join('') + '</select>'],
      ['Vendor', '<input value="' + esc(r ? r.vendor : '') + '" readonly>'],
      ['Challan No *', '<input data-rgf="bill_no" value="' + esc(F.bill_no || '') + '"' + (r ? '' : ' disabled') + '>'],
      ['Challan Date *', '<input data-rgf="bill_date" type="date" value="' + esc(F.bill_date || '') + '"' + (r ? '' : ' disabled') + '>']
    ]) + kvTable([
      ['Challan Photo', attachBox('id="rgiPhoto" accept="image/*,application/pdf"', G.photo, 'Attach the challan photo or PDF')],
      ['Remark', '<input data-rgf="remark" value="' + esc(F.remark || '') + '"' + (r ? '' : ' disabled') + '>']
    ]) + '</div>';
  if (r) h += '<div class="tbl-wrap" style="margin-top:10px"><table class="nofilter nopage"><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Sent</th><th class="num">Received before</th><th class="num">Pending</th><th class="num">Received now</th></tr>' +
    r.lines.map((l, k) => '<tr><td><b>' + esc(l.material) + '</b></td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td class="num">' + qtyFmt(rgpRecv(r, k)) + '</td><td class="num"><b>' + qtyFmt(rgpPend(r, k)) + '</b></td><td><input class="qty" type="number" min="0" step="1" data-rgiq="' + k + '" value="' + esc(G.q[k] != null ? G.q[k] : '') + '"' + (rgpPend(r, k) > 0 ? '' : ' disabled') + '></td></tr>').join('') + '</table></div>';
  h += '</div><div class="card-f"><button class="btn primary" data-act="rgp-in-save"' + (r ? '' : ' disabled') + '>Save RGP In</button><span id="rgiMsg" class="small late-txt"></span><span class="grow"></span><span class="small muted">No invoice approval — it goes straight to GRN.</span></div></div>';
  return h;
}
function rgpGateBind(m) {
  const G = RGP_G;
  m.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'rgiNo') { Object.assign(G, { rgp: t.value, f: {}, q: {}, photo: '' }); VIEWS.inward.render(); }
    if (t.id === 'rgiPhoto') readDoc(t.files[0], src => { G.photo = src; VIEWS.inward.render(); });
  });
  m.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.rgf) G.f[t.dataset.rgf] = t.value;
    if (t.dataset.rgiq != null) G.q[+t.dataset.rgiq] = t.value;
  });
}
ACTIONS['rgp-verify'] = el => {
  if (!requirePerm('store', 'edit')) return;
  const r = Store.get('rgps', el.dataset.id); if (!r || r.verified_at || r.closed) return;
  r.verified_at = nowIso(); r.verified_by = ME.name; r.status = 'Out'; Store.put('rgps', r);
  audit('rgp.gate_out', r.no, r.vendor + ' · ' + r.lines.map(l => l.material + ' ' + qtyFmt(l.qty)).join(', '));
  flash(esc(r.no) + ' verified — material is out; it stays pending until it comes back.'); VIEWS.inward.render();
};
ACTIONS['rgp-in-save'] = () => {
  if (!requirePerm('store', 'edit')) return;
  const G = RGP_G; const F = G.f; const msg = t => { const x = $('#rgiMsg'); if (x) x.textContent = t; };
  const r = Store.get('rgps', G.rgp); if (!r || !r.verified_at || r.closed) return msg('Select the RGP.');
  if (rgpGateWaiting(r) || rgpHeld(r)) return msg(r.no + ' already has material at the gate waiting for GRN.');
  const billNo = String(F.bill_no || '').trim();
  if (!billNo) return msg('Challan No is required.');
  if (!F.bill_date) return msg('Challan Date is required.');
  const lines = [];
  for (let k = 0; k < r.lines.length; k++) {
    const v = String(G.q[k] == null ? '' : G.q[k]).trim(); if (v === '') continue; const q = num(v);
    if (q < 0 || q !== Math.floor(q)) return msg(r.lines[k].material + ': qty must be a whole number.');
    if (q > 0) lines.push({ po_line: k, material: r.lines[k].material, inv_qty: q });
  }
  if (!lines.length) return msg('Enter the received qty of at least one item.');
  const dupe = sameBill(r.vendor, billNo, null, ''); if (dupe) return msg(sameBillMsg(dupe, billNo));
  const grnNo = reserveGrnNo(); const tot = r3(lines.reduce((a, l) => a + l.inv_qty, 0));
  const i = Store.put('inwards', { id: uid(), no: nextNo('inwards', 'INW'), grn_no: grnNo, at: nowIso(), date: todayYmd(), bill_type: 'RGP', vendor: r.vendor, po_no: '', rgp_id: r.id, rgp_no: r.no,
    bill_no: billNo, bill_date: F.bill_date, qty: tot, lines, photo: G.photo || '', remark: String(F.remark || '').trim(), status: 'Pending GRN', inv_status: 'Approved', inv_by: ME.name, inv_at: nowIso(), qc: [], by: ME.name });
  audit('inward.create', i.no, 'RGP · ' + r.vendor + ' · ' + r.no + ' · challan ' + billNo + ' · ' + lines.map(l => l.material + ' ' + qtyFmt(l.inv_qty)).join(', ') + ' · ' + grnNo);
  Object.assign(G, { rgp: '', f: {}, q: {}, photo: '' });
  flash(esc(i.no) + ' saved — ' + esc(r.no) + ' material at the gate. GRN No ' + esc(grnNo) + ' — do the GRN now.'); VIEWS.inward.render();
};
