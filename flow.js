/* Nexus 2.0 — purchase-to-GRN flow: PO document + approval (approve / amend / reject),
   gate entry, QC check for selected categories, merchant approval of mismatches, GRN per gate entry. */
'use strict';

/* ---------- shared ---------- */
function isSuperAdminPo() { return isSuperAdmin(); }
function readDoc(file, cb) {
  if (!file) return cb('');
  if (/^image\//.test(file.type)) return readImg(file, cb);
  if (file.size > 1.5e6) { flash('File is too large (max 1.5 MB).', 'err'); return cb(''); }
  const fr = new FileReader(); fr.onload = () => cb(fr.result); fr.readAsDataURL(file);
}
function docThumb(src) { return !src ? '' : /^data:application\/pdf/.test(src) ? '<a data-act="doc-view" data-src="' + esc(src) + '">PDF</a>' : photoThumb(src); }
ACTIONS['doc-view'] = el => nxView(el.dataset.src);
function qcCats() { const s = settings(); return Array.isArray(s.qc_categories) ? s.qc_categories : ['Silicon', 'Fabric', 'Synthetic']; }
function isQcCat(cat) { return qcCats().some(c => norm(c) === norm(cat)); }
function brandMerchant(brand) { const c = Store.all('customers').find(x => norm(x.name) === norm(brand)); return c ? String(c.merchandiser || '').trim() : ''; }
function isMyMerchant(name) { if (!ME || !name) return false; const n = norm(name); return norm(ME.doer || '') === n || norm(String(ME.name || '').split(/[\s(]/)[0]) === n; }
// invoice numbers compare without punctuation/spaces: INV-001, INV001 and INV/001 are the same bill
const billKey = s => norm(s).replace(/[^a-z0-9]/g, '');
// an invoice number is entered once, full stop: any vendor, any status (a rejected entry is corrected, not re-entered)
// the same bill number again is a duplicate, except for the same vendor on another PO: one invoice carrying several POs is entered once per PO
function sameBill(vendor, billNo, exceptId, poNo) { return Store.all('inwards').find(x => x.id !== exceptId && billKey(x.bill_no) === billKey(billNo) && x.inv_status !== 'Rejected' && !(poNo && norm(x.vendor) === norm(vendor) && String(x.po_no || '').trim() && norm(x.po_no) !== norm(poNo))) || null; }
function sameBillMsg(d, billNo) { return billNo + ' is already entered as ' + d.no + ' (' + d.vendor + ', ' + fmtD(d.bill_date || d.date) + (d.inv_status ? ', ' + d.inv_status : '') + ').'; }
// invoice value of the invoiced lines at PO rates (with GST) — compared with the invoice value entered at the gate
function pendingInwardOf(poNo) { return Store.all('inwards').find(i => i.status === 'Pending GRN' && norm(i.po_no) === norm(poNo)); }
// a PO with a gate entry still waiting for GRN cannot take another gate entry
function inwardPOs(vendor) { return openPOs().filter(p => (!vendor || norm(p.vendor) === norm(vendor)) && !pendingInwardOf(p.no)); }
function qcOpen(q) { return !q.result || (q.result === 'Mismatch' && !q.m_status); }
const kvTable = rows => '<table class="jckv">' + rows.map(([k, v]) => '<tr><td class="k">' + k + '</td><td class="v">' + v + '</td></tr>').join('') + '</table>';

/* ================= PO document (screen, approval and print share it) ================= */
const PO_TERMS_DEFAULT = 'Excess Quantity against PO will not be accepted.\nPlease attach a copy of this PO with your invoice.\nThe PO will be canceled if the delivery date is not met.';
function amt2(n) { return (Math.round(num(n) * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function inWords(n) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const t = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => x < 20 ? a[x] : t[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : '');
  const three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  const w = x => { if (!x) return ''; const parts = []; const cr = Math.floor(x / 1e7), lk = Math.floor(x / 1e5) % 100, th = Math.floor(x / 1e3) % 100, rest = x % 1000;
    if (cr) parts.push(w(cr) + ' Crore'); if (lk) parts.push(two(lk) + ' Lakh'); if (th) parts.push(two(th) + ' Thousand'); if (rest) parts.push(three(rest)); return parts.join(' '); };
  const r = Math.floor(num(n)), p = Math.round((num(n) - r) * 100);
  return (w(r) || 'Zero') + ' Rupees' + (p ? ' and ' + two(p) + ' Paise' : '') + ' Only';
}
/* item photos are not in the bulk load: a PO drawn on screen asks for its missing photos and puts them in
   when they arrive (before this, they showed only after Print, which fetched them) */
const PO_PH_Q = new Set(); let PO_PH_T = null;
function poPhotoKick(m) {
  PO_PH_Q.add(m.id); clearTimeout(PO_PH_T);
  PO_PH_T = setTimeout(async () => {
    const ids = Array.from(PO_PH_Q); PO_PH_Q.clear(); await matPhotoLoad(ids);
    document.querySelectorAll('img[data-pph]').forEach(im => { const x = matBy(im.dataset.pph); if (x && x.photo) { im.src = x.photo; im.removeAttribute('data-pph'); } });
    document.querySelectorAll('#nxDoc iframe').forEach(fr => { try { fr.contentDocument.querySelectorAll('img[data-pph]').forEach(im => { const x = matBy(im.dataset.pph); if (x && x.photo) im.src = x.photo; }); } catch (e) { } });
  }, 30);
}
// a PO number anywhere opens the PO itself (with photos) in a popup
const poLink = no => { const p = no && Store.all('purchase_orders').find(x => x.no === no); return p ? '<a data-act="po-pv" data-id="' + esc(p.id) + '" title="Open the PO">' + esc(no) + '</a>' : esc(no || ''); };
const poLinks = nos => (nos || []).map(poLink).join(', ');
ACTIONS['po-pv'] = el => ACTIONS['po-print'](el);
function poDocHtml(p) {
  const v = vendorBy(p.vendor) || {}; const s = settings(); const e = x => esc(x == null ? '' : String(x));
  let amt = 0, gst = 0, tot = 0;
  const rows = poItemGroups(p, true).map((grp, i) => {
    const l = Object.assign({}, grp.lines[0], { qty: grp.qty, remark: Array.from(new Set(grp.lines.map(x => String(x.remark || '').trim()).filter(Boolean))).join('; ') });
    const m = matBy(l.material) || {}; const a = num(l.qty) * num(l.rate); const g = a * num(l.gst) / 100; amt += a; gst += g; tot += a + g;
    const ph = m.photo || ''; if (!ph && m.has_photo) poPhotoKick(m);
    return '<tr><td class="c">' + (i + 1) + '</td><td class="c">' + (ph ? '<img src="' + e(ph) + '" onerror="this.remove()">' : m.has_photo ? '<img data-pph="' + e(m.code) + '" alt="">' : '') + '</td><td>' + e(l.material) + '</td><td class="c">' + e(m.hsn || '') + '</td><td>' + e(m.name || l.material) + '</td><td class="c">' + e(l.remark || 'NA') + '</td>' +
      '<td class="r">' + amt2(l.qty) + '</td><td class="c">' + e(l.uom || m.uom || '') + '</td><td class="r">' + amt2(l.rate) + '</td><td class="r">' + amt2(a) + '</td><td class="r">' + num(l.gst) + '% | ' + amt2(g) + '</td><td class="r">' + amt2(a + g) + '</td></tr>';
  }).join('');
  const terms = String(s.po_terms || PO_TERMS_DEFAULT).split('\n').map(x => x.trim()).filter(Boolean);
  const vAddr = [v.address, v.state].filter(Boolean).join(', ');
  return '<div class="po2">' +
    '<div class="po2-co"><div class="po2-name">' + e(s.company || '') + '</div><div class="po2-sub">' + e(s.address || '') + '</div><div class="po2-sub">' + [s.gstin ? 'GSTIN: ' + e(s.gstin) : '', s.email ? 'Email: ' + e(s.email) : ''].filter(Boolean).join(' | ') + '</div></div>' +
    '<div class="po2-title">PURCHASE ORDER</div>' +
    '<div class="po2-parties"><table class="po2-kv"><tr><th>Supplier:</th><td>' + e(p.vendor) + '</td></tr><tr><th>Address:</th><td>' + e(vAddr) + '</td></tr><tr><th>GSTIN:</th><td>' + e(v.gstin || '') + '</td></tr>' + (v.mobile ? '<tr><th>Mobile:</th><td>' + e(v.mobile) + '</td></tr>' : '') + (v.email ? '<tr><th>Email:</th><td>' + e(v.email) + '</td></tr>' : '') + '</table>' +
    '<table class="po2-kv po2-right"><tr><th>PO Number:</th><td>' + e(p.no) + '</td></tr><tr><th>PO Date:</th><td>' + e(fmtD(p.date)) + '</td></tr><tr><th>Order Date:</th><td>' + e(fmtD((p.at || p.date || '').slice(0, 10))) + '</td></tr><tr><th>Delivery Date:</th><td>' + e(fmtD(p.expected)) + '</td></tr></table></div>' +
    '<table class="po2-items"><thead><tr><th class="c">S No</th><th class="c">Photo</th><th>Part Code</th><th class="c">HSN</th><th>Description</th><th class="c">Remark</th><th class="r">Qty</th><th class="c">Unit</th><th class="r">Rate (₹)</th><th class="r">Amount (₹)</th><th class="r">GST (₹)</th><th class="r">Total (₹)</th></tr></thead><tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td colspan="9" class="r">Total:</td><td class="r">' + amt2(amt) + '</td><td class="r">' + amt2(gst) + '</td><td class="r">' + amt2(tot) + '</td></tr></tfoot></table>' +
    '<div class="po2-words">Total Amount in Words: ' + inWords(tot) + '</div>' +
    (p.remarks ? '<div class="po2-rem"><b>Remarks:</b> ' + e(p.remarks) + '</div>' : '') +
    '<div class="po2-terms"><div class="po2-th">Terms and Conditions:</div><ol>' + terms.map(x => '<li>' + e(x) + '</li>').join('') + '</ol></div>' +
    '<div class="po2-sign"><div><div class="po2-sl">Prepared By:</div><div class="po2-sn">' + e(p.created_by || '') + '</div></div><div class="r"><div class="po2-sl">Approved By:</div><div class="po2-sn">' + e(p.approval === 'Approved' ? p.approved_by || '' : '') + '</div></div></div>' +
    '</div>';
}
const PO_DOC_CSS = '.po2 table{width:auto;border:0;background:none;border-collapse:collapse;margin:0}.po2 th,.po2 td{background:none;border:0;color:inherit;text-transform:none;letter-spacing:0;font-size:inherit;height:auto;box-shadow:none}.po2 tr{background:none!important}' + '.po2{font-family:Helvetica,Arial,sans-serif;color:#111;background:#fff;padding:18px 22px;font-size:11px}' +
  '.po2-co{text-align:center;border-bottom:1px solid #555;padding-bottom:8px}.po2-name{color:#0e6a73;font-size:18px;font-weight:700;letter-spacing:.02em}.po2-sub{font-size:9.5px;font-weight:600;color:#333;margin-top:2px}' +
  '.po2-title{text-align:center;color:#0e6a73;font-size:15px;font-weight:700;margin:14px 0 10px}' +
  '.po2-parties{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;margin-bottom:12px}.po2-kv{border-collapse:collapse;font-size:10.5px}.po2 .po2-kv th,.po2 .po2-kv td{padding:2px 0;vertical-align:top;line-height:1.35;font-size:10.5px}.po2 .po2-kv th{text-align:left;font-weight:700;padding-right:8px;white-space:nowrap}.po2-kv td{max-width:330px}' +
  '.po2 .po2-right th{text-align:right}.po2 .po2-right td{text-align:right;white-space:nowrap}' +
  '.po2 .po2-items{width:100%;border-collapse:collapse;font-size:10.5px;font-variant-numeric:tabular-nums}.po2 .po2-items thead th{background:#f1f4f6;font-weight:700;padding:6px 6px;border-bottom:1px solid #cfd6da;text-align:left;white-space:nowrap}' +
  '.po2 .po2-items td{padding:6px 6px;height:34px;border-bottom:1px solid #e6eaec;vertical-align:middle}.po2-items img{height:30px;max-width:44px;object-fit:cover;border-radius:2px}' +
  '.po2 .po2-items .c{text-align:center}.po2 .po2-items .r{text-align:right;white-space:nowrap}.po2 .po2-items tfoot td{font-weight:700;border-bottom:0;border-top:1px solid #999;padding-top:8px}' +
  '.po2-words{font-weight:700;font-size:11.5px;margin:12px 0 10px}.po2-rem{font-size:10.5px;margin-bottom:8px}' +
  '.po2 .po2-items td.po2-note{font-size:9.5px;max-width:220px;white-space:normal}.po2-terms{border-left:10px solid #0e6a73;padding:4px 12px;font-size:10px}.po2-th{font-weight:700;font-size:11px;margin-bottom:4px}.po2-terms ol{margin:0;padding-left:16px}' +
  '.po2-sign{display:flex;justify-content:space-between;margin-top:34px}.po2-sign .r{text-align:right}.po2-sl{font-weight:700;font-size:11px}.po2-sn{font-weight:700;font-size:10.5px;margin-top:18px;text-transform:uppercase}';
(function () { const st = document.createElement('style'); st.textContent = PO_DOC_CSS; document.head.appendChild(st); })();
ACTIONS['po-print'] = async el => {
  const p = Store.get('purchase_orders', el.dataset.id); if (!p) return;
  await matPhotoLoad((p.lines || []).map(l => (matBy(l.material) || {}).id));
  const w = nxDocWin();
  w.document.write('<html><head><title>' + esc(p.no) + '</title><style>@page{size:A4 landscape;margin:8mm}html,body{margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}' + PO_DOC_CSS + '</style></head><body>' + poDocHtml(p) + '<script>window.onload=function(){window.print()}</' + 'script></body></html>');
  w.document.close();
};

/* ================= PO Approval ================= */
const PA_UI = { id: null, act: null, view: null };
VIEWS.poapproval = {
  mod: 'purchase', render() {
    const list = Store.all('purchase_orders').filter(p => !p.cancelled && p.approval === 'Pending').sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
    const p = PA_UI.view ? list.find(x => x.id === PA_UI.view) : null;
    if (!p) {
      PA_UI.view = null;
      const amend = Store.all('purchase_orders').filter(x => !x.cancelled && x.approval === 'Amend').sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
      let h = '<h2>Waiting for your approval</h2><div class="tbl-wrap"><table><tr><th>PO No</th><th>PO Date</th><th>Vendor</th><th>Expected</th><th>Raised By</th><th></th></tr>' +
        (list.length ? list.map(x => '<tr><td><b>' + esc(x.no) + '</b></td><td>' + fmtD(x.date) + '</td><td>' + esc(x.vendor) + '</td><td>' + fmtD(x.expected) + '</td><td>' + esc(x.created_by || '') + '</td><td class="right"><button class="btn sm primary" data-act="pa-view" data-id="' + esc(x.id) + '">View</button></td></tr>').join('')
          : '<tr><td colspan="6" class="empty">No purchase orders waiting for approval</td></tr>') + '</table></div>';
      if (amend.length) h += '<h2>Sent back for amendment — with Purchase, not with you</h2>' +
        '<div class="tbl-wrap"><table><tr><th>PO No</th><th>PO Date</th><th>Vendor</th><th>Raised By</th><th>What to amend</th><th>Sent back by</th><th>Sent back at</th></tr>' +
        amend.map(x => { const a = (x.amend_log || []).slice(-1)[0] || {}; return '<tr><td><b>' + esc(x.no) + '</b></td><td>' + fmtD(x.date) + '</td><td>' + esc(x.vendor) + '</td><td>' + esc(x.created_by || '') + '</td><td>' + esc(a.remark || '') + '</td><td>' + esc(a.by || '') + '</td><td class="nowrap">' + fmtDT(a.at) + '</td></tr>'; }).join('') + '</table></div>' +
        '<div class="muted small">Purchase opens the PO from Purchase &rsaquo; Purchase Orders, presses Edit, corrects it and sends it again. It comes back here only then.</div>';
      setMain(h);
      return;
    }
    const ok = canApprovePo(p);
    let bar = '<div class="toolbar"><button class="btn" data-act="pa-back">‹ Back</button><span class="grow"></span>';
    if (ok && PA_UI.id === p.id) bar += '<input id="paRem" autocomplete="off" style="min-width:320px" placeholder="' + (PA_UI.act === 'amend' ? 'What to amend' : 'Reason for rejection') + '"><button class="btn ' + (PA_UI.act === 'amend' ? 'primary' : 'danger') + '" data-act="pa-confirm" data-id="' + esc(p.id) + '">' + (PA_UI.act === 'amend' ? 'Send for amendment' : 'Reject PO') + '</button><button class="btn" data-act="pa-cancel">Cancel</button>';
    else bar += (ok ? '<button class="btn primary" data-act="pa-approve" data-id="' + esc(p.id) + '">Approve</button><button class="btn" data-act="pa-open" data-a="amend" data-id="' + esc(p.id) + '">Amend</button><button class="btn danger" data-act="pa-open" data-a="reject" data-id="' + esc(p.id) + '">Reject</button>' : '') + '<button class="btn ghost" data-act="po-print" data-id="' + esc(p.id) + '">Print</button>';
    bar += '</div>';
    const hist = (p.amend_log || []).length ? '<div class="tbl-wrap" style="margin-top:12px"><table><tr><th>Amendment</th><th>By</th><th>Date</th></tr>' + p.amend_log.map(x => '<tr><td>' + esc(x.remark) + '</td><td>' + esc(x.by) + '</td><td>' + fmtDT(x.at) + '</td></tr>').join('') + '</table></div>' : '';
    const moq = (p.moq_log || []).length ? '<div class="tbl-wrap" style="margin-top:12px"><table><tr><th>Item Code</th><th class="num">Net Requirement</th><th class="num">Ordered (MOQ)</th><th class="num">Extra</th><th>Reason</th><th>By</th></tr>' + p.moq_log.map(x => '<tr><td>' + esc(x.material) + '</td><td class="num">' + qtyFmt(x.net) + '</td><td class="num">' + qtyFmt(x.moq) + '</td><td class="num">' + qtyFmt(x.extra) + '</td><td>' + esc(x.reason) + '</td><td>' + esc(x.by) + '</td></tr>').join('') + '</table></div>' : '';
    const revQ = p.revised_from && (p.qty_changes || []).length ? '<div class="tbl-wrap" style="margin-bottom:12px"><table class="nopage"><tr><th>Amends PO</th><th>Item Code</th><th>Item Name</th><th>Job Card</th><th class="num">Old Qty</th><th class="num">New Qty</th><th>Reason</th></tr>' +
      p.qty_changes.map(x => '<tr><td><b>' + esc(p.revised_from) + '</b></td><td>' + esc(x.material) + '</td><td>' + esc((matBy(x.material) || {}).name || '') + '</td><td>' + esc(x.jc_no || '') + '</td><td class="num">' + qtyFmt(x.from) + '</td><td class="num"><b>' + qtyFmt(x.to) + '</b></td><td>' + esc(p.revise_reason || '') + '</td></tr>').join('') + '</table></div>' : '';
    const rev = p.revised_from && (p.price_changes || []).length ? '<div class="tbl-wrap" style="margin-bottom:12px"><table class="nopage"><tr><th>Replaces PO</th><th>Item Code</th><th>Item Name</th><th class="num">Old Rate</th><th class="num">New Rate</th><th>Reason</th></tr>' +
      (p.price_changes || []).map(x => '<tr><td><b>' + esc(p.revised_from) + '</b></td><td>' + esc(x.material) + '</td><td>' + esc((matBy(x.material) || {}).name || '') + '</td><td class="num">' + esc(x.from) + '</td><td class="num"><b>' + esc(x.to) + '</b></td><td>' + esc(p.revise_reason || '') + '</td></tr>').join('') + '</table></div>' : '';
    const mats = new Set((p.lines || []).map(l => norm(l.material)));
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const corr = []; Store.all('job_cards').forEach(j => (j.corrections || []).forEach(c => { if (c.at >= since) { const ch = (c.changes || []).filter(t => Array.from(mats).some(m => norm(t).includes(m))); if (ch.length) corr.push({ j, c, ch }); } }));
    const reqs = typeof activeReqs === 'function' ? activeReqs().filter(r => mats.has(norm(r.material))) : [];
    const why = (corr.length || reqs.length) ? '<div class="tbl-wrap" style="margin-top:12px"><table class="nopage"><tr><th>Demand from</th><th>Reference</th><th>What</th><th>By</th><th>When</th></tr>' +
      reqs.map(r => '<tr><td>Manual requirement</td><td>' + esc(r.no) + '</td><td>' + esc(r.material) + ' × ' + qtyFmt(r.qty) + (r.purpose ? ' · ' + esc(r.purpose) : '') + (r.note ? ' · ' + esc(r.note) : '') + '</td><td>' + esc(r.by || r.created_by || '') + '</td><td class="nowrap">' + fmtDT(r.at || r.created_at) + '</td></tr>').join('') +
      corr.map(x => '<tr><td>Job card correction</td><td>' + esc(x.j.no) + '</td><td>' + esc(x.ch.join('; ')) + '<div class="small muted">' + esc(x.c.note || '') + '</div></td><td>' + esc(x.c.by) + '</td><td class="nowrap">' + fmtDT(x.c.at) + '</td></tr>').join('') + '</table></div>' : '';
    setMain(bar + revQ + rev + '<div class="card po2-card">' + poDocHtml(p) + '</div>' + moq + why + hist);
    const r = $('#paRem'); if (r) r.focus();
  }
};
ACTIONS['pa-view'] = el => { PA_UI.view = el.dataset.id; PA_UI.id = null; VIEWS.poapproval.render(); };
ACTIONS['pa-back'] = () => { PA_UI.view = null; PA_UI.id = null; VIEWS.poapproval.render(); };
ACTIONS['pa-approve'] = async el => {
  if (el && el.disabled) return; if (el) el.disabled = true;
  try { await jcFresh(); } catch (e) { }   // latest cloud copy: the need may already be covered by another PO
  if (el) el.disabled = false;
  const p = Store.get('purchase_orders', el.dataset.id);
  if (!p || p.approval !== 'Pending' || p.cancelled) { flash('This PO is no longer waiting for approval.', 'err'); VIEWS.poapproval.render(); return; }
  if (!canApprovePo(p)) { flash(poWhyNot(p), 'err'); return; }
  if (p.revised_from && (p.price_changes || []).length && !isSuperAdmin()) { flash('A price revision is approved by the CEO (Super Admin).', 'err'); return; }
  // the rate on the PO is the approved item price as of now
  const noPrice = p.lines.filter(l => !(matPrice(l.material) > 0)).map(l => l.material);
  if (noPrice.length) { flash(esc(noPrice.join(', ')) + ': no approved price — approve the price first (Purchase › Price Approval).', 'err'); return; }
  if (p.expected && p.expected < todayYmd()) { flash('Expected delivery date ' + fmtD(p.expected) + ' is already past — send the PO back for amendment with the right date.', 'err'); return; }
  const repriced = []; p.lines.forEach(l => { const mp = matPrice(l.material); if (Math.abs(mp - num(l.rate)) > 1e-9) { repriced.push(l.material + ' ₹' + money(l.rate) + ' → ₹' + money(mp)); l.rate = mp; } });
  // the quantity must still be needed (another PO or stock may have covered it since it was raised)
  const net = {}; netReqRows(null, p.id).forEach(r => { net[norm(r.material)] = r.net; });
  const moq = {}; (p.moq_log || []).forEach(x => { moq[norm(x.material)] = Math.max(moq[norm(x.material)] || 0, num(x.moq)); });
  const byMat = {}; p.lines.forEach(l => { byMat[norm(l.material)] = (byMat[norm(l.material)] || 0) + num(l.qty); });
  const over = Object.keys(byMat).map(k => ({ k, qty: byMat[k], cap: roundUom((matBy(k) || {}).uom, Math.max(net[k] || 0, moq[k] || 0)) })).filter(x => x.qty > x.cap + 1e-6);
  if (over.length && !p.test) { flash(over.map(x => esc((matBy(x.k) || {}).code || x.k) + ': PO qty ' + qtyFmt(x.qty) + ' but only ' + qtyFmt(x.cap) + ' is needed now (covered by stock or another PO)').join('; ') + ' — amend or reject.', 'err'); return; }
  if (repriced.length) audit('po.repriced', p.no, 'at approval: ' + repriced.join(', '));
  poMarkApproved(p); flash(esc(p.no) + ' approved.' + (repriced.length ? ' Rates updated to the approved item price.' : '')); PA_UI.view = null; VIEWS.poapproval.render();
};
// PO approved: job card PO quantities go up and the vendor gets the PO on WhatsApp
function poJcRaise(p, sign) { (p.lines || []).forEach(l => { if (!l.jc_no) return; const j = jcBy(l.jc_no); if (!j) return; const jl = (j.lines || []).find(x => norm(x.material) === norm(l.material)); if (jl) { jl.po_raised = Math.max(0, num(jl.po_raised) + sign * num(l.qty)); Store.put('job_cards', j); } }); }
// the approved PO goes to the vendor's email with the PDF; purchase is always in CC
const purchaseCc = () => String(settings().purchase_cc || settings().email || '').trim().toLowerCase();
async function poMailVendor(p, resend) {
  if (!CLOUD || !SB) return;
  const v = vendorBy(p.vendor) || {}; const to = String(v.email || '').trim().toLowerCase();
  if (!to) { if (resend) flash(esc(p.vendor) + ' has no email ID — the PO went on WhatsApp only.', 'err'); return; }
  const s = settings(); const co = s.company || 'Zooto Fashion Pvt Ltd';
  const total = (p.lines || []).reduce((a, l) => a + num(l.qty) * num(l.rate) * (1 + num(l.gst) / 100), 0);
  const chg = (p.qty_changes || []).map(x => '  ' + ((matBy(x.material) || {}).name || x.material) + ': ' + qtyFmt(x.from) + ' -> ' + qtyFmt(x.to) + ' ' + ((p.lines || []).find(l => norm(l.material) === norm(x.material)) || {}).uom).join('\n') ||
    (p.price_changes || []).map(x => '  ' + ((matBy(x.material) || {}).name || x.material) + ': rate ' + x.from + ' -> ' + x.to).join('\n');
  const body = 'Dear ' + (v.name || p.vendor) + ',\n\n' + (p.revised_from ? 'Our Purchase Order ' + p.revised_from + ' has been AMENDED. This is the new Purchase Order ' + p.no + ', which replaces ' + p.revised_from + ' (that PO stands cancelled). Please supply only as per this new PO.\n' + (chg ? '\nChanges:\n' + chg + '\n' : '') + '\n' : '') +
    'Please find attached our Purchase Order ' + p.no + ' dated ' + fmtD(p.date) + '.\n\nTotal value: Rs ' + money(total) + ' (incl. GST)\nDelivery by: ' + fmtD(p.expected) + '\n\n' +
    'Please confirm receipt and mention the PO number on your invoice and delivery challan.\n\nRegards,\nPurchase Department\n' + co + (purchaseCc() ? '\n' + purchaseCc() : '');
  const mq = Store.put('mail_queue', { id: uid(), to, cc: purchaseCc(), subject: (p.revised_from ? 'Amended Purchase Order ' + p.no + ' (replaces ' + p.revised_from + ')' : 'Purchase Order ' + p.no) + ' — ' + co, body, ref: p.no, name: co + ' — Purchase', reply_to: purchaseCc(), from: purchaseCc(), attach_pdf: true, status: 'queued', at: nowIso(), by: ME.name });
  p.mail_id = mq.id; Store.put('purchase_orders', p);
  try {
    const pdf = await waPdf('po', p.id);
    await mailSend(mq.id, resend, { pdf, pdf_name: String(p.no || 'Purchase_Order').replace(/[^A-Za-z0-9_-]/g, '_') + '.pdf' });
    const m2 = Store.get('mail_queue', mq.id) || {}; if (m2.status === 'sent' && !resend) flash('PO ' + esc(p.no) + ' mailed to ' + esc(to) + (purchaseCc() ? ' (CC ' + esc(purchaseCc()) + ')' : '') + '.');
  } catch (e) {
    // never leave it as "queued" with no reason: the PO's Mail to vendor button sends it again
    const m3 = Store.get('mail_queue', mq.id); if (m3 && m3.status === 'queued') { m3.status = 'failed'; m3.error = 'PDF / send failed: ' + String(e.message || e).slice(0, 200); Store.put('mail_queue', m3); }
    flash('PO ' + esc(p.no) + ' approved, but the mail did not go: ' + esc(e.message) + ' — use ✉ Mail to vendor on the PO.', 'err');
  }
}
// a cancelled PO that the vendor already had: the vendor is told by mail (purchase in CC), so nothing is supplied against it
// some lines of an approved PO cancelled (their job card was cancelled): the vendor is told which items not to supply.
// CC: purchase + the brand's merchant(s) of the order.
async function poLineCancelMail(p, hit, o) {
  if (!CLOUD || !SB) return '';
  const v = vendorBy(p.vendor) || {}; const to = String(v.email || '').trim().toLowerCase();
  if (!to) return 'no email ID for ' + p.vendor;
  const co = settings().company || 'Zooto Fashion Pvt Ltd';
  const bp = typeof brandPeople === 'function' ? brandPeople((o && (o.customer_name || o.brand)) || '') : {};
  const want = [bp.merchant, bp.junior].filter(Boolean);
  const merch = Store.all('users').filter(u => u.active !== false && u.email && (want.some(w => norm(u.doer) === norm(w)) || (!want.length && o && norm(u.name) === norm(o.created_by || '')))).map(u => String(u.email).trim().toLowerCase());
  const cc = Array.from(new Set([purchaseCc()].concat(merch).filter(x => x && x !== to))).join(',');
  const lines = hit.map((x, i) => { const m = matBy(x.l.material) || {}; return (i + 1) + '. ' + (m.code || x.l.material) + ' — ' + (m.name || '') + ' — ' + qtyFmt(x.pen) + ' ' + (x.l.uom || m.uom || '') + (x.l.jc_no ? ' (Job card ' + x.l.jc_no + ')' : ''); }).join('\n');
  const left = (p.lines || []).some((l, k) => !l.closed && poLinePending(p, l, k) > 1e-9);
  const body = 'Dear ' + (v.name || p.vendor) + ',\n\nPlease note that the following item(s) of our Purchase Order ' + p.no + ' dated ' + fmtD(p.date) + ' stand CANCELLED with immediate effect:\n\n' + lines +
    '\n\nKindly do not supply these item(s). ' + (left ? 'The other items of this PO remain as ordered — please supply them as per the PO.' : 'Nothing else is pending on this PO.') +
    ' If any of the cancelled material has already been dispatched, please contact us before delivery.\n\nPlease acknowledge by replying to this email.\n\nRegards,\nPurchase Department\n' + co + (purchaseCc() ? '\n' + purchaseCc() : '');
  const mq = Store.put('mail_queue', { id: uid(), to, cc, subject: 'Item(s) cancelled in Purchase Order ' + p.no + ' — ' + co, body, ref: p.no, name: co + ' — Purchase', reply_to: purchaseCc(), from: purchaseCc(), status: 'queued', at: nowIso(), by: ME.name, kind: 'po_line_cancel' });
  try {
    await waSynced();
    const { data, error } = await SB.functions.invoke('nx-mail', { body: { id: mq.id } });
    let msg = data && data.error; if (error) { msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (x) { } }
    return msg ? 'mail not sent (' + msg + ')' : 'mailed to ' + to + (cc ? ' (CC ' + cc + ')' : '');
  } catch (e) { return 'mail not sent (' + e.message + ')'; }
}
async function poCancelMail(p) {
  if (!CLOUD || !SB) return '';
  const v = vendorBy(p.vendor) || {}; const to = String(v.email || '').trim().toLowerCase();
  if (!to) return 'no email ID for ' + p.vendor;
  const co = settings().company || 'Zooto Fashion Pvt Ltd';
  const body = 'Dear ' + (v.name || p.vendor) + ',\n\nPlease note that our Purchase Order ' + p.no + ' dated ' + fmtD(p.date) + ' stands CANCELLED with immediate effect.\n\n' +
    'Kindly do not supply any material against this PO. If any material has already been dispatched, please contact us before delivery.\n\n' +
    'Please acknowledge by replying to this email.\n\nRegards,\nPurchase Department\n' + co + (purchaseCc() ? '\n' + purchaseCc() : '');
  const mq = Store.put('mail_queue', { id: uid(), to, cc: purchaseCc(), subject: 'Cancellation of Purchase Order ' + p.no + ' — ' + co, body, ref: p.no, name: co + ' — Purchase', reply_to: purchaseCc(), from: purchaseCc(), status: 'queued', at: nowIso(), by: ME.name });
  p.cancel_mail_id = mq.id; Store.put('purchase_orders', p);
  try {
    await waSynced();
    const { data, error } = await SB.functions.invoke('nx-mail', { body: { id: mq.id } });
    let msg = data && data.error; if (error) { msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (x) { } }
    return msg ? 'mail not sent (' + msg + ')' : 'mailed to ' + to + (purchaseCc() ? ' (CC ' + purchaseCc() + ')' : '');
  } catch (e) { return 'mail not sent (' + e.message + ')'; }
}
ACTIONS['po-mail'] = async el => { const p = Store.get('purchase_orders', el.dataset.id); if (!p || p.approval !== 'Approved' || !requirePerm('purchase', 'edit')) return; el.disabled = true; await poMailVendor(p, true); el.disabled = false; audit('po.mail', p.no, 'mailed to vendor again'); };
function poMarkApproved(p, how) {
  p.approval = 'Approved'; p.approved_by = ME.name; p.approved_at = nowIso(); Store.put('purchase_orders', p);
  poJcRaise(p, 1); audit(how || 'po.approve', p.no, p.vendor + (p.revised_from ? ' · replaces ' + p.revised_from : '')); waSend('po_approved', p.id); poMailVendor(p);
  if (!p.test) { try { poInwSync(p); } catch (e) { console.error(e); } }
}
ACTIONS['pa-open'] = el => { PA_UI.id = el.dataset.id; PA_UI.act = el.dataset.a; VIEWS.poapproval.render(); };
ACTIONS['pa-cancel'] = () => { PA_UI.id = null; PA_UI.act = null; VIEWS.poapproval.render(); };
ACTIONS['pa-confirm'] = el => {
  const p = Store.get('purchase_orders', el.dataset.id); if (!p || p.approval !== 'Pending' || p.cancelled) return;
  if (!canApprovePo(p)) { flash(poWhyNot(p), 'err'); return; }
  const rem = ($('#paRem') || { value: '' }).value.trim();
  if (!rem) { flash(PA_UI.act === 'amend' ? 'Write what needs to be amended.' : 'Write the reason for rejection.', 'err'); return; }
  if (PA_UI.act === 'amend') {
    // the approver amends the PO himself; it is approved when he saves it (it does not go back to the creator)
    p.approval = 'Amend'; p.amend_by = ME.name; p.amend_by_id = ME.id; p.amend_log = (p.amend_log || []).concat([{ remark: rem, by: ME.name, at: nowIso() }]);
    Store.put('purchase_orders', p); audit('po.amend', p.no, rem); PA_UI.id = null; PA_UI.act = null; PA_UI.view = null;
    go('po'); setTimeout(() => ACTIONS['po-edit']({ dataset: { id: p.id } }), 60); return;
  }
  p.approval = 'Rejected'; p.approved_by = ME.name; p.approved_at = nowIso(); p.reject_remark = rem;
  audit('po.reject', p.no, rem); flash(esc(p.no) + ' rejected.');
  // a rejected price revision puts the earlier PO back
  if (p.revised_from_id) { const old = Store.get('purchase_orders', p.revised_from_id); if (old && old.cancelled && old.superseded_by === p.no) { old.cancelled = false; old.cancel_reason = ''; old.superseded_by = ''; Store.put('purchase_orders', old); audit('po.revision_rejected', old.no, 'restored — ' + p.no + ' rejected'); } }
  Store.put('purchase_orders', p); PA_UI.id = null; PA_UI.act = null; PA_UI.view = null; VIEWS.poapproval.render();
};

/* ================= Vendor details dialog (PO form) ================= */
const VEN_REQ = [['gstin', 'GST No'], ['address', 'Address'], ['state', 'State'], ['mobile', 'Mobile No.'], ['email', 'Email ID']];
function vendorMissing(v) { return v ? VEN_REQ.filter(([k]) => !String(v[k] || '').trim()) : []; }
// email / mobile count only once checked: a mail delivered (no bounce) and a WhatsApp delivered. The server
// writes email_ok / mobile_ok (the browser cannot); a changed address no longer matches and needs a new check.
const venTen = m => String(m || '').replace(/\D/g, '').slice(-10);
const venEmailOk = v => !CLOUD || !!(v && v.email && norm(v.email_ok || '') === norm(v.email));
const venMobileOk = v => !CLOUD || !!(v && v.mobile && venTen(v.mobile_ok) === venTen(v.mobile));
const vendorVerified = v => !!v && !vendorMissing(v).length && venEmailOk(v) && venMobileOk(v);
const venOkChip = ok => ok ? ' <span class="ok-txt small">✓ verified</span>' : ' <span class="late-txt small">not verified</span>';
// checks the email and / or mobile that are not verified yet, both at once; returns '' or the reason
async function venVerify(v, email, mobile, busyEl) {
  const needE = !!email && !(v.email_ok && norm(v.email_ok) === norm(email)), needM = !!mobile && !(v.mobile_ok && venTen(v.mobile_ok) === venTen(mobile));
  if (!needE && !needM) return '';
  if (busyEl) busyEl.textContent = 'Checking ' + [needE ? 'email (a short mail, ~40 s)' : '', needM ? 'mobile (a WhatsApp, up to 45 s)' : ''].filter(Boolean).join(' and ') + '…';
  const [re, rm] = await Promise.all([needE ? verifyEmails([email], v.id).then(r => r[String(email).toLowerCase()] || { ok: false, reason: 'no answer' }) : null, needM ? verifyMobile(v.id, mobile) : null]);
  const bad = [];
  if (re) { if (re.ok) { v.email_ok = String(email).toLowerCase(); v.email_ok_at = nowIso(); } else { bad.push('Email: ' + re.reason); audit('vendors.email_rejected', v.name, email + ' · ' + re.reason); } }
  if (rm) { if (rm.ok) { v.mobile_ok = venTen(mobile); v.mobile_ok_at = nowIso(); } else { bad.push('Mobile: ' + rm.reason); audit('vendors.mobile_rejected', v.name, mobile + ' · ' + rm.reason); } }
  if (!bad.length) audit('vendors.verified', v.name, [re ? 'email ' + email : '', rm ? 'mobile ' + mobile : ''].filter(Boolean).join(', '));
  return bad.join(' · ');
}
function vendorDialog(v, done) {
  // name, address, city, state and PIN come only from the GST portal (by the GST No); only email and mobile are typed
  const old = $('#venDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'venDlg'; d.className = 'dlg-back';
  const ro = (l, val) => '<tr><td class="k">' + l + '</td><td class="v">' + (val ? esc(val) : '<span class="muted small">comes from the GST portal on save</span>') + '</td></tr>';
  d.innerHTML = '<div class="dlg"><div class="dlg-h">' + esc(v.name) + '</div><table class="jckv">' +
    '<tr><td class="k">GST No *</td><td class="v">' + (v.gstin && !gstinError(v.gstin) ? '<b>' + esc(v.gstin) + '</b><input type="hidden" data-vd="gstin" value="' + esc(v.gstin) + '">' : '<input data-vd="gstin" value="' + esc(v.gstin || '') + '" style="text-transform:uppercase" maxlength="15">') + '</td></tr>' +
    ro('Address', v.address) + ro('City', v.city) + ro('State', v.state) + ro('PIN', v.pin) +
    '<tr><td class="k">Mobile No. *</td><td class="v"><input data-vd="mobile" value="' + esc(v.mobile || '') + '" inputmode="numeric" maxlength="10"></td></tr>' +
    '<tr><td class="k">Email ID *</td><td class="v"><input data-vd="email" value="' + esc(v.email || '') + '"></td></tr>' +
    '</table><div class="small muted" style="margin-top:6px">Email: ' + venOkChip(venEmailOk(v)).trim() + ' · Mobile: ' + venOkChip(venMobileOk(v)).trim() + '. A PO can be raised only after both are checked: a mail is sent to the email and a WhatsApp to the mobile; if either does not reach, it is not saved.</div>' +
    '<div class="dlg-f"><span id="vdMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-vd-cancel>Cancel</button><button class="btn primary" data-vd-save>Check &amp; Save</button></div></div>';
  document.body.appendChild(d);
  const first = ['gstin', 'mobile', 'email'].map(k => $('[data-vd="' + k + '"]', d)).find(i => i && i.type !== 'hidden' && !i.value.trim()); if (first) first.focus();
  d.addEventListener('click', async ev => {
    if (ev.target.closest('[data-vd-cancel]')) { d.remove(); return; }
    const btn = ev.target.closest('[data-vd-save]'); if (!btn || btn.disabled) return;
    const val = { gstin: $('[data-vd="gstin"]', d).value.trim().toUpperCase(), mobile: $('[data-vd="mobile"]', d).value.trim(), email: $('[data-vd="email"]', d).value.trim().toLowerCase() };
    const bad = !val.gstin ? 'Enter the GST No.' : gstinError(val.gstin) || (!val.mobile ? 'Enter the mobile no.' : mobileError(val.mobile)) || (!val.email ? 'Enter the email ID.' : emailSyntaxError(val.email));
    if (bad) { $('#vdMsg', d).textContent = bad; return; }
    const cur = vendorBy(v.name);
    btn.disabled = true;
    // the GST portal fills what is missing (or all of it when the GST No is new)
    if (val.gstin !== String(cur.gstin || '').toUpperCase() || !cur.address || !cur.state || !cur.pin) {
      $('#vdMsg', d).textContent = 'Getting the details from the GST portal…';
      const { err, d: g } = await gstLookup(val.gstin);
      if (err || !g) { btn.disabled = false; $('#vdMsg', d).textContent = 'GST portal: ' + (err || 'no details') + ' — check the GST No.'; return; }
      if (g.cancelled) { btn.disabled = false; $('#vdMsg', d).textContent = 'This GST No is ' + (g.status || 'not active') + ' — a PO cannot be raised on it.'; return; }
      Object.assign(val, { address: g.address || '', city: g.city || '', state: g.state || gstState(val.gstin), pin: g.pincode || '', pan: g.pan || gstPan(val.gstin), gst_status: g.status || '', gst_checked_at: nowIso(), gst_checked_by: ME.name });
    }
    // email and mobile are kept only when they are reached: a mail with no bounce, a WhatsApp delivered
    const why = await venVerify(cur, val.email, val.mobile, $('#vdMsg', d)); btn.disabled = false;
    if (why) { $('#vdMsg', d).textContent = 'Not saved — ' + why + '. Enter a working email ID / WhatsApp number.'; return; }
    Object.assign(cur, val); Store.put('vendors', cur); audit('vendor.edit', cur.name, 'details completed from PO (GST portal + checked email / mobile)');
    d.remove(); flash(esc(cur.name) + ' updated.'); if (done) done(cur);
  });
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape') d.remove(); if (ev.key === 'Enter') { ev.preventDefault(); $('[data-vd-save]', d).click(); } });
}
document.addEventListener('change', e => {
  if (e.target.id !== 'npVen') return;
  const v = vendorBy(e.target.value);
  if (!v && e.target.value) flash(esc(e.target.value) + ' is not in the Vendors master — add it in Purchase › Vendors first.', 'err');
  if (v && (vendorMissing(v).length || !vendorVerified(v))) vendorDialog(v);
});

/* ================= Attach control ================= */
// A clear drop-zone style picker: paper-clip + "Attach …" when empty, thumbnail + "Change" when filled.
function attachBox(attrs, src, label) {
  const box = '<label class="attach' + (src ? ' has' : '') + '">' + (src ? docThumb(src) + '<span class="attach-t">Change</span>' : '<span class="attach-i">&#128206;</span><span class="attach-t">' + esc(label || 'Attach file') + '</span>') + '<input type="file" ' + attrs + ' style="display:none"></label>';
  // image boxes also get a Camera button: a phone connected as a webcam (USB) or the laptop camera
  return /accept="[^"]*image/.test(attrs) ? '<span class="attach-wrap">' + box + '<button type="button" class="btn sm cam-btn" data-act="cam-open" title="Take a photo with a camera (phone as webcam)">&#128247; Camera</button>' +
    (CLOUD ? '<button type="button" class="btn sm cam-btn" data-act="phone-cam" data-lbl="' + esc(label || 'Photo') + '" title="Take the photo on your phone (Nexus Camera app)">&#128241; Phone</button>' : '') + '</span>' : box;
}

/* ================= Phone camera (cam.html) ================= */
// The laptop asks, the same user's phone (Nexus Camera, cam.html) takes the photo, and it lands in this attach box.
// Requests and photos live in table nx_cam, readable only by their own user.
const camUrl = () => new URL('cam.html', location.href).href;
function loadQr() { return window.qrcode ? Promise.resolve() : new Promise(ok => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; sc.onload = ok; sc.onerror = ok; document.head.appendChild(sc); }); }
ACTIONS['phone-cam'] = async el => {
  const input = el.closest('.attach-wrap') && el.closest('.attach-wrap').querySelector('input[type=file]'); if (!input || !SB) return;
  const { data: ses } = await SB.auth.getSession(); const uid = ses && ses.session && ses.session.user.id; if (!uid) { flash('Sign in again to use the phone camera.', 'err'); return; }
  const cv = curView().v; const navIt = NAV.reduce((a, g) => a.concat(g.items || []), []).find(x => x.v === cv); const where = navIt ? navIt.l : ''; const label = (el.dataset.lbl || 'Photo') + (where ? ' · ' + where : '');
  const { data: rq, error } = await SB.from('nx_cam').insert({ kind: 'req', label: label.slice(0, 120) }).select('id').single();
  if (error) { flash('Phone camera: ' + esc(error.message), 'err'); return; }
  const old = $('#pcDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'pcDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg pc"><div class="dlg-h">&#128241; Take the photo on your phone</div>' +
    '<div class="pc-wait"><span class="pc-spin"></span> Waiting for the phone… <b>' + esc(el.dataset.lbl || 'Photo') + '</b></div>' +
    '<div class="pc-help"><div id="pcQr" class="pc-qr"></div><div class="small">Open <b>Nexus Camera</b> on your phone and sign in with the same login. First time: scan this code or open<br><a href="' + esc(camUrl()) + '" target="_blank">' + esc(camUrl()) + '</a><br>then <i>Add to Home screen</i> so it is one tap next time.</div></div>' +
    '<div class="dlg-f"><span id="pcMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-pc="x">Cancel</button></div></div>';
  document.body.appendChild(d);
  loadQr().then(() => { try { if (!window.qrcode) return; const q = window.qrcode(0, 'M'); q.addData(camUrl()); q.make(); const box = $('#pcQr', d); if (box) box.innerHTML = q.createImgTag(4, 8); } catch (e) { } });
  let done = false;
  const ch = SB.channel('pc-' + rq.id).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'nx_cam', filter: 'uid=eq.' + uid }, async p => {
    if (done || p.new.kind !== 'photo' || p.new.req_id !== rq.id) return; done = true;
    $('.pc-wait', d).innerHTML = '<span class="pc-spin"></span> Photo received — attaching…';
    const { data: row } = await SB.from('nx_cam').select('img').eq('id', p.new.id).single();
    const img = row && row.img; if (!img) { $('#pcMsg', d).textContent = 'The photo could not be read — try again.'; done = false; return; }
    const bin = atob(img.split(',')[1]); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const dt = new DataTransfer(); dt.items.add(new File([u8], 'phone-' + Date.now() + '.jpg', { type: 'image/jpeg' }));
    finish(); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    SB.from('nx_cam').delete().in('id', [rq.id, p.new.id]).then(() => {});
    flash('Photo from the phone attached.');
  }).subscribe();
  const finish = () => { SB.removeChannel(ch); d.remove(); };
  d.addEventListener('click', ev => { const b = ev.target.closest('[data-pc]'); if (b && b.dataset.pc === 'x') { finish(); if (!done) SB.from('nx_cam').delete().eq('id', rq.id).then(() => {}); } });
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape') { finish(); if (!done) SB.from('nx_cam').delete().eq('id', rq.id).then(() => {}); } });
};

// Photos sent from the phone without a request (no "Phone" button pressed) go into the photo box that is open:
// Item Creation's photo, else the only empty photo box on the screen.
let CAM_LISTEN = null;
async function camListen() {
  if (CAM_LISTEN || !CLOUD || !SB) return; CAM_LISTEN = 'starting';
  const { data: ses } = await SB.auth.getSession(); const uid = ses && ses.session && ses.session.user.id; if (!uid) { CAM_LISTEN = null; return; }
  CAM_LISTEN = SB.channel('cam-free-' + uid).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'nx_cam', filter: 'uid=eq.' + uid }, async p => {
    if (p.new.kind !== 'photo' || p.new.req_id) return;
    const vis = i => !!(i && i.closest('.attach-wrap') && i.closest('.attach-wrap').offsetParent);
    let target = curView().v === 'itemcreate' ? $('#icPhoto') : null;
    if (!vis(target)) { const empty = $$('.attach-wrap input[type=file]').filter(i => vis(i) && /image/.test(i.accept || '') && !i.closest('.attach').classList.contains('has')); target = empty.length === 1 ? empty[0] : null; }
    if (!target) { flash('Photo from the phone not attached — open the screen with the photo box first.', 'err'); SB.from('nx_cam').delete().eq('id', p.new.id).then(() => {}); return; }
    const { data: row } = await SB.from('nx_cam').select('img').eq('id', p.new.id).single();
    if (!row || !row.img) return;
    const bin = atob(row.img.split(',')[1]); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const dt = new DataTransfer(); dt.items.add(new File([u8], 'phone-' + Date.now() + '.jpg', { type: 'image/jpeg' }));
    target.files = dt.files; target.dispatchEvent(new Event('change', { bubbles: true }));
    SB.from('nx_cam').delete().eq('id', p.new.id).then(() => {});
    flash('Photo from the phone attached.');
  }).subscribe();
}

