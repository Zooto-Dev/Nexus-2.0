/* Nexus 2.0 — Sales Invoice, made by itself when a dispatch is submitted (Dispatch › + Dispatch).
   Rate = the article's selling price (Article master / COGS screen). HSN from the article; GST on footwear by the
   price of a pair (≤ ₹2,500 → 5 %, above → 18 %, GST 2.0). Customer GSTIN, billing name and address come from the
   customer master (CDB, filled from the GST portal); CGST + SGST when the customer is in our state, else IGST.
   The number is Nexus's own series (ZF/INV/2026-27/0001). If something is missing the invoice stays a draft that
   says what is missing; once the master is filled, "Make again" finishes it with the next number.
   Tally: a Sales voucher (party in Sundry Debtors with GSTIN and address), e-invoice / e-way bill from Tally. */
'use strict';
const SI_UI = { st: 'all', q: '', open: null };
const siCfg = () => Object.assign({ sales_local: 'SALES LOCAL', sales_central: 'SALES CENTRAL', cgst_out: 'CGST OUTPUT', sgst_out: 'SGST OUTPUT', igst_out: 'IGST OUTPUT', debtor_group: 'Sundry Debtors', vch_type: 'Nexus Sales', fw_limit: 2500, fw_low: 5, fw_high: 18 }, (settings().tally || {}).sales || {});
const siR2 = n => Math.round(num(n) * 100) / 100;
// footwear GST by the value of one pair
const siGstRate = price => num(price) <= num(siCfg().fw_limit) ? num(siCfg().fw_low) : num(siCfg().fw_high);
const siCustomer = brand => Store.all('customers').find(c => norm(c.name) === norm(brand)) || null;
const siArticle = (brand, code) => (typeof pfArticle === 'function' ? pfArticle(brand, code) : Store.all('items').find(i => norm(i.code) === norm(code))) || null;
const siAll = () => Store.all('sales_invoices').filter(x => !x.cancelled).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));

