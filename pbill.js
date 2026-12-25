/* Nexus 2.0 — Purchase Bills (Accounts › Purchase Bills).
   Accounts uploads a vendor bill (PDF / photo); AI users get it read (vendor, GSTIN, bill no. and date, items with
   HSN, qty, rate and GST, freight, total); Accounts checks every field, saves, and sends it to TallyPrime as a
   Purchase voucher through Tally Sync (same engine as GRNs). A bill whose invoice already has a GRN is refused, so a
   purchase never goes to Tally twice. Collection: purchase_bills. */
'use strict';
const PB_UI = { st: 'all', q: '', d: null, busy: false };
const pbAll = () => Store.all('purchase_bills').filter(b => !b.cancelled);
const pbCan = () => isSuperAdmin() || can('accounts', 'edit');
const pbGstin = g => String(g || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const pbR2 = n => Math.round(num(n) * 100) / 100;
const pbCompState = () => (typeof gstState === 'function' ? gstState(settings().gstin || '') : '') || '';
// consignee (ship to) = our company as printed on the bill; its GSTIN state is the buyer side of the GST
const pbCons = d => Object.assign(tallyCompany(), d.cons || {});
const pbConsState = d => { const c = pbCons(d); const g = pbGstin(c.gstin); return c.state || (g.length === 15 ? gstState(g) : '') || pbCompState(); };
const pbVenState = d => d.state || (pbGstin(d.gstin).length === 15 ? gstState(pbGstin(d.gstin)) : '');
// line amounts and the GST split as the voucher will carry them
function pbCalc(d) {
  const lines = (d.lines || []).filter(l => String(l.item || '').trim() && num(l.qty) > 0);
  lines.forEach(l => { l.amt = pbR2(num(l.qty) * num(l.rate)); l.tax = pbR2(l.amt * num(l.gst) / 100); });
  const taxable = pbR2(lines.reduce((s, l) => s + l.amt, 0)), tax = pbR2(lines.reduce((s, l) => s + l.tax, 0));
  const cs = pbConsState(d), vs = pbVenState(d); const inter = d.tax_type === 'IGST' ? true : d.tax_type === 'CGST+SGST' ? false : !!(cs && vs && norm(cs) !== norm(vs));
  const cgst = inter ? 0 : pbR2(tax / 2), sgst = inter ? 0 : pbR2(tax - pbR2(tax / 2)), igst = inter ? tax : 0;
  const freight = pbR2(d.freight); const calc = pbR2(taxable + tax + freight);
  const billTotal = num(d.total) > 0 ? pbR2(d.total) : calc; const round = pbR2(billTotal - calc);
  return { lines, taxable, tax, cgst, sgst, igst, inter, freight, calc, total: billTotal, round, cs, vs };
}
// the same bill already in Nexus: a purchase bill, or a GRN for that invoice
function pbDup(d) {
  const no = norm(d.bill_no), g = pbGstin(d.gstin), vn = norm(d.vendor);
  const same = x => norm(x.bill_no || x.invoice) === no && (g ? pbGstin((vendorBy(x.vendor) || {}).gstin || x.gstin) === g || norm(x.vendor) === vn : norm(x.vendor) === vn);
  const b = pbAll().find(x => x.id !== d.id && same(x)); if (b) return 'already entered on ' + fmtD(String(b.at || '').slice(0, 10)) + ' by ' + (b.by || '');
  const gr = Store.all('grns').find(x => !x.sample && !x.rgp && same(x)); if (gr) return 'this invoice has GRN ' + gr.no + ' — send it from Accounts › Tally Sync instead';
  return '';
}
function pbVoucher(d) {
  const c = tallyCfg(); const k = pbCalc(d); let date = d.bill_date || todayYmd(); if (c.edu) date = String(date).slice(0, 8) + '01';
  const why = [];
  if (!k.lines.length) why.push('no item lines'); if (k.lines.some(l => !(num(l.rate) > 0))) why.push('a line has no rate');
  if (!d.vendor) why.push('no vendor'); if (!d.bill_no) why.push('no bill no.'); if (Math.abs(k.round) > 5) why.push('bill total differs from the lines by ₹' + money(k.round) + ' — check the lines');
  return { cons: Object.assign({}, pbCons(d), { state: k.cs, gstin: pbGstin(pbCons(d).gstin) }), g0: { no: d.bill_no, invoice: d.bill_no, invoice_date: d.bill_date, date: d.bill_date }, parts: [], v: { name: d.vendor, gstin: pbGstin(d.gstin), state: k.vs, address: d.address || '' },
    venState: k.vs, compState: k.cs, inter: k.inter, taxable: k.taxable, cgst: k.cgst, sgst: k.sgst, igst: k.igst, total: k.total, date, why, rid: 'nexus-pb-' + d.id,
    lines: k.lines.map(l => ({ m: { code: l.item }, name: String(l.item).trim().slice(0, 100), unit: tUnit(l.uom), hsn: l.hsn || '', qty: num(l.qty), rate: num(l.rate), gst: num(l.gst), amt: l.amt, tax: l.tax })),
    extra: [{ ledger: c.freight, parent: 'Indirect Expenses', amt: k.freight }, { ledger: c.round, parent: 'Indirect Expenses', amt: k.round }],
    narr: 'Nexus purchase bill ' + d.bill_no + ' · ' + d.vendor + (d.po_no ? ' · PO ' + d.po_no : '') };
}

/* ---------- reading the file and the bill ---------- */
// photos are made smaller (1600 px, still sharp enough to read); a PDF goes as it is up to 2 MB
function pbReadFile(file, cb) {
  if (!file) return cb('');
  if (file.type === 'application/pdf') { if (file.size > 2 * 1024 * 1024) { flash('PDF is too large (max 2 MB) — save it smaller or take a photo.', 'err'); return cb(''); } const fr = new FileReader(); fr.onload = () => cb(String(fr.result)); fr.readAsDataURL(file); return; }
  if (!/^image\//.test(file.type)) { flash('Use a PDF, JPG or PNG.', 'err'); return cb(''); }
  const fr = new FileReader(); fr.onload = () => { const img = new Image(); img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); cb(cv.toDataURL('image/jpeg', 0.82)); }; img.onerror = () => cb(''); img.src = String(fr.result); }; fr.readAsDataURL(file);
}
// the bill text → the form; the item name follows the Nexus item when the HSN / name match one
function pbMatchItem(desc, hsn) {
  const ms = Store.all('materials'); const n = norm(desc);
  return ms.find(m => norm(m.name) === n || norm(m.code) === n) || (hsn ? ms.filter(m => String(m.hsn || '') === String(hsn)).find(m => n.includes(norm(m.name)) || norm(m.name).includes(n)) : null) || null;
}
async function pbAiRead(better) {
  const d = PB_UI.d; const m = /^data:([^;]+);base64,(.*)$/.exec(d.file || ''); if (!m) { flash('Attach the bill first.', 'err'); return; }
  PB_UI.busy = true; VIEWS.pbills.render();
  try {
    const r = await aiCall({ action: 'bill', data: m[2], media_type: m[1] === 'image/jpg' ? 'image/jpeg' : m[1], better: !!better });
    const b = r.bill || {}; d.ai = { model: r.model || '', unclear: b.unclear || [], at: nowIso() };
    const g = pbGstin(b.vendor_gstin);
    const ven = (g && Store.all('vendors').find(v => pbGstin(v.gstin) === g)) || Store.all('vendors').find(v => norm(v.name) === norm(b.vendor_name || ''));
    Object.assign(d, { vendor: ven ? ven.name : String(b.vendor_name || ''), gstin: ven ? pbGstin(ven.gstin) || g : g, state: ven && ven.state ? ven.state : (g.length === 15 ? gstState(g) : ''), address: ven ? ven.address || b.vendor_address || '' : String(b.vendor_address || d.address || ''),
      bill_no: String(b.bill_no || ''), bill_date: /^\d{4}-\d{2}-\d{2}$/.test(b.bill_date || '') ? b.bill_date : d.bill_date, po_no: String(b.po_no || ''), freight: num(b.freight) || '', total: num(b.total) || '',
      lines: (b.lines || []).map(l => { const mm = pbMatchItem(l.description, l.hsn); const qty = num(l.qty); return { item: mm ? mm.name : String(l.description || '').trim(), desc: String(l.description || ''), hsn: String(l.hsn || (mm && mm.hsn) || ''), qty, uom: String(l.uom || (mm && mm.uom) || 'NOS').toUpperCase(), rate: num(l.rate) || (qty ? pbR2(num(l.amount) / qty) : 0), gst: l.gst_pct != null ? num(l.gst_pct) : (mm ? num(mm.gst) : 0), gst_read: l.gst_pct != null, matched: !!mm }; }) });
    { const co = tallyCompany(); const sg = pbGstin(b.ship_to_gstin), bg = pbGstin(b.buyer_gstin); const g2 = sg || bg;
      d.cons = { name: String(b.ship_to_name || b.buyer_name || co.name), gstin: g2.length === 15 ? g2 : co.gstin, address: String(b.ship_to_address || b.buyer_address || co.address),
        state: String(b.ship_to_state || b.buyer_state || '') || (g2.length === 15 ? gstState(g2) : co.state) };
      if (!d.state && b.vendor_state) d.state = String(b.vendor_state); }
    const bt = { taxable: num(b.taxable), cgst: num(b.cgst), sgst: num(b.sgst), igst: num(b.igst) };
    d.bill_tax = bt; d.tax_type = bt.igst > 0 ? 'IGST' : (bt.cgst > 0 || bt.sgst > 0) ? 'CGST+SGST' : '';
    const tTax = bt.cgst + bt.sgst + bt.igst, tBase = bt.taxable || d.lines.reduce((t, l) => t + num(l.qty) * num(l.rate), 0);
    if (tTax > 0 && tBase > 0) { const pct = [0, 0.25, 3, 5, 12, 18, 28].reduce((a, x) => Math.abs(x - tTax / tBase * 100) < Math.abs(a - tTax / tBase * 100) ? x : a, 0); d.lines.forEach(l => { if (!(num(l.gst) > 0) && !l.gst_read) l.gst = pct; }); }
    if (!d.lines.length) d.lines = [{ item: '', hsn: '', qty: '', uom: 'NOS', rate: '', gst: 18 }];
    flash('Bill read. Check every field before saving.' + (d.ai.unclear.length ? ' Not clear: ' + esc(d.ai.unclear.join(', ')) : ''));
  } catch (e) { flash(esc(e.message), 'err'); }
  PB_UI.busy = false; if (curView().v === 'pbills') VIEWS.pbills.render();
}