/* ================= Camera capture ================= */
// Opens a live camera (any webcam the computer sees, including a phone in USB webcam mode), captures a photo and
// hands it to the attach box's file input as if the file had been chosen, so every screen works unchanged.
const CAM_KEY = 'nexus2_cam';
ACTIONS['cam-open'] = async el => {
  const input = el.closest('.attach-wrap') && el.closest('.attach-wrap').querySelector('input[type=file]'); if (!input) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { flash('This browser cannot open a camera here.', 'err'); return; }
  const old = $('#camDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'camDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg cam"><div class="dlg-h">Camera</div><div class="cam-bar"><select id="camDev"><option>Opening camera…</option></select></div>' +
    '<div class="cam-view"><video id="camVid" autoplay playsinline muted></video><img id="camShot" class="hidden"></div>' +
    '<div class="dlg-f"><span id="camMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-cam="x">Cancel</button><button class="btn hidden" data-cam="again">Retake</button><button class="btn primary" data-cam="snap">Capture</button><button class="btn primary hidden" data-cam="use">Use photo</button></div></div>';
  document.body.appendChild(d);
  const vid = $('#camVid', d), sel = $('#camDev', d), shot = $('#camShot', d); let stream = null, blob = null;
  const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
  const close = () => { stop(); d.remove(); };
  const start = async id => {
    stop(); $('#camMsg', d).textContent = '';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: Object.assign({ width: { ideal: 1920 }, height: { ideal: 1080 } }, id ? { deviceId: { exact: id } } : { facingMode: 'environment' }), audio: false });
      vid.srcObject = stream; const cur = stream.getVideoTracks()[0].getSettings().deviceId || id || '';
      try { localStorage.setItem(CAM_KEY, cur); } catch (e) { }
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'videoinput');
      sel.innerHTML = cams.map((c, k) => '<option value="' + esc(c.deviceId) + '"' + (c.deviceId === cur ? ' selected' : '') + '>' + esc(c.label || 'Camera ' + (k + 1)) + '</option>').join('');
    } catch (e) { $('#camMsg', d).textContent = e.name === 'NotAllowedError' ? 'Allow the camera in the browser (camera icon in the address bar).' : e.name === 'NotFoundError' ? 'No camera found — connect the phone in webcam mode.' : 'Camera: ' + e.message; }
  };
  sel.addEventListener('change', () => start(sel.value));
  d.addEventListener('click', ev => {
    const b = ev.target.closest('[data-cam]'); if (!b) return; const k = b.dataset.cam;
    if (k === 'x') close();
    if (k === 'snap') {
      if (!stream || !vid.videoWidth) return; const cv = document.createElement('canvas'); cv.width = vid.videoWidth; cv.height = vid.videoHeight; cv.getContext('2d').drawImage(vid, 0, 0);
      cv.toBlob(bl => { blob = bl; shot.src = URL.createObjectURL(bl); shot.classList.remove('hidden'); vid.classList.add('hidden');
        ['snap'].forEach(x => $('[data-cam=' + x + ']', d).classList.add('hidden')); ['again', 'use'].forEach(x => $('[data-cam=' + x + ']', d).classList.remove('hidden')); }, 'image/jpeg', 0.9);
    }
    if (k === 'again') { blob = null; shot.classList.add('hidden'); vid.classList.remove('hidden'); $('[data-cam=snap]', d).classList.remove('hidden'); ['again', 'use'].forEach(x => $('[data-cam=' + x + ']', d).classList.add('hidden')); }
    if (k === 'use' && blob) {
      const f = new File([blob], 'camera-' + Date.now() + '.jpg', { type: 'image/jpeg' }); const dt = new DataTransfer(); dt.items.add(f);
      input.files = dt.files; close(); input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); });
  let last = ''; try { last = localStorage.getItem(CAM_KEY) || ''; } catch (e) { }
  await start(last); if (!stream && last) await start('');
};