/* the invoice of a dispatch report: built fresh from the report + masters (rebuilt by "Make again") */
function siBuild(r, keep) {
  const why = []; const comp = tallyCompany(); const c = siCustomer(r.brand); const a = siArticle(r.brand, r.article);
  if (!c) why.push('customer ' + r.brand + ' is not in the Customer master (CDB)');
  else { if (!c.gstin) why.push(r.brand + ': GSTIN missing in CDB — open CDB › Edit › Fetch from GST'); if (!c.address) why.push(r.brand + ': billing address missing in CDB'); }
  if (!a) why.push('article ' + r.article + ' is not in the Article master');
  else { if (!(num(a.sell_price) > 0)) why.push(r.article + ': selling price missing (Article master)'); if (!String(a.hsn || '').trim()) why.push(r.article + ': HSN missing (Masters › Articles)'); }
  if (!comp.gstin) why.push('company GSTIN missing in Settings');
  const rate = a ? num(a.sell_price) : 0, gst = siGstRate(rate), qty = r3(num(r.total));
  const cs = comp.state, ps = c ? (c.state || (c.gstin ? gstState(c.gstin) : '')) : '';
  const inter = !!(cs && ps && norm(cs) !== norm(ps));
  const taxable = siR2(qty * rate), tax = siR2(taxable * gst / 100);
  const cgst = inter ? 0 : siR2(tax / 2), sgst = inter ? 0 : siR2(tax - siR2(tax / 2)), igst = inter ? tax : 0;
  const exact = siR2(taxable + tax), total = Math.round(exact), round = siR2(total - exact);
  const sizes = (r.sizes || []).filter(s => num(s.qty) > 0).map(s => (s.size || '—') + ':' + qtyFmt(s.qty)).join(', ');
  const bill = c ? { name: c.legal_name || c.name, gstin: String(c.gstin || '').toUpperCase(), address: c.address || '', city: c.city || '', state: ps, pin: c.pin || '', email: c.email || '' } : { name: r.brand };
  const ship = c && c.ship_address ? { name: c.ship_name || bill.name, address: c.ship_address, city: c.ship_city || '', state: c.ship_state || ps, pin: c.ship_pin || '', gstin: bill.gstin } : bill;
  return Object.assign(keep || { id: uid(), at: nowIso(), by: ME.name }, {
    date: r.date || todayYmd(), report_id: r.id, report_no: r.no, brand: r.brand, so: r.so || '', jcs: r.jcs || [], customer_id: c ? c.id : '',
    bill, ship, pos: ps, inter,
    lines: [{ name: (String(r.article || '') + (r.colour ? ' ' + r.colour : '')).trim().toUpperCase(), article: r.article, colour: r.colour || '', hsn: a ? String(a.hsn || '').trim() : '', sizes, qty, uom: 'PRS', rate, gst, amt: taxable }],
    taxable, cgst, sgst, igst, tax, round, total, why, status: why.length ? 'Draft' : 'Ready'
  });
}
// dispatch submitted: make the invoice; a complete one gets its number now and goes on the dispatch rows
function siFromReport(r) {
  try {
    const old = Store.all('sales_invoices').find(x => x.report_id === r.id && !x.cancelled);
    const inv = siBuild(r, old ? Object.assign({}, old) : null);
    if (!inv.why.length && !inv.no) inv.no = fyNo('sales_invoices', 'INV', 4);
    Store.put('sales_invoices', inv);
    if (inv.no) siLinkReport(inv);
    audit(old ? 'salesinv.rebuild' : 'salesinv.create', inv.no || r.no, r.brand + ' · ' + r.article + ' · ' + qtyFmt(inv.lines[0].qty) + ' pairs · ₹' + money(inv.total) + (inv.why.length ? ' · DRAFT: ' + inv.why.join('; ') : ''));
    return inv;
  } catch (e) { console.error(e); return null; }
}
function siLinkReport(inv) {
  const r = Store.get('dispatch_reports', inv.report_id); if (!r) return;
  r.invoice_no = inv.no; r.sales_invoice_id = inv.id; Store.put('dispatch_reports', r);
  Store.all('dispatch_entries').filter(e => e.report_id === r.id && !e.invoice_no).forEach(e => { e.invoice_no = inv.no; Store.put('dispatch_entries', e); });
}

