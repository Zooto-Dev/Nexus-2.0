/* Nexus 2.0 — Tally Sync (Accounts › Tally Sync).
   A final GRN becomes a Purchase voucher (item invoice) in TallyPrime. The browser on the computer that runs
   Tally posts the XML straight to Tally's own server (http://localhost:9000) — nothing is installed. Tally does
   not let a web page read its answer (CORS), so Nexus records "Sent"; the voucher carries a fixed REMOTEID
   (nexus-grn-<id>) so it can be matched. Masters (unit, stock item, vendor ledger, purchase and GST ledgers)
   are sent first with ACTION="Create": an existing master is never altered. A file download is the fallback
   (Tally: Import › Masters, then Import › Transactions). */
'use strict';
const TALLY_DEF = { url: 'http://localhost:9000', company: '', edu: false, auto: false, purchase_local: 'PURCHASE LOCAL', purchase_central: 'PURCHASE CENTRAL', cgst: 'CGST INPUT', sgst: 'SGST INPUT', igst: 'IGST INPUT', party_group: 'Sundry Creditors', freight: 'Freight Inward', round: 'Round Off' };
const tallyCfg = () => Object.assign({}, TALLY_DEF, settings().tally || {});
/* Tally Helper (a small program on the Tally computer, see tally-helper/): when it is on, "Send to Tally" from ANY
   computer puts the voucher in a job line (tally_jobs); the helper sends it to Tally, reports Tally's answer and brings
   Tally's own PDF back. Without it, the browser on the Tally computer posts straight to Tally as before. */