/* ---------- the screen ---------- */
VIEWS.pbills = {
  mod: 'accounts', render() {
    const ed = pbCan();
    if (PB_UI.d) { setMain(pbFormHtml()); pbBind(); return; }
    const q = norm(PB_UI.q);
    const rows = pbAll().filter(b => PB_UI.st === 'all' || (PB_UI.st === 'pending' ? !b.tally_at : !!b.tally_at)).filter(b => !q || norm([b.no, b.vendor, b.bill_no, b.gstin].join(' ')).includes(q)).sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
    const pend = pbAll().filter(b => !b.tally_at).length, pc = tallyPc();
    let h = '<div class="toolbar">' + seg('pbSt', [{ v: 'all', l: 'All' }, { v: 'pending', l: 'Not in Tally (' + pend + ')' }, { v: 'sent', l: 'In Tally' }], PB_UI.st) +
      '<input id="pbQ" placeholder="Find vendor, bill no., GSTIN" value="' + esc(PB_UI.q) + '"><span class="grow"></span>' +
      '<label class="chip" title="Tick on the computer where TallyPrime runs"><input type="checkbox" id="pbPc"' + (pc ? ' checked' : '') + '> This computer has Tally</label>' +
      (ed ? '<button class="btn" data-act="tl-mast" title="Tally › E: Export › Masters › All Masters (XML)">⬆ Tally masters</button><button class="btn primary" data-act="pb-new">+ Upload bill</button>' : '') + '</div>';
    { const c = tallyCfg(); h += '<div class="small muted" style="margin:-4px 0 8px">Tally: <b>' + esc(c.url) + '</b> · ' + (c.edu ? '<span class="pend-txt">Educational mode ON — vouchers go dated the 1st of the bill month (free Tally takes only the 1st, 2nd and 31st)</span>' : 'Educational mode OFF — vouchers go with the bill date (a free / Educational Tally will refuse dates other than the 1st, 2nd and 31st)') + (isSuperAdmin() ? ' · change in Accounts › Tally Sync › ⚙ Settings' : '') + '<br>' + tallyMastLine() + '</div>'; }
    h += '<div class="tbl-wrap"><table><tr><th>Bill No</th><th>Bill Date</th><th>Vendor</th><th>GSTIN</th><th>Entered</th><th class="num">Items</th><th class="num">Taxable ₹</th><th class="num">GST ₹</th><th class="num">Total ₹</th><th>File</th><th>Tally</th><th></th></tr>' +
      (rows.length ? rows.map(b => { const k = pbCalc(b); const V = pbVoucher(b);
        return '<tr><td><b>' + esc(b.bill_no) + '</b></td><td class="nowrap">' + fmtD(b.bill_date) + '</td><td>' + esc(b.vendor) + '</td><td class="nowrap">' + esc(b.gstin || '') + '</td><td class="nowrap">' + fmtDT(b.at) + '<div class="small muted">' + esc(b.by || '') + '</div></td>' +
          '<td class="num">' + k.lines.length + '</td><td class="num">' + money(k.taxable) + '</td><td class="num">' + money(k.tax) + (k.inter ? ' <span class="muted small">IGST</span>' : '') + '</td><td class="num"><b>' + money(k.total) + '</b></td>' +
          '<td>' + (b.file ? '<a data-act="pb-file" data-id="' + esc(b.id) + '">View</a>' : '') + '</td>' +
          '<td>' + (b.tally_at ? '<span class="ok-txt">Sent</span><div class="small muted">' + fmtDT(b.tally_at) + ' · ' + esc(b.tally_by || '') + '</div>' : V.why.length ? '<span class="late-txt small">' + esc(V.why.join(', ')) + '</span>' : '<span class="pend-txt">Pending</span>') + '</td>' +
          '<td class="nowrap right">' + (ed && pc && !V.why.length ? '<button class="btn sm' + (b.tally_at ? '' : ' primary') + '" data-act="pb-send" data-id="' + esc(b.id) + '"' + (b.tally_at ? ' data-confirm="' + esc(b.no) + ' was already sent to Tally. Send again? Check Tally first so it is not entered twice."' : '') + '>' + (b.tally_at ? 'Send again' : 'Send to Tally') + '</button> ' : '') +
          (!V.why.length ? '<button class="btn sm ghost" data-act="pb-xml" data-id="' + esc(b.id) + '">XML</button> ' : '') + (ed && !b.tally_at ? '<button class="btn sm ghost" data-act="pb-edit" data-id="' + esc(b.id) + '">Edit</button> <button class="btn sm ghost" data-act="pb-del" data-id="' + esc(b.id) + '" data-confirm="Cancel ' + esc(b.no) + '?">✕</button>' : '') + '</td></tr>'; }).join('')
        : '<tr><td colspan="12" class="empty">No purchase bills yet' + (ed ? ' — press + Upload bill' : '') + '</td></tr>') + '</table></div>';
    if (!pc) h += '<div class="small muted" style="margin-top:8px">Send to Tally works on the computer that runs TallyPrime — open Nexus there and tick "This computer has Tally". XML download works anywhere.</div>';
    setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'pbSt') { PB_UI.st = e.detail; VIEWS.pbills.render(); } });
    const qi = $('#pbQ'); if (qi) qi.addEventListener('input', () => { PB_UI.q = qi.value; clearTimeout(PB_UI.t); PB_UI.t = setTimeout(() => { VIEWS.pbills.render(); const i = $('#pbQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
    const pcb = $('#pbPc'); if (pcb) pcb.addEventListener('change', () => { tallyPc(pcb.checked); VIEWS.pbills.render(); });
  }
};
function pbFormHtml() {
  const d = PB_UI.d; const k = pbCalc(d); const ai = aiOk();
  const inp = (key, attrs) => '<input data-pb="' + key + '" value="' + esc(d[key] == null ? '' : d[key]) + '"' + (attrs || '') + '>';
  const vens = Store.all('vendors').map(v => v.name).sort();
  let h = '<div class="toolbar"><button class="btn" data-act="pb-cancel">← Back</button><b style="font-size:15px">' + (d.id ? 'Edit bill ' + esc(d.bill_no) : 'New purchase bill') + '</b><span class="grow"></span></div>';
  h += '<div class="pb-grid"><div class="panel pb-file">' +
    (d.file ? (/^data:application\/pdf/.test(d.file) ? '<iframe src="' + esc(d.file) + '" class="pb-prev"></iframe>' : '<img src="' + esc(d.file) + '" class="pb-prev" data-act="pb-file-cur">') : '<div class="empty" style="padding:40px 10px">Attach the bill (PDF, JPG or PNG)</div>') +
    '<label class="btn" style="margin-top:8px">' + (d.file ? 'Change file' : '📎 Attach bill') + '<input type="file" id="pbFile" accept="application/pdf,image/*" style="display:none"></label>' +
    (ai ? ' <button class="btn primary" data-act="pb-ai"' + (PB_UI.busy || !d.file ? ' disabled' : '') + '>' + (PB_UI.busy ? 'Reading the bill…' : '✨ Fill from bill (AI)') + '</button>' + (d.ai ? ' <button class="btn" data-act="pb-ai2"' + (PB_UI.busy ? ' disabled' : '') + '>Read again (better)</button>' : '') : '<div class="small muted" style="margin-top:6px">AI reading is on for users the Super Admin ticks (Ask Nexus › 👥). Fill the fields by hand.</div>') +
    (d.ai && (d.ai.unclear || []).length ? '<div class="small late-txt" style="margin-top:6px">Not clear on the bill: ' + esc(d.ai.unclear.join(', ')) + '</div>' : '') + '</div>';
  h += '<div class="panel"><table class="jckv">' +
    '<tr><td class="k">Vendor *</td><td class="v"><input data-pb="vendor" list="pbVen" value="' + esc(d.vendor || '') + '"><datalist id="pbVen">' + vens.map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>' + '<span id="pbVenNote">' + pbVenNote(d) + '</span></td>' +
    '<td class="k">Vendor GSTIN</td><td class="v">' + inp('gstin', ' style="text-transform:uppercase"') + '</td></tr>' +
    '<tr><td class="k">Bill No *</td><td class="v">' + inp('bill_no') + '</td><td class="k">Bill Date *</td><td class="v">' + inp('bill_date', ' type="date"') + '</td></tr>' +
    '<tr><td class="k">Vendor state</td><td class="v"><select data-pb="state"><option value=""></option>' + stateNames().map(n => '<option' + (n === pbVenState(d) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select> <span class="small muted" id="pbStNote">' + pbStNote(k) + '</span></td>' +
    '<td class="k">PO No on bill</td><td class="v">' + inp('po_no') + '</td></tr>' +
    '<tr><td class="k">Vendor address</td><td class="v" colspan="3"><input data-pb="address" value="' + esc(d.address || '') + '" style="width:100%"></td></tr>' +
    '<tr><td class="k" colspan="4" style="background:#eef2ff"><b>Consignee (Ship to)</b> <span class="muted small">— our company as on the bill; its GSTIN decides IGST or CGST + SGST</span></td></tr>' +
    '<tr><td class="k">Name</td><td class="v"><input data-pc="name" value="' + esc(pbCons(d).name) + '"></td><td class="k">GSTIN</td><td class="v"><input data-pc="gstin" value="' + esc(pbCons(d).gstin) + '" style="text-transform:uppercase"></td></tr>' +
    '<tr><td class="k">Address</td><td class="v"><input data-pc="address" value="' + esc(pbCons(d).address) + '"></td><td class="k">State</td><td class="v"><select data-pc="state"><option value=""></option>' + stateNames().map(n => '<option' + (n === pbConsState(d) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></td></tr>' +
    '<tr><td class="k">GST type</td><td class="v"><select data-pb="tax_type">' + [['', 'Auto (by state)'], ['CGST+SGST', 'CGST + SGST'], ['IGST', 'IGST']].map(([v, l]) => '<option value="' + v + '"' + ((d.tax_type || '') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></td>' +
    '<td class="k">GST on bill</td><td class="v" id="pbBillTax">' + pbBillTaxHtml(d, k) + '</td></tr></table>';
  h += '<div class="tbl-wrap" style="margin-top:10px"><table class="pb-lines nopage nofilter"><tr><th>Item (Tally stock item)</th><th>HSN</th><th class="num">Qty</th><th>UOM</th><th class="num">Rate ₹</th><th class="num">GST %</th><th class="num">Amount ₹</th><th class="num">GST ₹</th><th></th></tr>' +
    (d.lines || []).map((l, i) => '<tr data-pbl="' + i + '"><td><input data-pl="item" list="pbMat" value="' + esc(l.item || '') + '" style="min-width:220px">' + (l.desc && l.desc !== l.item ? '<div class="small muted">on bill: ' + esc(l.desc) + '</div>' : '') + (tMast().at && l.item ? (tallyItemFor(l.item) ? '<div class="small ok-txt">in Tally: ' + esc(tallyItemFor(l.item).n) + '</div>' : '<div class="small pend-txt">new stock item in Tally</div>') : '') + '</td>' +
      '<td><input data-pl="hsn" value="' + esc(l.hsn || '') + '" style="width:90px"></td><td><input data-pl="qty" type="number" step="any" class="right" value="' + esc(l.qty) + '" style="width:80px"></td>' +
      '<td><input data-pl="uom" value="' + esc(l.uom || '') + '" style="width:70px"></td><td><input data-pl="rate" type="number" step="any" class="right" value="' + esc(l.rate) + '" style="width:90px"></td>' +
      '<td><input data-pl="gst" type="number" step="any" class="right" value="' + esc(l.gst) + '" style="width:60px"></td><td class="num" data-amt>' + money(pbR2(num(l.qty) * num(l.rate))) + '</td><td class="num" data-gamt>' + money(pbR2(pbR2(num(l.qty) * num(l.rate)) * num(l.gst) / 100)) + '</td><td><button class="btn ghost sm" data-act="pb-line-del" data-i="' + i + '">✕</button></td></tr>').join('') +
    '</table></div><datalist id="pbMat">' + Store.all('materials').map(m => '<option value="' + esc(m.name) + '">').join('') + '</datalist>' +
    '<button class="btn sm" data-act="pb-line-add" style="margin-top:6px">+ Line</button>';
  h += '<div class="pb-totwrap"><table class="jckv pb-tot"><tr><td class="k">Freight / other charges</td><td class="v">' + inp('freight', ' type="number" step="any" class="right" style="width:120px"') + '</td></tr>' +
    '<tr><td class="k">Total as on bill *</td><td class="v">' + inp('total', ' type="number" step="any" class="right" style="width:120px"') + '</td></tr></table><div id="pbTot">' + pbTotHtml(k) + '</div></div>' +
    '<div class="toolbar" style="margin-top:10px"><span id="pbMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-act="pb-cancel">Cancel</button><button class="btn primary" data-act="pb-save">Save bill</button></div></div></div>';
  return h;
}
const pbBillTaxHtml = (d, k) => { const b = d.bill_tax; if (!b || !(b.cgst || b.sgst || b.igst || b.taxable)) return '<span class="muted small">— (fill from bill to compare)</span>';
  const mine = k.inter ? 'IGST ' + money(k.igst) : 'CGST ' + money(k.cgst) + ' + SGST ' + money(k.sgst);
  const theirs = [b.taxable ? 'Taxable ' + money(b.taxable) : '', b.cgst ? 'CGST ' + money(b.cgst) : '', b.sgst ? 'SGST ' + money(b.sgst) : '', b.igst ? 'IGST ' + money(b.igst) : ''].filter(Boolean).join(' · ');
  const off = Math.abs((b.cgst + b.sgst + b.igst) - k.tax) > 1 || (b.igst > 0) !== k.inter && (b.cgst + b.sgst + b.igst) > 0;
  return '<b>' + theirs + '</b>' + (off ? '<div class="small late-txt">Nexus works out ' + mine + ' — does not match the bill; check GST % / GST type</div>' : '<div class="small ok-txt">matches: ' + mine + '</div>'); };
const pbVenNote = d => { if (!d.vendor) return ''; const t = typeof tallyLedgerFor === 'function' ? tallyLedgerFor(d.vendor, pbGstin(d.gstin)) : null; const m = tMast();
  return t ? ' <span class="small ok-txt">Tally: existing ledger <b>' + esc(t.n) + '</b> — used as it is</span>' : m.at ? ' <span class="small pend-txt">not in Tally — a new ledger will be made</span>' : (!vendorBy(d.vendor) ? ' <span class="small pend-txt">not in Vendors</span>' : ''); };
const pbStNote = k => k.vs && k.cs ? (k.inter ? 'other state → IGST' : 'same state → CGST + SGST') : '';
const pbTotHtml = k => '<table class="jckv pb-tot"><tr><td class="k">Taxable</td><td class="v num">' + money(k.taxable) + '</td></tr>' +
  (k.inter ? '<tr><td class="k">IGST</td><td class="v num">' + money(k.igst) + '</td></tr>' : '<tr><td class="k">CGST</td><td class="v num">' + money(k.cgst) + '</td></tr><tr><td class="k">SGST</td><td class="v num">' + money(k.sgst) + '</td></tr>') +
  '<tr><td class="k">Lines + GST + freight</td><td class="v num">' + money(k.calc) + '</td></tr>' +
  '<tr><td class="k">Round off</td><td class="v num ' + (Math.abs(k.round) > 5 ? 'late-txt' : '') + '">' + money(k.round) + (Math.abs(k.round) > 5 ? ' — lines do not match the bill total' : '') + '</td></tr></table>';
// typing keeps the draft and updates the sums in place; the boxes themselves are never redrawn while typing
function pbBind() {
  const m = $('#main'); const d = PB_UI.d;
  const keep = () => { $$('[data-pb]', m).forEach(i => { d[i.dataset.pb] = i.value; }); d.cons = Object.assign(pbCons(d), d.cons || {}); $$('[data-pc]', m).forEach(i => { d.cons[i.dataset.pc] = i.value; }); $$('tr[data-pbl]', m).forEach(tr => { const l = d.lines[+tr.dataset.pbl]; if (!l) return; $$('[data-pl]', tr).forEach(i => { l[i.dataset.pl] = i.value; }); }); };
  PB_UI.keep = keep;
  const refresh = () => { keep(); const k = pbCalc(d);
    $$('tr[data-pbl]', m).forEach(tr => { const l = d.lines[+tr.dataset.pbl]; const c = $('[data-amt]', tr); if (l && c) c.textContent = money(pbR2(num(l.qty) * num(l.rate))); const g = $('[data-gamt]', tr); if (l && g) g.textContent = money(pbR2(pbR2(num(l.qty) * num(l.rate)) * num(l.gst) / 100)); });
    const t = $('#pbTot', m); if (t) t.innerHTML = pbTotHtml(k); const bt = $('#pbBillTax', m); if (bt) bt.innerHTML = pbBillTaxHtml(d, k); const sn = $('#pbStNote', m); if (sn) sn.textContent = pbStNote(k); const vn = $('#pbVenNote', m); if (vn) vn.innerHTML = pbVenNote(d); };
  const setVal = (sel, v, root) => { const i = $(sel, root || m); if (i) i.value = v == null ? '' : v; };
  m.addEventListener('input', ev => { if (ev.target.dataset.pb || ev.target.dataset.pl || ev.target.dataset.pc) refresh(); });
  m.addEventListener('change', ev => {
    if (ev.target.id === 'pbFile') { pbReadFile(ev.target.files[0], src => { if (src) { keep(); d.file = src; d.ai = null; VIEWS.pbills.render(); } }); return; }
    if (!ev.target.dataset.pb && !ev.target.dataset.pl && !ev.target.dataset.pc) return;
    if (ev.target.dataset.pc === 'gstin') { keep(); const g = pbGstin(d.cons.gstin); d.cons.gstin = g; setVal('[data-pc="gstin"]', g); if (g.length === 15 && !gstinError(g)) { d.cons.state = gstState(g); setVal('[data-pc="state"]', d.cons.state); } refresh(); return; }
    keep();
    if (ev.target.dataset.pb === 'vendor') { const v = vendorBy(d.vendor); if (v) { d.gstin = pbGstin(v.gstin); d.state = v.state || ''; d.address = v.address || ''; setVal('[data-pb="gstin"]', d.gstin); setVal('[data-pb="state"]', d.state); } }
    if (ev.target.dataset.pb === 'gstin') { const g = pbGstin(d.gstin); d.gstin = g; setVal('[data-pb="gstin"]', g); if (g.length === 15 && !gstinError(g)) { d.state = gstState(g); setVal('[data-pb="state"]', d.state); } }
    if (ev.target.dataset.pl === 'item') { const tr = ev.target.closest('tr'); const l = d.lines[+tr.dataset.pbl]; const mm = Store.all('materials').find(x => norm(x.name) === norm(l.item));
      if (mm) { if (!l.hsn) { l.hsn = mm.hsn || ''; setVal('[data-pl="hsn"]', l.hsn, tr); } if (!l.uom || l.uom === 'NOS') { l.uom = mm.uom || l.uom; setVal('[data-pl="uom"]', l.uom, tr); } if (l.gst === '' || l.gst == null) { l.gst = num(mm.gst); setVal('[data-pl="gst"]', l.gst, tr); } } }
    refresh();
  });
}
ACTIONS['pb-new'] = () => { if (!pbCan()) return; PB_UI.d = { id: '', vendor: '', gstin: '', state: '', bill_no: '', bill_date: todayYmd(), po_no: '', freight: '', total: '', lines: [{ item: '', hsn: '', qty: '', uom: 'NOS', rate: '', gst: 18 }], file: '' }; VIEWS.pbills.render(); };
ACTIONS['pb-edit'] = el => { const b = Store.get('purchase_bills', el.dataset.id); if (!b || !pbCan() || b.tally_at) return; PB_UI.d = clone(b); VIEWS.pbills.render(); };
ACTIONS['pb-cancel'] = () => { PB_UI.d = null; PB_UI.busy = false; VIEWS.pbills.render(); };
ACTIONS['pb-ai'] = () => { if (PB_UI.keep) PB_UI.keep(); pbAiRead(false); };
ACTIONS['pb-ai2'] = () => { if (PB_UI.keep) PB_UI.keep(); pbAiRead(true); };
ACTIONS['pb-line-add'] = () => { PB_UI.keep(); PB_UI.d.lines.push({ item: '', hsn: '', qty: '', uom: 'NOS', rate: '', gst: 18 }); VIEWS.pbills.render(); };
ACTIONS['pb-line-del'] = el => { PB_UI.keep(); PB_UI.d.lines.splice(+el.dataset.i, 1); if (!PB_UI.d.lines.length) PB_UI.d.lines.push({ item: '', hsn: '', qty: '', uom: 'NOS', rate: '', gst: 18 }); VIEWS.pbills.render(); };
ACTIONS['pb-file'] = el => { const b = Store.get('purchase_bills', el.dataset.id); if (b && b.file) nxView(b.file); };
ACTIONS['pb-file-cur'] = () => { if (PB_UI.d && PB_UI.d.file) nxView(PB_UI.d.file); };
ACTIONS['pb-save'] = () => {
  if (!pbCan()) return; PB_UI.keep(); const d = PB_UI.d; const msg = t => { $('#pbMsg').textContent = t; };
  d.vendor = String(d.vendor || '').trim(); d.bill_no = String(d.bill_no || '').trim(); d.gstin = pbGstin(d.gstin);
  if (!d.vendor) return msg('Enter the vendor.'); if (!d.bill_no) return msg('Enter the bill no.'); if (!d.bill_date) return msg('Enter the bill date.');
  if (d.gstin && gstinError(d.gstin)) return msg('Vendor GSTIN: ' + gstinError(d.gstin));
  const k = pbCalc(d); if (!k.lines.length) return msg('Add at least one item line with qty.');
  const nr = k.lines.find(l => !(num(l.rate) > 0)); if (nr) return msg(nr.item + ': enter the rate.');
  if (!(num(d.total) > 0)) return msg('Enter the bill total as printed on the bill.');
  if (Math.abs(k.round) > 5) return msg('The lines + GST + freight come to ₹' + money(k.calc) + ' but the bill total is ₹' + money(k.total) + ' — check qty, rate and GST %.');
  const dup = pbDup(d); if (dup) return msg('Bill ' + d.bill_no + ': ' + dup + '.');
  const isNew = !d.id;
  const rec = Object.assign(isNew ? { id: uid(), at: nowIso(), by: ME.name } : Store.get('purchase_bills', d.id) || {}, {
    no: d.bill_no,
    vendor: d.vendor, gstin: d.gstin, state: pbVenState(d), address: d.address || '', cons: { name: pbCons(d).name, gstin: pbGstin(pbCons(d).gstin), address: pbCons(d).address, state: pbConsState(d) }, bill_no: d.bill_no, bill_date: d.bill_date, po_no: String(d.po_no || '').trim(), freight: num(d.freight), total: pbR2(d.total),
    lines: k.lines.map(l => ({ item: String(l.item).trim(), desc: l.desc || '', hsn: String(l.hsn || '').trim(), qty: num(l.qty), uom: String(l.uom || 'NOS').trim().toUpperCase(), rate: num(l.rate), gst: num(l.gst) })),
    taxable: k.taxable, tax: k.tax, tax_type: d.tax_type || '', bill_tax: d.bill_tax || null, file: d.file || '', ai: d.ai || null, edited_at: isNew ? '' : nowIso() });
  Store.put('purchase_bills', rec); audit(isNew ? 'pbill.create' : 'pbill.edit', rec.no, rec.vendor + ' · bill ' + rec.bill_no + ' · ₹' + money(rec.total) + (d.ai ? ' · AI read' : ''));
  PB_UI.d = null; flash('Bill ' + esc(rec.bill_no) + ' saved.' + (tallyPc() ? ' Press Send to Tally.' : '')); VIEWS.pbills.render();
};
ACTIONS['pb-del'] = el => { const b = Store.get('purchase_bills', el.dataset.id); if (!b || !pbCan() || b.tally_at) return; b.cancelled = true; b.cancelled_by = ME.name; b.cancelled_at = nowIso(); Store.put('purchase_bills', b); audit('pbill.cancel', b.no, b.vendor + ' · bill ' + b.bill_no); VIEWS.pbills.render(); };
ACTIONS['pb-send'] = async el => {
  const b = Store.get('purchase_bills', el.dataset.id); if (!b || !pbCan()) return; el.disabled = true;
  const V = pbVoucher(b); if (V.why.length) { flash(esc(b.no + ': ' + V.why.join(', ')), 'err'); el.disabled = false; return; }
  try { await tallyPost(tallyMastersXml(V)); await new Promise(r => setTimeout(r, 1500)); await tallyPost(tallyVoucherXml(V)); }
  catch (e) { el.disabled = false; flash('Tally not reachable at ' + esc(tallyCfg().url) + ' — is TallyPrime open on this computer with the server on (port 9000)?', 'err'); return; }
  b.tally_at = nowIso(); b.tally_by = ME.name; b.tally_sends = (b.tally_sends || 0) + 1; Store.put('purchase_bills', b);
  audit('tally.pbill', b.no, b.vendor + ' · bill ' + b.bill_no + ' · ₹' + money(V.total) + (tallyCfg().edu ? ' · educational date ' + fmtD(V.date) : ''));
  flash(esc(b.no) + ' sent to Tally (₹' + money(V.total) + '). Check it in Tally › Day Book' + (tallyCfg().edu ? ' on ' + fmtD(V.date) : '') + '.'); VIEWS.pbills.render();
};
ACTIONS['pb-xml'] = el => {
  const b = Store.get('purchase_bills', el.dataset.id); if (!b) return; const V = pbVoucher(b); if (V.why.length) { flash(esc(V.why.join(', ')), 'err'); return; }
  const dl = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/xml' })); a.download = name; a.click(); };
  const base = String(b.no).replace(/[^A-Za-z0-9]+/g, '_'); dl(base + '_1_masters.xml', tallyMastersXml(V)); setTimeout(() => dl(base + '_2_voucher.xml', tallyVoucherXml(V)), 400);
  flash('Two files downloaded. In Tally: Import › Masters (file 1), then Import › Transactions (file 2).');
};