/* ---------- print ---------- */
function siHtml(v) {
  const s = settings(), comp = tallyCompany(), L = v.lines[0] || {};
  const td = 'border:1px solid #9aa5b1;padding:5px 7px;vertical-align:top', th = td + ';background:#eef2f5;font-size:11px;text-align:left';
  const party = (t, p) => '<td style="' + td + ';width:50%"><div style="font-size:10.5px;color:#5b6670;text-transform:uppercase">' + t + '</div><b>' + esc(p.name || '') + '</b><br>' + esc([p.address, p.city].filter(Boolean).join(', ')) + (p.pin ? ' - ' + esc(p.pin) : '') + '<br>State: ' + esc(p.state || '') + (p.state ? ' (' + esc(stateCodeOf(p.state)) + ')' : '') + (p.gstin ? '<br>GSTIN: <b>' + esc(p.gstin) + '</b>' : '') + '</td>';
  const taxRows = v.inter ? '<tr><td>IGST @ ' + L.gst + '%</td><td style="text-align:right">' + money(v.igst) + '</td></tr>' : '<tr><td>CGST @ ' + (L.gst / 2) + '%</td><td style="text-align:right">' + money(v.cgst) + '</td></tr><tr><td>SGST @ ' + (L.gst / 2) + '%</td><td style="text-align:right">' + money(v.sgst) + '</td></tr>';
  return '<html><head><title>' + esc(v.no || 'Draft invoice') + '</title><style>body{font:12px/1.4 Segoe UI,Arial,sans-serif;color:#111;margin:18px}table{border-collapse:collapse;width:100%}</style></head><body>' +
    '<div style="text-align:center;font-size:16px;font-weight:800;letter-spacing:.06em">TAX INVOICE</div>' +
    '<table style="margin-top:6px"><tr><td style="' + td + ';width:55%"><b style="font-size:15px">' + esc(s.company || '') + '</b><br>' + esc(comp.address || '') + '<br>GSTIN: <b>' + esc(comp.gstin || '') + '</b> · State: ' + esc(comp.state || '') + '</td>' +
    '<td style="' + td + '">Invoice No.: <b>' + esc(v.no || 'DRAFT') + '</b><br>Date: <b>' + esc(fmtD(v.date)) + '</b><br>Buyer\'s Order No.: ' + esc(v.so || '') + '<br>Dispatch Report: ' + esc(v.report_no || '') + '<br>Place of supply: ' + esc(v.pos || '') + '</td></tr></table>' +
    '<table style="margin-top:-1px"><tr>' + party('Bill to (Buyer)', v.bill || {}) + party('Ship to (Consignee)', v.ship || v.bill || {}) + '</tr></table>' +
    '<table style="margin-top:8px"><tr><th style="' + th + '">#</th><th style="' + th + '">Description</th><th style="' + th + '">HSN</th><th style="' + th + ';text-align:right">Qty</th><th style="' + th + ';text-align:right">Rate</th><th style="' + th + ';text-align:right">GST %</th><th style="' + th + ';text-align:right">Amount</th></tr>' +
    (v.lines || []).map((l, i) => '<tr><td style="' + td + '">' + (i + 1) + '</td><td style="' + td + '"><b>' + esc(l.name) + '</b><div style="font-size:10.5px;color:#5b6670">Sizes ' + esc(l.sizes || '') + (v.jcs && v.jcs.length ? ' · JC ' + esc(v.jcs.join(', ')) : '') + '</div></td><td style="' + td + '">' + esc(l.hsn || '') + '</td><td style="' + td + ';text-align:right">' + qtyFmt(l.qty) + ' ' + esc(l.uom || 'PRS') + '</td><td style="' + td + ';text-align:right">' + money(l.rate) + '</td><td style="' + td + ';text-align:right">' + l.gst + '</td><td style="' + td + ';text-align:right">' + money(l.amt) + '</td></tr>').join('') +
    '</table><table style="margin-top:8px"><tr><td style="width:55%;vertical-align:top;padding-right:12px">Amount in words: <b>' + esc(typeof inWords === 'function' ? inWords(v.total) : '') + '</b></td><td><table>' +
    '<tr><td>Taxable value</td><td style="text-align:right">' + money(v.taxable) + '</td></tr>' + taxRows + (v.round ? '<tr><td>Round off</td><td style="text-align:right">' + money(v.round) + '</td></tr>' : '') +
    '<tr style="font-weight:800;font-size:14px;border-top:1px solid #333"><td>Total</td><td style="text-align:right">₹ ' + money(v.total) + '</td></tr></table></td></tr></table>' +
    '<div style="display:flex;justify-content:space-between;margin-top:50px"><div style="font-size:10.5px;color:#5b6670">This is a computer generated invoice from Nexus 2.0.' + (v.irn ? '<br>IRN: ' + esc(v.irn) : '') + '</div><div style="text-align:center;border-top:1px solid #333;padding-top:4px;min-width:200px">For ' + esc(s.company || '') + '<br><br>Authorised Signatory</div></div></body></html>';
}
function stateCodeOf(st) { const m = Object.entries(typeof GST_STATES === 'object' ? GST_STATES : {}).find(([, n]) => norm(n) === norm(st)); return m ? m[0] : ''; }