/* ================= GRN number (reserved at gate entry) ================= */
function reserveGrnNo() {
  const co = (settings().company_code || 'ZF').toUpperCase();
  const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  const head = co + '/GRN/' + y + '-' + String((y + 1) % 100).padStart(2, '0') + '/';
  const nos = Store.all('grns').map(g => g.no).concat(Store.all('inwards').map(i => i.grn_no));
  const max = nos.reduce((m, n) => n && n.startsWith(head) ? Math.max(m, parseInt(n.slice(head.length), 10) || 0) : m, 0);
  return head + String(max + 1).padStart(4, '0');
}

/* ================= Stage of a gate entry ================= */
// Gate entry → Invoice approval → QC (QC categories) → Merchant approval (QC mismatch) → GRN
function inwardQcState(i) {
  const qs = i.qc || [];
  if (qs.some(q => !q.result)) return { ok: false, label: 'QC pending' };
  if (qs.some(q => q.result === 'Mismatch' && !q.m_status)) return { ok: false, label: 'Merchant approval pending' };
  return { ok: true, label: qs.length ? 'QC done' : 'No QC needed' };
}
function inwardStage(i) {
  if (i.status === 'GRN Done') return 'GRN Done';
  if (i.status === 'GRN Hold') return 'GRN on hold — approval';
  if (i.status === 'Invoice Rejected' || i.inv_status === 'Rejected') return 'Invoice Rejected';
  if (i.inv_status === 'Hold') return 'Invoice on Hold';
  if (i.inv_status !== 'Approved') return 'Invoice Approval Pending';
  const q = inwardQcState(i);
  return q.ok ? 'Ready for GRN' : q.label;
}
const invApproved = i => i.status === 'Pending GRN' && i.inv_status === 'Approved';

