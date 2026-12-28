/* Nexus 2.0 — Debit Note, made by itself when a GRN is complete (released) with:
     · Short     — invoice qty more than what arrived (l.short)
     · Rejected  — rejected at QC / store (l.rejected)
     · Excess rejected — invoiced above the PO, and the excess was rejected (l.excess with excess_status 'Rejected')
   Amount = qty × PO rate + the line's GST (CGST + SGST in our state, else IGST). One debit note per GRN (invoice).
   Accounts › Debit Notes: Print, Send to Tally (a "Nexus Debit Note" voucher: vendor debited, purchase ledger and the
   GST input ledgers credited), Mail to vendor (PDF; the purchase mailbox is in CC — added by the server). */
'use strict';
const DN_UI = { st: 'all' };
const dnR2 = n => Math.round(num(n) * 100) / 100;
const dnAll = () => Store.all('debit_notes').filter(x => !x.cancelled).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
const DN_REASON = { short: 'Short supply', rejected: 'Rejected material', excess: 'Excess rejected' };

// the debit-note lines of one GRN (all its parts / POs)
function dnLinesOf(parts) {
  const out = [];
  parts.forEach(g => {
    const p = Store.get('purchase_orders', g.po_id) || {};
    (g.lines || []).forEach(l => {
      const pl = (p.lines || [])[l.po_line] || {}; const m = matBy(l.material) || {};
      const rate = num(pl.rate != null ? pl.rate : l.rate), gst = num(pl.gst != null ? pl.gst : (m.gst || 0));
      const add = (why, q) => { q = r3(num(q)); if (q > 1e-9) out.push({ why, material: l.material, name: m.name || l.material, hsn: m.hsn || '', uom: l.uom || pl.uom || m.uom || '', qty: q, rate, gst, amt: dnR2(q * rate), po_no: g.po_no || p.no || '' }); };
      add('short', l.short); add('rejected', l.rejected); if (l.excess_status === 'Rejected') add('excess', l.excess);
    });
  });
  return out;
}
function dnBuild(parts, keep) {
  const g0 = parts[0]; const v = vendorBy(g0.vendor) || { name: g0.vendor };
  const lines = dnLinesOf(parts); const comp = tallyCompany();
  const vs = v.state || (v.gstin ? gstState(v.gstin) : ''); const inter = !!(comp.state && vs && norm(comp.state) !== norm(vs));
  const taxable = dnR2(lines.reduce((a, l) => a + l.amt, 0)), tax = dnR2(lines.reduce((a, l) => a + l.amt * l.gst / 100, 0));
  const cgst = inter ? 0 : dnR2(tax / 2), sgst = inter ? 0 : dnR2(tax - dnR2(tax / 2)), igst = inter ? tax : 0;
  const exact = dnR2(taxable + tax), total = Math.round(exact), round = dnR2(total - exact);
  return Object.assign(keep || { id: uid(), at: nowIso(), by: ME.name }, {
    date: todayYmd(), grn_group: g0.group || g0.id, grn_no: g0.no, invoice: g0.invoice || '', invoice_date: g0.invoice_date || '', vendor: v.name || g0.vendor,
    party: { name: v.name || g0.vendor, gstin: String(v.gstin || '').toUpperCase(), address: v.address || '', city: v.city || '', state: vs, pin: v.pin || '', email: v.email || '' },
    inter, lines, taxable, cgst, sgst, igst, tax, round, total, test: !!(parts.some(g => g.test))
  });
}
// GRN complete → its debit note (made once; remade only while it has not gone to Tally)
function dnFromGrn(grp) {
  try {
    const parts = typeof grnParts === 'function' ? grnParts(grp) : []; if (!parts.length) return null;
    const old = Store.all('debit_notes').find(x => x.grn_group === grp && !x.cancelled);
    if (old && old.tally_at) return old;
    const dn = dnBuild(parts, old ? Object.assign({}, old) : null);
    if (!dn.lines.length) return null;
    if (!dn.no) dn.no = fyNo('debit_notes', 'DN', 4);
    Store.put('debit_notes', dn);
    audit(old ? 'debitnote.rebuild' : 'debitnote.create', dn.no, dn.vendor + ' · GRN ' + dn.grn_no + ' · inv ' + dn.invoice + ' · ' + dn.lines.map(l => DN_REASON[l.why] + ' ' + l.material + ' × ' + qtyFmt(l.qty)).join(', ') + ' · ₹' + money(dn.total));
    return dn;
  } catch (e) { console.error(e); return null; }
}
// released GRNs with short / reject / rejected excess that have no debit note yet
function dnMissing() {
  const G = new Map();
  Store.all('grns').filter(g => !g.sample && !g.rgp && !g.hold && g.released_at).forEach(g => { const k = g.group || g.id; if (!G.has(k)) G.set(k, []); G.get(k).push(g); });
  const have = new Set(Store.all('debit_notes').filter(x => !x.cancelled).map(x => x.grn_group));
  return Array.from(G.entries()).filter(([k, ps]) => !have.has(k) && dnLinesOf(ps).length).map(([k]) => k);
}

