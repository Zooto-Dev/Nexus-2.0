/* Nexus 2.0 — Purchase Bills (Accounts › Purchase Bills).
   Accounts uploads a vendor bill (PDF / photo); AI users get it read (vendor, GSTIN, bill no. and date, items with
   HSN, qty, rate and GST, freight, total); Accounts checks every field, saves, and sends it to TallyPrime as a
   Purchase voucher through Tally Sync (same engine as GRNs). A bill whose invoice already has a GRN is refused, so a
   purchase never goes to Tally twice. Collection: purchase_bills.
   A gate entry of an invoice (Store › Inwarding) makes its purchase bill by itself: the invoice photo is read at the
   gate, the bill (src 'gate', id gb-<gate entry>) is listed here at once and can go to Tally once its GRN is final. */
'use strict';
const PB_UI = { st: 'all', q: '', d: null, busy: false };
const pbAll = () => Store.all('purchase_bills').filter(b => !b.cancelled);
const pbCan = () => isSuperAdmin() || can('accounts', 'edit');
// the vendor's address as the GST portal has it (same as Tally does from the GSTIN), remembered per GSTIN for 90 days
async function pbPortal(gstin) {
  const g = String(gstin || '').toUpperCase(); if (g.length !== 15 || (typeof gstinError === 'function' && gstinError(g))) return null;
  const c = Store.get('gst_cache', g); if (c && c.address && c.at > new Date(Date.now() - 90 * 864e5).toISOString()) return c;
  if (typeof gstLookup !== 'function') return null;
  const { err, d } = await gstLookup(g); if (err || !d) return null;
  const rec = { id: g, gstin: g, name: d.name || d.legal_name || '', trade_name: d.trade_name || '', address: d.address || '', state: d.state || '', status: d.status || '', at: nowIso() };
  if (rec.address) Store.put('gst_cache', rec); audit('vendors.gst_lookup', g, 'purchase bill · ' + (rec.name || '') + (rec.status ? ' · ' + rec.status : ''));
  return rec;
}
const pbGstin = g => String(g || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const pbR2 = n => Math.round(num(n) * 100) / 100;
const pbCompState = () => (typeof gstState === 'function' ? gstState(settings().gstin || '') : '') || '';
// consignee (ship to) = our company as printed on the bill; its GSTIN state is the buyer side of the GST
const pbCons = () => tallyCompany();   // ship to is always our company (Settings), never taken from the bill
const pbConsState = () => tallyCompany().state || pbCompState();
const pbVenState = d => d.state || (pbGstin(d.gstin).length === 15 ? gstState(pbGstin(d.gstin)) : '');
// line amounts and the GST split as the voucher will carry them
function pbCalc(d) {
  if (d.mode === 'acct') { const a = d.acct || {}; const igst = pbR2(a.igst), cgst = pbR2(a.cgst), sgst = pbR2(a.sgst), tax = pbR2(igst + cgst + sgst), taxable = pbR2(d.taxable);
    const cs = pbConsState(), vs = pbVenState(d); const inter = igst > 0 || (!cgst && !sgst && !!(cs && vs && norm(cs) !== norm(vs)));
    const calc = pbR2(taxable + tax); const total = num(d.total) > 0 ? pbR2(d.total) : calc; return { lines: [], taxable, tax, cgst, sgst, igst, inter, freight: 0, calc, total, round: pbR2(total - calc), cs, vs, acct: true }; }
  const lines = (d.lines || []).filter(l => String(l.item || '').trim() && num(l.qty) > 0);
  lines.forEach(l => { l.amt = pbR2(num(l.qty) * num(l.rate)); l.tax = pbR2(l.amt * num(l.gst) / 100); });
  const freight = pbR2(d.freight);
  // freight / cartage on a supply carries GST at the rate of the goods (the highest line rate) unless the bill says otherwise
  const fgst = d.freight_gst !== undefined && d.freight_gst !== '' && d.freight_gst !== null ? num(d.freight_gst) : lines.reduce((m, l) => Math.max(m, num(l.gst)), 0);
  const ftax = pbR2(freight * fgst / 100);
  const taxable = pbR2(lines.reduce((s, l) => s + l.amt, 0) + freight), tax = pbR2(lines.reduce((s, l) => s + l.tax, 0) + ftax);
  const cs = pbConsState(), vs = pbVenState(d); const inter = d.tax_type === 'IGST' ? true : d.tax_type === 'CGST+SGST' ? false : !!(cs && vs && norm(cs) !== norm(vs));
  const cgst = inter ? 0 : pbR2(tax / 2), sgst = inter ? 0 : pbR2(tax - pbR2(tax / 2)), igst = inter ? tax : 0;
  const calc = pbR2(taxable + tax);
  const billTotal = num(d.total) > 0 ? pbR2(d.total) : calc; const round = pbR2(billTotal - calc);
  return { lines, taxable, tax, cgst, sgst, igst, inter, freight, fgst, ftax, calc, total: billTotal, round, cs, vs };
}
// the same bill already in Nexus: a purchase bill, or a GRN for that invoice
function pbDup(d) {
  const no = norm(d.bill_no), g = pbGstin(d.gstin), vn = norm(d.vendor);
  const same = x => norm(x.bill_no || x.invoice) === no && (g ? pbGstin((vendorBy(x.vendor) || {}).gstin || x.gstin) === g || norm(x.vendor) === vn : norm(x.vendor) === vn);
  const b = pbAll().find(x => x.id !== d.id && same(x)); if (b) return 'already entered on ' + fmtD(String(b.at || '').slice(0, 10)) + ' by ' + (b.by || '');
  const gr = Store.all('grns').find(x => !x.sample && !x.rgp && !(d.inward_id && x.inward_id === d.inward_id) && same(x)); if (gr) return 'this invoice has GRN ' + gr.no + ' — send it from Accounts › Tally Sync instead';
  return '';
}
// what stops a bill from going to Tally — cheap, used by the list and auto-sync (the full voucher is built only to send)
// vendor master index by GSTIN and by name (rebuilt when the data changes)
let PB_VIX = null, PB_VIX_V = -1;
function pbInMaster(d) {
  const ver = typeof DB_VER !== 'undefined' ? DB_VER : 0;
  if (!PB_VIX || PB_VIX_V !== ver) { PB_VIX = new Set(); Store.all('vendors').forEach(v => { if (v.gstin) PB_VIX.add('g:' + String(v.gstin).trim().toUpperCase()); PB_VIX.add('n:' + norm(v.name)); }); PB_VIX_V = ver; }
  const g = pbGstin(d.gstin); return g ? PB_VIX.has('g:' + g) : PB_VIX.has('n:' + norm(d.vendor));
}
function pbWhy(d, k) {
  k = k || pbCalc(d); const why = [];
  if (d.src === 'gate') { const gw = pbGateWhy(d); if (d.scan !== 'done' && !d.checked) return gw.length ? gw : ['invoice not read yet']; why.push(...gw); }
  if (!k.acct) { if (!k.lines.length) why.push('no item lines'); if (k.lines.some(l => !(num(l.rate) > 0))) why.push('a line has no rate'); } else if (!(k.taxable > 0)) why.push('no taxable value');
  if (!d.vendor) why.push('no vendor'); else if (!pbInMaster(d)) why.push('vendor ' + (pbGstin(d.gstin) || d.vendor) + ' is not in the Vendor master — add it with + GST se vendor (its name, address, state and PIN go to Tally from there)'); if (!d.bill_no) why.push('no bill no.'); if (Math.abs(k.round) > 5) why.push('bill total differs from the lines by ₹' + money(k.round) + ' — check the lines');
  return why;
}
function pbVoucher(d) {
  const c = tallyCfg(); const k = pbCalc(d); let date = d.bill_date || todayYmd(); if (c.edu) date = String(date).slice(0, 8) + '01';
  const why = pbWhy(d, k);
  return { cons: tallyCompany(), g0: { no: d.bill_no, invoice: d.bill_no, invoice_date: d.bill_date, date: d.bill_date }, parts: [], v: tallyVenFromMaster({ name: d.vendor, gstin: pbGstin(d.gstin), state: k.vs, address: '' }),
    venState: k.vs, compState: k.cs, inter: k.inter, taxable: k.taxable, cgst: k.cgst, sgst: k.sgst, igst: k.igst, total: k.total, date, why, rid: 'nexus-pb-' + d.id,
    acct: !!k.acct, lines: k.lines.map(l => ({ m: { code: l.item }, name: String(l.item).trim().slice(0, 100), unit: tUnit(l.uom), hsn: l.hsn || '', qty: num(l.qty), rate: num(l.rate), gst: num(l.gst), amt: l.amt, tax: l.tax })),
    extra: [{ ledger: c.freight, parent: 'Indirect Expenses', amt: k.freight }, { ledger: c.round, parent: 'Indirect Expenses', amt: k.round }],
    narr: 'Nexus purchase bill ' + d.bill_no + ' · ' + d.vendor + (d.po_no ? ' · PO ' + d.po_no : '') };
}

/* ---------- reading the file and the bill ---------- */
// photos are made smaller (1600 px, still sharp enough to read); a PDF goes as it is up to 2 MB
// the bill file is kept exactly as it came (photo or PDF, no compression); it goes to private storage on save,
// not into the record, so the list stays light for everyone
const PB_MAX_FILE = 15 * 1024 * 1024;
function pbReadFile(file, cb) {
  if (!file) return cb('');
  if (file.type !== 'application/pdf' && !/^image\//.test(file.type)) { flash('Use a PDF or a photo (JPG / PNG).', 'err'); return cb(''); }
  if (file.size > PB_MAX_FILE) { flash('The file is too large (max 15 MB).', 'err'); return cb(''); }
  const fr = new FileReader(); fr.onload = () => cb(String(fr.result)); fr.onerror = () => { flash('The file could not be read.', 'err'); cb(''); }; fr.readAsDataURL(file);
}
async function pbUploadFile(id, file) {
  if (!file || !CLOUD || !SB) return null;
  const ext = (String(file.name || '').split('.').pop() || (file.type === 'application/pdf' ? 'pdf' : 'jpg')).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
  const path = todayYmd().slice(0, 7) + '/' + id + '-' + Date.now().toString(36) + '.' + ext;
  const { error } = await SB.storage.from('bill-files').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (error) throw new Error(error.message || 'upload failed');
  return { path, type: file.type || '', name: String(file.name || '').slice(0, 120), size: file.size };
}
async function pbFileUrl(b) {
  if (b.file) return b.file;
  if (!b.file_path && b.inward_id) return (await phGet('inwards', b.inward_id)) || '';   // a gate bill shows the gate entry's own photo
  if (!b.file_path || !SB) return '';
  const { data, error } = await SB.storage.from('bill-files').createSignedUrl(b.file_path, 300);
  if (error) { flash('Could not open the bill file: ' + esc(error.message), 'err'); return ''; }
  return data.signedUrl;
}
// the bill text → the form; the item name follows the Nexus item when the HSN / name match one
function pbMatchItem(desc, hsn) {
  const ms = Store.all('materials'); const n = norm(desc);
  return ms.find(m => norm(m.name) === n || norm(m.code) === n) || (hsn ? ms.filter(m => String(m.hsn || '') === String(hsn)).find(m => n.includes(norm(m.name)) || norm(m.name).includes(n)) : null) || null;
}
// Tally gets the bill exactly as the vendor wrote it: the item is the bill's own description and unit; the Nexus item is only noted (code)
const pbAiLine = (l, mm) => { const qty = num(l.qty); return { code: mm ? mm.code : '', item: String(l.description || '').trim() || (mm ? mm.name : ''), desc: String(l.description || ''), hsn: String(l.hsn || (mm && mm.hsn) || ''), qty, uom: String(l.uom || 'NOS').toUpperCase(), rate: num(l.rate) || (qty ? pbR2(num(l.amount) / qty) : 0), gst: l.gst_pct != null ? num(l.gst_pct) : (mm ? num(mm.gst) : 0), gst_read: l.gst_pct != null, matched: !!mm }; };
// the GST printed on the bill: kept to compare, picks the GST type, and gives a rate to lines that have none
function pbAiTax(d, b) {
  const bt = { taxable: num(b.taxable), cgst: num(b.cgst), sgst: num(b.sgst), igst: num(b.igst) };
  d.bill_tax = bt; d.tax_type = bt.igst > 0 ? 'IGST' : (bt.cgst > 0 || bt.sgst > 0) ? 'CGST+SGST' : '';
  const tTax = bt.cgst + bt.sgst + bt.igst, tBase = bt.taxable || d.lines.reduce((t, l) => t + num(l.qty) * num(l.rate), 0);
  if (tTax > 0 && tBase > 0) { const pct = [0, 0.25, 3, 5, 12, 18, 28].reduce((a, x) => Math.abs(x - tTax / tBase * 100) < Math.abs(a - tTax / tBase * 100) ? x : a, 0); d.lines.forEach(l => { if (!(num(l.gst) > 0) && !l.gst_read) l.gst = pct; }); }
}
async function pbAiRead(better) {
  const d = PB_UI.d; let src = d.file || '';
  if (/^data:image\//.test(src) && dataUrlBytes(src) > 3.5 * 1024 * 1024) src = await new Promise(ok => { const im = new Image(); im.onload = () => ok(imgShrink(im, 2600, 3.5 * 1024 * 1024, 1600)); im.onerror = () => ok(d.file); im.src = d.file; });   // only the copy sent for reading
  const m = /^data:([^;]+);base64,(.*)$/.exec(src); if (!m) { flash(d.file_path ? 'Attach the bill again to read it.' : 'Attach the bill first.', 'err'); return; }
  PB_UI.busy = true; VIEWS.pbills.render();
  try {
    const r = await aiCall({ action: 'bill', data: m[2], media_type: m[1] === 'image/jpg' ? 'image/jpeg' : m[1], better: !!better });
    const b = r.bill || {}; d.ai = { model: r.model || '', unclear: b.unclear || [], at: nowIso() };
    const g = pbGstin(b.vendor_gstin);
    const ven = g ? Store.all('vendors').find(v => pbGstin(v.gstin) === g) : Store.all('vendors').find(v => norm(v.name) === norm(b.vendor_name || ''));   // GSTIN only, when the bill has one
    Object.assign(d, { vendor: ven ? ven.name : String(b.vendor_name || ''), gstin: ven ? pbGstin(ven.gstin) || g : g, state: ven && ven.state ? ven.state : (g.length === 15 ? gstState(g) : ''), address: ven ? ven.address || b.vendor_address || '' : String(b.vendor_address || d.address || ''),
      bill_no: String(b.bill_no || ''), bill_date: /^\d{4}-\d{2}-\d{2}$/.test(b.bill_date || '') ? b.bill_date : d.bill_date, po_no: String(b.po_no || ''), freight: num(b.freight) || '', total: num(b.total) || '',
      lines: (b.lines || []).map(l => pbAiLine(l, pbMatchItem(l.description, l.hsn))) });
    if (!d.state && b.vendor_state) d.state = String(b.vendor_state);
    pbAiTax(d, b);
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
    const pend = pbAll().filter(b => !b.tally_at).length, pc = tallyPc(), canGo = pbAll().filter(b => !b.tally_at && !pbWhy(b).length).length;
    let h = '<div class="toolbar">' + seg('pbSt', [{ v: 'all', l: 'All' }, { v: 'pending', l: 'Not in Tally (' + pend + ')' }, { v: 'sent', l: 'In Tally' }], PB_UI.st) +
      '<input id="pbQ" placeholder="Find vendor, bill no., GSTIN" value="' + esc(PB_UI.q) + '"><span class="grow"></span>' +
      '<label class="chip" title="Tick on the computer where TallyPrime runs"><input type="checkbox" id="pbPc"' + (pc ? ' checked' : '') + '> This computer has Tally</label>' +
      (ed ? '<button class="btn" data-act="tl-mast" title="Tally › E: Export › Masters › All Masters (XML)">⬆ Tally masters</button><button class="btn" data-act="pb-g2b" title="GSTR-2B / 2A Excel: GSTIN of supplier, Trade/Legal name, Invoice number, … Taxable Value, Integrated / Central / State Tax">⬆ GSTR-2B Excel</button><button class="btn primary" data-act="pb-new">+ Upload bill</button>' : '') +
      (ed && pc && canGo ? '<button class="btn primary" data-act="pb-send-all">Send all to Tally (' + canGo + ')</button>' : '') + '</div>';
    { const c = tallyCfg(); h += '<div class="small muted" style="margin:-4px 0 8px">Tally: <b>' + esc(c.url) + '</b> · ' + (c.edu ? '<span class="pend-txt">Educational mode ON — vouchers go dated the 1st of the bill month (free Tally takes only the 1st, 2nd and 31st)</span>' : 'Educational mode OFF — vouchers go with the bill date (a free / Educational Tally will refuse dates other than the 1st, 2nd and 31st)') + (isSuperAdmin() ? ' · change in Accounts › Tally Sync › ⚙ Settings' : '') + '<br>' + tallyMastLine() + '<br>' + tallyAutoLine() + '</div>'; }
    h += '<div class="tbl-wrap"><table><tr><th>Bill No</th><th>Bill Date</th><th>Vendor</th><th>GSTIN</th><th>Gate Entry</th><th>GRN No</th><th>Entered</th><th class="num">Items</th><th class="num">Taxable ₹</th><th class="num">GST ₹</th><th class="num">Total ₹</th><th>File</th><th>Tally</th><th></th></tr>' +
      (rows.length ? rows.slice(0, PB_UI.limit || 200).map(b => { const k = pbCalc(b); const V = { why: pbWhy(b, k) };
        return '<tr><td><b>' + esc(b.bill_no) + '</b></td><td class="nowrap">' + fmtD(b.bill_date) + '</td><td>' + esc(b.vendor) + '</td><td class="nowrap">' + esc(b.gstin || '') + '</td><td class="nowrap">' + esc(b.inward_no || '') + '</td><td class="nowrap">' + esc(b.grn_no || '') + '</td><td class="nowrap">' + fmtDT(b.at) + '<div class="small muted">' + esc(b.by || '') + '</div></td>' +
          '<td class="num">' + (k.acct ? '<span class="muted small" title="from GSTR-2B: ledger entry, no items">2B</span>' : k.lines.length) + '</td><td class="num">' + money(k.taxable) + '</td><td class="num">' + money(k.tax) + (k.inter ? ' <span class="muted small">IGST</span>' : '') + '</td><td class="num"><b>' + money(k.total) + '</b></td>' +
          '<td>' + (b.file || b.file_path || b.inward_id ? '<a data-act="pb-file" data-id="' + esc(b.id) + '">View</a>' : '') + '</td>' +
          '<td>' + (b.tally_at ? '<span class="ok-txt">Sent</span><div class="small muted">' + fmtDT(b.tally_at) + ' · ' + esc(b.tally_by || '') + '</div>' : V.why.length ? '<span class="late-txt small">' + esc(V.why.join(', ')) + '</span>' : '<span class="pend-txt">Pending</span>') + '</td>' +
          '<td class="nowrap right">' + (ed && pc && !V.why.length ? '<button class="btn sm' + (b.tally_at ? '' : ' primary') + '" data-act="pb-send" data-id="' + esc(b.id) + '"' + (b.tally_at ? ' data-confirm="' + esc(b.no) + ' was already sent to Tally. Send again? Check Tally first so it is not entered twice."' : '') + '>' + (b.tally_at ? 'Send again' : 'Send to Tally') + '</button> ' : '') +
          (!V.why.length ? '<button class="btn sm ghost" data-act="pb-xml" data-id="' + esc(b.id) + '">XML</button> ' : '') + (ed && b.src === 'gate' && !b.tally_at && !b.checked && b.scan !== 'reading' && pbGateCan() ? '<button class="btn sm ghost" data-act="pb-rescan" data-id="' + esc(b.id) + '">Read again</button> ' : '') +
          (ed && !b.tally_at && b.mode !== 'acct' ? '<button class="btn sm ghost" data-act="pb-edit" data-id="' + esc(b.id) + '">Edit</button> <button class="btn sm ghost" data-act="pb-del" data-id="' + esc(b.id) + '" data-confirm="Cancel ' + esc(b.no) + '?">✕</button>' : '') + '</td></tr>'; }).join('')
        : '<tr><td colspan="14" class="empty">No purchase bills yet' + (ed ? ' — press + Upload bill' : '') + '</td></tr>') + '</table></div>' +
      (rows.length > (PB_UI.limit || 200) ? '<div class="toolbar" style="justify-content:center"><span class="muted small">Showing ' + (PB_UI.limit || 200) + ' of ' + rows.length + ' — search to find a bill, or</span><button class="btn" data-act="pb-more">Show 500 more</button></div>' : '');
    if (!pc) h += '<div class="small muted" style="margin-top:8px">Send to Tally works on the computer that runs TallyPrime — open Nexus there and tick "This computer has Tally". XML download works anywhere.</div>';
    setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'pbSt') { PB_UI.st = e.detail; PB_UI.limit = 200; VIEWS.pbills.render(); } });
    const qi = $('#pbQ'); if (qi) qi.addEventListener('input', () => { PB_UI.q = qi.value; PB_UI.limit = 200; clearTimeout(PB_UI.t); PB_UI.t = setTimeout(() => { VIEWS.pbills.render(); const i = $('#pbQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
    const pcb = $('#pbPc'); if (pcb) pcb.addEventListener('change', () => { tallyPc(pcb.checked); VIEWS.pbills.render(); });
  }
};
function pbFormHtml() {
  const d = PB_UI.d; const k = pbCalc(d); const ai = aiOk();
  const inp = (key, attrs) => '<input data-pb="' + key + '" value="' + esc(d[key] == null ? '' : d[key]) + '"' + (attrs || '') + '>';
  const vens = Store.all('vendors').map(v => v.name).sort();
  let h = '<div class="toolbar"><button class="btn" data-act="pb-cancel">← Back</button><b style="font-size:15px">' + (d.id ? 'Edit bill ' + esc(d.bill_no) : 'New purchase bill') + '</b><span class="grow"></span></div>';
  h += '<div class="pb-grid"><div class="panel pb-file">' +
    (!d.file && d.file_path ? '<div class="empty" style="padding:30px 10px">Bill file saved — <a data-act="pb-file-saved">open the original</a></div>' : '') +
    (d.file ? (/^data:application\/pdf/.test(d.file) ? '<iframe src="' + esc(d.file) + '" class="pb-prev"></iframe>' : '<img src="' + esc(d.file) + '" class="pb-prev" data-act="pb-file-cur">') : '<div class="empty" style="padding:40px 10px">Attach the bill (PDF, JPG or PNG)</div>') +
    '<label class="btn" style="margin-top:8px">' + (d.file || d.file_path ? 'Change file' : '📎 Attach bill') + '<input type="file" id="pbFile" accept="application/pdf,image/*" style="display:none"></label>' +
    (ai ? ' <button class="btn primary" data-act="pb-ai"' + (PB_UI.busy || !d.file ? ' disabled' : '') + '>' + (PB_UI.busy ? 'Reading the bill…' : '✨ Fill from bill (AI)') + '</button>' + (d.ai ? ' <button class="btn" data-act="pb-ai2"' + (PB_UI.busy ? ' disabled' : '') + '>Read again (better)</button>' : '') : '<div class="small muted" style="margin-top:6px">AI reading is on for users the Super Admin ticks (Ask Nexus › 👥). Fill the fields by hand.</div>') +
    (d.ai && (d.ai.unclear || []).length ? '<div class="small late-txt" style="margin-top:6px">Not clear on the bill: ' + esc(d.ai.unclear.join(', ')) + '</div>' : '') + '</div>';
  h += '<div class="panel"><table class="jckv">' +
    '<tr><td class="k">Vendor *</td><td class="v"><input data-pb="vendor" list="pbVen" value="' + esc(d.vendor || '') + '"><datalist id="pbVen">' + vens.map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>' + '<span id="pbVenNote">' + pbVenNote(d) + '</span></td>' +
    '<td class="k">Vendor GSTIN</td><td class="v">' + inp('gstin', ' style="text-transform:uppercase"') + '</td></tr>' +
    '<tr><td class="k">Bill No *</td><td class="v">' + inp('bill_no') + '</td><td class="k">Bill Date *</td><td class="v">' + inp('bill_date', ' type="date"') + '</td></tr>' +
    '<tr><td class="k">Vendor state</td><td class="v"><select data-pb="state"><option value=""></option>' + stateNames().map(n => '<option' + (n === pbVenState(d) ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select> <span class="small muted" id="pbStNote">' + pbStNote(k) + '</span></td>' +
    '<td class="k">PO No on bill</td><td class="v">' + inp('po_no') + '</td></tr>' +
    '<tr><td class="k">Vendor address</td><td class="v" colspan="3"><span class="small muted">Not sent from Nexus — Tally uses its own ledger address. For a new vendor, open the ledger in Tally once and fetch the details by GSTIN.</span></td></tr>' +
    '<tr><td class="k">Ship to</td><td class="v" colspan="3"><b>' + esc(pbCons().name) + '</b> · ' + esc(pbCons().gstin) + ' · ' + esc(pbCons().address) + ' <span class="muted small">(fixed — our company)</span></td></tr>' +
    '<tr><td class="k">Tally ledgers</td><td class="v" colspan="3" id="pbLedNote">' + pbLedNote(k) + '</td></tr>' +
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
    '<tr><td class="k">GST % on freight</td><td class="v">' + '<input data-pb="freight_gst" type="number" step="any" class="right" style="width:70px" placeholder="' + esc(k.fgst) + '" value="' + esc(d.freight_gst == null ? '' : d.freight_gst) + '"> <span class="small muted">blank = item rate (' + esc(k.fgst) + '%)</span></td></tr>' +
    '<tr><td class="k">Total as on bill *</td><td class="v">' + inp('total', ' type="number" step="any" class="right" style="width:120px"') + '</td></tr></table><div id="pbTot">' + pbTotHtml(k) + '</div></div>' +
    '<div class="toolbar" style="margin-top:10px"><span id="pbMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-act="pb-cancel">Cancel</button><button class="btn primary" data-act="pb-save">Save bill</button></div></div></div>';
  return h;
}
const pbBillTaxHtml = (d, k) => { const b = d.bill_tax; if (!b || !(b.cgst || b.sgst || b.igst || b.taxable)) return '<span class="muted small">— (fill from bill to compare)</span>';
  const mine = k.inter ? 'IGST ' + money(k.igst) : 'CGST ' + money(k.cgst) + ' + SGST ' + money(k.sgst);
  const theirs = [b.taxable ? 'Taxable ' + money(b.taxable) : '', b.cgst ? 'CGST ' + money(b.cgst) : '', b.sgst ? 'SGST ' + money(b.sgst) : '', b.igst ? 'IGST ' + money(b.igst) : ''].filter(Boolean).join(' · ');
  const off = Math.abs((b.cgst + b.sgst + b.igst) - k.tax) > 1 || (b.igst > 0) !== k.inter && (b.cgst + b.sgst + b.igst) > 0;
  return '<b>' + theirs + '</b>' + (off ? '<div class="small late-txt">Nexus works out ' + mine + ' — does not match the bill; check GST % / GST type</div>' : '<div class="small ok-txt">matches: ' + mine + '</div>'); };
const pbLedNote = k => { const L = tLeds(k.inter); return '<b>' + esc(L.purchase) + '</b> + ' + (k.inter ? '<b>' + esc(L.igst) + '</b>' : '<b>' + esc(L.cgst) + '</b> + <b>' + esc(L.sgst) + '</b>') + ' <span class="muted small">(' + (k.inter ? 'vendor outside ' : 'vendor in ') + esc(k.cs || 'our state') + ')</span>'; };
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
  const keep = () => { $$('[data-pb]', m).forEach(i => { d[i.dataset.pb] = i.value; }); $$('tr[data-pbl]', m).forEach(tr => { const l = d.lines[+tr.dataset.pbl]; if (!l) return; $$('[data-pl]', tr).forEach(i => { l[i.dataset.pl] = i.value; }); }); };
  PB_UI.keep = keep;
  const refresh = () => { keep(); const k = pbCalc(d);
    $$('tr[data-pbl]', m).forEach(tr => { const l = d.lines[+tr.dataset.pbl]; const c = $('[data-amt]', tr); if (l && c) c.textContent = money(pbR2(num(l.qty) * num(l.rate))); const g = $('[data-gamt]', tr); if (l && g) g.textContent = money(pbR2(pbR2(num(l.qty) * num(l.rate)) * num(l.gst) / 100)); });
    const t = $('#pbTot', m); if (t) t.innerHTML = pbTotHtml(k); const bt = $('#pbBillTax', m); if (bt) bt.innerHTML = pbBillTaxHtml(d, k); const sn = $('#pbStNote', m); if (sn) sn.textContent = pbStNote(k); const ln = $('#pbLedNote', m); if (ln) ln.innerHTML = pbLedNote(k); const vn = $('#pbVenNote', m); if (vn) vn.innerHTML = pbVenNote(d); };
  const setVal = (sel, v, root) => { const i = $(sel, root || m); if (i) i.value = v == null ? '' : v; };
  m.addEventListener('input', ev => { if (ev.target.dataset.pb || ev.target.dataset.pl || ev.target.dataset.pc) refresh(); });
  m.addEventListener('change', ev => {
    if (ev.target.id === 'pbFile') { const fl = ev.target.files[0]; pbReadFile(fl, src => { if (src) { keep(); d.file = src; d.fileObj = fl; d.ai = null; VIEWS.pbills.render(); } }); return; }
    if (!ev.target.dataset.pb && !ev.target.dataset.pl && !ev.target.dataset.pc) return;
    keep();
    if (ev.target.dataset.pb === 'vendor') { const v = vendorBy(d.vendor); if (v) { d.gstin = pbGstin(v.gstin); d.state = v.state || ''; d.address = v.address || ''; setVal('[data-pb="gstin"]', d.gstin); setVal('[data-pb="state"]', d.state); } }
    if (ev.target.dataset.pb === 'gstin') { const g = pbGstin(d.gstin); d.gstin = g; setVal('[data-pb="gstin"]', g); if (g.length === 15 && !gstinError(g)) { d.state = gstState(g); setVal('[data-pb="state"]', d.state); } }
    if (ev.target.dataset.pl === 'item') { const tr = ev.target.closest('tr'); const l = d.lines[+tr.dataset.pbl]; const mm = Store.all('materials').find(x => norm(x.name) === norm(l.item));
      if (mm) { if (!l.hsn) { l.hsn = mm.hsn || ''; setVal('[data-pl="hsn"]', l.hsn, tr); } if (!l.uom || l.uom === 'NOS') { l.uom = mm.uom || l.uom; setVal('[data-pl="uom"]', l.uom, tr); } if (l.gst === '' || l.gst == null) { l.gst = num(mm.gst); setVal('[data-pl="gst"]', l.gst, tr); } } }
    refresh();
  });
}
ACTIONS['pb-new'] = () => { if (!pbCan()) return; PB_UI.d = { id: '', vendor: '', gstin: '', state: '', bill_no: '', bill_date: todayYmd(), po_no: '', freight: '', total: '', lines: [{ item: '', hsn: '', qty: '', uom: 'NOS', rate: '', gst: 18 }], file: '' }; VIEWS.pbills.render(); };
ACTIONS['pb-edit'] = async el => { const b = Store.get('purchase_bills', el.dataset.id); if (!b || !pbCan() || b.tally_at) return; const gph = b.src === 'gate' && !b.file && !b.file_path ? await phGet('inwards', b.inward_id) : ''; PB_UI.d = clone(b); if (b.src === 'gate' && !b.file && !b.file_path) PB_UI.d.file = gph || ''; if (!(PB_UI.d.lines || []).length) PB_UI.d.lines = [{ item: '', hsn: '', qty: '', uom: 'NOS', rate: '', gst: 18 }]; VIEWS.pbills.render(); };
ACTIONS['pb-cancel'] = () => { PB_UI.d = null; PB_UI.busy = false; VIEWS.pbills.render(); };
ACTIONS['pb-ai'] = () => { if (PB_UI.keep) PB_UI.keep(); pbAiRead(false); };
ACTIONS['pb-ai2'] = () => { if (PB_UI.keep) PB_UI.keep(); pbAiRead(true); };
ACTIONS['pb-line-add'] = () => { PB_UI.keep(); PB_UI.d.lines.push({ item: '', hsn: '', qty: '', uom: 'NOS', rate: '', gst: 18 }); VIEWS.pbills.render(); };
ACTIONS['pb-line-del'] = el => { PB_UI.keep(); PB_UI.d.lines.splice(+el.dataset.i, 1); if (!PB_UI.d.lines.length) PB_UI.d.lines.push({ item: '', hsn: '', qty: '', uom: 'NOS', rate: '', gst: 18 }); VIEWS.pbills.render(); };
ACTIONS['pb-file'] = async el => { const b = Store.get('purchase_bills', el.dataset.id); if (!b) return; const u = await pbFileUrl(b); if (u) nxView(u); };
ACTIONS['pb-file-saved'] = async () => { const d = PB_UI.d; if (!d) return; const u = await pbFileUrl(d); if (u) nxView(u); };
ACTIONS['pb-file-cur'] = () => { if (PB_UI.d && PB_UI.d.file) nxView(PB_UI.d.file); };
ACTIONS['pb-save'] = async el => {
  if (!pbCan()) return; if (el && el.disabled) return; PB_UI.keep(); const d = PB_UI.d; const msg = t => { $('#pbMsg').textContent = t; };
  d.vendor = String(d.vendor || '').trim(); d.bill_no = String(d.bill_no || '').trim(); d.gstin = pbGstin(d.gstin);
  if (!d.vendor) return msg('Enter the vendor.'); if (!d.bill_no) return msg('Enter the bill no.'); if (!d.bill_date) return msg('Enter the bill date.');
  if (d.gstin && gstinError(d.gstin)) return msg('Vendor GSTIN: ' + gstinError(d.gstin));
  const k = pbCalc(d); if (!k.lines.length) return msg('Add at least one item line with qty.');
  const nr = k.lines.find(l => !(num(l.rate) > 0)); if (nr) return msg(nr.item + ': enter the rate.');
  if (!(num(d.total) > 0)) return msg('Enter the bill total as printed on the bill.');
  if (Math.abs(k.round) > 5) return msg('The lines + GST + freight come to ₹' + money(k.calc) + ' but the bill total is ₹' + money(k.total) + ' — check qty, rate and GST %.');
  const dup = pbDup(d); if (dup) return msg('Bill ' + d.bill_no + ': ' + dup + '.');
  const isNew = !d.id; const rid = d.id || uid();
  // the original file goes to private storage (not into the record); offline / demo keeps it in the record
  let fileRec = null;
  if (d.fileObj && CLOUD && SB) {
    if (el) el.disabled = true; msg('Saving the original bill file…');
    try { fileRec = await pbUploadFile(rid, d.fileObj); } catch (e) { if (el) el.disabled = false; return msg('The bill file could not be saved: ' + e.message + ' — try again.'); }
    if (el) el.disabled = false;
  }
  const rec = Object.assign(isNew ? { id: rid, at: nowIso(), by: ME.name } : Store.get('purchase_bills', d.id) || {}, {
    no: d.bill_no,
    vendor: d.vendor, gstin: d.gstin, state: pbVenState(d), address: d.address || '', bill_no: d.bill_no, bill_date: d.bill_date, po_no: String(d.po_no || '').trim(), freight: num(d.freight), freight_gst: d.freight_gst === '' || d.freight_gst == null ? '' : num(d.freight_gst), total: pbR2(d.total),
    lines: k.lines.map(l => ({ item: String(l.item).trim(), desc: l.desc || '', hsn: String(l.hsn || '').trim(), qty: num(l.qty), uom: String(l.uom || 'NOS').trim().toUpperCase(), rate: num(l.rate), gst: num(l.gst) })),
    taxable: k.taxable, tax: k.tax, tax_type: d.tax_type || '', bill_tax: d.bill_tax || null, ai: d.ai || null, edited_at: isNew ? '' : nowIso() });
  if (fileRec) { rec.file = ''; rec.file_path = fileRec.path; rec.file_type = fileRec.type; rec.file_name = fileRec.name; rec.file_size = fileRec.size; }
  else if (d.fileObj && !(CLOUD && SB)) rec.file = d.file || '';   // demo / offline only
  else if (!d.file_path && d.file && !rec.file_path) rec.file = d.file;   // an older bill that kept its file in the record
  if (rec.src === 'gate') { if (!rec.file_path) rec.file = ''; Object.assign(rec, { checked: true, checked_by: ME.name, checked_at: nowIso(), check: [], scan: 'done', scan_err: '' }); }
  Store.put('purchase_bills', rec); audit(isNew ? 'pbill.create' : 'pbill.edit', rec.no, rec.vendor + ' · bill ' + rec.bill_no + ' · ₹' + money(rec.total) + (d.ai ? ' · AI read' : ''));
  PB_UI.d = null; flash('Bill ' + esc(rec.bill_no) + ' saved.' + (tallyCfg().auto ? ' It goes to Tally by itself (auto-sync).' : tallyPc() ? ' Press Send to Tally.' : '')); VIEWS.pbills.render();
  if (tallyCfg().auto && tallyPc()) setTimeout(() => tallyAutoRun().catch(e => console.error(e)), 1500);
};
ACTIONS['pb-del'] = el => { const b = Store.get('purchase_bills', el.dataset.id); if (!b || !pbCan() || b.tally_at) return; b.cancelled = true; b.cancelled_by = ME.name; b.cancelled_at = nowIso(); Store.put('purchase_bills', b); audit('pbill.cancel', b.no, b.vendor + ' · bill ' + b.bill_no); VIEWS.pbills.render(); };
ACTIONS['pb-send'] = async el => {
  let b = Store.get('purchase_bills', el.dataset.id); if (!b || !pbCan()) return; el.disabled = true;
  const V = pbVoucher(b); if (V.why.length) { flash(esc(b.no + ': ' + V.why.join(', ')), 'err'); el.disabled = false; return; }
  try { await tallyPost(tallyMastersXml(V)); await new Promise(r => setTimeout(r, 1500)); await tallyPost(tallyVoucherXml(V)); tallyRemember(V); }
  catch (e) { el.disabled = false; flash('Tally not reachable at ' + esc(tallyCfg().url) + ' — is TallyPrime open on this computer with the server on (port 9000)?', 'err'); return; }
  b.tally_at = nowIso(); b.tally_by = ME.name; b.tally_sends = (b.tally_sends || 0) + 1; Store.put('purchase_bills', b); pbAfterSend(b);
  audit('tally.pbill', b.no, b.vendor + ' · bill ' + b.bill_no + ' · ₹' + money(V.total) + (tallyCfg().edu ? ' · educational date ' + fmtD(V.date) : ''));
  flash(esc(b.no) + ' sent to Tally (₹' + money(V.total) + '). Check it in Tally › Day Book' + (tallyCfg().edu ? ' on ' + fmtD(V.date) : '') + '.'); VIEWS.pbills.render();
};
ACTIONS['pb-xml'] = el => {
  const b = Store.get('purchase_bills', el.dataset.id); if (!b) return; const V = pbVoucher(b); if (V.why.length) { flash(esc(V.why.join(', ')), 'err'); return; }
  const dl = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/xml' })); a.download = name; a.click(); };
  const base = String(b.no).replace(/[^A-Za-z0-9]+/g, '_'); dl(base + '_1_masters.xml', tallyMastersXml(V)); setTimeout(() => dl(base + '_2_voucher.xml', tallyVoucherXml(V)), 400);
  flash('Two files downloaded. In Tally: Import › Masters (file 1), then Import › Transactions (file 2).');
};

/* ---------- GSTR-2B / 2A Excel: one row per invoice (or per tax rate of it) → ledger-only purchase bills ---------- */
// headers: GSTIN of supplier · Trade/Legal name · Invoice number · Invoice type · Invoice Date · Invoice Value · Place of supply ·
// Supply Attract Reverse Charge · Taxable Value · Integrated Tax · Central Tax · State/UT Tax (Cess if any)
function pbLoadXlsx() { return window.XLSX ? Promise.resolve() : new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; sc.onload = ok; sc.onerror = () => no(new Error('Could not load the Excel reader — check the internet')); document.head.appendChild(sc); }); }
function pbXlDate(v) {
  if (v instanceof Date && !isNaN(v)) return ymdOf(v);
  if (typeof v === 'number' && v > 20000) { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
  const s = String(v || '').trim(); let m = /^(\d{1,2})[-/.](\d{1,2}|[A-Za-z]{3})[-/.](\d{2,4})$/.exec(s);
  if (m) { const mon = isNaN(+m[2]) ? ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase()) + 1 : +m[2]; const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + String(mon).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0'); }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? m[0] : '';
}
async function pbReadG2b(file) {
  await pbLoadXlsx();
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const byKey = new Map(); let sheetsUsed = [];
  wb.SheetNames.forEach(sn => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
    // the header row: the one that names the supplier GSTIN and the invoice number (credit-note sheets name a note number and are left out)
    const hasInv = r => (r || []).some(c => /invoice\s*(number|no)/i.test(String(c)));
    const hi = rows.findIndex((r, i) => r.some(c => /gstin\s*of\s*supplier/i.test(String(c))) && (hasInv(r) || hasInv(rows[i + 1])));
    if (hi < 0) return;
    // GSTR-2B has a 2-row header: join it with the row below where that one names the tax columns
    const H = rows[hi].map((c, i) => (String(c) + ' ' + String((rows[hi + 1] || [])[i] || '')).replace(/\s+/g, ' ').trim().toLowerCase());
    const col = re => H.findIndex(h => re.test(h));
    const C = { g: col(/gstin of supplier/), n: col(/trade|legal name/), no: col(/invoice (number|no)/), type: col(/invoice type/), d: col(/invoice date/), val: col(/invoice value/), pos: col(/place of supply/), rc: col(/reverse charge/), tv: col(/taxable value/), ig: col(/integrated tax/), cg: col(/central tax/), sg: col(/state\/?ut tax|state tax/) };
    if (C.g < 0 || C.no < 0 || C.tv < 0) return;
    sheetsUsed.push(sn);
    rows.slice(hi + (hasInv(rows[hi]) ? 1 : 2)).forEach(r => {
      const g = pbGstin(r[C.g]); const no = String(r[C.no] == null ? '' : r[C.no]).trim();
      if (!/^[0-9]{2}[A-Z0-9]{13}$/.test(g) || !no) return;
      const k = g + '|' + norm(no); const x = byKey.get(k) || { gstin: g, vendor: String(r[C.n] || '').trim(), bill_no: no, type: C.type >= 0 ? String(r[C.type] || '') : '', bill_date: pbXlDate(r[C.d]), total: num(String(r[C.val]).replace(/,/g, '')), pos: C.pos >= 0 ? String(r[C.pos] || '') : '', rc: C.rc >= 0 && /^y/i.test(String(r[C.rc])), taxable: 0, igst: 0, cgst: 0, sgst: 0, rows: 0 };
      const n2 = v => num(String(v == null ? '' : v).replace(/,/g, ''));
      x.taxable = pbR2(x.taxable + n2(r[C.tv])); if (C.ig >= 0) x.igst = pbR2(x.igst + n2(r[C.ig])); if (C.cg >= 0) x.cgst = pbR2(x.cgst + n2(r[C.cg])); if (C.sg >= 0) x.sgst = pbR2(x.sgst + n2(r[C.sg])); x.rows++;
      byKey.set(k, x);
    });
  });
  if (!sheetsUsed.length) throw new Error('No sheet with the columns "GSTIN of supplier" and "Invoice number" was found');
  return Array.from(byKey.values());
}
ACTIONS['pb-g2b'] = () => {
  if (!pbCan()) return;
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xls,.csv';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return; flash('Reading ' + esc(f.name) + '…');
    let list; try { list = await pbReadG2b(f); } catch (e) { flash(esc(e.message), 'err'); return; }
    const rowsH = list.map(x => { const ven = Store.all('vendors').find(v => pbGstin(v.gstin) === x.gstin); x.vendor = ven ? ven.name : x.vendor; x.state = gstState(x.gstin) || '';
      const dup = pbDup({ id: '', bill_no: x.bill_no, gstin: x.gstin, vendor: x.vendor }); x.skip = dup ? 'already in Nexus' : x.rc ? 'reverse charge — enter by hand' : !x.bill_date ? 'no invoice date' : !(x.taxable > 0) ? 'no taxable value' : '';
      return x; });
    const ok = rowsH.filter(x => !x.skip);
    const old = $('#g2bDlg'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'g2bDlg'; d.className = 'dlg-back';
    d.innerHTML = '<div class="dlg hx-dlg"><div class="dlg-h">GSTR-2B import — ' + esc(f.name) + '</div><div class="small" style="margin:6px 0"><b>' + ok.length + '</b> to import · ' + (rowsH.length - ok.length) + ' left out</div>' +
      '<div class="tbl-wrap" style="max-height:55vh;overflow:auto"><table class="nopage nofilter"><tr><th>Supplier</th><th>GSTIN</th><th>Invoice No</th><th>Date</th><th class="num">Taxable</th><th class="num">IGST</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Invoice Value</th><th>Tally</th><th></th></tr>' +
      rowsH.map(x => { const inter = x.igst > 0 || (!x.cgst && !x.sgst && norm(x.state) !== norm(pbConsState())); const L = tLeds(inter);
        return '<tr' + (x.skip ? ' class="muted"' : '') + '><td>' + esc(x.vendor) + '</td><td class="nowrap">' + esc(x.gstin) + '</td><td>' + esc(x.bill_no) + '</td><td class="nowrap">' + (x.bill_date ? fmtD(x.bill_date) : '') + '</td><td class="num">' + money(x.taxable) + '</td><td class="num">' + money(x.igst) + '</td><td class="num">' + money(x.cgst) + '</td><td class="num">' + money(x.sgst) + '</td><td class="num"><b>' + money(x.total) + '</b></td>' +
          '<td class="small">' + esc(L.purchase) + '</td><td class="small ' + (x.skip ? 'late-txt' : 'ok-txt') + '">' + esc(x.skip || 'new') + '</td></tr>'; }).join('') + '</table></div>' +
      '<div class="dlg-f"><span class="small muted">Each invoice becomes a ledger entry in Tally (no items): party, PURCHASE LOCAL / CENTRAL with the taxable value, and the tax ledgers.</span><span class="grow"></span><button class="btn" data-x>Cancel</button><button class="btn primary" data-go' + (ok.length ? '' : ' disabled') + '>Import ' + ok.length + ' bill(s)</button></div></div>';
    document.body.appendChild(d);
    d.addEventListener('click', ev => {
      if (ev.target.closest('[data-x]') || ev.target === d) { d.remove(); return; }
      if (!ev.target.closest('[data-go]')) return;
      (async () => { const at = nowIso();
      ok.forEach(x => Store.put('purchase_bills', { id: uid(), no: x.bill_no, mode: 'acct', src: 'gstr2b', at, by: ME.name, vendor: x.vendor, gstin: x.gstin, state: x.state, address: '',
        bill_no: x.bill_no, bill_date: x.bill_date, inv_type: x.type, pos: x.pos, total: pbR2(x.total || (x.taxable + x.igst + x.cgst + x.sgst)), taxable: x.taxable, acct: { igst: x.igst, cgst: x.cgst, sgst: x.sgst }, tax: pbR2(x.igst + x.cgst + x.sgst), lines: [], freight: 0, file: '' }));
      audit('pbill.import_g2b', f.name, ok.length + ' bill(s) imported, ' + (rowsH.length - ok.length) + ' left out');
      d.remove(); flash(ok.length + ' bill(s) imported from GSTR-2B.' + (tallyPc() ? ' Press "Send all to Tally".' : '')); VIEWS.pbills.render();
      })();
    });
  };
  inp.click();
};
ACTIONS['pb-send-all'] = async el => {
  if (!pbCan()) return; el.disabled = true;
  const todo = pbAll().filter(b => !b.tally_at && !pbWhy(b).length); let ok = 0; const bad = [];
  for (const b of todo) {
    const V = pbVoucher(b);
    try { await tallyPost(tallyMastersXml(V)); await new Promise(r => setTimeout(r, 1200)); await tallyPost(tallyVoucherXml(V)); tallyRemember(V); }
    catch (e) { bad.push(b.bill_no + ': Tally not reachable'); break; }
    const x = Store.get('purchase_bills', b.id); x.tally_at = nowIso(); x.tally_by = ME.name; x.tally_sends = (x.tally_sends || 0) + 1; Store.put('purchase_bills', x); pbAfterSend(x); ok++;
    await new Promise(r => setTimeout(r, 400));
  }
  audit('tally.pbill_all', 'Purchase Bills', ok + ' sent' + (bad.length ? ', stopped: ' + bad.join('; ') : ''));
  flash(ok + ' bill(s) sent to Tally.' + (bad.length ? ' ' + esc(bad.join('; ')) : ' Check them in Tally › Day Book.'), bad.length ? 'err' : ''); VIEWS.pbills.render();
};

/* ---------- Auto-sync: on the computer that runs Tally (ticked) with Auto on, Nexus sends by itself, every 2 minutes,
   every purchase bill and final GRN not yet in Tally — whoever entered it, from any computer or phone.
   Only one tab on that computer does it (a lock in this browser), so nothing is sent twice. ---------- */
async function pbSendOne(b) {
  const V = pbVoucher(b); if (V.why.length) return b.bill_no + ': ' + V.why.join(', ');
  await tallyPost(tallyMastersXml(V)); await new Promise(r => setTimeout(r, 1200)); await tallyPost(tallyVoucherXml(V)); tallyRemember(V);
  const x = Store.get('purchase_bills', b.id); if (x) { x.tally_at = nowIso(); x.tally_by = ME.name + ' (auto)'; x.tally_sends = (x.tally_sends || 0) + 1; Store.put('purchase_bills', x); pbAfterSend(x); }
  audit('tally.pbill', b.bill_no, b.vendor + ' · ₹' + money(V.total) + ' · auto-sync');
  return '';
}
const TL_AUTO = { busy: false, last: '', lastErr: '' };
async function tallyAutoRun() {
  if (TL_AUTO.busy || typeof ME === 'undefined' || !ME || !tallyPc() || !tallyCfg().auto) return;
  const lockKey = 'nx_tally_lock'; const now = Date.now();
  try { const l = JSON.parse(localStorage.getItem(lockKey) || 'null'); if (l && l.t > now - 90000 && l.id !== TL_AUTO.id) return; localStorage.setItem(lockKey, JSON.stringify({ id: TL_AUTO.id, t: now })); } catch (e) { }
  TL_AUTO.busy = true; let sent = 0; const bad = [];
  try {
    pbGateReconcile();
    for (const b of pbAll().filter(x => !x.tally_at && !pbWhy(x).length)) {
      try { const e = await pbSendOne(b); if (e) bad.push(e); else sent++; } catch (e) { TL_AUTO.lastErr = 'Tally not reachable — is TallyPrime open?'; break; }
      await new Promise(r => setTimeout(r, 400));
    }
    if (!TL_AUTO.lastErr || sent) for (const ps of tallyGroups().filter(ps => !ps.some(g => g.tally_at) && !tallyVoucher(ps).why.length)) {
      const e = await tallySend(ps[0].group || ps[0].id, true); if (e) { if (/not reachable/i.test(e)) { TL_AUTO.lastErr = e; break; } bad.push(e); } else sent++;
      await new Promise(r => setTimeout(r, 400));
    }
    if (sent) { TL_AUTO.lastErr = ''; flash('Tally auto-sync: ' + sent + ' entr' + (sent > 1 ? 'ies' : 'y') + ' sent to Tally.'); if (['pbills', 'tally'].includes(curView().v)) route(); }
  } finally { TL_AUTO.busy = false; TL_AUTO.last = nowIso(); }
}
TL_AUTO.id = Math.random().toString(36).slice(2);
setInterval(() => { tallyAutoRun().catch(e => console.error(e)); }, 120000);
setTimeout(() => { tallyAutoRun().catch(e => console.error(e)); }, 15000);
const tallyAutoLine = () => tallyCfg().auto ? (tallyPc() ? '<span class="ok-txt">Auto-sync ON on this computer — pending entries go to Tally every 2 minutes' + (TL_AUTO.last ? ' (last check ' + fmtDT(TL_AUTO.last) + ')' : '') + '</span>' + (TL_AUTO.lastErr ? ' <span class="late-txt">' + esc(TL_AUTO.lastErr) + '</span>' : '') : 'Auto-sync is ON — it runs on the computer where "This computer has Tally" is ticked') : 'Auto-sync OFF (⚙ Settings › Send automatically)';

// fills the open form's vendor address (and state, and the name if empty) from the GST portal
async function pbPortalFill() {
  const d = PB_UI.d; if (!d || !d.gstin) { flash('Enter the vendor GSTIN first.', 'err'); return; }
  const src = $('#pbAddrSrc'); if (src) src.textContent = 'looking up the GST portal…';
  const pr = await pbPortal(d.gstin); if (PB_UI.d !== d) return;
  if (!pr || !pr.address) { if (src) src.textContent = 'GST portal gave no address — type it'; return; }
  if (PB_UI.keep) PB_UI.keep();
  d.address = pr.address; if (pr.state) d.state = pr.state; if (!d.vendor && pr.name) d.vendor = pr.name; d.addr_src = 'GST portal';
  const set = (k, v) => { const i = $('[data-pb="' + k + '"]'); if (i) i.value = v || ''; };
  set('address', d.address); set('state', d.state); if (pr.name && !$('[data-pb="vendor"]').value) set('vendor', d.vendor);
  if (src) src.textContent = 'from GST portal' + (pr.status && !/active/i.test(pr.status) ? ' · status ' + pr.status : '');
}
ACTIONS['pb-portal'] = () => { pbPortalFill(); };
// before a bill goes to Tally: an empty address comes from the portal
async function pbAddrBeforeSend(b) {
  if (b.address || !b.gstin) return b;
  const pr = await pbPortal(b.gstin); if (!pr || !pr.address) return b;
  const x = Store.get('purchase_bills', b.id); if (!x) return b; x.address = pr.address; if (!x.state && pr.state) x.state = pr.state; x.addr_src = 'GST portal'; Store.put('purchase_bills', x); return x;
}

ACTIONS['pb-more'] = () => { PB_UI.limit = (PB_UI.limit || 200) + 500; VIEWS.pbills.render(); };

/* ---------- Gate entry → purchase bill ----------
   Saving a gate entry of an invoice reads the invoice photo (Edge Function nx-bill — open to every Nexus user, it only
   reads the file sent) and makes the bill gb-<gate entry id>: vendor, bill no. and date from the gate entry, lines,
   GST, freight and total from the photo. What does not agree (GSTIN, bill no., qty, rate against the PO, an item not
   found, totals) is listed in `check`; such a bill waits for Accounts to open and save it. A bill with nothing to check
   is ready. Either way it goes to Tally only after its GRN is final, and that GRN then does not go from Tally Sync.
   Any signed-in Store / Accounts user's Nexus picks up gate entries that have no bill yet (every 3 minutes). */
const pbGateId = iw => 'gb-' + iw.id;
const pbGateCan = () => typeof aiCall === 'function' && (CLOUD ? !!(typeof SB !== 'undefined' && SB && CLOUD_OK) : !!window.NX_AI_DEMO);
const pbInvRejected = iw => iw.inv_status === 'Rejected' || iw.status === 'Invoice Rejected';
const pbGateWanted = iw => (iw.bill_type || 'Invoice') === 'Invoice' && phHas('inwards', iw) && !pbInvRejected(iw);
// the bill that carries a GRN's invoice to Tally: the gate bill of its gate entry, or a bill of the same number already sent
const pbForGrn = g0 => pbAll().find(b => (b.inward_id && b.inward_id === g0.inward_id) || (b.tally_at && norm(b.bill_no) === norm(g0.invoice) && norm(b.vendor) === norm(g0.vendor))) || null;
function pbGateWhy(d) {
  const why = []; const iw = Store.get('inwards', d.inward_id);
  if (d.scan === 'reading') why.push('the invoice is being read');
  if (!d.checked && (d.check || []).length) why.push('check: ' + d.check.join('; '));
  if (!iw) return why;
  if (pbInvRejected(iw)) { why.push('invoice rejected at approval'); return why; }
  const gs = Store.all('grns').filter(g => g.inward_id === iw.id);
  if (!gs.length || gs.some(g => g.hold || !g.released_at)) why.push('waits for the GRN (' + (typeof inwardStage === 'function' ? inwardStage(iw) : iw.status) + ')');
  else if (!d.tally_at && gs.some(g => g.tally_at && !g.tally_via_bill)) why.push('already in Tally as GRN ' + gs[0].no + ' (Tally Sync)');
  return why;
}
// a bill line → the Nexus item: the name itself, then the invoice approver's note (invoice item name → item code), then the PO
function pbGateMatch(l, iw, po) {
  const exact = pbMatchItem(l.description, l.hsn); if (exact) return exact;
  const toks = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean); const dt = new Set(toks(l.description));
  const codes = Array.from(new Set((iw.grn_notes || []).filter(n => n.code && n.inv_item).filter(n => { const t = toks(n.inv_item); return t.length && t.every(x => dt.has(x)); }).map(n => n.code)));
  if (codes.length === 1 && matBy(codes[0])) return matBy(codes[0]);
  if (!po) return null;
  const pls = (po.lines || []).filter(x => !x.cancelled); const mats = Array.from(new Set(pls.map(x => x.material)));
  const rate = num(l.rate) || (num(l.qty) ? num(l.amount) / num(l.qty) : 0);
  const near = c => pls.some(x => x.material === c && num(x.rate) > 0 && Math.abs(num(x.rate) - rate) <= num(x.rate) * 0.2);
  if (mats.length === 1) return !rate || near(mats[0]) || !pls.some(x => num(x.rate) > 0) ? matBy(mats[0]) || null : null;
  if (rate > 0) { const hit = mats.filter(c => pls.some(x => x.material === c && Math.abs(num(x.rate) - rate) <= Math.max(0.005, rate * 0.005))); if (hit.length === 1) return matBy(hit[0]) || null; }
  // the PO item whose name shares the most words with the bill's, then the only one whose PO rate is near the bill's
  const sc = mats.map(c => ({ c, n: toks((matBy(c) || {}).name || '').filter(t => t.length > 2 && dt.has(t)).length })).sort((x, y) => y.n - x.n);
  if (sc[0].n > 0 && (sc.length < 2 || sc[0].n > sc[1].n)) return matBy(sc[0].c) || null;
  if (rate > 0) { const hit = mats.filter(near); if (hit.length === 1) return matBy(hit[0]) || null; }
  return null;
}
const pbUnitKey = u => { const k = String(u || '').toUpperCase().replace(/[^A-Z]/g, '').replace(/S$/, ''); return { NO: 'PC', PCS: 'PC', PIECE: 'PC', KGS: 'KG', MTR: 'M', METER: 'M', METRE: 'M' }[k] || k; };
// the read bill against the gate entry, the vendor master and the PO
function pbGateBuild(rec, iw, r) {
  const b = r.bill || {}; const po = iw.po_no ? Store.all('purchase_orders').find(x => norm(x.no) === norm(iw.po_no)) || null : null; const check = [];
  rec.ai = { model: r.model || '', unclear: b.unclear || [], at: nowIso() };
  rec.lines = (b.lines || []).filter(l => String(l.description || '').trim() && num(l.qty) > 0).map(l => {
    const mm = pbGateMatch(l, iw, po); const x = pbAiLine(l, mm);
    // the line stays as the bill has it (name + unit) — no Nexus item or unit is needed for Tally; only a known item's PO rate is compared
    if (mm) {
      const pr = po ? (po.lines || []).filter(p => p.material === mm.code && num(p.rate) > 0).map(p => num(p.rate)) : [];
      if (pr.length && x.rate > 0 && !pr.some(p => Math.abs(p - x.rate) <= Math.max(0.01, p * 0.01))) check.push(mm.code + ': rate on the bill ₹' + x.rate + ', PO rate ₹' + pr[0]);
    }
    return x;
  });
  rec.freight = num(b.freight) || 0; rec.freight_gst = ''; rec.total = pbR2(b.total);
  pbAiTax(rec, b);
  rec.lines = rec.lines.map(l => ({ item: l.item, desc: l.desc, code: l.code || '', hsn: String(l.hsn || '').trim(), qty: l.qty, uom: l.uom, rate: l.rate, gst: num(l.gst) }));
  const k = pbCalc(rec); rec.taxable = k.taxable; rec.tax = k.tax;
  const g = pbGstin(b.vendor_gstin);
  if (g && rec.gstin && g !== rec.gstin) check.push('GSTIN on the bill ' + g + ', vendor master has ' + rec.gstin);
  if (!rec.gstin && g) rec.gstin = g;
  if (!rec.state) rec.state = rec.gstin.length === 15 ? gstState(rec.gstin) : String(b.vendor_state || '');
  if (b.bill_no && billKey(b.bill_no) !== billKey(iw.bill_no)) check.push('bill no. on the photo reads ' + b.bill_no + ', gate entry says ' + iw.bill_no);
  // the gate entry's date is used; only a different day or month is raised (a wrong year is the reading's mistake)
  if (/^\d{4}-\d{2}-\d{2}$/.test(b.bill_date || '') && b.bill_date.slice(5) !== String(iw.bill_date || '').slice(5)) check.push('bill date on the photo reads ' + fmtD(b.bill_date) + ', gate entry says ' + fmtD(iw.bill_date));
  if (!rec.lines.length) check.push('no item lines could be read');
  else {
    const q = r3(rec.lines.reduce((t, l) => t + num(l.qty), 0)); if (Math.abs(q - num(iw.qty)) > 1e-6) check.push('qty on the bill ' + qtyFmt(q) + ', gate entry qty ' + qtyFmt(iw.qty));
    if (!(rec.total > 0)) check.push('bill total could not be read');
    else if (Math.abs(k.round) > 5) check.push('lines + GST + freight ₹' + money(k.calc) + ', bill total ₹' + money(k.total));
    const bt = rec.bill_tax || {}; const bts = num(bt.cgst) + num(bt.sgst) + num(bt.igst);
    if (bts > 0 && (Math.abs(bts - k.tax) > 1 || (num(bt.igst) > 0) !== k.inter)) check.push('GST on the bill ₹' + money(bts) + ', Nexus works out ₹' + money(k.tax) + (k.inter ? ' IGST' : ' CGST + SGST'));
    if (k.cs && k.vs && k.inter !== (norm(k.cs) !== norm(k.vs))) check.push('the bill charges ' + (k.inter ? 'IGST' : 'CGST + SGST') + ' but the vendor is in ' + k.vs + (k.inter ? ', our own state' : ''));
  }
  rec.check = check; rec.scan = 'done'; rec.scan_err = '';
  return rec;
}
// reads the gate entry's invoice and saves its bill; never throws
async function pbGateScan(iw, better) {
  try {
    if (!iw || !pbGateWanted(iw) || !pbGateCan()) return null;
    const id = pbGateId(iw); const cur = Store.get('purchase_bills', id);
    if (cur && (cur.cancelled || cur.tally_at || cur.checked)) return cur;
    const v = vendorBy(iw.vendor) || {};
    // the stub goes first: it shows at once in Purchase Bills and tells other computers this one is being read
    nxAuto(() => Store.put('purchase_bills', Object.assign(cur || { id, at: nowIso(), by: 'Nexus (auto)' }, { src: 'gate', inward_id: iw.id, inward_no: iw.no, grn_no: iw.grn_no || '', no: iw.bill_no, vendor: iw.vendor, gstin: pbGstin(v.gstin), state: v.state || '', address: v.address || '',
      bill_no: iw.bill_no, bill_date: iw.bill_date, po_no: iw.po_no || '', lines: [], freight: 0, freight_gst: '', total: 0, taxable: 0, tax: 0, tax_type: '', bill_tax: null, file: '', check: [], scan: 'reading', scan_err: '', scan_at: nowIso(), scan_tries: ((cur && cur.scan_tries) || 0) + 1 })));
    if (curView().v === 'pbills' && !PB_UI.d) VIEWS.pbills.render();
    let src = await phGet('inwards', iw.id); let err = '', r = null;   // the invoice photo is fetched for the reading
    try {
      if (/^data:image\//.test(src) && dataUrlBytes(src) > 3.5 * 1024 * 1024) src = await new Promise(ok => { const im = new Image(); im.onload = () => ok(imgShrink(im, 2600, 3.5 * 1024 * 1024, 1600)); im.onerror = () => ok(iw.photo); im.src = iw.photo; });
      const m = /^data:([^;]+);base64,(.*)$/.exec(src); if (!m) throw new Error('the gate photo is not a picture or a PDF');
      r = await aiCall({ action: 'bill', data: m[2], media_type: m[1] === 'image/jpg' ? 'image/jpeg' : m[1], better: !!better }, 'nx-bill');
    } catch (e) { err = String((e && e.message) || e).slice(0, 200); }
    const rec = Store.get('purchase_bills', id); if (!rec || rec.cancelled || rec.tally_at || rec.checked) return rec;
    const now = Store.get('inwards', iw.id) || iw;
    if (err) Object.assign(rec, { scan: 'failed', scan_err: err, check: ['the invoice could not be read (' + err + ')'] }); else pbGateBuild(rec, now, r);
    nxAuto(() => { Store.put('purchase_bills', rec);
    audit('pbill.gate', rec.no, now.no + ' · ' + rec.vendor + (err ? ' · not read: ' + err : ' · ₹' + money(rec.total) + ' · ' + rec.lines.length + ' line(s) · ' + (rec.check.length ? 'to check: ' + rec.check.join('; ') : 'ready'))); });
    if (curView().v === 'pbills' && !PB_UI.d) VIEWS.pbills.render();
    return rec;
  } catch (e) { console.error(e); return null; }
}
// the gate entry moved on: a rejected invoice takes its bill away, a corrected bill no. / date follows, the approver's item notes are used
function pbGateReconcile() { return nxAuto(pbGateReconcile0); }
function pbGateReconcile0() {
  try {
    if (typeof ME === 'undefined' || !ME || !(pbCan() || can('store', 'edit'))) return;
    Store.all('purchase_bills').filter(b => b.src === 'gate' && !b.cancelled && !b.tally_at).forEach(b => {
      const iw = Store.get('inwards', b.inward_id); if (!iw) return;
      if (pbInvRejected(iw)) { Object.assign(b, { cancelled: true, cancelled_by: 'Nexus', cancelled_at: nowIso(), cancel_reason: 'invoice rejected at approval' }); Store.put('purchase_bills', b); audit('pbill.cancel', b.no, b.vendor + ' · invoice rejected at approval (' + iw.no + ')'); return; }
      if (b.checked) return;
      if (iw.bill_no !== b.bill_no || iw.bill_date !== b.bill_date || (iw.grn_no || '') !== (b.grn_no || '')) { Object.assign(b, { no: iw.bill_no, bill_no: iw.bill_no, bill_date: iw.bill_date, grn_no: iw.grn_no || '', check: (b.check || []).filter(c => !/^bill (no\.|date) on the photo/.test(c)) }); Store.put('purchase_bills', b); }
    });
  } catch (e) { console.error(e); }
}
// the invoice approver has named the items: lines still under the vendor's own name take the Nexus item
function pbGateRemap(iw) {
  return;   // bills keep the vendor's own item names for Tally (2-Jan-2027)
  try {
    const b = Store.get('purchase_bills', pbGateId(iw)); if (!b || b.cancelled || b.tally_at || b.checked || b.scan !== 'done') return;
    const po = iw.po_no ? Store.all('purchase_orders').find(x => norm(x.no) === norm(iw.po_no)) || null : null; let ch = false;
    b.lines.forEach(l => { if (Store.all('materials').some(m => norm(m.name) === norm(l.item))) return; const mm = pbGateMatch({ description: l.desc || l.item, hsn: l.hsn, qty: l.qty, rate: l.rate }, iw, po); if (!mm) return;
      const tag = 'item "' + String(l.desc || l.item).slice(0, 40) + '" is not a Nexus item'; b.check = (b.check || []).filter(c => c !== tag);
      l.item = mm.name; if (!l.hsn) l.hsn = mm.hsn || ''; if (pbUnitKey(l.uom) === pbUnitKey(mm.uom)) l.uom = String(mm.uom || l.uom).toUpperCase(); else b.check.push(mm.code + ': unit on the bill ' + l.uom + ', item is in ' + (mm.uom || '—')); ch = true; });
    if (ch) { Store.put('purchase_bills', b); if (curView().v === 'pbills' && !PB_UI.d) VIEWS.pbills.render(); }
  } catch (e) { console.error(e); }
}
// gate entries with no bill yet (made before this, or the reading failed): oldest first
function pbGateTodo() {
  return Store.all('inwards').filter(pbGateWanted).filter(iw => {
    const b = Store.get('purchase_bills', pbGateId(iw));
    if (!b) return !Store.all('grns').some(g => g.inward_id === iw.id && g.tally_at) && !pbAll().some(x => billKey(x.bill_no) === billKey(iw.bill_no) && norm(x.vendor) === norm(iw.vendor));
    if (b.cancelled || b.tally_at || b.checked || b.scan === 'done') return false;
    const age = Date.now() - new Date(b.scan_at || 0).getTime();
    return b.scan === 'reading' ? age > 5 * 60000 : (b.scan_tries || 0) < 3 && age > 10 * 60000;
  }).sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
}
const PB_GATE = { busy: false };
async function pbGateSync() {
  if (PB_GATE.busy || typeof ME === 'undefined' || !ME || !pbGateCan() || !(pbCan() || can('store', 'edit'))) return;
  PB_GATE.busy = true;
  try { pbGateReconcile(); for (const iw of pbGateTodo().slice(0, 3)) await pbGateScan(iw); } finally { PB_GATE.busy = false; }
}
setInterval(() => { pbGateSync().catch(e => console.error(e)); }, 180000);
setTimeout(() => { pbGateSync().catch(e => console.error(e)); }, 20000);
ACTIONS['pb-rescan'] = async el => {
  const b = Store.get('purchase_bills', el.dataset.id); if (!b || !pbCan() || b.src !== 'gate' || b.tally_at || b.checked) return;
  const iw = Store.get('inwards', b.inward_id); if (!iw || !phHas('inwards', iw)) { flash('The gate entry has no invoice photo.', 'err'); return; }
  el.disabled = true; flash('Reading the invoice of ' + esc(b.bill_no) + '…');
  const r = await pbGateScan(iw, true);
  if (r && r.scan === 'done') flash('Bill ' + esc(r.bill_no) + ' read.' + (r.check.length ? ' To check: ' + esc(r.check.join('; ')) : ' Nothing to check.')); else flash('Could not read the invoice' + (r && r.scan_err ? ': ' + esc(r.scan_err) : '') + '.', 'err');
  VIEWS.pbills.render();
};
// a gate bill in Tally: its GRN is in Tally with it, and the Accounts task "Tally Entry — GRN …" is done
function pbAfterSend(b) {
  try {
    if (b.src !== 'gate') return; const at = b.tally_at || nowIso();
    Store.all('grns').filter(g => g.inward_id === b.inward_id).forEach(g => { const x = Store.get('grns', g.id); if (!x) return; Object.assign(x, { tally_at: at, tally_by: b.tally_by || ME.name, tally_amt: b.total, tally_via_bill: b.id }); Store.put('grns', x); });
    if (b.grn_no) Store.all('checklist').filter(t => t.kind === 'tally_entry' && String(t.title || '').includes('GRN ' + b.grn_no + ' ')).forEach(t => { t.done = t.done || {}; if (!t.done.once) { t.done.once = { at, by: ME.name, remark: 'Sent to Tally from Purchase Bills' }; t.done_at = at; Store.put('checklist', t); } });
  } catch (e) { console.error(e); }
}