/* ================= Gate entry (Invoice / Sample) ================= */
const INW_UI = { form: false, bt: 'Invoice', ven: '', po: '', f: {}, photo: '', qcDoc: '', req: '', item: '' };
// A sample can be of anything — a consumable too — so it belongs to no brand and no merchant.
// The person who asked for it is named on the gate entry, and the invoice approval is his alone.
function inwIsSample(i) { return (i.bill_type || 'Invoice') === 'Sample'; }
// A sample comes without a PO. Everything after the gate works on a PO, so one line is made up
// for it — the item the sample is of, for the invoice qty. It is never saved as a PO.
function samplePo(iw) {
  const m = matBy(iw.sample_item) || {};
  return { id: 'SMP-' + iw.id, no: '', vendor: iw.vendor, approval: 'Approved', sample: true,
    lines: [{ material: iw.sample_item, uom: m.uom || '', qty: num(iw.qty), received: 0, rejected: 0, jc_no: '', brand: '' }] };
}
const inwIsRgp = i => (i.bill_type || '') === 'RGP';
const inwNoPo = i => inwIsRgp(i) || (inwIsSample(i) && !String(i.po_no || '').trim());
// the made-up PO of a gate entry without one: the RGP's items, or the sample's item
const noPoOf = iw => inwIsRgp(iw) ? rgpPo(iw) : samplePo(iw);
const grnPoOf = iw => !iw ? null : inwNoPo(iw) ? noPoOf(iw) :  (Store.all('purchase_orders').find(x => norm(x.no) === norm(iw.po_no)) || null);
const grnPoKey = i => String(i.po_no || '').trim() || 'SAMPLE';
function inwApprover(i) { return inwIsSample(i) ? (i.req_by || '') : ''; }
function canApproveInward(i) { const who = inwApprover(i); return who ? (isSuperAdmin() || norm(who) === norm(ME.name) || (ME.doer && norm(who) === norm(ME.doer))) : canApproveInvoice(); }
function inwUserNames() { return Store.all('users').filter(u => u.active !== false && u.name).map(u => u.name).sort((a, b) => a.localeCompare(b)); }
function inwWaiting(x) { return x.status === 'Pending GRN' && !['Approved', 'Rejected'].includes(x.inv_status); }
function mySampleInwards() { return !ME ? [] : Store.all('inwards').filter(x => inwWaiting(x) && inwIsSample(x) && x.req_by && (norm(x.req_by) === norm(ME.name) || (ME.doer && norm(x.req_by) === norm(ME.doer)))); }
function inwMayAct(i) {
  if (!canApproveInward(i)) { flash(inwApprover(i) ? 'Only ' + esc(inwApprover(i)) + ', who asked for this sample, can act on it.' : 'Only an invoice approver can act on this invoice.', 'err'); return false; }
  if (!inwApprover(i) && !requirePerm('purchase', 'edit')) return false;
  return true;
}
VIEWS.inward = {
  mod: 'store', render() {
    const edit = can('store', 'edit'); const U = INW_UI; const F = U.f;
    let h = '<div class="toolbar"><span class="grow"></span>' + (edit ? '<button class="btn ' + (U.form ? '' : 'primary') + '" data-act="inw-new">' + (U.form ? 'Close' : '+ Gate Entry') + '</button>' : '') + '</div>';
    if (U.form && edit && U.bt === 'RGP') h += rgpGateHtml(seg('inwBt', ['Invoice', 'Sample', 'RGP'], U.bt));
    else if (U.form && edit) {
      const vendors = Array.from(new Set(inwardPOs().map(p => p.vendor))).sort();   // vendors with an open approved PO that has no gate entry waiting
      const pos = U.ven ? inwardPOs(U.ven) : [];
      const qc = !!(vendorBy(U.ven) || {}).qc_required;
      const sel = (id, opts, val, ph, dis) => '<select id="' + id + '"' + (dis ? ' disabled' : '') + '><option value="">' + ph + '</option>' + opts.map(o => '<option' + (o === val ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>';
      const inp = (k, type) => '<input data-f="' + k + '"' + (type ? ' type="' + type + '"' + (type === 'number' ? ' min="0" step="any"' : '') : '') + ' value="' + esc(F[k] || '') + '" autocomplete="off">';
      const smp = U.bt === 'Sample';
      // a dropdown that shows the name but carries the code
      const selKV = (id, pairs, val, ph) => '<select id="' + id + '"><option value="">' + ph + '</option>' +
        pairs.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === val ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
      const smpVendors = Array.from(new Set(Store.all('vendors').map(v => String(v.name || '').trim()).filter(Boolean))).sort();
      const smpItems = Store.all('materials').map(m => [m.code, m.name || m.code]).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
      const left = [
        ['Bill Type', seg('inwBt', ['Invoice', 'Sample', 'RGP'], U.bt)],
        ['Vendor *', smp ? sel('inwVen', smpVendors, U.ven, 'Select vendor…')
          : sel('inwVen', vendors, U.ven, vendors.length ? 'Select vendor…' : 'No open PO')]
      ].concat(smp ? [] : [['PO Number *', sel('inwPo', pos.map(p => p.no), U.po, U.ven ? (pos.length ? 'Select PO…' : 'No PO available') : '—', !U.ven)]]).concat([
          [U.bt + ' No *', inp('bill_no')],
          [U.bt + ' Date *', inp('bill_date', 'date')],
          ['Inwarding Date', '<input value="' + fmtD(todayYmd()) + '" readonly>']
        ]).concat(smp ? [['Sample asked for by *', sel('inwReq', inwUserNames(), U.req, 'Select the person…')],
          ['Sample of item *', selKV('inwItem', smpItems, U.item, 'Select the item…')]] : []);
      const right = [[U.bt + ' Qty *', inp('qty', 'number')]]
        .concat(qc ? [['QC No *', inp('qc_no')], ['QC Report *', attachBox('id="inwQc" accept="image/*,application/pdf"', U.qcDoc, 'Attach QC report')]] : [])
        .concat([[U.bt + ' Photo *', attachBox('id="inwPhoto" accept="image/*,application/pdf"', U.photo, 'Attach the ' + U.bt.toLowerCase() + ' photo or PDF')], ['Remark', inp('remark')]]);
      h += '<div class="card"><div class="card-b"><div class="inwform">' + kvTable(left) + kvTable(right) + '</div>' + (typeof aiBillBox === 'function' ? aiBillBox(U) : '') +
        '</div><div class="card-f"><button class="btn primary" data-act="inw-save">Save</button><span id="niMsg" class="small"></span></div></div>';
    }
    const am = Store.all('inwards').filter(i => i.inv_status === 'Amend');
    if (am.length) h += '<h2>Sent back for amendment</h2><div class="tbl-wrap"><table class="bomflat"><tr><th>Gate Entry</th><th>Vendor</th><th>PO Number</th><th>Invoice No</th><th>Invoice Date</th><th class="num">Invoice Qty</th><th>Reason</th><th>Sent By</th><th>Sent At</th><th></th></tr>' +
      am.map(i => { const a = (i.amend_log || []).slice(-1)[0] || {}; return '<tr><td><b>' + esc(i.no) + '</b></td><td>' + esc(i.vendor) + '</td><td>' + esc(i.po_no) + '</td><td>' + esc(i.bill_no) + '</td><td>' + fmtD(i.bill_date) + '</td><td class="num">' + qtyFmt(i.qty) + '</td><td>' + esc(a.remark || '') + '</td><td>' + esc(a.by || '') + '</td><td class="nowrap">' + fmtDT(a.at) + '</td><td class="right">' + (edit ? '<button class="btn sm primary" data-act="inw-fix" data-id="' + esc(i.id) + '">Correct &amp; resend</button>' : '') + '</td></tr>'; }).join('') + '</table></div>';
    const rows = Store.all('inwards').slice().sort((a, b) => (b.at || b.date || '') < (a.at || a.date || '') ? -1 : 1);
    h += '<h2>Previous gate entry logs</h2><div class="tbl-wrap"><table><tr><th>Timestamp</th><th>Bill Type</th><th>Vendor</th><th>PO Number</th><th>Invoice No</th><th>Invoice Date</th><th class="num">Aging (Days)</th><th class="num">Invoice Qty</th><th>Asked for by</th><th>Sample item</th><th>Photo</th><th>Remark</th><th>GRN No</th><th>Stage</th></tr>' +
      (rows.length ? rows.map(i => { const ts = i.at || i.date; return '<tr><td>' + fmtDT(ts) + '</td><td>' + esc(i.bill_type || 'Invoice') + '</td><td>' + esc(i.vendor) + '</td><td>' + esc(i.po_no || i.rgp_no || '') + '</td><td>' + esc(i.bill_no || '') + '</td><td>' + fmtD(i.bill_date) + '</td><td class="num">' + Math.max(0, Math.floor((Date.now() - new Date(ts)) / 86400000)) + '</td><td class="num">' + qtyFmt(i.qty) + '</td><td>' + esc(i.req_by || '') + '</td><td>' + esc(i.sample_item || '') + '</td><td>' + (i.photo ? docThumb(i.photo) : phIcon('inwards', i.id)) + '</td><td>' + esc(i.remark || '') + '</td><td>' + esc(i.grn_no || '') + '</td><td>' + esc(inwardStage(i)) + '</td></tr>'; }).join('')
        : '<tr><td colspan="14" class="empty">No gate entries</td></tr>') + '</table></div>';
    const m = setMain(h);
    if (U.form && edit && U.bt === 'RGP') rgpGateBind(m);
    onSeg(e => { if (e.target.dataset.seg === 'inwBt') { U.bt = e.detail; Object.assign(U, { ven: '', po: '', req: '', item: '' }); VIEWS.inward.render(); } });
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'inwVen') { U.ven = t.value; U.po = ''; U.item = ''; VIEWS.inward.render(); }
      if (t.id === 'inwPo') { U.po = t.value; U.item = ''; VIEWS.inward.render(); }
      if (t.id === 'inwReq') U.req = t.value;
      if (t.id === 'inwItem') U.item = t.value;
      if (t.id === 'inwPhoto') readDoc(t.files[0], src => { U.photo = src; VIEWS.inward.render(); });   // a photo or a PDF of the bill
      if (t.id === 'inwQc') readDoc(t.files[0], src => { U.qcDoc = src; VIEWS.inward.render(); });
    });
    m.addEventListener('input', e => {
      if (e.target.dataset.f) F[e.target.dataset.f] = e.target.value;
    });
  }
};
// one dialog to correct a gate entry (bill no, date, value, item-wise qty): used by Store's "Correct & resend" and by the invoice approver's "Amend"
function inwEditDialog(i, title, okLabel, noteLabel, onSave) {
  const p = Store.all('purchase_orders').find(x => norm(x.no) === norm(i.po_no)) || { lines: [] };
  const old = $('#ieDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'ieDlg'; d.className = 'dlg-back';
  const bt = i.bill_type || 'Invoice';
  const lines = null;   // the gate entry carries one invoice qty, as before
  d.innerHTML = '<div class="dlg hx-dlg"><div class="dlg-h">' + esc(title) + '</div><table class="jckv">' +
    '<tr><td class="k">' + esc(bt) + ' No *</td><td class="v"><input data-ie="bill_no" value="' + esc(i.bill_no || '') + '"></td><td class="k">' + esc(bt) + ' Date *</td><td class="v"><input data-ie="bill_date" type="date" value="' + esc(i.bill_date || '') + '"></td></tr>' +
    '<tr><td class="k">Remark</td><td class="v" colspan="3"><input data-ie="remark" value="' + esc(i.remark || '') + '"></td></tr>' +
    (lines ? '' : '<tr><td class="k">' + esc(bt) + ' Qty *</td><td class="v"><input data-ie="qty" type="number" min="0" step="1" value="' + esc(i.qty) + '"></td><td></td><td></td></tr>') +
    '<tr><td class="k">' + esc(noteLabel) + ' *</td><td class="v" colspan="3"><textarea data-ie="note" rows="2"></textarea></td></tr></table>' +
    (lines ? '<div class="tbl-wrap hx-wrap"><table class="nopage nofilter"><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">PO Qty</th><th class="num">' + esc(bt) + ' Qty *</th></tr>' +
      lines.map((x, n) => { const l = p.lines[x.po_line] || {}; return '<tr><td><b>' + esc(x.material) + '</b></td><td>' + esc((matBy(x.material) || {}).name || '') + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td><input data-iel="' + n + '" type="number" min="0" step="any" class="right" style="width:110px" value="' + esc(x.inv_qty) + '"></td></tr>'; }).join('') + '</table></div>' : '') +
    '<div class="dlg-f"><span id="ieMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-ie-x>Cancel</button><button class="btn primary" data-ie-ok>' + esc(okLabel) + '</button></div></div>';
  document.body.appendChild(d); $('[data-ie="bill_no"]', d).focus();
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-ie-x]')) { d.remove(); return; }
    if (!ev.target.closest('[data-ie-ok]')) return;
    const g = k => ($('[data-ie="' + k + '"]', d) || { value: '' }).value.trim();
    const v = { bill_no: g('bill_no'), bill_date: g('bill_date'), remark: g('remark'), note: g('note') };
    const msg = t => { $('#ieMsg', d).textContent = t; };
    if (!v.bill_no) return msg(bt + ' No is required.'); if (!v.bill_date) return msg(bt + ' Date is required.'); if (!v.note) return msg(noteLabel + ' is required.');
    const dupe = sameBill(i.vendor, v.bill_no, i.id, i.po_no); if (dupe) return msg(sameBillMsg(dupe, v.bill_no));
    v.qty = num(g('qty')); if (v.qty <= 0) return msg(bt + ' Qty is required.');
    if ((i.lines || []).length) v.lines = [];   // an older item-wise entry becomes a plain one
    const r = onSave(v); if (r) return msg(r);
    d.remove();
  });
}
ACTIONS['inw-fix'] = el => {
  if (!requirePerm('store', 'edit')) return;
  const i = Store.get('inwards', el.dataset.id); if (!i || i.inv_status !== 'Amend') return;
  inwEditDialog(i, 'Correct ' + i.no, 'Resend for approval', 'What was corrected', v => {
    Object.assign(i, { bill_no: v.bill_no, bill_date: v.bill_date, qty: v.qty, remark: v.remark, inv_status: '' }); if (v.lines) i.lines = v.lines;
    i.amend_log = (i.amend_log || []).concat([{ at: nowIso(), by: ME.name, remark: v.note, stage: 'Corrected' }]);
    Store.put('inwards', i); audit('inward.corrected', i.no, v.note); flash(esc(i.no) + ' corrected and sent back for invoice approval.'); VIEWS.inward.render();
  });
};
ACTIONS['inw-new'] = () => { Object.assign(INW_UI, { form: !INW_UI.form, ven: '', po: '', f: {}, photo: '', qcDoc: '' }); VIEWS.inward.render(); };
ACTIONS['inw-save'] = () => {
  if (!requirePerm('store', 'edit')) return;
  const U = INW_UI, F = U.f; const vm = vendorBy(U.ven) || {}; const qc = !!vm.qc_required;
  const billNo = String(F.bill_no || '').trim();
  const smp = U.bt === 'Sample';
  let err = !U.ven ? 'Select the vendor.' : (!smp && !U.po) ? 'Select the PO number.' : !billNo ? U.bt + ' No is required.' : !F.bill_date ? U.bt + ' Date is required.'
    : (qc && !String(F.qc_no || '').trim()) ? 'QC No is required for this vendor.' : (qc && !U.qcDoc) ? 'Attach the QC report.'
      : !U.photo ? 'Attach the invoice photo or PDF.' : '';
  if (!err && !(num(F.qty) > 0)) err = U.bt + ' Qty is required.';
  if (!err && U.bt === 'Sample') err = !U.req ? 'Select who asked for the sample.' : !U.item ? 'Select which item the sample is of.' : '';
  if (!err && num(F.qty) !== Math.floor(num(F.qty))) err = 'Qty must be a whole number — no decimals.';
  F.qty = qWhole(F.qty);
  if (err) { $('#niMsg').innerHTML = '<span class="late-txt">' + esc(err) + '</span>'; return; }
  const dupe = sameBill(U.ven, billNo, null, smp ? '' : U.po); if (dupe) { $('#niMsg').innerHTML = '<span class="late-txt">' + esc(sameBillMsg(dupe, billNo)) + '</span>'; return; }
  if (!smp && pendingInwardOf(U.po)) { $('#niMsg').innerHTML = '<span class="late-txt">' + esc(U.po) + ' already has a gate entry waiting for GRN.</span>'; return; }
  if (!smp && !openPOs().some(x => norm(x.no) === norm(U.po) && norm(x.vendor) === norm(U.ven))) { $('#niMsg').innerHTML = '<span class="late-txt">' + esc(U.po) + ' is not an open approved PO of ' + esc(U.ven) + '.</span>'; return; }
  const qcl = [];   // QC is done item by item on the GRN line now
  const grnNo = reserveGrnNo();
  const i = Store.put('inwards', { id: uid(), no: nextNo('inwards', 'INW'), grn_no: grnNo, at: nowIso(), date: todayYmd(), bill_type: U.bt, vendor: U.ven, po_no: smp ? '' : U.po, bill_no: billNo, bill_date: F.bill_date, qty: num(F.qty),
    qc_no: String(F.qc_no || '').trim(), qc_report: U.qcDoc || '', photo: U.photo, remark: String(F.remark || '').trim(), status: 'Pending GRN', inv_status: '', qc: qcl, by: ME.name,
    req_by: U.bt === 'Sample' ? U.req : '', sample_item: U.bt === 'Sample' ? U.item : '' });
  if (smp && typeof autoTask === 'function') { try { const ru = Store.all('users').find(u => norm(u.name) === norm(U.req)); if (ru && ru.doer) autoTask('Approve sample — ' + U.ven + ' · ' + billNo + ' (' + ((matBy(U.item) || {}).name || U.item) + ')', ru.doer, 0, { kind: 'sample_approve', inward_id: i.id, party: U.ven, ref: billNo }, 'Gate entry'); } catch (e) { console.error(e); } }
  audit('inward.create', i.no, U.bt + ' · ' + U.ven + (smp ? '' : ' · ' + U.po) + ' · ' + billNo + ' · ' + grnNo + (U.bt === 'Sample' ? ' · asked by ' + U.req + ' · ' + U.item : '')); waSend('gate_entry', i.id);
  if (typeof pbGateScan === 'function') pbGateScan(i);   // the invoice is read now and its purchase bill waits in Accounts › Purchase Bills
  Object.assign(U, { form: false, ven: '', po: '', f: {}, photo: '', qcDoc: '', req: '', item: '' });
  flash(esc(i.no) + ' saved — GRN No ' + esc(grnNo) + '. ' + (U.bt === 'Sample' ? 'Waiting for ' + esc(U.req) + ' to approve it.' : 'Invoice approval pending.')); VIEWS.inward.render();
};

/* ================= Invoice approval (purchase) ================= */
const IA_UI = { view: null, act: null, notes: [] };
VIEWS.invapproval = {
  mod: 'purchase', render() {
    const edit = can('purchase', 'edit') || mySampleInwards().length > 0;
    const list = Store.all('inwards').filter(i => i.status === 'Pending GRN' && !['Approved', 'Rejected', 'Amend'].includes(i.inv_status)).sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
    const i = IA_UI.view ? list.find(x => x.id === IA_UI.view) : null;
    if (!i) {
      IA_UI.view = null;
      setMain('<div class="tbl-wrap"><table><tr><th>Gate Entry</th><th>Timestamp</th><th>Bill Type</th><th>Vendor</th><th>PO Number</th><th>Invoice No</th><th>Invoice Date</th><th class="num">Invoice Qty</th><th>GRN No</th><th>Waiting with</th><th>Status</th><th>Hold Reason</th><th></th></tr>' +
        (list.length ? list.map(x => '<tr><td><b>' + esc(x.no) + '</b></td><td>' + fmtDT(x.at) + '</td><td>' + esc(x.bill_type || 'Invoice') + '</td><td>' + esc(x.vendor) + '</td><td>' + esc(x.po_no) + '</td><td>' + esc(x.bill_no) + '</td><td>' + fmtD(x.bill_date) + '</td><td class="num">' + qtyFmt(x.qty) + '</td><td>' + esc(x.grn_no || '') + '</td><td>' + (inwApprover(x) ? '<b>' + esc(inwApprover(x)) + '</b><div class="muted small">asked for the sample</div>' : '<span class="muted">Invoice approver</span>') + '</td><td><span class="st ' + (x.inv_status === 'Hold' ? 'Late' : 'Pending') + '">' + (x.inv_status === 'Hold' ? 'On Hold' : 'Pending') + '</span></td><td>' + esc(x.inv_status === 'Hold' ? x.inv_hold_reason || '' : '') + '</td><td class="right"><button class="btn sm primary" data-act="ia-view" data-id="' + esc(x.id) + '">View</button></td></tr>').join('')
          : '<tr><td colspan="13" class="empty">No invoices waiting for approval</td></tr>') + '</table></div>');
      return;
    }
    const iaPos = i.po_no ? Store.all('purchase_orders').filter(x => norm(x.no) === norm(i.po_no)) : openPOs().filter(x => norm(x.vendor) === norm(i.vendor));
    const codes = Array.from(new Set(iaPos.flatMap(x => x.lines.map(l => l.material)).concat(i.sample_item ? [i.sample_item] : [])));
    if (!IA_UI.notes.length) IA_UI.notes = (i.grn_notes || []).length ? i.grn_notes.map(x => Object.assign({}, x))
      : [i.sample_item ? { inv_item: (matBy(i.sample_item) || {}).name || i.sample_item, code: i.sample_item, note: '' } : { inv_item: '', code: '', note: '' }];
    let h = '<div class="toolbar"><button class="btn" data-act="ia-back">‹ Back</button><span class="grow"></span>';
    if (edit && !canApproveInward(i)) h += '<span class="muted small">' + (inwApprover(i) ? 'Only ' + esc(inwApprover(i)) + ', who asked for this sample, can approve, hold or reject it' : 'Only an invoice approver can approve, hold or reject') + '</span>';
    else if (edit && IA_UI.act) h += '<input id="iaRem" style="min-width:320px" placeholder="' + (IA_UI.act === 'hold' ? 'Reason for hold' : 'Reason for rejection') + '"><button class="btn ' + (IA_UI.act === 'hold' ? 'primary' : 'danger') + '" data-act="ia-confirm" data-id="' + esc(i.id) + '">' + (IA_UI.act === 'hold' ? 'Put on Hold' : 'Reject Invoice') + '</button><button class="btn" data-act="ia-cancel">Cancel</button>';
    else if (edit) h += '<button class="btn primary" data-act="ia-approve" data-id="' + esc(i.id) + '">Approve</button><button class="btn" data-act="ia-amend" data-id="' + esc(i.id) + '">Amend</button><button class="btn" data-act="ia-open" data-a="hold">Hold</button><button class="btn danger" data-act="ia-open" data-a="reject">Reject</button>';
    h += '</div>';
    h += '<div class="grid2"><div>' + kvTable([['Gate Entry', esc(i.no)], ['GRN No', esc(i.grn_no || '')], ['Bill Type', esc(i.bill_type || 'Invoice')], ['Vendor', '<b>' + esc(i.vendor) + '</b>'], ['PO Number', esc(i.po_no)], ['Invoice No', esc(i.bill_no)], ['Invoice Date', fmtD(i.bill_date)], ['Invoice Qty', qtyFmt(i.qty)], ['Inwarding', fmtDT(i.at)], ['Remark', esc(i.remark || '')]]
      .concat(inwIsSample(i) ? [['Sample asked for by', '<b>' + esc(i.req_by || '') + '</b>'], ['Sample of item', esc(i.sample_item || '') + (matBy(i.sample_item) ? ' · ' + esc((matBy(i.sample_item) || {}).name || '') : '')]] : [])
      .concat(i.inv_status === 'Hold' ? [['Hold Reason', esc(i.inv_hold_reason || '')]] : [])) + '</div>' +
      '<div class="ia-photo">' + (!i.photo ? phIcon('inwards', i.id, 'Open invoice') : /^data:application\/pdf/.test(i.photo) ? '<button class="btn" data-act="doc-view" data-src="' + esc(i.photo) + '">&#128196; Open invoice PDF</button>' : '<img src="' + i.photo + '" data-act="img-view" data-src="' + esc(i.photo) + '">') + '</div></div>';
    h += '<h2>Open PO items of ' + esc(i.vendor) + '</h2><div class="tbl-wrap"><table><tr><th class="num">Sr</th><th>PO No</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">PO Qty</th><th class="num">Received</th><th class="num">Pending</th></tr>' +
      iaPos.flatMap(p => poItemGroups(p).map(grp => ({ p, grp }))).map(({ p, grp }, k) => { const l = grp.lines[0]; return '<tr><td class="num">' + (k + 1) + '</td><td>' + esc(p.no) + '</td><td>' + esc(l.material) + '</td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(grp.qty) + '</td><td class="num">' + qtyFmt(grp.received) + '</td><td class="num">' + qtyFmt(grp.pen) + '</td></tr>'; }).join('') + '</table></div>';
    h += '<h2>GRN notes</h2><div class="tbl-wrap"><table id="iaNotes"><tr><th class="num">Sr</th><th>Item name on invoice</th><th>Item Code</th><th>Item Name</th><th>Note</th><th></th></tr>' +
      IA_UI.notes.map((n, k) => '<tr data-ian="' + k + '"><td class="num">' + (k + 1) + '</td><td><input data-ia="inv_item" value="' + esc(n.inv_item) + '" style="min-width:220px"' + (edit ? '' : ' disabled') + '></td><td><select data-ia="code"' + (edit ? '' : ' disabled') + '><option value="">Select…</option>' + codes.map(c => '<option' + (norm(c) === norm(n.code) ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></td><td>' + esc((matBy(n.code) || {}).name || '') + '</td><td><input data-ia="note" value="' + esc(n.note) + '" style="min-width:220px"' + (edit ? '' : ' disabled') + '></td><td>' + (edit ? '<button class="btn ghost sm danger" data-act="ia-del" data-k="' + k + '">×</button>' : '') + '</td></tr>').join('') + '</table></div>' +
      (edit ? '<a class="small" data-act="ia-add">+ add item</a>' : '');
    const m = setMain(h);
    m.addEventListener('input', e => { const tr = e.target.closest('tr[data-ian]'); if (tr && e.target.dataset.ia) IA_UI.notes[+tr.dataset.ian][e.target.dataset.ia] = e.target.value; });
    m.addEventListener('change', e => { const tr = e.target.closest('tr[data-ian]'); if (tr && e.target.dataset.ia === 'code') { IA_UI.notes[+tr.dataset.ian].code = e.target.value; VIEWS.invapproval.render(); } });
    const r = $('#iaRem'); if (r) r.focus();
  }
};
ACTIONS['ia-amend'] = el => {
  const i = Store.get('inwards', el.dataset.id); if (!i || !inwMayAct(i)) return;
  // the approver corrects it here; it stays with him for approval (it does not go back to Store)
  inwEditDialog(i, 'Amend ' + i.no, 'Save amendment', 'What was amended', v => {
    const was = (i.bill_no || '') + ' · ' + (i.bill_date || '') + ' · ' + qtyFmt(i.qty);
    Object.assign(i, { bill_no: v.bill_no, bill_date: v.bill_date, qty: v.qty, remark: v.remark }); if (v.lines) i.lines = v.lines;
    i.amend_log = (i.amend_log || []).concat([{ at: nowIso(), by: ME.name, remark: v.note + ' (was ' + was + ')', stage: 'Amended at invoice approval' }]);
    Store.put('inwards', i); audit('inward.invoice_amend', i.no, v.note + ' — was ' + was); flash(esc(i.no) + ' amended — approve it now.'); VIEWS.invapproval.render();
  });
};
ACTIONS['ia-view'] = el => { IA_UI.view = el.dataset.id; IA_UI.act = null; IA_UI.notes = []; VIEWS.invapproval.render(); };
// after an approve / reject, stay where the person is (Home or the approval screen)
function iaAfter() { (curView().v === 'home' ? VIEWS.home : VIEWS.invapproval).render(); }
function sampleTaskClose(i, how) {
  Store.all('checklist').filter(t => t.kind === 'sample_approve' && t.inward_id === i.id && !(t.done && t.done.once)).forEach(t => {
    t.done = t.done || {}; t.done.once = { at: nowIso(), by: 'System', remark: 'Sample ' + how, photos: 0, files: 0, log: '' }; t.done_at = nowIso(); Store.put('checklist', t);
  });
}
// Home: the samples waiting for this person to approve — one line each, approve or reject right here
function sampleApprCard(all) {
  const L = all ? Store.all('inwards').filter(x => inwWaiting(x) && inwIsSample(x)) : mySampleInwards();
  if (!L.length) return '';
  const line = i => { const m = matBy(i.sample_item) || {}; const mine = canApproveInward(i);
    return '<div class="dl"><div><div class="t">' + esc(m.name || i.sample_item || '') + ' <span class="muted">· ' + esc(i.vendor) + '</span></div>' +
      '<div class="m">' + esc(i.no) + ' · Sample ' + esc(i.bill_no) + ' · ' + fmtD(i.bill_date) + ' · Qty ' + qtyFmt(i.qty) + ' ' + esc(m.uom || '') + ' · entered by ' + esc(i.by || '') + (all ? ' · waiting with <b>' + esc(i.req_by || '') + '</b>' : '') + (i.inv_status === 'Hold' ? ' · <span class="late-txt">on hold</span>' : '') + '</div></div>' +
      '<div class="dl-btns">' + (mine ? '<button class="btn sm primary" data-act="smp-approve" data-id="' + esc(i.id) + '">Approve</button><button class="btn sm danger" data-act="smp-reject" data-id="' + esc(i.id) + '">Reject</button>' : '') +
      '<button class="btn sm" data-act="smp-open" data-id="' + esc(i.id) + '">Open</button></div></div>'; };
  return '<div class="dcard" id="smpCard"><div class="dh3">' + (all ? 'Sample approvals (everyone)' : 'Samples waiting for your approval') + '<span class="n red">' + L.length + '</span></div>' + L.map(line).join('') + '</div>';
}
ACTIONS['smp-open'] = el => { IA_UI.view = el.dataset.id; IA_UI.act = null; IA_UI.notes = []; go('invapproval'); };
ACTIONS['smp-approve'] = el => {
  const i = Store.get('inwards', el.dataset.id); if (!i) return;
  const m = matBy(i.sample_item) || {};
  IA_UI.notes = [{ inv_item: m.name || i.sample_item || '', code: i.sample_item || '', note: '' }];
  ACTIONS['ia-approve'](el);
};
ACTIONS['smp-reject'] = el => {
  const i = Store.get('inwards', el.dataset.id); if (!i || !inwMayAct(i)) return;
  reasonDialog('Reject sample ' + i.bill_no + ' · ' + i.vendor, 'Reject', why => {
    i.inv_status = 'Rejected'; i.status = 'Invoice Rejected'; i.inv_reject_reason = why; i.inv_by = ME.name; i.inv_at = nowIso();
    Store.put('inwards', i); sampleTaskClose(i, 'rejected'); audit('inward.invoice_reject', i.no, why); flash(esc(i.bill_no) + ' rejected.'); iaAfter();
  }, true);
};
ACTIONS['ia-back'] = () => { IA_UI.view = null; IA_UI.act = null; IA_UI.notes = []; VIEWS.invapproval.render(); };
ACTIONS['ia-add'] = () => { IA_UI.notes.push({ inv_item: '', code: '', note: '' }); VIEWS.invapproval.render(); };
ACTIONS['ia-del'] = el => { IA_UI.notes.splice(+el.dataset.k, 1); if (!IA_UI.notes.length) IA_UI.notes.push({ inv_item: '', code: '', note: '' }); VIEWS.invapproval.render(); };
ACTIONS['ia-open'] = el => { IA_UI.act = el.dataset.a; VIEWS.invapproval.render(); };
ACTIONS['ia-cancel'] = () => { IA_UI.act = null; VIEWS.invapproval.render(); };
ACTIONS['ia-approve'] = el => {
  const i = Store.get('inwards', el.dataset.id); if (!i || i.status !== 'Pending GRN' || !inwMayAct(i)) return;
  if (i.by === ME.name && !isSuperAdmin()) { flash('You made this gate entry — someone else must approve the invoice.', 'err'); return; }
  const notes = IA_UI.notes.map(n => ({ inv_item: String(n.inv_item || '').trim(), code: String(n.code || '').trim(), note: String(n.note || '').trim() })).filter(n => n.inv_item || n.code || n.note);
  const bad = notes.find(n => !n.inv_item || !n.code);
  if (!notes.length) { flash('Add the GRN note: invoice item name and its item code.', 'err'); return; }
  if (bad) { flash('Every note row needs the invoice item name and the item code.', 'err'); return; }
  i.inv_status = 'Approved'; i.grn_notes = notes; i.inv_by = ME.name; i.inv_at = nowIso(); i.inv_hold_reason = '';
  if (inwIsSample(i)) sampleTaskClose(i, 'approved');
  Store.put('inwards', i); audit('inward.invoice_approve', i.no, i.bill_no + ' · ' + notes.length + ' note(s)'); if ((i.qc || []).length) waSend('invoice_approved', i.id);
  if (typeof pbGateRemap === 'function') pbGateRemap(i);
  IA_UI.view = null; IA_UI.notes = []; flash(esc(i.bill_no) + ' approved.' + ((i.qc || []).length ? ' QC check pending.' : ' Ready for GRN.')); iaAfter();
};
ACTIONS['ia-confirm'] = el => {
  const i = Store.get('inwards', el.dataset.id); if (!i || !inwMayAct(i)) return;
  const rem = ($('#iaRem') || { value: '' }).value.trim();
  if (!rem) { flash(IA_UI.act === 'hold' ? 'Write why the invoice is on hold.' : 'Write the reason for rejection.', 'err'); return; }
  if (IA_UI.act === 'hold') { i.inv_status = 'Hold'; i.inv_hold_reason = rem; i.inv_hold_by = ME.name; i.inv_hold_at = nowIso(); audit('inward.invoice_hold', i.no, rem); flash(esc(i.bill_no) + ' put on hold.'); }
  else { i.inv_status = 'Rejected'; i.status = 'Invoice Rejected'; i.inv_reject_reason = rem; i.inv_by = ME.name; i.inv_at = nowIso(); if (inwIsSample(i)) sampleTaskClose(i, 'rejected'); audit('inward.invoice_reject', i.no, rem); flash(esc(i.bill_no) + ' rejected.'); }
  Store.put('inwards', i); IA_UI.view = null; IA_UI.act = null; IA_UI.notes = []; iaAfter();
};

/* ================= QC check (store) ================= */
const QC_UI = { ph: {} };
VIEWS.swatchmatch = {
  mod: 'store', render() {
    const edit = can('store', 'edit');
    const pend = []; const done = [];
    Store.all('inwards').filter(invApproved).forEach(i => (i.qc || []).forEach(q => (q.result ? done : pend).push({ i, q })));
    Store.all('inwards').filter(i => i.status === 'GRN Done').forEach(i => (i.qc || []).forEach(q => { if (q.result) done.push({ i, q }); }));
    let h = '<div class="tbl-wrap"><table><tr><th>Inward</th><th>Timestamp</th><th>Vendor</th><th>PO</th><th>Item Code</th><th>Item Name</th><th>Category</th><th>Brand</th><th>Amendment Note</th><th>Material Photo</th>' + (edit ? '<th></th>' : '') + '</tr>' +
      (pend.length ? pend.map(({ i, q }) => { const k = i.id + '|' + q.material; const m = matBy(q.material) || {};
        return '<tr><td><b>' + esc(i.no) + '</b></td><td>' + fmtDT(i.at || i.date) + '</td><td>' + esc(i.vendor) + '</td><td>' + esc(i.po_no) + '</td><td>' + esc(q.material) + '</td><td>' + esc(m.name || '') + '</td><td>' + esc(q.category) + '</td><td>' + esc(q.brands.join(', ')) + '</td><td>' + esc(q.qc_note || '') + '</td>' +
          '<td>' + (edit ? attachBox('accept="image/*" data-qcf="' + esc(k) + '"', QC_UI.ph[k], 'Attach photo') : '') + '</td>' +
          (edit ? '<td class="right"><button class="btn sm primary" data-act="qc-set" data-k="' + esc(k) + '" data-r="Match">Match</button> <button class="btn sm danger" data-act="qc-set" data-k="' + esc(k) + '" data-r="Mismatch">Mismatch</button></td>' : '') + '</tr>'; }).join('')
        : '<tr><td colspan="10" class="empty">No items waiting for QC</td></tr>') + '</table></div>';
    done.sort((a, b) => (b.q.at || '') < (a.q.at || '') ? -1 : 1);
    h += '<h2>Recent QC results</h2><div class="tbl-wrap"><table><tr><th>Inward</th><th>Item Code</th><th>Item Name</th><th>Result</th><th>Photo</th><th>QC By</th><th>QC Date</th><th>Merchant</th><th>Merchant Decision</th><th>Decision By</th><th>Approval Photo</th></tr>' +
      (done.length ? done.slice(0, 30).map(({ i, q }) => '<tr><td>' + esc(i.no) + '</td><td>' + esc(q.material) + '</td><td>' + esc((matBy(q.material) || {}).name || '') + '</td><td><span class="st ' + (q.result === 'Match' ? 'Done' : 'Late') + '">' + esc(q.result) + '</span></td><td>' + photoThumb(q.photo) + '</td><td>' + esc(q.by || '') + '</td><td>' + fmtDT(q.at) + '</td><td>' + (q.result === 'Mismatch' ? esc((q.merchants || []).join(', ')) : '') + '</td><td>' + (q.result === 'Mismatch' ? '<span class="st ' + (q.m_status === 'Approved' ? 'Done' : q.m_status === 'Rejected' ? 'Cancelled' : 'Pending') + '">' + esc(q.m_status || 'Pending') + '</span>' : '') + '</td><td>' + esc(q.m_by || '') + '</td><td>' + photoThumb(q.m_photo) + '</td></tr>').join('')
        : '<tr><td colspan="11" class="empty">No QC results yet</td></tr>') + '</table></div>';
    const m = setMain(h);
    m.addEventListener('change', e => { const k = e.target.dataset.qcf; if (k) readImg(e.target.files[0], src => { QC_UI.ph[k] = src; VIEWS.swatchmatch.render(); }); });
  }
};
function qcFind(k) { const [id, code] = k.split('|'); const i = Store.get('inwards', id); return i ? { i, q: (i.qc || []).find(x => x.material === code) } : {}; }
ACTIONS['qc-set'] = el => {
  if (!requirePerm('store', 'edit')) return;
  const { i, q } = qcFind(el.dataset.k); if (!q || q.result || !invApproved(i)) return;
  if (el.dataset.r === 'Match' && !QC_UI.ph[el.dataset.k]) { flash('Attach the material photo to pass QC.', 'err'); return; }
  q.result = el.dataset.r; q.photo = QC_UI.ph[el.dataset.k] || ''; q.by = ME.name; q.at = nowIso();
  Store.put('inwards', i); delete QC_UI.ph[el.dataset.k];
  audit('inward.qc', i.no, q.material + ' · ' + q.result); if (q.result === 'Mismatch') waSend('qc_mismatch', i.id + '|' + q.material);
  flash(esc(q.material) + ': ' + (q.result === 'Match' ? 'QC passed.' : 'sent to ' + esc((q.merchants || []).join(', ') || 'merchant') + ' for approval.')); VIEWS.swatchmatch.render();
};

/* ================= Swatch approval (merchant): material QC mismatches ================= */
const SW_UI = { ph: {} };
VIEWS.swatch = {
  mod: 'merchant', render() {
    const edit = can('merchant', 'edit');
    const mine = [];
    Store.all('inwards').filter(invApproved).forEach(i => (i.qc || []).forEach(q => {
      if (q.result !== 'Mismatch' || q.m_status) return;
      const ms = q.merchants || [];
      const jr = (q.brands || []).some(b => { const c = Store.all('customers').find(x => norm(x.name) === norm(b)); return c && c.junior_merchandiser && isMyMerchant(c.junior_merchandiser); });
      if (isSuperAdmin() || ms.some(isMyMerchant) || jr || (!ms.length && canApprove())) mine.push({ i, q });
    }));
    // QC done on the GRN line: one row per GRN part + item
    Store.all('grns').filter(g => g.hold).forEach(g => { const seen = new Set(); (g.lines || []).forEach(l => {
      const q = l.qc; if (!q || q.result !== 'Mismatch' || q.m_status || seen.has(norm(l.material))) return; seen.add(norm(l.material));
      const ms = q.merchants || [];
      if (isSuperAdmin() || ms.some(isMyMerchant) || (!ms.length && canApprove())) mine.push({ g, l, q, i: { id: g.id, no: g.no, vendor: g.vendor, po_no: g.po_no } });
    }); });
    let h = '<div class="tbl-wrap"><table><tr><th>Inward</th><th>Vendor</th><th>PO</th><th>Item Code</th><th>Item Name</th><th>Brand</th><th>Merchant</th><th>QC By</th><th>Approval Card + Sample Photo</th><th>Note</th>' + (edit ? '<th></th>' : '') + '</tr>' +
      (mine.length ? mine.map(({ i, q, g, l }) => { const k = i.id + '|' + (g ? l.material : q.material); if (g) return grnSwRow(g, l, q, k, edit);
        return '<tr><td><b>' + esc(i.no) + '</b></td><td>' + esc(i.vendor) + '</td><td>' + esc(i.po_no) + '</td><td>' + esc(q.material) + '</td><td>' + esc((matBy(q.material) || {}).name || '') + '</td><td>' + esc(q.brands.join(', ')) + '</td><td>' + esc((q.merchants || []).join(', ')) + '</td><td>' + esc(q.by || '') + '</td>' +
          '<td>' + (edit ? attachBox('accept="image/*" data-swf="' + esc(k) + '"', SW_UI.ph[k], 'Attach approval card') : '') + '</td>' +
          '<td>' + (edit ? '<input data-swn="' + esc(k) + '">' : '') + '</td>' +
          (edit ? '<td class="right"><button class="btn sm primary" data-act="qcm-set" data-k="' + esc(k) + '" data-s="Approved">Approve</button> <button class="btn sm" data-act="qcm-amend" data-k="' + esc(k) + '">Amend</button> <button class="btn sm danger" data-act="qcm-set" data-k="' + esc(k) + '" data-s="Rejected">Reject</button></td>' : '') + '</tr>'; }).join('')
        : '<tr><td colspan="11" class="empty">Nothing waiting for you</td></tr>') + '</table></div>';
    const m = setMain(h);
    m.addEventListener('change', e => { const k = e.target.dataset.swf; if (k) readImg(e.target.files[0], src => { SW_UI.ph[k] = src; VIEWS.swatch.render(); }); });
  }
};
ACTIONS['qcm-set'] = el => {
  if (!requirePerm('merchant', 'edit')) return;
  const k = el.dataset.k; const { i, q } = qcFind(k); if (!q || q.m_status) return;
  if (el.dataset.s === 'Approved' && !SW_UI.ph[k]) { flash('Attach the approval card with the sample photo.', 'err'); return; }
  q.m_status = el.dataset.s; q.m_photo = SW_UI.ph[k] || ''; q.m_note = ($('[data-swn="' + k + '"]') || { value: '' }).value.trim(); q.m_by = ME.name; q.m_at = nowIso();
  Store.put('inwards', i); delete SW_UI.ph[k];
  audit('inward.qc_merchant', i.no, q.material + ' · ' + q.m_status + (q.m_note ? ' · ' + q.m_note : ''));
  flash(esc(q.material) + ' ' + q.m_status.toLowerCase() + (q.m_status === 'Rejected' ? ' — it will not be taken in GRN.' : '.')); VIEWS.swatch.render();
};
ACTIONS['qcm-amend'] = el => {
  if (!requirePerm('merchant', 'edit')) return;
  const k = el.dataset.k; const { i, q } = qcFind(k); if (!q || q.m_status) return;
  // the merchant corrects the QC result himself (a wrong mismatch becomes a match); it does not go back to QC
  formDialog('Amend QC · ' + q.material, [{ k: 'res', l: 'QC result', type: 'select', options: ['Match', 'Mismatch'], value: 'Match' }, { k: 'why', l: 'Reason', type: 'textarea', req: true }], 'Save amendment', v => {
    q.amend_log = (q.amend_log || []).concat([{ at: nowIso(), by: ME.name, remark: v.why, stage: 'Swatch Approval', result: q.result + ' → ' + v.res }]);
    q.result = v.res; q.qc_note = v.why; if (v.res === 'Match') { q.m_status = 'Approved'; q.m_by = ME.name; q.m_at = nowIso(); q.m_note = 'Amended to Match — ' + v.why; }
    Store.put('inwards', i); audit('inward.swatch_amend', i.no, q.material + ' · ' + v.res + ' · ' + v.why);
    flash(esc(q.material) + (v.res === 'Match' ? ' amended to Match — goes to GRN.' : ' stays a mismatch — approve or reject it.')); VIEWS.swatch.render();
  });
};

/* ================= GRN ================= */
// Vendor → PO (every step cleared, still open) → invoice (gate entry) → items from that PO only.
// Per item: Short = Invoice − Received; Excess = received beyond PO pending; GRN = Received − Excess − Reject;
// Total = GRN + Reject + Short + Excess, which always equals the item's invoice qty.
// Save is allowed only when the grand total equals the gate-entry invoice qty.
const GRN_UI = { ven: '', po: '', inw: '', rows: [], why: '' };   // rows may come from several POs (item-wise GRN)
function qcBlocked(i, code) { const q = (i.qc || []).find(x => norm(x.material) === norm(code)); return q && q.result === 'Mismatch' && q.m_status === 'Rejected'; }
function grnReady() { return Store.all('inwards').filter(i => invApproved(i) && inwardQcState(i).ok).filter(i => { if (inwNoPo(i)) return !Store.all('grns').some(g => g.inward_id === i.id); return grnPosFor(i).length > 0; }); }
// the open POs a GRN of this gate entry may take items from: the one named at the gate (older entries), else every open PO of the vendor
// every open approved PO of the invoice's vendor — one invoice can carry items of several POs; the gate entry's PO first
function grnPosFor(i) { const own = String(i.po_no || '').trim(); return openPOs().filter(p => norm(p.vendor) === norm(i.vendor)).sort((a, b) => (own && norm(b.no) === norm(own)) - (own && norm(a.no) === norm(own)) || String(a.no).localeCompare(String(b.no))); }
// inv = invoice qty, rec = physically received, rej = rejected at GRN (all >= 0)
// short = invoiced but not received; over = received above the invoice; excess = above PO pending + over (both need approval)
// grn = good qty into stock; total = what the invoice must add up to (grn + rej + short + excess above PO)
function grnCalc(r, pen) {
  const inv = Math.max(0, num(r.inv)), rec = Math.max(0, num(r.recv)), rej = Math.max(0, num(r.rej));
  const short = r3(Math.max(0, inv - rec));
  const got = Math.min(rec, inv); const over = r3(Math.max(0, rec - inv));
  const excPo = r3(Math.max(0, got - pen));
  const avail = r3(Math.max(0, got - excPo));            // the most that can be rejected
  const grn = r3(Math.max(0, avail - rej));
  return { inv, rec, rej, short, over, excess: excPo, avail, grn, total: r3(grn + Math.min(rej, avail) + short + excPo) };
}
// a GRN row stands for one item = one group of PO lines (r.idxs); pending is the group's total
function grnGroupOf(p, k) { return poItemGroups(p).find(g => g.idxs.includes(k)) || { idxs: [k], lines: [p.lines[k]], pen: poLinePending(p, p.lines[k], k) }; }
function grnPen(p, r) { return r3((r.idxs || [r.i]).reduce((a, k) => a + poLinePending(p, p.lines[k], k), 0)); }
/* Split one item's GRN over its job-card lines: good qty goes to the job card that needs it first (Line Plan date,
   then the job card made first) up to that line's PO pending; reject / short / excess / no-invoice sit on the first line
   so the GRN total still equals the invoice. Returns one GRN line per PO line that got something. */
function grnSplitLines(p, c) {
  const idxs = c.r.idxs || [c.r.i]; let good = c.grn; const out = [];
  idxs.forEach((k, n) => {
    const l = p.lines[k]; const pen = poLinePending(p, l, k); const take = r3(Math.min(pen, good)); good = r3(good - take);
    const first = n === 0;
    if (take <= 1e-9 && !first) return;
    out.push({ po_line: k, material: l.material, jc_no: l.jc_no || '', brand: l.brand || '', uom: l.uom || '', po_pending: pen,
      inv_qty: first ? r3(c.inv - (c.grn - take)) : take, recv_qty: first ? r3(c.rec - (c.grn - take)) : take,
      short: first ? c.short : 0, over_inv: first ? c.over : 0, rejected: first ? c.rej : 0, accepted: take, excess: first ? c.excess : 0,
      excess_status: first && c.excess > 0 ? 'Pending' : '', rack: String(c.r.rack || '').trim() });
  });
  return out;
}
function inwLineOf(iw, k, material) { return (iw && iw.lines || []).find(x => x.po_line === k) || null; }
// received more than the invoice says: the person must confirm; the extra has no invoice, so it is kept aside for return to the vendor
function overInvConfirm(l, inv, recv, ok) {
  const old = $('#oiDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'oiDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg"><div class="dlg-h late-txt">You are receiving more than the invoice</div><table class="jckv">' +
    '<tr><td class="k">Item</td><td class="v">' + esc(l.material) + ' — ' + esc((matBy(l.material) || {}).name || '') + '</td></tr>' +
    '<tr><td class="k">Invoice Qty</td><td class="v">' + qtyFmt(inv) + '</td></tr><tr><td class="k">Received Qty</td><td class="v"><b>' + qtyFmt(recv) + '</b></td></tr>' +
    '<tr><td class="k">Without invoice</td><td class="v late-txt"><b>' + qtyFmt(recv - inv) + '</b> — not added to stock; kept in Rejection RTV stock to go back to the vendor</td></tr></table>' +
    '<div class="dlg-f"><span class="grow"></span><button class="btn" data-oi-x>Go back</button><button class="btn danger" data-oi-ok>Yes, I received ' + qtyFmt(recv) + '</button></div></div>';
  document.body.appendChild(d);
  d.addEventListener('click', ev => { if (ev.target.closest('[data-oi-x]')) { d.remove(); return; } if (ev.target.closest('[data-oi-ok]')) { d.remove(); ok(); } });
}
/* One invoice can carry items of several POs of the same vendor: Store picks the item; its qty is shared over the POs.
   An item of a QC category is checked on its own line: Match needs the material photo, Mismatch goes to the merchant.
   Submit makes one GRN number for the invoice (one GRN part per PO). A mismatch or an excess puts the whole GRN on
   hold: nothing reaches stock until the merchant (first) and then the excess approver have decided. */
const grnIsQc = code => { const m = matBy(code); return !!(m && isQcCat(m.group)); };
const grnParts = grp => Store.all('grns').filter(g => (g.group || g.id) === grp).sort((a, b) => num(a.part) - num(b.part));
// a line still waiting for the merchant's decision on its QC mismatch
const grnQcWaiting = l => !!(l && l.qc && l.qc.result === 'Mismatch' && !l.qc.m_status);
function grnHoldWhy(parts) {
  const ls = parts.flatMap(g => g.lines || []);
  const qc = new Set(ls.filter(grnQcWaiting).map(l => l.material)).size;
  const ex = ls.filter(l => l.excess_status === 'Pending' || l.excess_status === 'Amend').length;
  return [qc ? qc + ' item(s) with merchant (QC mismatch)' : '', ex ? ex + ' excess line(s) with the approver' : ''].filter(Boolean).join(', ') || 'approval';
}
/* Item-wise GRN: Store picks the item, not the PO. The qty is shared out over every open PO line of the vendor that
   waits for the item: first the PO that has to pay a borrow back for this item (the lender gets its material back),
   then the job card that runs first (Line Plan date), then the PO on the gate entry, then the older PO.
   Short and "no invoice" sit on the last line that got qty; qty above every PO's pending is excess on that line. */
function grnItemCands(pos, material) {
  const gateNo = norm(String((Store.get('inwards', GRN_UI.inw) || {}).po_no || ''));
  const out = [];
  pos.forEach(p => (p.lines || []).forEach((l, k) => {
    if (norm(l.material) !== norm(material) || l.closed) return;
    const pen = poLinePending(p, l, k); if (pen <= 1e-9) return;
    const j = l.jc_no && jcBy(l.jc_no); const plan = (j && typeof mtPlanDate === 'function' && mtPlanDate(j)) || '';
    const brw = !p.sample && !p.rgp && typeof brwOnPo === 'function' && brwOnPo(p.no).some(b => norm(b.material) === norm(material) && brwLeft(b) > 1e-9);
    out.push({ p, k, l, pen, plan, brw, gate: !!gateNo && norm(p.no) === gateNo });
  }));
  return out.sort((a, b) => (b.brw - a.brw) || (a.plan || '9999-99-99').localeCompare(b.plan || '9999-99-99') || (b.gate - a.gate) ||
    String(a.p.date || a.p.at || '').localeCompare(String(b.p.date || b.p.at || '')) || String(a.p.no).localeCompare(String(b.p.no)) || a.k - b.k);
}
function grnItemSplit(cands, inv, recv, rack) {
  let rLeft = r3(recv); const out = [];
  cands.forEach(c => {
    const tr = r3(Math.min(c.pen, rLeft)); rLeft = r3(rLeft - tr);
    if (tr > 1e-9) out.push({ po: c.p.id, i: c.k, idxs: [c.k], inv: tr, recv: tr, rej: 0, rack: rack || '' });
  });
  if (!out.length) out.push({ po: cands[0].p.id, i: cands[0].k, idxs: [cands[0].k], inv: 0, recv: 0, rej: 0, rack: rack || '' });   // nothing received: one line carries the short
  const last = out[out.length - 1]; last.recv = r3(last.recv + rLeft);   // above every PO's pending: excess on the last line
  last.inv = r3(last.inv + Math.max(0, r3(inv - out.reduce((a, r) => a + r.inv, 0))));   // invoiced but not received: short on the last line
  if (r3(out.reduce((a, r) => a + r.inv, 0)) > r3(inv)) {   // received more than invoiced: the invoice is shared out the same way, the rest is 'no invoice'
    let iLeft = r3(inv); out.forEach(r => { r.inv = r3(Math.min(r.recv, iLeft)); iLeft = r3(iLeft - r.inv); }); last.inv = r3(last.inv + iLeft);
  }
  return out;
}
// the items still waiting on the vendor's open POs (one row per item, pending added up), minus items already in the GRN
function grnItemList(pos, rows) {
  const done = new Set(rows.map(r => { const p = pos.find(x => x.id === r.po); return p ? norm(p.lines[r.i].material) : ''; }));
  const m = new Map();
  pos.forEach(p => (p.lines || []).forEach((l, k) => {
    if (l.closed || done.has(norm(l.material))) return; const pen = poLinePending(p, l, k); if (pen <= 1e-9) return;
    const x = m.get(norm(l.material)) || { code: l.material, pen: 0, pos: new Set() }; x.pen = r3(x.pen + pen); x.pos.add(p.no || 'Sample'); m.set(norm(l.material), x);
  }));
  return Array.from(m.values()).sort((a, b) => String(a.code).localeCompare(String(b.code)));
}
function grnItemDialog(pos, material, done, fixInv) {
  const m = matBy(material) || {}; const cands = grnItemCands(pos, material); if (!cands.length) { flash('Nothing is pending for ' + esc(material) + '.', 'err'); return; }
  const pen = r3(cands.reduce((a, c) => a + c.pen, 0)); const uom = cands[0].l.uom || m.uom || '';
  const qc = grnIsQc(material); const Q = { result: '', photo: '', note: '' };
  const old = $('#grnDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'grnDlg'; d.className = 'dlg-back';
  const fixed = fixInv != null; if (fixed) d._inv = String(fixInv);
  const split = () => {
    const inv = num(d._inv), recv = num(d._recv); const rows = String(d._recv || '') === '' ? [] : grnItemSplit(cands, inv, recv, '');
    const got = (c) => { const r = rows.find(x => x.po === c.p.id && x.i === c.k); return r ? Math.min(r.recv, c.pen) : 0; };
    const exc = r3(Math.max(0, Math.min(inv, recv) - pen));
    return '<div class="tbl-wrap" style="margin-top:10px"><table class="nofilter nopage"><tr><th>PO No</th><th>Job Card</th><th>Plan Date</th><th class="num">Pending</th><th class="num">Goes here</th></tr>' +
      cands.map(c => '<tr><td><b>' + esc(c.p.no || 'Sample') + '</b>' + (c.gate ? ' <span class="small muted">· on invoice</span>' : '') + (c.brw ? ' <span class="st Pending">borrow</span>' : '') + '</td><td>' + (c.l.jc_no ? esc(c.l.jc_no) : '<span class="muted">No job card</span>') + '</td><td>' + (c.plan ? fmtD(c.plan) : '') + '</td><td class="num">' + qtyFmt(c.pen) + '</td><td class="num"><b>' + (rows.length ? qtyFmt(got(c)) : '') + '</b></td></tr>').join('') +
      '<tr class="tt"><td colspan="3"><b>Total</b></td><td class="num"><b>' + qtyFmt(pen) + '</b></td><td class="num"><b>' + (rows.length ? qtyFmt(Math.min(recv, pen)) : '') + '</b></td></tr></table></div>' +
      (exc > 1e-9 ? '<div class="small late-txt" style="margin-top:6px">' + qtyFmt(exc) + ' is more than all open POs need — it goes for excess approval.</div>' : '') +
      '<div class="small muted" style="margin-top:6px">Order: PO with a borrow to pay back first, then the job card that runs first.</div>';
  };
  const draw = () => {
    d.innerHTML = '<div class="dlg" style="max-width:760px"><div class="dlg-h">' + esc(material) + ' — ' + esc(m.name || '') + '</div><table class="jckv"><tr><td class="k">Pending on POs</td><td class="v">' + qtyFmt(pen) + ' ' + esc(uom) + ' <span class="small muted">· ' + new Set(cands.map(c => c.p.id)).size + ' PO(s)</span></td></tr>' +
      '<tr><td class="k">Invoice Qty *</td><td class="v"><input data-gd="inv" type="number" min="0" step="1" placeholder="Qty of this item on the vendor\'s invoice" value="' + esc(d._inv || '') + '"' + (fixed ? ' readonly' : '') + '><div class="small muted">' + (fixed ? 'Qty entered at the gate for this RGP.' : 'Enter the qty of this item exactly as written on the vendor\'s invoice.') + '</div></td></tr>' +
      '<tr><td class="k">Received Qty *</td><td class="v"><input data-gd="recv" type="number" min="0" step="1" placeholder="Qty physically counted" value="' + esc(d._recv || '') + '"><div class="small muted">Count the material that actually arrived and enter that qty.</div></td></tr>' +
      (qc ? '<tr><td class="k">QC (' + esc(m.group || '') + ') *</td><td class="v"><label class="nowrap"><input type="radio" name="gdq" value="Match"' + (Q.result === 'Match' ? ' checked' : '') + '> Match</label> &nbsp; <label class="nowrap"><input type="radio" name="gdq" value="Mismatch"' + (Q.result === 'Mismatch' ? ' checked' : '') + '> Mismatch</label></td></tr>' +
        (Q.result === 'Match' ? '<tr><td class="k">Material Photo *</td><td class="v">' + attachBox('accept="image/*" data-gdph', Q.photo, 'Attach the material photo') + '<div class="small muted">Take one photo of the item placed next to its approved swatch, so both can be seen together, and upload it.</div></td></tr>' : '') +
        (Q.result === 'Mismatch' ? '<tr><td class="k">What is wrong *</td><td class="v"><input data-gd="qcnote" value="' + esc(Q.note) + '" placeholder="Colour / shade / size difference…"><div class="small muted">No photo needed here — the merchant uploads the item with the approval card.</div></td></tr>' : '') : '') +
      '</table><div id="gdSplit">' + split() + '</div>' +
      '<div class="dlg-f"><span id="gdMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-gd-cancel>Cancel</button><button class="btn primary" data-gd-ok>Add</button></div></div>';
  };
  const keep = () => { const a = $('[data-gd="inv"]', d), b = $('[data-gd="recv"]', d), c = $('[data-gd="qcnote"]', d); if (a) d._inv = a.value; if (b) d._recv = b.value; if (c) Q.note = c.value; };
  draw(); document.body.appendChild(d); $('[data-gd="' + (fixed ? 'recv' : 'inv') + '"]', d).focus();
  d.addEventListener('input', ev => { if (ev.target.dataset.gd === 'inv' || ev.target.dataset.gd === 'recv') { keep(); $('#gdSplit', d).innerHTML = split(); } });
  d.addEventListener('change', ev => {
    if (ev.target.name === 'gdq') { keep(); Q.result = ev.target.value; draw(); return; }
    if (ev.target.dataset.gdph != null) { keep(); readImg(ev.target.files[0], src => { Q.photo = src; draw(); }); }
  });
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-gd-cancel]')) { d.remove(); return; }
    if (!ev.target.closest('[data-gd-ok]')) return;
    keep();
    const inv = num(d._inv), recv = num(d._recv);
    const msg = t => { $('#gdMsg', d).textContent = t; };
    if (inv <= 0) return msg('Enter the invoice qty.');
    if (String(d._recv || '') === '' || recv < 0) return msg('Enter the received qty (0 or more).');
    if (inv !== Math.floor(inv) || recv !== Math.floor(recv)) return msg('Quantities must be whole numbers.');
    if (qc && !Q.result) return msg('Mark the QC result: Match or Mismatch.');
    if (qc && Q.result === 'Match' && !Q.photo) return msg('Attach the material photo to pass QC.');
    if (qc && Q.result === 'Mismatch' && !String(Q.note || '').trim()) return msg('Write what is wrong with the material.');
    const q = qc ? { result: Q.result, photo: Q.result === 'Match' ? Q.photo : '', note: Q.result === 'Mismatch' ? String(Q.note || '').trim() : '', by: ME.name, at: nowIso() } : null;
    const key = uid(); const add = () => done(grnItemSplit(cands, inv, recv, m.rack || '').map(r => Object.assign(r, { qc: q, _k: key })));
    if (recv > inv + 1e-9) { d.remove(); overInvConfirm({ material }, inv, recv, add); return; }
    d.remove(); add();
  });
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape') d.remove(); if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'file') { ev.preventDefault(); $('[data-gd-ok]', d).click(); } });
}
// the PO of a GRN row; an older gate entry that named its PO fills in for a row that does not carry one
const grnRowPo = r => (r.po && Store.get('purchase_orders', r.po)) || (() => { const iw = Store.get('inwards', GRN_UI.inw); return iw && iw.po_no ? Store.all('purchase_orders').find(x => norm(x.no) === norm(iw.po_no)) || null : null; })();
VIEWS.grn = {
  mod: 'store', render() {
    const edit = can('store', 'edit'); const U = GRN_UI;
    const ready = grnReady();
    const vendors = Array.from(new Set(ready.map(i => i.vendor))).sort();
    if (U.ven && !vendors.includes(U.ven)) Object.assign(U, { ven: '', po: '', inw: '', rows: [] });
    const invs = ready.filter(i => i.vendor === U.ven);
    const iw = invs.find(i => i.id === U.inw) || null;
    const smp = !!(iw && inwNoPo(iw));
    const pos = iw && !smp ? grnPosFor(iw) : [];
    const p = smp ? noPoOf(iw) : null;
    const ipos = smp ? [p] : pos;   // the item's qty is shared over every open PO of the vendor
    const opt = (list, val, ph) => '<option value="">' + ph + '</option>' + list.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === val ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
    let h = '';
    if (edit) {
      const items = iw ? grnItemList(ipos, U.rows).filter(x => !inwIsRgp(iw) || (iw.lines || []).some(l => norm(l.material) === norm(x.code))) : [];   // RGP: only what came back at the gate
      const left = [
        ['Vendor Name *', '<select id="grVen">' + opt(vendors.map(v => [v, v]), U.ven, vendors.length ? 'Select vendor…' : 'Nothing ready for GRN') + '</select>'],
        ['Invoice No *', '<select id="grInv"' + (U.ven ? '' : ' disabled') + '>' + opt(invs.map(i => [i.id, i.bill_no + (i.po_no ? ' · ' + i.po_no : '') + ' · ' + fmtD(i.bill_date) + ' · Qty ' + qtyFmt(i.qty) + (inwIsRgp(i) ? ' · RGP ' + (i.rgp_no || '') : inwNoPo(i) ? ' · sample' : '')]), U.inw, U.ven ? 'Select invoice…' : '—') + '</select>'],
        ['Item *', '<select id="grItem"' + (iw ? '' : ' disabled') + '>' + opt(items.map(x => [x.code, x.code + ' — ' + ((matBy(x.code) || {}).name || '') + ' · pending ' + qtyFmt(x.pen) + (x.pos.size > 1 ? ' on ' + x.pos.size + ' POs' : '') + (grnIsQc(x.code) ? ' · QC' : '')]), '', iw ? (items.length ? 'Select item…' : (U.rows.length ? 'All pending items added' : 'Nothing pending on open POs')) : '—') + '</select>']
      ];
      const right = iw ? [['Gate Entry', esc(iw.no)], ['Invoice Qty', '<b>' + qtyFmt(iw.qty) + '</b>'], ['Invoice Date', fmtD(iw.bill_date)], ['Invoice Photo', iw.photo ? docThumb(iw.photo) : phIcon('inwards', iw.id, 'Open')], ['Invoice Approved By', esc(iw.inv_by || '')]] : [];
      h += '<div class="card"><div class="card-b"><div class="inwform">' + kvTable(left) + (iw ? kvTable(right) : '<div></div>') + '</div>';
      if (iw) {
        const tot = { inv: 0, rec: 0, rej: 0, short: 0, excess: 0, over: 0, grn: 0, total: 0 };
        let hold = 0;
        const body = U.rows.map((r, n) => { const rp = smp ? p : grnRowPo(r); if (!rp) return ''; const l = rp.lines[r.i]; const mt = matBy(l.material) || {}; const pen = grnPen(rp, r); const c = grnCalc(r, pen); Object.keys(tot).forEach(k => { tot[k] += c[k]; });
          if ((r.qc && r.qc.result === 'Mismatch') || c.excess > 0) hold++;
          const qcCell = !r.qc ? '<span class="muted">—</span>' : r.qc.result === 'Match' ? '<span class="st Done">Match</span> ' + photoThumb(r.qc.photo) : '<span class="st Late">Mismatch</span><div class="small">' + esc(r.qc.note) + '</div>';
          return '<tr data-gr="' + n + '"><td class="num">' + (n + 1) + '</td><td>' + esc(smp ? 'Sample' : rp.no) + '</td><td><b>' + esc(l.material) + '</b></td><td>' + esc(mt.name || '') + '</td><td>' + esc(l.uom || mt.uom || '') + '</td><td>' + (l.jc_no ? '<b>' + esc(l.jc_no) + '</b>' + (() => { const j = jcBy(l.jc_no); return j ? '<div class="small muted">' + esc(j.article || '') + (j.colour ? ' · ' + esc(j.colour) : '') + '</div>' : ''; })() : '<span class="muted">No job card</span>') + '</td><td class="num">' + qtyFmt(pen) + '</td><td class="num">' + qtyFmt(c.inv) + '</td><td class="num">' + qtyFmt(c.rec) + '</td><td class="num late-txt">' + (c.short ? qtyFmt(c.short) : '') + '</td>' +
            '<td><input class="qty" type="number" min="0" step="1" data-grrej value="' + (r.rej || '') + '"></td><td class="num"><b>' + qtyFmt(c.grn) + '</b></td><td class="num">' + (c.excess ? '<span class="late-txt">' + qtyFmt(c.excess) + '</span>' : '') + '</td><td class="num late-txt">' + (c.over ? qtyFmt(c.over) : '') + '</td><td class="num">' + qtyFmt(c.total) + '</td><td>' + qcCell + '</td><td><input data-grrack value="' + esc(r.rack || '') + '" style="width:80px"></td><td><button class="btn ghost sm danger" data-act="gr-del" data-n="' + n + '">×</button></td></tr>'; }).join('');
        const match = U.rows.length && Math.abs(tot.total - num(iw.qty)) < 1e-6;
        const badRej = U.rows.some(r => { const rp = smp ? p : grnRowPo(r); if (!rp) return true; const c = grnCalc(r, grnPen(rp, r)); return c.rej > c.avail + 1e-9; });
        h += '<div class="tbl-wrap" style="margin-top:12px"><table><tr><th class="num">Sr</th><th>PO No</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th>Job Card</th><th class="num">PO Pending</th><th class="num">Invoice Qty</th><th class="num">Received Qty</th><th class="num">Short</th><th class="num">Reject</th><th class="num">GRN Qty</th><th class="num">Excess</th><th class="num">No invoice</th><th class="num">Total</th><th>QC</th><th>Rack</th><th></th></tr>' +
          (body || '<tr><td colspan="18" class="empty">Select an item</td></tr>') +
          '<tr class="tt"><td></td><td colspan="6"><b>Grand Total</b></td><td class="num"><b>' + qtyFmt(tot.inv) + '</b></td><td class="num"><b>' + qtyFmt(tot.rec) + '</b></td><td class="num"><b>' + qtyFmt(tot.short) + '</b></td><td class="num"><b>' + qtyFmt(tot.rej) + '</b></td><td class="num"><b>' + qtyFmt(tot.grn) + '</b></td><td class="num"><b>' + qtyFmt(tot.excess) + '</b></td><td class="num"><b>' + qtyFmt(tot.over) + '</b></td><td class="num"><b>' + qtyFmt(tot.total) + '</b></td><td></td><td></td><td></td></tr></table></div>' +
          (tot.rej > 0 ? '<div class="row" style="margin-top:8px"><label style="flex:1">Reject Reason *<input id="grWhy" value="' + esc(U.why || '') + '"></label></div>' : '') +
          (hold ? '<div class="small pend-txt" style="margin-top:8px">' + hold + ' line(s) need approval (QC mismatch → merchant first, then excess → approver). The whole GRN stays on hold — no stock is added until they are decided.</div>' : '');
        h += '</div><div class="card-f"><span class="grn-no">GRN No: <b>' + (match && !badRej ? esc(iw.grn_no || '') : '—') + '</b></span><span class="small muted">Invoice Qty ' + qtyFmt(iw.qty) + ' · Total ' + qtyFmt(tot.total) + '</span><span class="grow"></span><button class="btn primary" data-act="grn-save"' + (match && !badRej ? '' : ' disabled') + '>' + (hold ? 'Submit for approval' : 'Save GRN') + '</button><span id="grnMsg" class="small">' + (badRej ? '<span class="late-txt">Reject is more than the qty received against the PO.</span>' : '') + '</span></div></div>';
      } else h += '</div></div>';
    }
    const notes = []; (iw ? [iw] : []).forEach(i => (i.grn_notes || []).forEach((n, k) => notes.push({ i, n, k })));
    if (iw) h = '<h2 style="margin-top:0">GRN notes · Invoice ' + esc(iw.bill_no) + ' · ' + esc(iw.vendor) + '</h2><div class="tbl-wrap"><table><tr><th>Gate Entry</th><th>GRN No</th><th>Vendor</th><th>Invoice No</th><th class="num">Sr</th><th>Item name on invoice</th><th>Item Code</th><th>Item Name</th><th>Note</th><th>Approved By</th></tr>' +
      (notes.length ? notes.map(({ i, n, k }) => '<tr' + (k === 0 ? ' class="bomfirst"' : '') + '><td>' + esc(i.no) + '</td><td>' + esc(i.grn_no || '') + '</td><td>' + esc(i.vendor) + '</td><td>' + esc(i.bill_no) + '</td><td class="num">' + (k + 1) + '</td><td>' + esc(n.inv_item) + '</td><td><b>' + esc(n.code) + '</b></td><td>' + esc((matBy(n.code) || {}).name || '') + '</td><td>' + esc(n.note || '') + '</td><td>' + esc(i.inv_by || '') + '</td></tr>').join('') : '<tr><td colspan="10" class="empty">No GRN notes on this invoice</td></tr>') + '</table></div>' + h;
    const held = Store.all('grns').filter(g => g.hold);
    if (held.length) {
      const grps = Array.from(new Set(held.map(g => g.group || g.id)));
      h += '<h2>GRNs on hold</h2><div class="tbl-wrap"><table><tr><th>GRN No</th><th>Date</th><th>Vendor</th><th>Invoice No</th><th>PO No</th><th>Waiting for</th><th>GRN By</th></tr>' +
        grps.map(gp => { const ps = grnParts(gp); const g = ps[0]; return '<tr><td><b>' + esc(g.no) + '</b></td><td>' + fmtDT(g.at) + '</td><td>' + esc(g.vendor) + '</td><td>' + esc(g.invoice || '') + '</td><td>' + esc(ps.map(x => x.po_no).join(', ')) + '</td><td><span class="st Pending">' + esc(grnHoldWhy(ps)) + '</span></td><td>' + esc(g.by || '') + '</td></tr>'; }).join('') + '</table></div>';
    }
    const m = setMain(h);
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'grVen') { Object.assign(U, { ven: t.value, po: '', inw: '', rows: [], why: '' }); VIEWS.grn.render(); }
      if (t.id === 'grInv') { Object.assign(U, { inw: t.value, po: '', rows: [], why: '' }); VIEWS.grn.render(); }
      if (t.id === 'grItem' && t.value !== '') { const code = t.value; t.value = '';
        const fix = inwIsRgp(iw) ? r3((iw.lines || []).filter(l => norm(l.material) === norm(code)).reduce((a, l) => a + num(l.inv_qty), 0)) : null;   // RGP: qty fixed at the gate
        grnItemDialog(ipos, code, rows => { U.rows.push(...rows); VIEWS.grn.render(); }, fix); }
      const tr = t.closest && t.closest('tr[data-gr]');
      if (tr && t.dataset.grrej != null) { U.rows[+tr.dataset.gr].rej = Math.max(0, num(t.value)); VIEWS.grn.render(); }
    });
    m.addEventListener('input', e => { const tr = e.target.closest('tr[data-gr]'); if (tr && e.target.dataset.grrack != null) U.rows[+tr.dataset.gr].rack = e.target.value; if (e.target.id === 'grWhy') U.why = e.target.value; });
  }
};
// the rows of one item (split over its job-card lines) go together
ACTIONS['gr-del'] = el => { const U = GRN_UI; const r = U.rows[+el.dataset.n]; if (!r) return; U.rows = U.rows.filter(x => x !== r && !(r._k && x._k === r._k)); VIEWS.grn.render(); };
ACTIONS['grn-save'] = async el => {
  if (!requirePerm('store', 'edit')) return;
  if (el && el.disabled) return; if (el) el.disabled = true;
  try { await jcFresh(); } catch (e) { }   // latest cloud copy first: another user may have posted on this PO / invoice meanwhile
  if (el) el.disabled = false;
  const U = GRN_UI; const iw = Store.get('inwards', U.inw);
  const bad = t => { flash(t, 'err'); VIEWS.grn.render(); };
  if (!iw || !invApproved(iw) || !inwardQcState(iw).ok) return bad('This invoice is not ready for GRN.');
  if (Store.all('grns').some(g => g.inward_id === iw.id)) return bad('This invoice already has a GRN.');
  const smp = inwNoPo(iw);
  const poOf = r => smp ? noPoOf(iw) : grnRowPo(r);
  for (const r of U.rows) {
    const p = poOf(r);
    if (!p || !p.lines[r.i]) return bad('A line is missing — add the items again.');
    if (!smp && (p.cancelled || p.approval !== 'Approved' || norm(p.vendor) !== norm(iw.vendor))) return bad('PO ' + p.no + ' is not an open approved PO of ' + iw.vendor + '.');
    if (num(r.inv) < 0 || num(r.recv) < 0 || num(r.rej) < 0) return bad('A line has a negative qty.');
    if ([r.inv, r.recv, r.rej].some(v => num(v) !== Math.floor(num(v)))) return bad('Quantities must be whole numbers — no decimals on a GRN.');
    if (grnIsQc(p.lines[r.i].material) && !(r.qc && r.qc.result)) return bad(p.lines[r.i].material + ' needs its QC result.');
  }
  const calc = U.rows.map(r => { const p = poOf(r); const l = p.lines[r.i]; const pen = grnPen(p, r); const il = !smp && (iw.lines || []).length && norm(iw.po_no) === norm(p.no) ? inwLineOf(iw, r.i, l.material) : null; if (il) r.inv = num(il.inv_qty); return Object.assign({ r, p, l, pen }, grnCalc(r, pen)); });
  const total = r3(calc.reduce((a, c) => a + c.total, 0));
  if (!calc.length || Math.abs(total - num(iw.qty)) > 1e-6) return bad('Grand total must equal the invoice qty (' + qtyFmt(iw.qty) + ').');
  if (calc.some(c => c.rej > c.avail + 1e-9)) return bad('Reject is more than the qty received against the PO.');
  const why = String(U.why || '').trim();
  if (calc.some(c => c.rej > 0) && !why) return bad('Reject reason is required.');
  // one GRN number for the invoice; one part per PO so every PO keeps its own record
  const byPo = []; calc.forEach(c => { let b = byPo.find(x => x.p.id === c.p.id); if (!b) byPo.push(b = { p: c.p, calc: [] }); b.calc.push(c); });
  const no = iw.grn_no || reserveGrnNo(); const at = nowIso();
  const hold = calc.some(c => (c.r.qc && c.r.qc.result === 'Mismatch') || c.excess > 0);
  const parts = byPo.map((b, n) => {
    const lines = b.calc.flatMap(c => grnSplitLines(b.p, c).map(x => {
      if (!c.r.qc) return x;
      const brands = Array.from(new Set(b.p.lines.filter(pl => norm(pl.material) === norm(x.material)).flatMap(pl => String(pl.brand || '').split(',').map(y => y.trim())).filter(Boolean)));
      return Object.assign(x, { qc: Object.assign({}, c.r.qc, { category: (matBy(x.material) || {}).group || '', brands, merchants: Array.from(new Set(brands.map(brandMerchant).filter(Boolean))), m_status: '' }) });
    }));
    return Store.put('grns', { id: uid(), no, group: iw.id, part: n + 1, parts: byPo.length, hold, date: todayYmd(), at, inward_id: iw.id, inward_no: iw.no, po_id: b.p.id, po_no: b.p.no || '', vendor: iw.vendor, invoice: iw.bill_no, invoice_date: iw.bill_date, reject_reason: why, lines, by: ME.name, sample: (smp && !inwIsRgp(iw)) || undefined, rgp: inwIsRgp(iw) || undefined, rgp_no: inwIsRgp(iw) ? iw.rgp_no : undefined });
  });
  iw.status = hold ? 'GRN Hold' : 'GRN Done'; Store.put('inwards', iw);
  const qcN = calc.filter(c => c.r.qc).length, misN = calc.filter(c => c.r.qc && c.r.qc.result === 'Mismatch').length, exN = calc.filter(c => c.excess > 0).length;
  audit('grn.create', no, iw.no + ' · ' + byPo.map(b => b.p.no || 'sample').join(', ') + ' · inv ' + iw.bill_no + ' · ' + calc.length + ' item(s)' + (qcN ? ' · QC ' + qcN + (misN ? ' (' + misN + ' mismatch)' : '') : '') + (exN ? ' · excess on ' + exN : '') + (hold ? ' · ON HOLD' : ''));
  Object.assign(U, { ven: '', po: '', inw: '', rows: [], why: '' });
  if (!hold) { grnRelease(iw.id, true); VIEWS.grn.render(); return; }
  grnExcessMail(parts);
  flash(esc(no) + ' submitted — on hold: ' + esc(grnHoldWhy(parts)) + '. Stock and the GRN report come after the decision.');
  VIEWS.grn.render();
};
// excess lines that the approver can decide now (their item has no QC decision pending): one mail per GRN
function grnExcessMail(parts) {
  const ls = parts.flatMap(g => (g.lines || []).filter(l => l.excess_status === 'Pending' && num(l.excess) > 0 && !grnQcWaiting(l) && !l.excess_mailed).map(l => ({ g, l })));
  if (!ls.length) return;
  ls.forEach(x => { x.l.excess_mailed = true; }); parts.forEach(g => Store.put('grns', g));
  waSend('excess_pending', ls[0].g.id);
  const to = String(settings().alert_excess_email || '').trim(); const g = ls[0].g;
  const body = 'GRN ' + g.no + ' · ' + g.vendor + ' · Invoice ' + (g.invoice || '') + '\n' + ls.map(({ g: x, l }) => 'PO ' + x.po_no + ' · ' + l.material + ' — ' + ((matBy(l.material) || {}).name || '') + ': PO pending ' + qtyFmt(l.po_pending || 0) + ', invoice ' + qtyFmt(l.inv_qty || 0) + ', excess ' + qtyFmt(l.excess)).join('\n') + '\nGRN by ' + g.by;
  const mq = Store.put('mail_queue', { id: uid(), to, subject: 'Excess material for approval — ' + g.no + ' (' + g.vendor + ')', body, ref: g.no, status: to ? 'queued' : 'no_recipient', name: 'Nexus 2.0', no_reply: true, at: nowIso(), by: ME.name }); if (to) mailSend(mq.id);
}
/* Everything decided → the GRN becomes real: stock, the PO's received qty, reservation for the job cards, the
   debit-note / RTV / Tally tasks and the report. Returns true when it was released. */
function grnRelease(grp, interactive) {
  const parts = grnParts(grp); if (!parts.length) return false;
  const ls = parts.flatMap(g => g.lines || []);
  if (ls.some(grnQcWaiting) || ls.some(l => l.excess_status === 'Pending' || l.excess_status === 'Amend')) {
    if (parts.some(g => g.hold)) grnExcessMail(parts);   // the merchant may have just cleared an item whose excess now goes to the approver
    return false;
  }
  if (!parts.some(g => g.hold) && !interactive) return false;
  const resv = [];
  parts.forEach(g => {
    g.hold = false; g.released_at = nowIso(); Store.put('grns', g);
    const paid = typeof brwSettleFromGrn === 'function' ? brwSettleFromGrn(g) : null;   // a loan is paid back before anything else
    if (typeof mtReserveFromGrn === 'function') resv.push(...mtReserveFromGrn(g, paid));   // bought for a job card → reserved for it
    const p = g.sample ? null : Store.get('purchase_orders', g.po_id);
    if (p) {   // the PO copies what its GRNs now record (never += on a possibly stale line)
      Array.from(new Set((g.lines || []).map(l => l.po_line))).forEach(k => { const l = p.lines[k]; if (!l) return; l.received = grnRecvOf(p, l, k); l.rejected = r3(grnLinesOf(p, l, k).reduce((a, x) => a + num(x.rejected), 0)); });
      Store.put('purchase_orders', p);
      try { poInwSync(Store.get('purchase_orders', p.id)); } catch (e) { console.error(e); }
    }
  });
  const g0 = parts[0]; const iw = Store.get('inwards', g0.inward_id);
  if (iw) { iw.status = 'GRN Done'; Store.put('inwards', iw); }
  const sum = f => r3(ls.reduce((a, l) => a + num(f(l)), 0));
  const totRej = sum(l => l.rejected), totShort = sum(l => l.short), totOver = sum(l => l.over_inv);
  const ven = g0.vendor, inv = g0.invoice || '';
  // the debit note is made here (short / rejected / rejected excess); Accounts checks it, sends it to Tally and mails the vendor
  const dn = typeof dnFromGrn === 'function' ? dnFromGrn(g0.group || g0.id) : null;
  if (dn || totRej > 0 || totShort > 0) autoTask((dn ? 'Debit Note ' + dn.no + ' — ' + inv + ' (' + ven + '): ₹' + money(dn.total) + ' — send it to Tally (Accounts › Debit Notes), print the PDF from Tally and attach it here; it is mailed to the vendor' : 'Debit Note — ' + inv + ' (' + ven + '): reject ' + qtyFmt(totRej) + ', short ' + qtyFmt(totShort)), autoDoer('debit_note', 'ACCOUNTS'), 0,
    { kind: 'debit_note', dn_id: dn ? dn.id : '', auto_from: 'GRN', vendor: ven, invoice: inv, items: ls.filter(l => num(l.rejected) || num(l.short)).map(l => ((matBy(l.material) || {}).name || l.material)).join(', ').slice(0, 300), party: ven, ref: inv });
  if (totOver > 0) autoTask('RTV without invoice — ' + ven + ' inv ' + inv + ': ' + ls.filter(l => num(l.over_inv)).map(l => l.material + ' × ' + qtyFmt(l.over_inv)).join(', ') + ' (received above the invoice)', autoDoer('rtv', 'STORE'), 1, { kind: 'rtv' }, 'GRN');
  if (totRej > 0) autoTask('RTV — ' + ven + ' inv ' + inv + ': ' + ls.filter(l => num(l.rejected)).map(l => l.material + ' × ' + qtyFmt(l.rejected)).join(', '), autoDoer('rtv', 'STORE'), 1, { kind: 'rtv' }, 'GRN');
  autoTask('Tally Entry — GRN ' + g0.no + ' (' + ven + ', inv ' + inv + ')', autoDoer('tally_entry', 'ACCOUNTS'), 1, { kind: 'tally_entry' }, 'GRN');
  audit('grn.final', g0.no, 'stock updated · GRN ' + qtyFmt(sum(l => num(l.accepted) + (l.excess_status === 'Approved' ? num(l.excess) : 0))) + (totRej ? ' / rej ' + qtyFmt(totRej) : '') + (totShort ? ' / short ' + qtyFmt(totShort) : ''));
  // reserves stay with the job card they were made for (no re-share by Needed By)
  waSend('grn_final', g0.id);
  if (typeof tallyAutoGrn === 'function') tallyAutoGrn(g0);   // on the Tally computer with Auto on: straight into Tally
  if (interactive) { flash(esc(g0.no) + ' saved — stock updated.' + (resv.length ? ' Reserved: ' + resv.map(x => x.jc + ' ' + qtyFmt(x.add)).join(', ') + '.' : '')); ACTIONS['print-grn']({ dataset: { id: g0.id } }); }
  else flash('GRN ' + esc(g0.no) + ' is complete — stock updated, report ready in the GRN Register.');
  return true;
}
// merchant row for a QC mismatch found on a GRN line
function grnSwRow(g, l, q, k, edit) {
  return '<tr><td><b>' + esc(g.no) + '</b><div class="small muted">GRN on hold</div></td><td>' + esc(g.vendor) + '</td><td>' + esc(g.po_no) + '</td><td>' + esc(l.material) + '</td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc((q.brands || []).join(', ')) + '</td><td>' + esc((q.merchants || []).join(', ')) + '</td><td>' + esc(q.by || '') + '<div class="small">' + esc(q.note || '') + '</div>' + photoThumb(q.photo) + '</td>' +
    '<td>' + (edit ? attachBox('accept="image/*" data-swf="' + esc(k) + '"', SW_UI.ph[k], 'Attach approval card') + '<div class="small muted">To approve: take one photo of the item together with its approval card and upload it.</div>' : '') + '</td>' +
    '<td>' + (edit ? '<input data-swn="' + esc(k) + '">' : '') + '</td>' +
    (edit ? '<td class="right"><button class="btn sm primary" data-act="qcg-set" data-k="' + esc(k) + '" data-s="Approved">Approve</button> <button class="btn sm danger" data-act="qcg-set" data-k="' + esc(k) + '" data-s="Rejected">Reject</button></td>' : '') + '</tr>';
}
ACTIONS['qcg-set'] = el => {
  if (!requirePerm('merchant', 'edit')) return;
  const k = el.dataset.k; const [gid, code] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)];
  const g = Store.get('grns', gid); if (!g || !g.hold) return;
  const ls = (g.lines || []).filter(l => norm(l.material) === norm(code) && grnQcWaiting(l)); if (!ls.length) return;
  if (el.dataset.s === 'Approved' && !SW_UI.ph[k]) { flash('Upload a photo of the item together with its approval card to approve.', 'err'); return; }
  const note = ($('[data-swn="' + k + '"]') || { value: '' }).value.trim();
  if (el.dataset.s === 'Rejected' && !note) { flash('Write why it is rejected.', 'err'); return; }
  ls.forEach(l => {
    Object.assign(l.qc, { m_status: el.dataset.s, m_photo: SW_UI.ph[k] || '', m_note: note, m_by: ME.name, m_at: nowIso() });
    if (el.dataset.s === 'Rejected') {   // nothing of it comes in: all of it goes back to the vendor, and there is no excess left to decide
      l.rejected = r3(num(l.rejected) + num(l.accepted) + num(l.excess)); l.accepted = 0; l.excess = 0; l.excess_status = ''; l.qc_rejected = true;
    }
  });
  if (el.dataset.s === 'Rejected') g.reject_reason = [g.reject_reason, 'QC rejected by merchant: ' + code + ' — ' + note].filter(Boolean).join('; ');
  Store.put('grns', g); delete SW_UI.ph[k];
  audit('grn.qc_merchant', g.no, code + ' · ' + el.dataset.s + (note ? ' · ' + note : ''));
  const released = grnRelease(g.group || g.id, false);
  if (!released) flash(esc(code) + ' ' + el.dataset.s.toLowerCase() + '. GRN ' + esc(g.no) + ' still waiting: ' + esc(grnHoldWhy(grnParts(g.group || g.id))) + '.');
  VIEWS.swatch.render();
};