/* ---------- Tally: Sales voucher ---------- */
function siVoucher(v) {
  const c = Object.assign(tallyCfg(), siCfg()); let date = v.date; if (c.edu) date = String(date).slice(0, 8) + '01';
  const L = v.lines[0] || {}; const party = v.bill || {};
  const sales = v.inter ? c.sales_central : c.sales_local;
  const adr = tallyVenAddr({ address: party.address, city: party.city });
  const adrX = adr.length ? '<ADDRESS.LIST TYPE="String">' + adr.map(a => '<ADDRESS>' + tx(a) + '</ADDRESS>').join('') + '</ADDRESS.LIST>' : '';
  const msg = x => '<TALLYMESSAGE xmlns:UDF="TallyUDF">' + x + '</TALLYMESSAGE>';
  const led = (name, parent, extra) => tallyHasLedger(name) ? '' : msg('<LEDGER NAME="' + tx(name) + '" ACTION="Create"><NAME.LIST><NAME>' + tx(name) + '</NAME></NAME.LIST><PARENT>' + tx(parent) + '</PARENT>' + (extra || '') + '</LEDGER>');
  const partyX = '<ISBILLWISEON>Yes</ISBILLWISEON><MAILINGNAME.LIST TYPE="String"><MAILINGNAME>' + tx(party.name) + '</MAILINGNAME></MAILINGNAME.LIST>' + adrX + '<COUNTRYNAME>India</COUNTRYNAME>' +
    (party.state ? '<LEDSTATENAME>' + tx(party.state) + '</LEDSTATENAME><STATENAME>' + tx(party.state) + '</STATENAME>' : '') + (party.pin ? '<PINCODE>' + tx(party.pin) + '</PINCODE>' : '') +
    (party.gstin ? '<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE><PARTYGSTIN>' + tx(party.gstin) + '</PARTYGSTIN>' : '') +
    '<LEDMAILINGDETAILS.LIST><APPLICABLEFROM>20170401</APPLICABLEFROM><MAILINGNAME>' + tx(party.name) + '</MAILINGNAME>' + adrX + (party.state ? '<STATE>' + tx(party.state) + '</STATE>' : '') + '<COUNTRY>India</COUNTRY>' + (party.pin ? '<PINCODE>' + tx(party.pin) + '</PINCODE>' : '') + '</LEDMAILINGDETAILS.LIST>' +
    (party.gstin ? '<LEDGSTREGDETAILS.LIST><APPLICABLEFROM>20170401</APPLICABLEFROM><GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>' + (party.state ? '<PLACEOFSUPPLY>' + tx(party.state) + '</PLACEOFSUPPLY>' : '') + '<GSTIN>' + tx(party.gstin) + '</GSTIN></LEDGSTREGDETAILS.LIST>' : '');
  const masters = tEnv('All Masters',
    ((tMast().units || []).some(u => tKey(u) === tKey('PRS')) ? '' : msg('<UNIT NAME="PRS" ACTION="Create"><NAME>PRS</NAME><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>0</DECIMALPLACES></UNIT>')) +
    msg('<STOCKITEM NAME="' + tx(L.name) + '" ACTION="Create"><NAME.LIST><NAME>' + tx(L.name) + '</NAME></NAME.LIST><BASEUNITS>PRS</BASEUNITS>' + (L.hsn ? '<GSTDETAILS.LIST><APPLICABLEFROM>20170401</APPLICABLEFROM><HSNCODE>' + tx(L.hsn) + '</HSNCODE></GSTDETAILS.LIST>' : '') + '</STOCKITEM>') +
    msg('<VOUCHERTYPE NAME="' + tx(c.vch_type) + '" ACTION="Create"><NAME.LIST><NAME>' + tx(c.vch_type) + '</NAME></NAME.LIST><PARENT>Sales</PARENT><NUMBERINGMETHOD>Manual</NUMBERINGMETHOD><PREVENTDUPLICATES>Yes</PREVENTDUPLICATES><ISACTIVE>Yes</ISACTIVE><AFFECTSSTOCK>Yes</AFFECTSSTOCK><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE></VOUCHERTYPE>') +
    led(party.name, c.debtor_group, partyX) + led(sales, 'Sales Accounts', '<AFFECTSSTOCK>Yes</AFFECTSSTOCK>') + led(c.round, 'Indirect Expenses') +
    (v.inter ? led(c.igst_out, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>Integrated Tax</GSTDUTYHEAD>') : led(c.cgst_out, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>Central Tax</GSTDUTYHEAD>') + led(c.sgst_out, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>State Tax</GSTDUTYHEAD>')));
  // sales: the party is debited (deemed positive, minus amount); sales, GST and a plus round off are credits
  const cr = (l, amt) => Math.abs(amt) < 0.005 ? '' : '<LEDGERENTRIES.LIST><LEDGERNAME>' + tx(l) + '</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>' + (amt < 0 ? '-' : '') + tAmt(Math.abs(amt)) + '</AMOUNT></LEDGERENTRIES.LIST>';
  const ship = v.ship || party;
  const vch = tEnv('Vouchers', '<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER REMOTEID="' + tx('nexus-si-' + v.id) + '" VCHTYPE="' + tx(c.vch_type) + '" ACTION="Create" OBJVIEW="Invoice Voucher View">' +
    '<DATE>' + tDate(date) + '</DATE><VOUCHERTYPENAME>' + tx(c.vch_type) + '</VOUCHERTYPENAME><VOUCHERNUMBER>' + tx(v.no) + '</VOUCHERNUMBER><REFERENCE>' + tx(v.so || '') + '</REFERENCE>' +
    '<PARTYLEDGERNAME>' + tx(party.name) + '</PARTYLEDGERNAME><PARTYNAME>' + tx(party.name) + '</PARTYNAME>' + (party.gstin ? '<PARTYGSTIN>' + tx(party.gstin) + '</PARTYGSTIN><GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>' : '') +
    (party.state ? '<STATENAME>' + tx(party.state) + '</STATENAME><PLACEOFSUPPLY>' + tx(party.state) + '</PLACEOFSUPPLY>' : '') + '<COUNTRYOFRESIDENCE>India</COUNTRYOFRESIDENCE>' + adrX + (party.pin ? '<PARTYPINCODE>' + tx(party.pin) + '</PARTYPINCODE>' : '') +
    '<BASICBUYERNAME>' + tx(ship.name) + '</BASICBUYERNAME><CONSIGNEEMAILINGNAME>' + tx(ship.name) + '</CONSIGNEEMAILINGNAME>' + (ship.gstin ? '<CONSIGNEEGSTIN>' + tx(ship.gstin) + '</CONSIGNEEGSTIN>' : '') + (ship.state ? '<CONSIGNEESTATENAME>' + tx(ship.state) + '</CONSIGNEESTATENAME>' : '') + '<CONSIGNEECOUNTRYNAME>India</CONSIGNEECOUNTRYNAME>' +
    (tallyCompany().gstin ? '<CMPGSTIN>' + tx(tallyCompany().gstin) + '</CMPGSTIN><CMPGSTREGISTRATIONTYPE>Regular</CMPGSTREGISTRATIONTYPE><CMPGSTSTATE>' + tx(tallyCompany().state) + '</CMPGSTSTATE>' : '') +
    '<NARRATION>' + tx('Nexus sales invoice ' + v.no + ' - Dispatch ' + (v.report_no || '') + ' - ' + (v.brand || '') + ' - ' + L.name + ' - sizes ' + (L.sizes || '') + (c.edu ? ' - real date ' + fmtD(v.date) : '')) + '</NARRATION>' +
    '<ISINVOICE>Yes</ISINVOICE><PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>' +
    '<LEDGERENTRIES.LIST><LEDGERNAME>' + tx(party.name) + '</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>-' + tAmt(v.total) + '</AMOUNT><BILLALLOCATIONS.LIST><NAME>' + tx(v.no) + '</NAME><BILLTYPE>New Ref</BILLTYPE><AMOUNT>-' + tAmt(v.total) + '</AMOUNT></BILLALLOCATIONS.LIST></LEDGERENTRIES.LIST>' +
    (v.lines || []).map(l => '<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>' + tx(l.name) + '</STOCKITEMNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><RATE>' + tAmt(l.rate) + '/PRS</RATE><AMOUNT>' + tAmt(l.amt) + '</AMOUNT><ACTUALQTY> ' + l.qty + ' PRS</ACTUALQTY><BILLEDQTY> ' + l.qty + ' PRS</BILLEDQTY>' +
      '<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>' + tx(sales) + '</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>' + tAmt(l.amt) + '</AMOUNT></ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>').join('') +
    (v.inter ? cr(c.igst_out, v.igst) : cr(c.cgst_out, v.cgst) + cr(c.sgst_out, v.sgst)) + cr(c.round, v.round) +
    '</VOUCHER></TALLYMESSAGE>');
  return { masters, vch };
}
async function siSendTally(v) {
  const X = siVoucher(v);
  if (tallyHelperOn()) { tallyQueue('si', v.id, v.no, X.masters, X.vch, { want_pdf: true, mail: true, vch_type: siCfg().vch_type, date: tallyCfg().edu ? String(v.date).slice(0, 8) + '01' : v.date }); v.tally_queued_at = nowIso(); Store.put('sales_invoices', v); return 'queued'; }
  await tallyPost(X.masters); await new Promise(r => setTimeout(r, 1500)); await tallyPost(X.vch);
  v.tally_at = nowIso(); v.tally_by = ME.name; Store.put('sales_invoices', v); audit('salesinv.tally', v.no, v.brand + ' · ₹' + money(v.total));
}

/* ---------- screen: Accounts › Sales Invoices ---------- */
VIEWS.salesinv = {
  mod: 'accounts', render() {
    const all = siAll(); const q = norm(SI_UI.q);
    const st = x => x.status === 'Draft' ? 'draft' : x.tally_at ? 'tally' : 'ready';
    const rows = all.filter(x => (SI_UI.st === 'all' || st(x) === SI_UI.st) && (!q || norm([x.no, x.brand, x.report_no, x.so, (x.lines || []).map(l => l.name).join(' ')].join(' ')).includes(q)));
    const n = k => all.filter(x => st(x) === k).length;
    let h = subTitle('Sales Invoices', 'Made by themselves when a dispatch is submitted') +
      '<div class="toolbar">' + seg('siSt', [{ v: 'all', l: 'All · ' + all.length }, { v: 'draft', l: 'Draft (details missing) · ' + n('draft') }, { v: 'ready', l: 'To send to Tally · ' + n('ready') }, { v: 'tally', l: 'In Tally · ' + n('tally') }], SI_UI.st) +
      '<input id="siQ" placeholder="Search…" value="' + esc(SI_UI.q) + '"><span class="grow"></span><span class="small muted">Tally PC: ' + (tallyPc() ? 'this computer' : 'no — tick it in Purchase Bills / Tally Sync') + '</span></div>' +
      '<div class="small muted" style="margin:4px 0 8px">Nexus works out the invoice and sends it to Tally. The invoice itself is printed (and the e-invoice / e-way bill made) in Tally — voucher type "Nexus Sales", same number.</div>' +
      '<div class="tbl-wrap"><table><tr><th>Invoice No.</th><th>Date</th><th>Customer</th><th>Article</th><th class="num">Pairs</th><th class="num">Rate</th><th class="num">Taxable</th><th class="num">GST</th><th class="num">Total</th><th>Status</th><th></th></tr>' +
      (rows.length ? rows.map(x => { const L = (x.lines || [])[0] || {};
        return '<tr><td><b>' + esc(x.no || '—') + '</b><div class="small muted">' + esc(x.report_no || '') + '</div></td><td>' + fmtD(x.date) + '</td><td>' + esc((x.bill || {}).name || x.brand) + (x.bill && x.bill.gstin ? '<div class="small muted mono">' + esc(x.bill.gstin) + '</div>' : '') + '</td>' +
          '<td>' + esc(L.name || '') + '<div class="small muted">' + esc(L.sizes || '') + '</div></td><td class="num">' + qtyFmt(L.qty) + '</td><td class="num">' + money(L.rate) + '</td><td class="num">' + money(x.taxable) + '</td><td class="num">' + money(x.tax) + '<div class="small muted">' + L.gst + '% ' + (x.inter ? 'IGST' : 'C+S') + '</div></td><td class="num"><b>' + money(x.total) + '</b></td>' +
          '<td>' + (x.status === 'Draft' ? '<span class="late-txt small">Draft — ' + esc((x.why || []).join('; ')) + '</span>' : x.tally_at ? tallyJobChip('si', x) + '<span class="ok-txt small">In Tally · ' + fmtDT(x.tally_at) + '</span>' : (x.tally_queued_at ? tallyJobChip('si', x) : '<span class="pend-txt small">Ready</span>')) + '</td>' +
          '<td class="nowrap right">' +
          (x.status === 'Draft' || !x.tally_at ? '<button class="btn sm" data-act="si-again" data-id="' + esc(x.id) + '" title="Build again from the dispatch and the masters">Make again</button> ' : '') +
          (x.status !== 'Draft' && !x.tally_at && !x.tally_queued_at && tallyPc() ? '<button class="btn sm primary" data-act="si-tally" data-id="' + esc(x.id) + '">Send to Tally</button>' : '') + '</td></tr>'; }).join('')
        : '<tr><td colspan="11" class="empty">No sales invoices yet — they are made when a dispatch is submitted (Dispatch › + Dispatch).</td></tr>') + '</table></div>';
    setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'siSt') { SI_UI.st = e.detail; VIEWS.salesinv.render(); } });
    const qi = $('#siQ'); if (qi) qi.addEventListener('input', () => { SI_UI.q = qi.value; clearTimeout(SI_UI.t); SI_UI.t = setTimeout(() => { VIEWS.salesinv.render(); const i = $('#siQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); });
  }
};
ACTIONS['si-print'] = el => { const v = Store.get('sales_invoices', el.dataset.id); if (!v) return; const w = nxDocWin(); w.document.write(siHtml(v)); w.document.close(); };
ACTIONS['si-again'] = el => {
  if (!can('accounts', 'edit') && !can('dispatch', 'edit')) return flash('No access.', 'err');
  const v = Store.get('sales_invoices', el.dataset.id); const r = v && Store.get('dispatch_reports', v.report_id); if (!r) return flash('The dispatch report of this invoice was not found.', 'err');
  const inv = siFromReport(r); VIEWS.salesinv.render();
  if (inv) flash(inv.why.length ? 'Still a draft: ' + esc(inv.why.join('; ')) : 'Invoice ' + esc(inv.no) + ' is ready.', inv.why.length ? 'err' : '');
};
ACTIONS['si-tally'] = async el => {
  if (!can('accounts', 'edit')) return flash('Accounts edit access is needed.', 'err');
  const v = Store.get('sales_invoices', el.dataset.id); if (!v || v.status === 'Draft' || v.tally_at) return; el.disabled = true;
  try { if (await siSendTally(v) === 'queued') flash('Invoice ' + esc(v.no) + ' is in the Tally Helper line — Tally makes it, and its PDF comes back here and is mailed to the customer.'); else flash('Invoice ' + esc(v.no) + ' sent to Tally — Day Book, voucher type "' + esc(siCfg().vch_type) + '", number ' + esc(v.no) + '. Make the e-invoice / e-way bill there.'); }
  catch (e) { flash('Could not reach Tally: ' + esc(e.message), 'err'); }
  VIEWS.salesinv.render();
};