/* ---------- print / PDF ---------- */
function dnHtml(d) {
  const s = settings(), comp = tallyCompany(), P = d.party || {};
  const td = 'border:1px solid #9aa5b1;padding:5px 7px;vertical-align:top', th = td + ';background:#eef2f5;font-size:11px;text-align:left';
  const taxRows = d.inter ? '<tr><td>IGST</td><td style="text-align:right">' + money(d.igst) + '</td></tr>' : '<tr><td>CGST</td><td style="text-align:right">' + money(d.cgst) + '</td></tr><tr><td>SGST</td><td style="text-align:right">' + money(d.sgst) + '</td></tr>';
  return '<html><head><title>' + esc(d.no) + '</title><style>body{font:12px/1.4 Segoe UI,Arial,sans-serif;color:#111;margin:18px}table{border-collapse:collapse;width:100%}</style></head><body>' +
    '<div style="text-align:center;font-size:16px;font-weight:800;letter-spacing:.06em">DEBIT NOTE' + (d.test ? ' — TEST' : '') + '</div>' +
    '<table style="margin-top:6px"><tr><td style="' + td + ';width:55%"><b style="font-size:15px">' + esc(s.company || '') + '</b><br>' + esc(comp.address || '') + '<br>GSTIN: <b>' + esc(comp.gstin || '') + '</b> · State: ' + esc(comp.state || '') + '</td>' +
    '<td style="' + td + '">Debit Note No.: <b>' + esc(d.no) + '</b><br>Date: <b>' + esc(fmtD(d.date)) + '</b><br>Against Invoice No.: <b>' + esc(d.invoice || '') + '</b>' + (d.invoice_date ? ' dt. ' + esc(fmtD(d.invoice_date)) : '') + '<br>GRN: ' + esc(d.grn_no || '') + '</td></tr>' +
    '<tr><td colspan="2" style="' + td + '"><div style="font-size:10.5px;color:#5b6670;text-transform:uppercase">To (Supplier)</div><b>' + esc(P.name || '') + '</b><br>' + esc([P.address, P.city].filter(Boolean).join(', ')) + (P.pin ? ' - ' + esc(P.pin) : '') + '<br>State: ' + esc(P.state || '') + (P.gstin ? ' · GSTIN: <b>' + esc(P.gstin) + '</b>' : '') + '</td></tr></table>' +
    '<table style="margin-top:8px"><tr><th style="' + th + '">#</th><th style="' + th + '">Item</th><th style="' + th + '">HSN</th><th style="' + th + '">Reason</th><th style="' + th + '">PO</th><th style="' + th + ';text-align:right">Qty</th><th style="' + th + ';text-align:right">Rate</th><th style="' + th + ';text-align:right">GST %</th><th style="' + th + ';text-align:right">Amount</th></tr>' +
    (d.lines || []).map((l, i) => '<tr><td style="' + td + '">' + (i + 1) + '</td><td style="' + td + '"><b>' + esc(l.material) + '</b> ' + esc(l.name) + '</td><td style="' + td + '">' + esc(l.hsn) + '</td><td style="' + td + '">' + esc(DN_REASON[l.why] || l.why) + '</td><td style="' + td + '">' + esc(l.po_no) + '</td><td style="' + td + ';text-align:right">' + qtyFmt(l.qty) + ' ' + esc(l.uom) + '</td><td style="' + td + ';text-align:right">' + money(l.rate) + '</td><td style="' + td + ';text-align:right">' + l.gst + '</td><td style="' + td + ';text-align:right">' + money(l.amt) + '</td></tr>').join('') +
    '</table><table style="margin-top:8px"><tr><td style="width:55%;vertical-align:top;padding-right:12px">Amount in words: <b>' + esc(typeof inWords === 'function' ? inWords(d.total) : '') + '</b><br><br>Kindly adjust this amount in your ledger and acknowledge.</td><td><table>' +
    '<tr><td>Taxable value</td><td style="text-align:right">' + money(d.taxable) + '</td></tr>' + taxRows + (d.round ? '<tr><td>Round off</td><td style="text-align:right">' + money(d.round) + '</td></tr>' : '') +
    '<tr style="font-weight:800;font-size:14px;border-top:1px solid #333"><td>Total</td><td style="text-align:right">₹ ' + money(d.total) + '</td></tr></table></td></tr></table>' +
    '<div style="display:flex;justify-content:space-between;margin-top:50px"><div style="font-size:10.5px;color:#5b6670">Computer generated debit note from Nexus 2.0.</div><div style="text-align:center;border-top:1px solid #333;padding-top:4px;min-width:200px">For ' + esc(s.company || '') + '<br><br>Authorised Signatory</div></div></body></html>';
}