/* ================= Excess approval (CEO) ================= */
function canApproveExcess() { return isAdminRole() || can('excess', 'edit'); }
VIEWS.excessapproval = {
  mod: 'purchase', render() {
    const ok = canApproveExcess(); const rows = [];
    Store.all('grns').forEach(g => (g.lines || []).forEach((l, k) => { if (l.excess_status === 'Pending' && !grnQcWaiting(l)) rows.push({ g, l, k }); }));
    setMain('<div class="tbl-wrap"><table><tr><th>GRN No</th><th>GRN Date</th><th>Vendor</th><th>PO No</th><th>Invoice No</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">PO Pending</th><th class="num">Invoice Qty</th><th class="num">Received</th><th class="num">Excess</th><th>GRN By</th>' + (ok ? '<th></th>' : '') + '</tr>' +
      (rows.length ? rows.map(({ g, l, k }) => '<tr><td><b>' + esc(g.no) + '</b></td><td>' + fmtD(g.date) + '</td><td>' + esc(g.vendor) + '</td><td>' + esc(g.po_no) + '</td><td>' + esc(g.invoice || '') + '</td><td>' + esc(l.material) + '</td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(l.po_pending || 0) + '</td><td class="num">' + qtyFmt(l.inv_qty || 0) + '</td><td class="num">' + qtyFmt(l.recv_qty || 0) + '</td><td class="num late-txt"><b>' + qtyFmt(l.excess) + '</b></td><td>' + esc(g.by) + '</td>' +
        (ok ? '<td class="right"><button class="btn sm primary" data-act="ex-set" data-id="' + esc(g.id) + '" data-k="' + k + '" data-s="Approved">Accept</button> <button class="btn sm danger" data-act="ex-set" data-id="' + esc(g.id) + '" data-k="' + k + '" data-s="Rejected">Reject</button></td>' : '') + '</tr>').join('')
        : '<tr><td colspan="14" class="empty">No excess waiting for approval</td></tr>') + '</table></div>');
  }
};
ACTIONS['ex-set'] = el => {
  if (!canApproveExcess()) { flash('Only the CEO can decide excess material.', 'err'); return; }
  const g = Store.get('grns', el.dataset.id); const l = g && g.lines[+el.dataset.k]; if (!l || l.excess_status !== 'Pending') return;
  if (g.by === ME.name && !isSuperAdmin()) { flash('You made this GRN — someone else must decide the excess.', 'err'); return; }
  l.excess_status = el.dataset.s; l.excess_by = ME.name; l.excess_at = nowIso(); Store.put('grns', g);
  audit('grn.excess_' + el.dataset.s.toLowerCase(), g.no, l.material + ' × ' + qtyFmt(l.excess));
  const done = !g.lines.some(x => x.excess_status === 'Pending');
  if (g.hold) grnRelease(g.group || g.id, false);
  else if (!g.lines.some(x => x.excess_status === 'Pending' || x.excess_status === 'Amend')) waSend('grn_final', g.id);
  flash(esc(l.material) + ': excess ' + (el.dataset.s === 'Approved' ? 'accepted — added to stock.' : 'rejected — moved to RTV stock.') + (done ? ' GRN ' + esc(g.no) + ' report is ready.' : ''));
  VIEWS.excessapproval.render();
};