const tallyHelperOn = () => !!tallyCfg().helper;
const tallyHelperSeen = () => { const h = Store.get('tally_helper', 'main'); return h && h.last_seen ? h.last_seen : ''; };
const tallyHelperUp = () => { const t = tallyHelperSeen(); return !!t && Date.now() - new Date(t).getTime() < 5 * 60000; };
// the record's helper job, and Tally's own PDF when it is back
function tallyJobChip(kind, rec) {
  const j = Store.all('tally_jobs').filter(x => x.kind === kind && x.ref_id === rec.id).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))[0];
  const pdf = '';
  if (!j || j.status === 'cancelled') return pdf;
  const st = j.status === 'queued' && !tallyHelperOn() ? '<span class="small muted">Helper is off — not sent</span>' : j.status === 'queued' ? '<span class="pend-txt">Waiting for the helper</span>' : j.status === 'error' ? '<span class="late-txt" title="' + esc(j.error || '') + '">Tally error: ' + esc(String(j.error || '').slice(0, 80)) + '</span> <a data-act="tl-retry" data-id="' + esc(j.id) + '">Retry</a>' : '';
  return (st ? '<div>' + st + '</div>' : '') + pdf;
}
ACTIONS['tl-pdf'] = async el => { if (!SB) return; const { data, error } = await SB.storage.from('tally-docs').createSignedUrl(el.dataset.p, 300); if (error) return flash('Could not open: ' + esc(error.message), 'err'); nxView(data.signedUrl); };
ACTIONS['tl-retry'] = el => { const j = Store.get('tally_jobs', el.dataset.id); if (!j || !tCanEdit()) return; j.status = 'queued'; j.error = ''; Store.put('tally_jobs', j); audit('tally.retry', j.ref_no, 'sent again through the helper'); route(); };
// Tally Sync › the helper: is it running, the switch, the key, the files, and its job line
function tallyHelperPanel() {
  const on = tallyHelperOn(), up = tallyHelperUp(), seen = tallyHelperSeen(), h = Store.get('tally_helper', 'main') || {};
  const jobs = Store.all('tally_jobs').sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 15);
  const st = j => j.status === 'queued' ? '<span class="pend-txt">Waiting</span>' : j.status === 'done' ? '<span class="ok-txt">Done</span>' : j.status === 'cancelled' ? '<span class="muted">Taken out</span>' : '<span class="late-txt">Error</span>';
  const K = { si: 'Sales invoice', dn: 'Debit note', pb: 'Purchase bill', grn: 'GRN' };
  return '<div class="panel" style="margin:0 0 12px"><div class="row" style="align-items:center;gap:10px"><b>Tally Helper</b>' +
    (seen ? (up ? '<span class="cf-chip cf-green">Online</span>' : '<span class="cf-chip cf-red">Offline</span>') + '<span class="small muted">last seen ' + fmtDT(seen) + (h.host ? ' · ' + esc(h.host) : '') + (h.tally ? ' · ' + esc(h.tally) : '') + '</span>' : '<span class="small muted">not set up yet</span>') +
    '<span class="grow"></span>' +
    (isSuperAdmin() ? '<label class="chip"><input type="checkbox" id="tlHelper"' + (on ? ' checked' : '') + '> Send through the helper</label><button class="btn sm" data-act="tl-hkey">🔑 Make helper key</button>' : '') +
    '<a class="btn sm" href="tally-helper/NexusTallyHelper.ps1" download>⬇ Helper</a><a class="btn sm" href="tally-helper/Setup.ps1" download>⬇ Setup</a><a class="btn sm" href="tally-helper/Install.cmd" download>⬇ Install</a></div>' +
    '<div class="small muted" style="margin-top:4px">' + (on ? 'On: "Send to Tally" works from any computer — the helper on the Tally PC sends it and reports Tally\'s answer.' : 'Off: only the browser on the Tally computer sends to Tally.') + '</div>' +
    (jobs.length ? '<div class="tbl-wrap" style="margin-top:8px"><table class="nopage"><tr><th>When</th><th>What</th><th>No.</th><th>Status</th><th>Tally / mail</th><th></th></tr>' + jobs.map(j => '<tr><td class="nowrap">' + fmtDT(j.at) + '</td><td>' + esc(K[j.kind] || j.kind) + '</td><td><b>' + esc(j.ref_no || '') + '</b></td><td>' + st(j) + '</td><td class="small">' + esc(j.error || j.mail_result || '') + (j.pdf ? ' <a data-act="tl-pdf" data-p="' + esc(j.pdf) + '">📄 PDF</a>' : '') + '</td><td>' + (j.status === 'error' && tCanEdit() ? '<a data-act="tl-retry" data-id="' + esc(j.id) + '">Retry</a>' : '') + '</td></tr>').join('') + '</table></div>' : '') + '</div>';
}
document.addEventListener('change', e => {
  if (e.target.id !== 'tlHelper' || !isSuperAdmin()) return;
  const s = settings(); s.tally = Object.assign({}, s.tally || {}, { helper: e.target.checked }); Store.setSettings(s);
  let n = 0;
  if (!e.target.checked) Store.all('tally_jobs').filter(j => j.status === 'queued').forEach(j => { j.status = 'cancelled'; j.error = 'Helper switched off before it was sent'; Store.put('tally_jobs', j); n++; });
  audit('tally.settings', 'Tally Helper', 'send through the helper: ' + (e.target.checked ? 'ON' : 'OFF') + (n ? ' · ' + n + ' waiting entr' + (n > 1 ? 'ies' : 'y') + ' taken out of its line' : ''));
  if (n) flash(n + ' entr' + (n > 1 ? 'ies were' : 'y was') + ' waiting for the helper — taken out of its line. Send them to Tally again when you want.');
  route();
});
// the key is made on the server and shown once, here, in the Super Admin's browser (never stored readable anywhere)
ACTIONS['tl-hkey'] = async () => {
  if (!isSuperAdmin() || !SB) return;
  if (tallyHelperSeen() && !confirm('A new key stops the helper that is running now until it gets the new key. Make a new key?')) return;
  const { data, error } = await SB.functions.invoke('nx-tally', { body: { action: 'newkey' } });
  let msg = data && data.error; if (error) { msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (x) { } }
  if (msg) return flash('Key not made: ' + esc(msg), 'err');
  const d = document.createElement('div'); d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg"><div class="dlg-h">Tally Helper key</div><div class="small">Copy it now and paste it in <b>Setup.ps1</b> on the Tally computer. It is shown only this once; Nexus keeps only a fingerprint of it. Do not send it on WhatsApp / mail.</div>' +
    '<input id="hkVal" readonly style="width:100%;margin-top:8px;font-family:monospace" value="' + esc(data.key) + '"><div class="dlg-f"><span class="grow"></span><button class="btn" data-hk="copy">Copy</button><button class="btn primary" data-hk="x">Done</button></div></div>';
  document.body.appendChild(d);
  d.addEventListener('click', ev => { const a = ev.target.dataset.hk; if (a === 'copy') { const i = $('#hkVal', d); i.select(); try { navigator.clipboard.writeText(i.value); } catch (x) { document.execCommand('copy'); } flash('Key copied.'); } if (a === 'x') d.remove(); });
};
function tallyQueue(kind, refId, refNo, masters, vch, opts) {
  const open = Store.all('tally_jobs').find(j => j.ref_id === refId && j.kind === kind && ['queued', 'sent'].includes(j.status));
  if (open) return open;
  const j = Store.put('tally_jobs', Object.assign({ id: uid(), kind, ref_id: refId, ref_no: refNo, masters, vch, status: 'queued', at: nowIso(), by: ME.name, want_pdf: false, mail: false }, opts || {}));
  audit('tally.queue', refNo, kind + ' put in the Tally Helper line'); return j;
}
const tallyPc = v => { if (v === undefined && tallyHelperOn()) return true; try { if (v === undefined) return localStorage.getItem('nx_tally_pc') === '1'; localStorage.setItem('nx_tally_pc', v ? '1' : '0'); } catch (e) { } return false; };
const TL_UI = { st: 'pending', q: '' };
// Tally reads the text as plain ANSI: · – — ₹ and other special letters become plain ones
const tPlain = s => String(s).replace(/[\u00b7\u2022]/g, '-').replace(/[\u2013\u2014\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u20b9/g, 'Rs ').replace(/\u00d7/g, 'x').replace(/\u2192/g, '->').normalize('NFKD').replace(/[^\x00-\x7e]/g, '');
const tx = s => tPlain(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const tDate = ymd => String(ymd || todayYmd()).slice(0, 10).replace(/-/g, '');
const tAmt = n => (Math.round(n * 100) / 100).toFixed(2);
const tUnit = u => String(u || 'NOS').trim().toUpperCase().slice(0, 20) || 'NOS';
const tItem = m => String((m && (m.name || m.code)) || '').trim().slice(0, 100);
const tCanEdit = () => isSuperAdmin() || can('accounts', 'edit');
// the company as consignee (ship to): Settings › company, GSTIN and address
const tallyCompany = () => { const s = settings(); const g = String(s.gstin || '').toUpperCase(); return { name: s.company || '', gstin: g, address: s.address || '', state: g.length === 15 && typeof gstState === 'function' ? gstState(g) : '' }; };
const tAddrLines = a => String(a || '').split(/\n|,(?=\s)/).map(x => x.trim()).filter(Boolean).reduce((L, x) => { if (L.length && (L[L.length - 1] + ', ' + x).length <= 90) L[L.length - 1] += ', ' + x; else L.push(x); return L; }, []).slice(0, 5);

// the vendor master is the source of the party details sent to Tally: matched by GSTIN, else by name
function tallyVenMaster(name, gstin) {
  const g = String(gstin || '').trim().toUpperCase(); const all = Store.all('vendors');
  return (g && all.find(x => String(x.gstin || '').trim().toUpperCase() === g)) || all.find(x => norm(x.name) === norm(name)) || null;
}
function tallyVenFromMaster(v) {
  const m = tallyVenMaster(v.name, v.gstin); if (!m) return v;
  return Object.assign({}, v, { name: m.name || v.name, gstin: String(m.gstin || v.gstin || '').toUpperCase(), state: m.state || v.state || '', address: m.address || '', city: m.city || '', pin: String(m.pin || '').replace(/\D/g, '').slice(0, 6), master: true });
}
// address lines for Tally: the street address, then the city when the address does not already say it
function tallyVenAddr(v) { const a = tAddrLines(v.address || ''); if (v.city && !norm(String(v.address || '')).includes(norm(v.city))) a.push(String(v.city).trim()); return a.slice(0, 5); }
// the GRN groups that are purchases (not samples / returnable gate passes), released, newest first
function tallyGroups() {
  const G = new Map();
  Store.all('grns').filter(g => !g.sample && !g.rgp && !g.hold && g.released_at).forEach(g => { const k = g.group || g.id; if (!G.has(k)) G.set(k, []); G.get(k).push(g); });
  return Array.from(G.values()).map(parts => parts.sort((a, b) => (a.part || 0) - (b.part || 0)));
}
// the purchase as Tally will see it: one voucher per GRN (invoice), lines = accepted qty (+ approved excess) × PO rate
function tallyVoucher(parts) {
  const g0 = parts[0]; const c = tallyCfg(); const v = tallyVenFromMaster(vendorBy(g0.vendor) || { name: g0.vendor });
  const compState = typeof gstState === 'function' ? gstState(settings().gstin || '') : '';
  const venState = v.state || (v.gstin ? gstState(v.gstin) : '');
  const inter = !!(compState && venState && norm(compState) !== norm(venState));
  const lines = []; const why = [];
  parts.forEach(g => {
    const p = Store.get('purchase_orders', g.po_id);
    (g.lines || []).forEach(l => {
      const qty = r3(num(l.accepted) + (l.excess_status === 'Approved' ? num(l.excess) : 0)); if (qty <= 0) return;
      const pl = p && p.lines ? p.lines[l.po_line] || {} : {}; const m = matBy(l.material) || { code: l.material, name: l.material, uom: l.uom };
      const rate = num(pl.rate) || num(m.price); const gst = pl.gst != null && pl.gst !== '' ? num(pl.gst) : num(m.gst);
      if (!(rate > 0)) why.push(m.code + ' has no rate');
      const amt = Math.round(qty * rate * 100) / 100;
      lines.push({ m, name: tItem(m), unit: tUnit(l.uom || m.uom), hsn: m.hsn || '', qty, rate, gst, amt, tax: Math.round(amt * gst) / 100 });
    });
  });
  const taxable = lines.reduce((s, x) => s + x.amt, 0);
  const byRate = {}; lines.forEach(x => { byRate[x.gst] = (byRate[x.gst] || 0) + x.tax; });
  let cgst = 0, sgst = 0, igst = 0;
  Object.values(byRate).forEach(t => { if (inter) igst += Math.round(t * 100) / 100; else { const h = Math.round(t * 50) / 100; cgst += h; sgst += h; } });
  const total = Math.round((taxable + cgst + sgst + igst) * 100) / 100;
  if (!lines.length) why.push('no accepted quantity');
  if (!v.gstin) why.push('vendor has no GST No');
  const pb = typeof pbAll === 'function' ? pbAll().find(b => b.tally_at && norm(b.bill_no) === norm(g0.invoice) && norm(b.vendor) === norm(g0.vendor)) : null;
  if (pb) why.push('this bill went to Tally as ' + pb.no + ' (Purchase Bills)');
  let date = g0.invoice_date || g0.date || todayYmd();
  if (c.edu) date = String(date).slice(0, 8) + '01';   // Educational mode takes only the 1st, 2nd and 31st
  return { cons: tallyCompany(), g0, parts, v, venState, compState, inter, lines, taxable, cgst, sgst, igst, total, date, why, rid: 'nexus-grn-' + (g0.group || g0.id) };
}
const tEnv = (report, body) => '<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>' + report + '</REPORTNAME>' +
  (tallyCfg().company ? '<STATICVARIABLES><SVCURRENTCOMPANY>' + tx(tallyCfg().company) + '</SVCURRENTCOMPANY></STATICVARIABLES>' : '') +
  '</REQUESTDESC><REQUESTDATA>' + body + '</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>';
/* ---- what Tally already has (from the masters file Accounts uploads once): an existing ledger / item is used
   by its Tally name and never sent again, so no duplicate is made even when Nexus spells it differently ---- */
const tMast = () => Store.get('tally_masters', 'main') || { ledgers: [], items: [], units: [] };
const tKey = s => String(s || '').toLowerCase().replace(/\bm\/s\.?\s*/g, '').replace(/\bprivate\b/g, 'pvt').replace(/\blimited\b/g, 'ltd').replace(/\bcompany\b/g, 'co').replace(/[^a-z0-9]+/g, '');
function tallyLedgerFor(name, gstin) {
  const L = tMast().ledgers || []; const g = String(gstin || '').toUpperCase();
  // a vendor with a GSTIN is matched ONLY by its GSTIN (unique per business); the name is used only for a vendor with no GSTIN
  if (g) return L.find(x => x.g && x.g.toUpperCase() === g) || null;
  return L.find(x => tKey(x.n) === tKey(name) && !x.g) || L.find(x => tKey(x.n) === tKey(name)) || null;
}
const tallyItemFor = name => (tMast().items || []).find(x => tKey(x.n) === tKey(name)) || null;
// vendor in the company's own state (Haryana) → PURCHASE LOCAL with CGST + SGST input; any other state → PURCHASE CENTRAL with IGST input.
// The names follow Settings; when the Tally masters are loaded and a name is not found there, the Tally ledger that looks like it is used.
function tLeds(inter) {
  const c = tallyCfg(); const L = tMast().ledgers || [];
  const pick = (want, re) => { if (!L.length || L.some(x => tKey(x.n) === tKey(want))) return want; const m = L.find(x => re.every(r => r.test(String(x.n).toLowerCase()))); return m ? m.n : want; };
  return { purchase: inter ? pick(c.purchase_central, [/purchase/, /central|inter/]) : pick(c.purchase_local, [/purchase/, /local|intra/]),
    cgst: pick(c.cgst, [/cgst/, /input/]), sgst: pick(c.sgst, [/sgst/, /input/]), igst: pick(c.igst, [/igst/, /input/]) };
}
const tallyHasLedger = name => (tMast().ledgers || []).some(x => tKey(x.n) === tKey(name));
// names as Tally knows them; what Tally does not have yet is marked to be created
function tallyResolve(V) {
  if (V._res) return V; V._res = true;
  const led = tallyLedgerFor(V.v.name, V.v.gstin); V.partyNew = !led; V.nexusParty = V.v.name; if (led) V.v = Object.assign({}, V.v, { name: led.n });
  // a new vendor whose name is already taken in Tally by another GSTIN gets its GSTIN in the ledger name, so the entry never lands on the other party
  if (!led && V.v.gstin && (tMast().ledgers || []).some(x => tKey(x.n) === tKey(V.v.name) && String(x.g || '').toUpperCase() !== String(V.v.gstin).toUpperCase())) V.v = Object.assign({}, V.v, { name: String(V.v.name).slice(0, 80) + ' - ' + V.v.gstin });
  V.lines.forEach(x => { const it = tallyItemFor(x.name); x.itemNew = !it; if (it) { x.name = it.n; if (it.u) x.unit = it.u; } });
  return V;
}
// the new party ledger: name, address, state, country, PIN and GSTIN from the vendor master
function tallyPartyXml(V) {
  const v = V.v, st = V.venState || v.state || '', ad = tallyVenAddr(v), pin = v.pin || '';
  const adr = ad.length ? '<ADDRESS.LIST TYPE="String">' + ad.map(a => '<ADDRESS>' + tx(a) + '</ADDRESS>').join('') + '</ADDRESS.LIST>' : '';
  return '<ISBILLWISEON>Yes</ISBILLWISEON><MAILINGNAME.LIST TYPE="String"><MAILINGNAME>' + tx(v.name) + '</MAILINGNAME></MAILINGNAME.LIST>' + adr +
    '<COUNTRYNAME>India</COUNTRYNAME>' + (st ? '<LEDSTATENAME>' + tx(st) + '</LEDSTATENAME><STATENAME>' + tx(st) + '</STATENAME>' : '') + (pin ? '<PINCODE>' + tx(pin) + '</PINCODE>' : '') +
    (v.gstin ? '<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE><PARTYGSTIN>' + tx(v.gstin) + '</PARTYGSTIN>' : '') +
    // TallyPrime 4+ keeps these under dated lists
    '<LEDMAILINGDETAILS.LIST><APPLICABLEFROM>20170401</APPLICABLEFROM><MAILINGNAME>' + tx(v.name) + '</MAILINGNAME>' + adr + (st ? '<STATE>' + tx(st) + '</STATE>' : '') + '<COUNTRY>India</COUNTRY>' + (pin ? '<PINCODE>' + tx(pin) + '</PINCODE>' : '') + '</LEDMAILINGDETAILS.LIST>' +
    (v.gstin ? '<LEDGSTREGDETAILS.LIST><APPLICABLEFROM>20170401</APPLICABLEFROM><GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>' + (st ? '<PLACEOFSUPPLY>' + tx(st) + '</PLACEOFSUPPLY>' : '') + '<GSTIN>' + tx(v.gstin) + '</GSTIN></LEDGSTREGDETAILS.LIST>' : '');
}
function tallyMastersXml(V) {
  tallyResolve(V);
  const c = Object.assign(tallyCfg(), tLeds(V.inter)); const msg = x => '<TALLYMESSAGE xmlns:UDF="TallyUDF">' + x + '</TALLYMESSAGE>';
  const newItems = Array.from(new Map(V.lines.filter(x => x.itemNew).map(x => [x.name, x])).values());
  const units = Array.from(new Set(newItems.map(x => x.unit))).filter(u => !(tMast().units || []).some(k => tKey(k) === tKey(u)));
  const led = (name, parent, extra) => tallyHasLedger(name) ? '' : msg('<LEDGER NAME="' + tx(name) + '" ACTION="Create"><NAME.LIST><NAME>' + tx(name) + '</NAME></NAME.LIST><PARENT>' + tx(parent) + '</PARENT>' + (extra || '') + '</LEDGER>');
  return tEnv('All Masters',
    units.map(u => msg('<UNIT NAME="' + tx(u) + '" ACTION="Create"><NAME>' + tx(u) + '</NAME><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>3</DECIMALPLACES></UNIT>')).join('') +
    newItems.map(x => msg('<STOCKITEM NAME="' + tx(x.name) + '" ACTION="Create"><NAME.LIST><NAME>' + tx(x.name) + '</NAME></NAME.LIST><BASEUNITS>' + tx(x.unit) + '</BASEUNITS></STOCKITEM>')).join('') +
    (V.partyNew ? led(V.v.name, c.party_group, tallyPartyXml(V)) : '') +
    led(c.purchase, 'Purchase Accounts', '<AFFECTSSTOCK>Yes</AFFECTSSTOCK>') +
    (V.extra || []).filter(x => Math.abs(x.amt) >= 0.005).map(x => led(x.ledger, x.parent)).join('') +
    (V.inter ? led(c.igst, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>Integrated Tax</GSTDUTYHEAD>')
      : led(c.cgst, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>Central Tax</GSTDUTYHEAD>') + led(c.sgst, 'Duties & Taxes', '<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>State Tax</GSTDUTYHEAD>')));
}
// Tally › Export › Masters (All Masters, XML): ledgers with group and GSTIN, stock items with unit, units
async function tallyReadMasters(files) {
  const led = new Map(), items = new Map(), units = new Set(); let n = 0;
  for (const f of files) {
    const buf = new Uint8Array(await f.arrayBuffer());
    const enc = buf[0] === 0xFF && buf[1] === 0xFE ? 'utf-16le' : buf[0] === 0xFE && buf[1] === 0xFF ? 'utf-16be' : 'utf-8';
    let text = new TextDecoder(enc).decode(buf).replace(/&#([0-8]|1[124-9]|2[0-9]|3[01]);/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error(f.name + ' is not a Tally XML file');
    const txt = (el, tag) => { const e = el.getElementsByTagName(tag)[0]; return e ? String(e.textContent || '').trim() : ''; };
    Array.from(doc.getElementsByTagName('LEDGER')).forEach(e => { const name = (e.getAttribute('NAME') || txt(e, 'NAME')).trim(); if (!name) return; n++;
      const g = (txt(e, 'PARTYGSTIN') || txt(e, 'GSTIN')).toUpperCase(); led.set(tKey(name), { n: name, p: txt(e, 'PARENT'), g: /^[0-9]{2}[A-Z0-9]{13}$/.test(g) ? g : '' }); });
    Array.from(doc.getElementsByTagName('STOCKITEM')).forEach(e => { const name = (e.getAttribute('NAME') || txt(e, 'NAME')).trim(); if (!name) return; n++; items.set(tKey(name), { n: name, u: txt(e, 'BASEUNITS') }); });
    Array.from(doc.getElementsByTagName('UNIT')).forEach(e => { const name = (e.getAttribute('NAME') || txt(e, 'NAME')).trim(); if (name) units.add(name); });
  }
  if (!n) throw new Error('No ledgers or stock items found — export "All Masters" in XML from Tally');
  return { ledgers: Array.from(led.values()), items: Array.from(items.values()), units: Array.from(units) };
}
ACTIONS['tl-mast'] = () => {
  if (!tCanEdit()) return;
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xml,application/xml,text/xml'; inp.multiple = true;
  inp.onchange = async () => {
    if (!inp.files.length) return;
    try {
      const m = await tallyReadMasters(Array.from(inp.files));
      Store.put('tally_masters', Object.assign({ id: 'main' }, m, { at: nowIso(), by: ME.name, company: tallyCfg().company || '' }));
      audit('tally.masters', 'Tally', m.ledgers.length + ' ledgers, ' + m.items.length + ' stock items');
      flash('Tally masters loaded: <b>' + m.ledgers.length + '</b> ledgers (' + m.ledgers.filter(x => x.g).length + ' with GSTIN), <b>' + m.items.length + '</b> stock items. Existing ones will not be created again.');
      route();
    } catch (e) { flash(esc(e.message), 'err'); }
  };
  inp.click();
};
const tallyMastLine = () => { const m = tMast(); return m.at ? 'Tally masters: ' + (m.ledgers || []).length + ' ledgers, ' + (m.items || []).length + ' items (loaded ' + fmtDT(m.at) + ')' : '<span class="late-txt">Tally masters not loaded — upload them once so vendors and items already in Tally are not made again</span>'; };
function tallyVoucherXml(V) {
  tallyResolve(V);
  const c = Object.assign(tallyCfg(), tLeds(V.inter)); const g0 = V.g0;
  const pos = (n, l, amt, party) => '<LEDGERENTRIES.LIST><LEDGERNAME>' + tx(l) + '</LEDGERNAME><ISDEEMEDPOSITIVE>' + (party ? 'No' : 'Yes') + '</ISDEEMEDPOSITIVE>' + (party ? '<ISPARTYLEDGER>Yes</ISPARTYLEDGER>' : '') +
    '<AMOUNT>' + (party ? tAmt(amt) : '-' + tAmt(amt)) + '</AMOUNT>' + (party ? '<BILLALLOCATIONS.LIST><NAME>' + tx(g0.invoice || g0.no) + '</NAME><BILLTYPE>New Ref</BILLTYPE><AMOUNT>' + tAmt(amt) + '</AMOUNT></BILLALLOCATIONS.LIST>' : '') + '</LEDGERENTRIES.LIST>';
  const inv = V.acct ? '<LEDGERENTRIES.LIST><LEDGERNAME>' + tx(c.purchase) + '</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-' + tAmt(V.taxable) + '</AMOUNT></LEDGERENTRIES.LIST>' : V.lines.map(x => '<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>' + tx(x.name) + '</STOCKITEMNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>' +
    '<RATE>' + x.rate + '/' + tx(x.unit) + '</RATE><AMOUNT>-' + tAmt(x.amt) + '</AMOUNT><ACTUALQTY> ' + x.qty + ' ' + tx(x.unit) + '</ACTUALQTY><BILLEDQTY> ' + x.qty + ' ' + tx(x.unit) + '</BILLEDQTY>' +
    '<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>' + tx(c.purchase) + '</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-' + tAmt(x.amt) + '</AMOUNT></ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>').join('');
  const narr = V.narr ? V.narr + (c.edu ? ' · real date ' + fmtD(g0.invoice_date || g0.date) : '') : 'Nexus ' + g0.no + ' · PO ' + Array.from(new Set(V.parts.map(g => g.po_no).filter(Boolean))).join(', ') + (c.edu ? ' · real date ' + fmtD(g0.invoice_date || g0.date) : '');
  return tEnv('Vouchers', '<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER REMOTEID="' + tx(V.rid) + '" VCHTYPE="Purchase" ACTION="Create" OBJVIEW="' + (V.acct ? 'Accounting Voucher View' : 'Invoice Voucher View') + '">' +
    '<DATE>' + tDate(V.date) + '</DATE><VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME><VOUCHERNUMBER>' + tx(g0.no) + '</VOUCHERNUMBER>' +
    '<REFERENCE>' + tx(g0.invoice || '') + '</REFERENCE>' + (g0.invoice_date ? '<REFERENCEDATE>' + tDate(c.edu ? V.date : g0.invoice_date) + '</REFERENCEDATE>' : '') +
    '<PARTYLEDGERNAME>' + tx(V.v.name) + '</PARTYLEDGERNAME><PARTYNAME>' + tx(V.v.name) + '</PARTYNAME>' + (V.v.gstin ? '<PARTYGSTIN>' + tx(V.v.gstin) + '</PARTYGSTIN>' : '') +
    (V.venState ? '<STATENAME>' + tx(V.venState) + '</STATENAME>' : '') + (V.compState ? '<PLACEOFSUPPLY>' + tx(V.compState) + '</PLACEOFSUPPLY>' : '') +
    '<PARTYMAILINGNAME>' + tx(V.v.name) + '</PARTYMAILINGNAME><COUNTRYOFRESIDENCE>India</COUNTRYOFRESIDENCE>' + (tallyVenAddr(V.v).length ? '<ADDRESS.LIST TYPE="String">' + tallyVenAddr(V.v).map(a => '<ADDRESS>' + tx(a) + '</ADDRESS>').join('') + '</ADDRESS.LIST>' : '') + (V.v.pin ? '<PARTYPINCODE>' + tx(V.v.pin) + '</PARTYPINCODE>' : '') + (V.v.gstin ? '<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>' : '') +
    (V.cons && V.cons.name ? '<BASICBUYERNAME>' + tx(V.cons.name) + '</BASICBUYERNAME><CONSIGNEEMAILINGNAME>' + tx(V.cons.name) + '</CONSIGNEEMAILINGNAME><CONSIGNEECOUNTRYNAME>India</CONSIGNEECOUNTRYNAME>' +
      (V.cons.gstin ? '<CONSIGNEEGSTIN>' + tx(V.cons.gstin) + '</CONSIGNEEGSTIN><CMPGSTIN>' + tx(V.cons.gstin) + '</CMPGSTIN><CMPGSTREGISTRATIONTYPE>Regular</CMPGSTREGISTRATIONTYPE>' : '') +
      (V.cons.state ? '<CONSIGNEESTATENAME>' + tx(V.cons.state) + '</CONSIGNEESTATENAME><CMPGSTSTATE>' + tx(V.cons.state) + '</CMPGSTSTATE>' : '') +
      (tAddrLines(V.cons.address).length ? '<BASICBUYERADDRESS.LIST TYPE="String">' + tAddrLines(V.cons.address).map(a => '<BASICBUYERADDRESS>' + tx(a) + '</BASICBUYERADDRESS>').join('') + '</BASICBUYERADDRESS.LIST>' : '') : '') +
    (V.acct ? '<ISINVOICE>No</ISINVOICE><PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>' : '<ISINVOICE>Yes</ISINVOICE><PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>') + '<NARRATION>' + tx(narr) + '</NARRATION>' +
    pos(0, V.v.name, V.total, true) + inv +
    (V.igst ? pos(0, c.igst, V.igst) : '') + (V.cgst ? pos(0, c.cgst, V.cgst) : '') + (V.sgst ? pos(0, c.sgst, V.sgst) : '') +
    (V.extra || []).filter(x => Math.abs(x.amt) >= 0.005).map(x => '<LEDGERENTRIES.LIST><LEDGERNAME>' + tx(x.ledger) + '</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>' + (x.amt > 0 ? '-' : '') + tAmt(Math.abs(x.amt)) + '</AMOUNT></LEDGERENTRIES.LIST>').join('') +
    '</VOUCHER></TALLYMESSAGE>');
}
// posts to Tally; the answer cannot be read by a web page, so success means "Tally took the request"
async function tallyPost(xml) { await fetch(tallyCfg().url, { method: 'POST', mode: 'no-cors', body: xml }); }
// a vendor ledger / item Nexus has just made in Tally joins the known masters (with its GSTIN), so the next bill of that
// vendor — even spelt differently — uses it and never makes a second one
function tallyRemember(V) {
  try {
    const m = Store.get('tally_masters', 'main') || { id: 'main', ledgers: [], items: [], units: [] }; let ch = false;
    if (V.partyNew && V.v && V.v.name && !(m.ledgers || []).some(x => tKey(x.n) === tKey(V.v.name) || (V.v.gstin && x.g === V.v.gstin))) { m.ledgers = (m.ledgers || []).concat([{ n: V.v.name, p: tallyCfg().party_group, g: V.v.gstin || '', by_nexus: true }]); ch = true; }
    (V.lines || []).filter(x => x.itemNew && !(m.items || []).some(y => tKey(y.n) === tKey(x.name))).forEach(x => { m.items = (m.items || []).concat([{ n: x.name, u: x.unit, by_nexus: true }]); ch = true; });
    if (ch) Store.put('tally_masters', m);
  } catch (e) { console.error(e); }
}
async function tallySend(groupKey, quiet) {
  const parts = tallyGroups().find(ps => (ps[0].group || ps[0].id) === groupKey); if (!parts) return 'GRN not found';
  const V = tallyVoucher(parts); if (V.why.length) return V.g0.no + ': ' + V.why.join(', ');
  if (tallyHelperOn()) { tallyQueue('grn', V.parts[0].id, V.g0.no, tallyMastersXml(V), tallyVoucherXml(V)); try { tallyRemember(V); } catch (e) { } return ''; }
  try { await tallyPost(tallyMastersXml(V)); await new Promise(r => setTimeout(r, 1500)); await tallyPost(tallyVoucherXml(V)); tallyRemember(V); }
  catch (e) { return V.g0.no + ': Tally not reachable at ' + tallyCfg().url + ' — is TallyPrime open on this computer with the server on (port 9000)?'; }
  const at = nowIso();
  V.parts.forEach(g => { const x = Store.get('grns', g.id); if (!x) return; x.tally_at = at; x.tally_by = ME.name; x.tally_amt = V.total; x.tally_rid = V.rid; x.tally_sends = (x.tally_sends || 0) + 1; Store.put('grns', x); });
  // the Accounts task "Tally Entry — GRN …" is done by this
  Store.all('checklist').filter(t => t.kind === 'tally_entry' && String(t.title || '').includes('GRN ' + V.g0.no + ' ')).forEach(t => {
    t.done = t.done || {}; if (!t.done.once) { t.done.once = { at, by: ME.name, remark: 'Sent to Tally from Nexus' }; t.done_at = at; Store.put('checklist', t); }
  });
  audit('tally.grn', V.g0.no, V.v.name + ' · inv ' + (V.g0.invoice || '') + ' · ₹' + money(V.total) + (tallyCfg().edu ? ' · educational date ' + fmtD(V.date) : ''));
  if (!quiet) flash(esc(V.g0.no) + ' sent to Tally (₹' + money(V.total) + '). Check it in Tally › Day Book.');
  return '';
}
// GRN final on the computer that runs Tally, with Auto on: sent straight away
function tallyAutoGrn(g0) {
  try { if (!tallyCfg().auto || !tallyPc()) return; setTimeout(() => tallySend(g0.group || g0.id, true).then(e => { if (e) flash('Tally: ' + esc(e), 'err'); else flash(esc(g0.no) + ' also sent to Tally.'); }), 800); } catch (e) { console.error(e); }
}
function tallyDownload(groupKey) {
  const parts = tallyGroups().find(ps => (ps[0].group || ps[0].id) === groupKey); if (!parts) return;
  const V = tallyVoucher(parts); if (V.why.length) { flash(esc(V.g0.no + ': ' + V.why.join(', ')), 'err'); return; }
  const dl = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/xml' })); a.download = name; a.click(); };
  const base = String(V.g0.no).replace(/[^A-Za-z0-9]+/g, '_');
  dl(base + '_1_masters.xml', tallyMastersXml(V)); setTimeout(() => dl(base + '_2_voucher.xml', tallyVoucherXml(V)), 400);
  flash('Two files downloaded. In Tally: Import › Masters (file 1), then Import › Transactions (file 2).');
}

VIEWS.tally = {
  mod: 'accounts', render() {
    const c = tallyCfg(); const ed = tCanEdit(); const pc = tallyPc(); const q = norm(TL_UI.q);
    const G = tallyGroups().map(ps => ({ ps, g0: ps[0], sent: ps.some(g => g.tally_at), V: tallyVoucher(ps) }))
      .filter(x => TL_UI.st === 'all' || (TL_UI.st === 'pending' ? !x.sent : x.sent))
      .filter(x => !q || norm([x.g0.no, x.g0.vendor, x.g0.invoice, x.ps.map(g => g.po_no).join(' ')].join(' ')).includes(q))
      .sort((a, b) => String(b.g0.released_at || '').localeCompare(String(a.g0.released_at || '')));
    const pend = tallyGroups().filter(ps => !ps.some(g => g.tally_at)).length;
    let h = '<div class="toolbar">' + seg('tlSt', [{ v: 'pending', l: 'Pending (' + pend + ')' }, { v: 'sent', l: 'Sent' }, { v: 'all', l: 'All' }], TL_UI.st) +
      '<input id="tlQ" placeholder="Find GRN, vendor, invoice, PO" value="' + esc(TL_UI.q) + '"><span class="grow"></span>' +
      '<label class="chip" title="Tick on the computer where TallyPrime runs"><input type="checkbox" id="tlPc"' + (pc ? ' checked' : '') + '> This computer has Tally</label>' +
      (ed && pc && pend ? '<button class="btn primary" data-act="tl-all">Send all pending (' + pend + ')</button>' : '') +
      (ed && pc ? '<button class="btn" data-act="tl-test" title="A sample purchase (test vendor, test items) — no Nexus data">Send test voucher</button>' : '') +
      (ed ? '<button class="btn" data-act="tl-mast" title="Tally › E: Export › Masters › All Masters (XML)">⬆ Tally masters</button>' : '') +
      (isSuperAdmin() ? '<button class="btn" data-act="tl-cfg">⚙ Settings</button>' : '') + '</div>';
    h += '<div class="small muted" style="margin:-4px 0 8px">Tally: <b>' + esc(c.url) + '</b>' + (c.company ? ' · company <b>' + esc(c.company) + '</b>' : ' · the company open in Tally') +
      ' · Haryana vendor: ' + esc(tLeds(false).purchase) + ' + ' + esc(tLeds(false).cgst) + ' / ' + esc(tLeds(false).sgst) + ' · other state: ' + esc(tLeds(true).purchase) + ' + ' + esc(tLeds(true).igst) + (c.edu ? ' · <span class="late-txt">Educational mode: voucher dated the 1st of the month</span>' : '') +
      ' · ' + tallyMastLine() + (typeof tallyAutoLine === 'function' ? '<br>' + tallyAutoLine() : '') + (pc ? '' : ' · <span class="late-txt">Sending works only on the computer that runs TallyPrime — tick "This computer has Tally" there.</span>') + '</div>';
    h += tallyHelperPanel();
    h += '<div class="tbl-wrap"><table><tr><th>GRN No</th><th>GRN Date</th><th>Vendor</th><th>Invoice</th><th>Invoice Date</th><th>PO</th><th class="num">Items</th><th class="num">Taxable ₹</th><th class="num">GST ₹</th><th class="num">Total ₹</th><th>Tally</th><th></th></tr>' +
      (G.length ? G.map(x => { const V = x.V; const k = x.g0.group || x.g0.id; const s = x.ps.find(g => g.tally_at);
        return '<tr><td><b>' + esc(x.g0.no) + '</b></td><td class="nowrap">' + fmtD(x.g0.date) + '</td><td>' + esc(x.g0.vendor) + '</td><td>' + esc(x.g0.invoice || '') + '</td><td class="nowrap">' + (x.g0.invoice_date ? fmtD(x.g0.invoice_date) : '') + '</td>' +
          '<td>' + esc(Array.from(new Set(x.ps.map(g => g.po_no).filter(Boolean))).join(', ')) + '</td><td class="num">' + V.lines.length + '</td><td class="num">' + money(V.taxable) + '</td><td class="num">' + money(V.cgst + V.sgst + V.igst) + (V.inter ? ' <span class="muted small">IGST</span>' : '') + '</td><td class="num"><b>' + money(V.total) + '</b></td>' +
          '<td>' + (V.why.length ? '<span class="late-txt small">' + esc(V.why.join(', ')) + '</span>' : s ? '<span class="ok-txt">Sent</span><div class="small muted">' + fmtDT(s.tally_at) + ' · ' + esc(s.tally_by || '') + (s.tally_sends > 1 ? ' · ' + s.tally_sends + '×' : '') + '</div>' : '<span class="pend-txt">Pending</span>') + '</td>' +
          '<td class="nowrap right">' + (ed && pc && !V.why.length ? '<button class="btn sm' + (s ? '' : ' primary') + '" data-act="tl-send" data-k="' + esc(k) + '"' + (s ? ' data-confirm="' + esc(x.g0.no) + ' was already sent to Tally on ' + esc(fmtDT(s.tally_at)) + '. Send again? Check Tally first so it is not entered twice."' : '') + '>' + (s ? 'Send again' : 'Send to Tally') + '</button> ' : '') +
          (!V.why.length ? '<button class="btn sm ghost" data-act="tl-xml" data-k="' + esc(k) + '" title="Download for Tally Import">XML</button>' : '') + '</td></tr>'; }).join('')
        : '<tr><td colspan="12" class="empty">' + (TL_UI.st === 'pending' ? 'Nothing pending — every final GRN is in Tally' : 'No GRNs') + '</td></tr>') + '</table></div>';
    setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'tlSt') { TL_UI.st = e.detail; VIEWS.tally.render(); } });
    const qi = $('#tlQ'); if (qi) qi.addEventListener('input', () => { TL_UI.q = qi.value; clearTimeout(TL_UI.t); TL_UI.t = setTimeout(() => { VIEWS.tally.render(); const i = $('#tlQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
    const pcb = $('#tlPc'); if (pcb) pcb.addEventListener('change', () => { tallyPc(pcb.checked); VIEWS.tally.render(); });
  }
};
ACTIONS['tl-send'] = async el => { if (!tCanEdit()) return; el.disabled = true; const e = await tallySend(el.dataset.k); if (e) flash(esc(e), 'err'); VIEWS.tally.render(); };
ACTIONS['tl-xml'] = el => tallyDownload(el.dataset.k);
ACTIONS['tl-all'] = async el => {
  if (!tCanEdit()) return; el.disabled = true;
  const todo = tallyGroups().filter(ps => !ps.some(g => g.tally_at)); let ok = 0; const bad = [];
  for (const ps of todo) { const e = await tallySend(ps[0].group || ps[0].id, true); if (e) bad.push(e); else ok++; await new Promise(r => setTimeout(r, 400)); }
  flash(ok + ' GRN(s) sent to Tally.' + (bad.length ? ' Not sent: ' + esc(bad.join('; ')) : ' Check them in Tally › Day Book.'), bad.length ? 'err' : ''); VIEWS.tally.render();
};
ACTIONS['tl-cfg'] = () => {
  if (!isSuperAdmin()) return; const c = tallyCfg();
  formDialog('Tally settings', [
    { k: 'url', l: 'Tally address', value: c.url, req: true },
    { k: 'company', l: 'Company name in Tally (blank = the one open)', value: c.company },
    { k: 'purchase_local', l: 'Purchase ledger — vendor in our state (local)', value: c.purchase_local, req: true },
    { k: 'purchase_central', l: 'Purchase ledger — vendor in another state (central)', value: c.purchase_central, req: true },
    { k: 'cgst', l: 'Input CGST ledger', value: c.cgst, req: true },
    { k: 'sgst', l: 'Input SGST ledger', value: c.sgst, req: true },
    { k: 'igst', l: 'Input IGST ledger', value: c.igst, req: true },
    { k: 'party_group', l: 'Group for new vendor ledgers', value: c.party_group, req: true },
    { k: 'freight', l: 'Freight ledger (purchase bills)', value: c.freight, req: true },
    { k: 'round', l: 'Round-off ledger (purchase bills)', value: c.round, req: true },
    { k: 'edu', l: 'Educational mode (test Tally: date = 1st of month)', type: 'select', options: ['No', 'Yes'], value: c.edu ? 'Yes' : 'No' },
    { k: 'auto', l: 'Auto-sync: send purchase bills and final GRNs to Tally by themselves (on the Tally computer, every 2 min)', type: 'select', options: ['No', 'Yes'], value: c.auto ? 'Yes' : 'No' }
  ], 'Save', v => {
    if (!/^https?:\/\/[\w.-]+(:\d+)?\/?$/.test(String(v.url).trim())) { flash('Tally address must look like http://localhost:9000', 'err'); return false; }
    const s = settings(); s.tally = { url: String(v.url).trim().replace(/\/$/, ''), company: String(v.company || '').trim(), purchase_local: v.purchase_local.trim(), purchase_central: v.purchase_central.trim(), cgst: v.cgst.trim(), sgst: v.sgst.trim(), igst: v.igst.trim(), party_group: v.party_group.trim(), freight: v.freight.trim(), round: v.round.trim(), edu: v.edu === 'Yes', auto: v.auto === 'Yes' };
    Store.setSettings(s); audit('tally.settings', 'Tally', JSON.stringify(s.tally)); flash('Tally settings saved.'); VIEWS.tally.render();
  });
};

// a sample purchase for checking the set-up: a test vendor and two test items, nothing from Nexus data
ACTIONS['tl-test'] = async el => {
  if (!tCanEdit()) return; el.disabled = true; const c = tallyCfg();
  const compState = gstState(settings().gstin || '') || 'Uttar Pradesh';
  const mk = (name, unit, hsn, qty, rate, gst) => { const amt = Math.round(qty * rate * 100) / 100; return { m: { code: name }, name, unit, hsn, qty, rate, gst, amt, tax: Math.round(amt * gst) / 100 }; };
  const lines = [mk('Nexus Test Item EVA Sheet', 'SHEET', '3921', 10, 250, 18), mk('Nexus Test Item Box', 'PCS', '4819', 100, 12.5, 12)];
  const taxable = lines.reduce((t, x) => t + x.amt, 0); const tax = lines.reduce((t, x) => t + x.tax, 0); const h = Math.round(tax * 50) / 100;
  const day = todayYmd().slice(0, 8) + '01';
  const V = { g0: { no: 'NEXUS-TEST-' + Date.now().toString().slice(-5), invoice: 'TEST-INV-1', invoice_date: day, date: day }, parts: [{ po_no: 'TEST' }], v: { name: 'Nexus Test Vendor', gstin: '', state: compState },
    venState: compState, compState, inter: false, lines, taxable, cgst: h, sgst: h, igst: 0, total: Math.round((taxable + 2 * h) * 100) / 100, date: day, why: [], rid: 'nexus-test-' + Date.now() };
  try { await tallyPost(tallyMastersXml(V)); await new Promise(r => setTimeout(r, 1500)); await tallyPost(tallyVoucherXml(V)); tallyRemember(V); }
  catch (e) { el.disabled = false; flash('Tally not reachable at ' + esc(c.url) + ' — is TallyPrime open with the server on (port 9000)?', 'err'); return; }
  audit('tally.test', V.g0.no, 'test voucher ₹' + money(V.total));
  el.disabled = false; flash('Test voucher <b>' + esc(V.g0.no) + '</b> sent (₹' + money(V.total) + ', dated ' + fmtD(day) + '). In Tally open Day Book and go to ' + fmtD(day) + ' (Alt+F2 / F2 to change the date).');
};