/* ---------- Tally: Debit Note voucher (accounting) ---------- */
function dnVoucher(d) {
  const c = Object.assign(tallyCfg(), { dn_type: 'Nexus Debit Note' }); let date = d.date; if (c.edu) date = String(date).slice(0, 8) + '01';
  const P = d.party || {}; const V = tallyResolve({ v: tallyVenFromMaster({ name: P.name, gstin: P.gstin, state: P.state }), lines: [], venState: P.state, inter: d.inter });
  const pur = d.inter ? c.purchase_central : c.purchase_local;
  const msg = x => '<TALLYMESSAGE xmlns:UDF="TallyUDF">' + x + '</TALLYMESSAGE>';
  const led = (name, parent, extra) => tallyHasLedger(name) ? '' : msg('<LEDGER NAME="' + tx(name) + '" ACTION="Create"><NAME.LIST><NAME>' + tx(name) + '</NAME></NAME.LIST><PARENT>' + tx(parent) + '</PARENT>' + (extra || '') + '</LEDGER>');
  const masters = tEnv('All Masters',
    msg('<VOUCHERTYPE NAME="' + tx(c.dn_type) + '" ACTION="Create"><NAME.LIST><NAME>' + tx(c.dn_type) + '</NAME></NAME.LIST><PARENT>Debit Note</PARENT><NUMBERINGMETHOD>Manual</NUMBERINGMETHOD><PREVENTDUPLICATES>Yes</PREVENTDUPLICATES><ISACTIVE>Yes</ISACTIVE></VOUCHERTYPE>') +
    (V.partyNew ? led(V.v.name, c.party_group, tallyPartyXml(V)) : '') + led(pur, 'Purchase Accounts') + led(c.round, 'Indirect Expenses') +
    (d.inter ? led(c.igst, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>Integrated Tax</GSTDUTYHEAD>') : led(c.cgst, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>Central Tax</GSTDUTYHEAD>') + led(c.sgst, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>State Tax</GSTDUTYHEAD>')));
  // the vendor is debited; the purchase and the input GST are reversed (credited); a plus round off is credited too
  const cr = (l, amt) => Math.abs(amt) < 0.005 ? '' : '<LEDGERENTRIES.LIST><LEDGERNAME>' + tx(l) + '</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>' + (amt < 0 ? '-' : '') + tAmt(Math.abs(amt)) + '</AMOUNT></LEDGERENTRIES.LIST>';
  const vch = tEnv('Vouchers', '<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER REMOTEID="' + tx('nexus-dn-' + d.id) + '" VCHTYPE="' + tx(c.dn_type) + '" ACTION="Create" OBJVIEW="Accounting Voucher View">' +
    '<DATE>' + tDate(date) + '</DATE><VOUCHERTYPENAME>' + tx(c.dn_type) + '</VOUCHERTYPENAME><VOUCHERNUMBER>' + tx(d.no) + '</VOUCHERNUMBER><REFERENCE>' + tx(d.invoice || '') + '</REFERENCE>' +
    (d.invoice_date ? '<REFERENCEDATE>' + tDate(c.edu ? date : d.invoice_date) + '</REFERENCEDATE>' : '') +
    '<PARTYLEDGERNAME>' + tx(V.v.name) + '</PARTYLEDGERNAME>' + (P.gstin ? '<PARTYGSTIN>' + tx(P.gstin) + '</PARTYGSTIN><GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>' : '') + (P.state ? '<STATENAME>' + tx(P.state) + '</STATENAME>' : '') +
    '<NARRATION>' + tx('Nexus debit note ' + d.no + ' against invoice ' + (d.invoice || '') + ' - GRN ' + (d.grn_no || '') + ' - ' + (d.lines || []).map(l => (DN_REASON[l.why] || l.why) + ' ' + l.material + ' x ' + l.qty).join(', ') + (c.edu ? ' - real date ' + fmtD(d.date) : '')) + '</NARRATION>' +
    '<LEDGERENTRIES.LIST><LEDGERNAME>' + tx(V.v.name) + '</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>-' + tAmt(d.total) + '</AMOUNT><BILLALLOCATIONS.LIST><NAME>' + tx(d.invoice || d.no) + '</NAME><BILLTYPE>Agst Ref</BILLTYPE><AMOUNT>-' + tAmt(d.total) + '</AMOUNT></BILLALLOCATIONS.LIST></LEDGERENTRIES.LIST>' +
    cr(pur, d.taxable) + (d.inter ? cr(c.igst, d.igst) : cr(c.cgst, d.cgst) + cr(c.sgst, d.sgst)) + cr(c.round, d.round) +
    '</VOUCHER></TALLYMESSAGE>');
  return { masters, vch, V };
}
async function dnSendTally(d) {
  const X = dnVoucher(d);
  if (tallyHelperOn()) { tallyQueue('dn', d.id, d.no, X.masters, X.vch, { want_pdf: true, mail: true, vch_type: 'Nexus Debit Note', date: tallyCfg().edu ? String(d.date).slice(0, 8) + '01' : d.date }); try { tallyRemember(X.V); } catch (e) { } d.tally_queued_at = nowIso(); Store.put('debit_notes', d); return 'queued'; }
  await tallyPost(X.masters); await new Promise(r => setTimeout(r, 1500)); await tallyPost(X.vch); try { tallyRemember(X.V); } catch (e) { }
  d.tally_at = nowIso(); d.tally_by = ME.name; Store.put('debit_notes', d); audit('debitnote.tally', d.no, d.vendor + ' · ₹' + money(d.total));
}
async function dnMail(d) {
  const to = String((d.party || {}).email || (vendorBy(d.vendor) || {}).email || '').trim().toLowerCase();
  if (!to) { flash(esc(d.vendor) + ' has no email ID in the vendor master.', 'err'); return; }
  const co = settings().company || 'Zooto Fashion Pvt Ltd'; const cc = typeof purchaseCc === 'function' ? purchaseCc() : '';
  const body = 'Dear ' + d.vendor + ',\n\nPlease find attached our Debit Note ' + d.no + ' dated ' + fmtD(d.date) + ' against your Invoice No. ' + (d.invoice || '-') + '.\n\n' +
    (d.lines || []).map(l => '- ' + (DN_REASON[l.why] || l.why) + ': ' + l.material + ' ' + l.name + ' — ' + qtyFmt(l.qty) + ' ' + l.uom + ' x Rs ' + money(l.rate)).join('\n') +
    '\n\nDebit Note value: Rs ' + money(d.total) + ' (incl. GST)\n\nKindly adjust this amount in your ledger and acknowledge by replying to this email.\n\nRegards,\nAccounts / Purchase Department\n' + co;
  const mq = Store.put('mail_queue', { id: uid(), to, cc, subject: 'Debit Note ' + d.no + ' against Invoice ' + (d.invoice || '-') + ' — ' + co, body, ref: d.no, name: co + ' — Accounts', reply_to: cc, from: cc, attach_pdf: true, status: 'queued', at: nowIso(), by: ME.name });
  try {
    const pdf = await waHtmlPdfPortrait(dnHtml(d));
    await mailSend(mq.id, false, { pdf, pdf_name: String(d.no).replace(/[^A-Za-z0-9_-]/g, '_') + '.pdf' });
    const m2 = Store.get('mail_queue', mq.id) || {};
    if (m2.status === 'sent') { d.mailed_at = nowIso(); d.mail_id = mq.id; Store.put('debit_notes', d); audit('debitnote.mail', d.no, 'to ' + to); flash('Debit note ' + esc(d.no) + ' mailed to ' + esc(to) + (cc ? ' (CC ' + esc(cc) + ')' : '') + '.'); }
  } catch (e) { flash('Debit note mail did not go: ' + esc(e.message), 'err'); }
}
// the debit note as an A4 portrait PDF (base64)
async function waHtmlPdfPortrait(html) {
  await waLib();
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-10000px;top:0;width:780px;background:#fff';
  box.innerHTML = html.replace(/^[\s\S]*<body>/, '').replace(/<\/body>[\s\S]*$/, ''); document.body.appendChild(box);
  try { const uri = await window.html2pdf().set({ margin: 8, image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(box).outputPdf('datauristring'); return uri.slice(uri.indexOf('base64,') + 7); }
  finally { box.remove(); }
}

/* ---------- screen: Accounts › Debit Notes ---------- */
VIEWS.debitnotes = {
  mod: 'accounts', render() {
    const all = dnAll(); const miss = dnMissing();
    const st = x => x.tally_at ? 'tally' : 'ready';
    const rows = all.filter(x => DN_UI.st === 'all' || st(x) === DN_UI.st);
    let h = subTitle('Debit Notes', 'Made by themselves when a GRN is complete with short, rejected or rejected-excess material') +
      '<div class="toolbar">' + seg('dnSt', [{ v: 'all', l: 'All · ' + all.length }, { v: 'ready', l: 'To send to Tally · ' + all.filter(x => !x.tally_at).length }, { v: 'tally', l: 'In Tally · ' + all.filter(x => x.tally_at).length }], DN_UI.st) +
      '<span class="grow"></span>' + (miss.length && can('accounts', 'edit') ? '<button class="btn" data-act="dn-make" title="Completed GRNs with short / reject / rejected excess and no debit note">Make debit notes · ' + miss.length + '</button>' : '') + '</div>' +
      '<div class="small muted" style="margin:4px 0 8px">Nexus works out the debit note and sends it to Tally (voucher type "Nexus Debit Note", same number). Print / export the PDF from Tally and attach it to the Debit Note task — Nexus mails that PDF to the vendor with purchase in CC.</div>' +
      '<div class="tbl-wrap"><table><tr><th>Debit Note</th><th>Date</th><th>Vendor</th><th>Invoice / GRN</th><th>Lines</th><th class="num">Taxable</th><th class="num">GST</th><th class="num">Total</th><th>Status</th><th></th></tr>' +
      (rows.length ? rows.map(d => '<tr><td><b>' + esc(d.no) + '</b>' + (d.test ? ' <span class="late-txt small">TEST</span>' : '') + '</td><td>' + fmtD(d.date) + '</td><td>' + esc(d.vendor) + '<div class="small muted mono">' + esc((d.party || {}).gstin || '') + '</div></td>' +
        '<td>' + esc(d.invoice || '') + '<div class="small muted">' + esc(d.grn_no || '') + '</div></td>' +
        '<td class="small">' + (d.lines || []).map(l => '<div><b>' + esc(DN_REASON[l.why] || l.why) + '</b> · ' + esc(l.material) + ' × ' + qtyFmt(l.qty) + ' @ ' + money(l.rate) + '</div>').join('') + '</td>' +
        '<td class="num">' + money(d.taxable) + '</td><td class="num">' + money(d.tax) + '<div class="small muted">' + (d.inter ? 'IGST' : 'C+S') + '</div></td><td class="num"><b>' + money(d.total) + '</b></td>' +
        '<td class="small">' + tallyJobChip('dn', d) + (d.tally_at ? '<span class="ok-txt">In Tally</span>' : '<span class="pend-txt">Ready</span>') + (d.mailed_at ? '<div class="ok-txt">Mailed</div>' : '') + '</td>' +
        '<td class="nowrap right">' +
        (can('accounts', 'edit') && !d.tally_at && !d.tally_queued_at && tallyPc() ? '<button class="btn sm primary" data-act="dn-tally" data-id="' + esc(d.id) + '">Send to Tally</button>' : '') + '</td></tr>').join('')
        : '<tr><td colspan="10" class="empty">No debit notes yet.</td></tr>') + '</table></div>' +
      (!tallyPc() ? '<div class="small muted" style="margin-top:6px">Send to Tally shows on the Tally computer (tick "This is the Tally PC" in Purchase Bills / Tally Sync).</div>' : '');
    setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'dnSt') { DN_UI.st = e.detail; VIEWS.debitnotes.render(); } });
  }
};
ACTIONS['dn-make'] = () => { if (!can('accounts', 'edit')) return; const made = dnMissing().map(dnFromGrn).filter(Boolean);
  // the same Accounts task a completed GRN raises: send to Tally, attach the Tally PDF, it is mailed to the vendor
  made.forEach(d => autoTask('Debit Note ' + d.no + ' — ' + d.invoice + ' (' + d.vendor + '): ₹' + money(d.total) + ' — send it to Tally (Accounts › Debit Notes), print the PDF from Tally and attach it here; it is mailed to the vendor', autoDoer('debit_note', 'ACCOUNTS'), 0,
    { kind: 'debit_note', dn_id: d.id, auto_from: 'GRN', vendor: d.vendor, invoice: d.invoice, items: d.lines.map(l => l.name).join(', ').slice(0, 300), party: d.vendor, ref: d.invoice })); flash(made.length + ' debit note(s) made: ' + esc(made.map(d => d.no).join(', '))); VIEWS.debitnotes.render(); };
ACTIONS['dn-print'] = el => { const d = Store.get('debit_notes', el.dataset.id); if (!d) return; const w = nxDocWin(); w.document.write(dnHtml(d)); w.document.close(); };
ACTIONS['dn-mail'] = async el => { const d = Store.get('debit_notes', el.dataset.id); if (!d || !can('accounts', 'edit')) return; el.disabled = true; await dnMail(d); VIEWS.debitnotes.render(); };
ACTIONS['dn-tally'] = async el => {
  const d = Store.get('debit_notes', el.dataset.id); if (!d || d.tally_at || !can('accounts', 'edit')) return; el.disabled = true;
  try { if (await dnSendTally(d) === 'queued') flash('Debit note ' + esc(d.no) + ' is in the Tally Helper line — Tally makes it, and its PDF comes back here and is mailed to the vendor.'); else flash('Debit note ' + esc(d.no) + ' sent to Tally — Day Book, voucher type "Nexus Debit Note".'); } catch (e) { flash('Could not reach Tally: ' + esc(e.message), 'err'); }
  VIEWS.debitnotes.render();
};