ACTIONS['ex-amend'] = el => {
  if (!canApproveExcess()) { flash('Only the CEO can decide excess material.', 'err'); return; }
  const g = Store.get('grns', el.dataset.id); const l = g && g.lines[+el.dataset.k]; if (!l || l.excess_status !== 'Pending') return;
  if (g.by === ME.name && !isSuperAdmin()) { flash('You made this GRN — someone else must decide the excess.', 'err'); return; }
  // the CEO corrects the excess qty himself and then decides; it does not go back to Store
  formDialog('Amend excess · ' + g.no + ' · ' + l.material, [{ k: 'excess', l: 'Excess Qty', type: 'number', value: l.excess }, { k: 'why', l: 'What was amended', type: 'textarea', req: true }], 'Save amendment', v => {
    const ex = Math.max(0, num(v.excess)); if (ex > num(l.excess) + 1e-9) return 'Excess can only be reduced (it is ' + qtyFmt(l.excess) + ').';
    l.rejected = r3(num(l.rejected) + (num(l.excess) - ex));   // the units taken out of excess go to rejection stock (RTV), they do not disappear
    l.amend_log = (l.amend_log || []).concat([{ at: nowIso(), by: ME.name, remark: v.why + ' (excess ' + qtyFmt(l.excess) + ' → ' + qtyFmt(ex) + ', ' + qtyFmt(num(l.excess) - ex) + ' moved to rejected)', stage: 'Amended at excess approval' }]);
    l.excess = ex; l.excess_status = ex > 0 ? 'Pending' : '';
    Store.put('grns', g); audit('grn.excess_amend', g.no, l.material + ' · excess ' + qtyFmt(ex) + ' · ' + v.why);
    if (g.hold) grnRelease(g.group || g.id, false);
    else if (!g.lines.some(x => x.excess_status === 'Pending' || x.excess_status === 'Amend')) waSend('grn_final', g.id);
    flash(ex > 0 ? 'Excess amended to ' + qtyFmt(ex) + ' — accept or reject it now.' : 'Excess removed.'); VIEWS.excessapproval.render();
  });
};
ACTIONS['ex-fix'] = el => {
  if (!requirePerm('store', 'edit')) return;
  const g = Store.get('grns', el.dataset.id); const l = g && g.lines[+el.dataset.k]; if (!l || l.excess_status !== 'Amend') return;
  const a = (l.amend_log || []).slice(-1)[0] || {};
  formDialog('Correct excess · ' + g.no + ' · ' + l.material, [{ k: 'r', l: 'Reason', type: 'static', value: a.remark }, { k: 'excess', l: 'Excess Qty', type: 'number', value: l.excess }, { k: 'note', l: 'What was corrected', type: 'textarea', req: true }], 'Resend for approval', v => {
    const ex = Math.max(0, num(v.excess)); if (ex > num(l.excess) + 1e-9) return 'Excess can only be reduced here (it was ' + qtyFmt(l.excess) + ').';
    l.rejected = r3(num(l.rejected) + (num(l.excess) - ex)); l.excess = ex;
    l.excess_status = ex > 0 ? 'Pending' : ''; l.amend_log = l.amend_log.concat([{ at: nowIso(), by: ME.name, remark: v.note, stage: 'Corrected' }]);
    Store.put('grns', g); audit('grn.excess_corrected', g.no, l.material + ' · excess ' + qtyFmt(ex) + ' · ' + v.note); if (g.hold) grnRelease(g.group || g.id, false);
    if (g.lines.some(x => x.excess_status === 'Pending')) waSend('excess_pending', g.id); else if (!g.lines.some(x => x.excess_status === 'Amend')) waSend('grn_final', g.id); flash('Corrected' + (ex > 0 ? ' and sent back for excess approval.' : '.')); VIEWS.grnlist.render();
  });
};

/* ================= GRN register ================= */
VIEWS.grnlist = {
  mod: 'store', render() {
    const gs = Store.all('grns').slice().sort((a, b) => b.no < a.no ? -1 : 1);
    setMain('<div class="tbl-wrap"><table><tr><th>GRN No</th><th>GRN Date</th><th>Inward</th><th>PO No</th><th>Vendor</th><th>Invoice No</th><th class="num">Sr</th><th>Item Code</th><th>Item Name</th><th>Job Card</th><th class="num">Invoice Qty</th><th class="num">Received</th><th class="num">Short</th><th class="num">Reject</th><th class="num">GRN Qty</th><th class="num">Excess</th><th>Excess Status</th><th>Rack</th><th>By</th><th>Report</th></tr>' +
      (gs.length ? gs.map(g => { const pend = g.hold || (g.lines || []).some(l => l.excess_status === 'Pending' || l.excess_status === 'Amend'); return g.lines.map((l, i) => '<tr' + (i === 0 ? ' class="bomfirst"' : '') + '><td><b>' + esc(g.no) + '</b></td><td>' + fmtD(g.date) + '</td><td>' + esc(g.inward_no || '') + '</td><td>' + esc(g.po_no) + '</td><td>' + esc(g.vendor) + '</td><td>' + esc(g.invoice || '') + '</td><td class="num">' + (i + 1) + '</td><td>' + esc(l.material) + '</td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td class="nowrap">' + esc(l.jc_no || '') + '</td><td class="num">' + qtyFmt(l.inv_qty || 0) + '</td><td class="num">' + qtyFmt(l.recv_qty != null ? l.recv_qty : num(l.accepted) + num(l.rejected)) + '</td><td class="num">' + qtyFmt(l.short || 0) + '</td><td class="num">' + qtyFmt(l.rejected || 0) + '</td><td class="num">' + qtyFmt(l.accepted || 0) + '</td><td class="num">' + qtyFmt(l.excess || 0) + '</td><td>' + (num(l.excess) > 0 ? '<span class="st ' + (l.excess_status === 'Approved' ? 'Done' : l.excess_status === 'Rejected' ? 'Late' : 'Pending') + '">' + esc(l.excess_status || 'Pending') + '</span>' : '') + (l.excess_status === 'Amend' && can('store', 'edit') ? ' <button class="btn sm primary" data-act="ex-fix" data-id="' + esc(g.id) + '" data-k="' + i + '">Correct</button>' : '') + '</td><td>' + esc(l.rack || '') + '</td><td>' + esc(g.by) + '</td><td>' + (i === 0 ? (pend ? '<span class="st Pending">' + (g.hold ? 'On hold — ' + esc(grnHoldWhy([g])) : 'Excess approval pending') + '</span>' : '<button class="btn sm ghost" data-act="print-grn" data-id="' + esc(g.id) + '">Print</button>') : '') + '</td></tr>').join(''); }).join('') : '<tr><td colspan="20" class="empty">No GRNs yet</td></tr>') + '</table></div>');
  }
};

/* ================= Activity list (basis for tasks & scoring) ================= */
// Every completed step with who did it and when, read from the records themselves.
function activityRows() {
  const A = [];
  const add = (at, act, ref, party, detail, by, result) => { if (at) A.push({ at, act, ref, party: party || '', detail: detail || '', by: by || '', result: result || '' }); };
  Store.all('purchase_orders').forEach(p => {
    add(p.at || p.created_at || p.date, 'PO Raised', p.no, p.vendor, p.lines.length + ' item(s)', p.created_by);
    (p.amend_log || []).forEach(x => add(x.at, 'PO Approval', p.no, p.vendor, x.remark, x.by, 'Amend'));
    if (p.approval === 'Approved') add(p.approved_at, 'PO Approval', p.no, p.vendor, '', p.approved_by, 'Approved');
    if (p.approval === 'Rejected') add(p.approved_at || p.at, 'PO Approval', p.no, p.vendor, p.reject_remark, p.approved_by, 'Rejected');
  });
  Store.all('inwards').forEach(i => {
    add(i.at, 'Gate Entry', i.no, i.vendor, 'Invoice ' + (i.bill_no || '') + ' · Qty ' + qtyFmt(i.qty), i.by);
    if (i.inv_hold_at) add(i.inv_hold_at, 'Invoice Approval', i.no, i.vendor, i.inv_hold_reason, i.inv_hold_by, 'Hold');
    if (i.inv_status === 'Approved' || i.inv_status === 'Rejected') add(i.inv_at, 'Invoice Approval', i.no, i.vendor, i.inv_status === 'Rejected' ? i.inv_reject_reason : (i.grn_notes || []).length + ' note(s)', i.inv_by, i.inv_status);
    (i.qc || []).forEach(q => {
      if (q.result) add(q.at, 'QC Check', i.no, i.vendor, q.material, q.by, q.result);
      if (q.m_status) add(q.m_at, 'Swatch Approval', i.no, i.vendor, q.material + (q.m_note ? ' · ' + q.m_note : ''), q.m_by, q.m_status);
    });
  });
  Store.all('grns').forEach(g => {
    add(g.at || g.date, 'GRN', g.no, g.vendor, 'PO ' + g.po_no + ' · Invoice ' + (g.invoice || '') + ' · ' + g.lines.length + ' item(s)', g.by);
    g.lines.forEach(l => { if (l.excess_status && l.excess_status !== 'Pending') add(l.excess_at, 'Excess Approval', g.no, g.vendor, l.material + ' × ' + qtyFmt(l.excess), l.excess_by, l.excess_status === 'Approved' ? 'Accepted' : 'Rejected'); });
  });
  return A.sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
}
const ACT_UI = { act: '', by: '', from: '', to: '' };
VIEWS.activity = {
  mod: 'audit', render() {
    const all = activityRows(); const U = ACT_UI;
    const rows = all;   // Activity, Done By and Date columns filter the table
    setMain('<div class="toolbar">' + '<span class="muted small">' + rows.length + ' record(s)</span><span class="grow"></span><button class="btn" data-act="act-csv">Export CSV</button></div>' +
      '<div class="tbl-wrap"><table><tr><th>Date &amp; Time</th><th>Activity</th><th>Reference</th><th>Vendor</th><th>Detail</th><th>Result</th><th>Done By</th></tr>' +
      (rows.length ? rows.map(r => '<tr><td>' + fmtDT(r.at) + '</td><td>' + esc(r.act) + '</td><td><b>' + esc(r.ref) + '</b></td><td>' + esc(r.party) + '</td><td>' + esc(r.detail) + '</td><td>' + esc(r.result) + '</td><td>' + esc(r.by) + '</td></tr>').join('') : '<tr><td colspan="7" class="empty">No activity</td></tr>') + '</table></div>');
    VIEWS.activity.rows = rows;
    const m = $('#main');
  }
};
ACTIONS['act-csv'] = () => downloadCsv('activity-' + todayYmd() + '.csv', [['Date & Time', 'Activity', 'Reference', 'Vendor', 'Detail', 'Result', 'Done By']].concat((VIEWS.activity.rows || []).map(r => [fmtDT(r.at), r.act, r.ref, r.party, r.detail, r.result, r.by])));

/* ================= GRN document (format 1: same family as the PO) ================= */
function grnRemark(l, g) {
  const u = l.uom || (matBy(l.material) || {}).uom || '';
  const r = [num(l.rejected) > 0 ? qtyFmt(l.rejected) + ' ' + u + ' rejected' + (g.reject_reason ? ' (' + g.reject_reason + ')' : '') + '.' : '', num(l.short) > 0 ? qtyFmt(l.short) + ' short delivered by vendor.' : '', num(l.excess) > 0 ? qtyFmt(l.excess) + ' excess received' + (l.excess_status ? ' — ' + (l.excess_status === 'Rejected' ? 'rejected (RTV)' : l.excess_status.toLowerCase()) : '') + '.' : ''].filter(Boolean).join(' ');
  return r || 'All received in good condition. Zero rejection.';
}
function grnDocHtml(g) {
  const v = vendorBy(g.vendor) || {}; const s = settings(); const e = x => esc(x == null ? '' : String(x));
  const t = k => g.lines.reduce((a, l) => a + num(l[k] || 0), 0);
  const rec = l => l.recv_qty != null ? num(l.recv_qty) : num(l.accepted) + num(l.rejected);
  const merged = []; (g.lines || []).forEach(l => { const k = norm(l.material); let x = merged.find(y => norm(y.material) === k);
    if (!x) { merged.push(Object.assign({}, l)); return; }
    ['po_pending', 'inv_qty', 'recv_qty', 'short', 'over_inv', 'rejected', 'accepted', 'excess'].forEach(f => { if (l[f] != null || x[f] != null) x[f] = r3(num(x[f]) + num(l[f])); });
    if (!x.excess_status) x.excess_status = l.excess_status || ''; if (l.rack && !String(x.rack || '').split(', ').includes(l.rack)) x.rack = [x.rack, l.rack].filter(Boolean).join(', '); });
  const rows = merged.map((l, i) => { const m = matBy(l.material) || {};
    return '<tr><td class="c">' + (i + 1) + '</td><td>' + e(l.material) + '</td><td>' + e(m.name || '') + '</td><td class="c">' + e(l.uom || m.uom || '') + '</td><td class="r">' + qtyFmt(l.po_pending || 0) + '</td><td class="r">' + qtyFmt(l.inv_qty || 0) + '</td><td class="r">' + qtyFmt(rec(l)) + '</td><td class="r">' + qtyFmt(l.short || 0) + '</td><td class="r">' + qtyFmt(l.rejected || 0) + '</td><td class="r"><b>' + qtyFmt(l.accepted || 0) + '</b></td><td class="r">' + qtyFmt(l.excess || 0) + '</td><td>' + e(num(l.excess) > 0 ? (l.excess_status === 'Rejected' ? 'Rejected (RTV)' : l.excess_status || '') : '') + '</td><td>' + e(l.rack || '') + '</td><td class="po2-note">' + e(grnRemark(l, g)) + '</td></tr>'; }).join('');
  const iw = Store.get('inwards', g.inward_id) || {};
  const sh = t('short'), rj = t('rejected'), ex = t('excess');
  const acts = [sh > 0 ? 'Debit Note to be raised for ' + qtyFmt(sh) + ' short supply.' : '', rj > 0 ? 'Debit Note to be raised for ' + qtyFmt(rj) + ' rejected qty. Vendor informed to collect rejected material within 7 days.' : '', ...g.lines.filter(l => num(l.excess) > 0).map(l => l.excess_status === 'Approved' ? 'Excess ' + qtyFmt(l.excess) + ' of ' + l.material + ' accepted by CEO.' : l.excess_status === 'Rejected' ? 'Excess ' + qtyFmt(l.excess) + ' of ' + l.material + ' rejected by CEO — return to vendor (RTV).' : 'Excess ' + qtyFmt(l.excess) + ' of ' + l.material + ' requires CEO approval before acceptance.')].filter(Boolean);
  const exBy = (g.lines.find(l => num(l.excess) > 0 && l.excess_by) || {}).excess_by || '';
  return '<div class="po2">' +
    '<div class="po2-co"><div class="po2-name">' + e(s.company || '') + '</div><div class="po2-sub">' + e(s.address || '') + '</div><div class="po2-sub">' + [s.gstin ? 'GSTIN: ' + e(s.gstin) : '', s.email ? 'Email: ' + e(s.email) : ''].filter(Boolean).join(' | ') + '</div></div>' +
    '<div class="po2-title">GOODS RECEIPT NOTE</div>' +
    '<div class="po2-parties"><table class="po2-kv"><tr><th>Supplier:</th><td>' + e(g.vendor) + '</td></tr><tr><th>Address:</th><td>' + e([v.address, v.state].filter(Boolean).join(', ')) + '</td></tr><tr><th>GSTIN:</th><td>' + e(v.gstin || '') + '</td></tr></table>' +
    '<table class="po2-kv po2-right"><tr><th>GRN No:</th><td>' + e(g.no) + '</td></tr><tr><th>GRN Date &amp; Time:</th><td>' + e(fmtDT(g.at || g.date)) + '</td></tr><tr><th>PO No:</th><td>' + e(g.po_no) + '</td></tr><tr><th>Invoice No:</th><td>' + e(g.invoice || '') + '</td></tr><tr><th>Invoice Date:</th><td>' + e(fmtD(g.invoice_date || iw.bill_date)) + '</td></tr><tr><th>Gate Entry:</th><td>' + e(g.inward_no || '') + '</td></tr></table></div>' +
    '<table class="po2-items"><thead><tr><th class="c">S No</th><th>Item Code</th><th>Description</th><th class="c">UOM</th><th class="r">PO Pending</th><th class="r">Invoice Qty</th><th class="r">Received</th><th class="r">Short</th><th class="r">Reject</th><th class="r">GRN Qty</th><th class="r">Excess</th><th>Excess Status</th><th>Rack</th><th>Remarks</th></tr></thead><tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td colspan="4" class="r">Total:</td><td class="r">' + qtyFmt(t('po_pending')) + '</td><td class="r">' + qtyFmt(t('inv_qty')) + '</td><td class="r">' + qtyFmt(g.lines.reduce((a, l) => a + rec(l), 0)) + '</td><td class="r">' + qtyFmt(t('short')) + '</td><td class="r">' + qtyFmt(t('rejected')) + '</td><td class="r">' + qtyFmt(t('accepted')) + '</td><td class="r">' + qtyFmt(t('excess')) + '</td><td></td><td></td><td></td></tr></tfoot></table>' +
    (g.reject_reason ? '<div class="po2-rem"><b>Reject reason:</b> ' + e(g.reject_reason) + '</div>' : '') +
    '<div class="po2-terms"><div class="po2-th">Non-Conformance / Action Remark (For Shortage &amp; Rejection):</div>' + (acts.length ? '<ol>' + acts.map(x => '<li>' + e(x) + '</li>').join('') + '</ol>' : 'No non-conformance. All items received as per PO.') + '</div>' +
    '<div class="po2-sign"><div><div class="po2-sl">Inwarding:</div><div class="po2-sn">' + e(iw.by || '') + '</div></div><div style="text-align:center"><div class="po2-sl">Store Keeper (GRN):</div><div class="po2-sn">' + e(g.by || '') + '</div></div><div class="r"><div class="po2-sl">CEO Approval (Excess Qty):</div><div class="po2-sn">' + (ex > 0 ? e(exBy) : '&nbsp;') + '</div></div></div>' +
    '</div>';
}
ACTIONS['print-grn'] = el => {
  const g = Store.get('grns', el.dataset.id); if (!g) return;
  const parts = grnParts(g.group || g.id);
  if (parts.some(x => x.hold)) { flash('GRN report is available after the approvals: ' + grnHoldWhy(parts) + '.', 'err'); return; }
  if (parts.some(x => (x.lines || []).some(l => l.excess_status === 'Pending' || l.excess_status === 'Amend'))) { flash('GRN report is available after the excess approval decision.', 'err'); return; }
  const w = nxDocWin(); if (!w) { flash('Allow pop-ups for this site to print the GRN.', 'err'); return; }
  w.document.write('<html><head><title>' + esc(g.no) + '</title><style>@page{size:A4 landscape;margin:8mm}html,body{margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}' + PO_DOC_CSS + '.grn-pb{page-break-after:always}</style></head><body>' + parts.map((x, n) => '<div' + (n < parts.length - 1 ? ' class="grn-pb"' : '') + '>' + grnDocHtml(x) + '</div>').join('') + '<script>window.onload=function(){window.print()}</' + 'script></body></html>');
  w.document.close();
};
