/* Nexus 2.0 — masters & admin: Customers, Items, Users, Roles, Settings, Audit. */
'use strict';

/* ---------- generic inline-edit master table ---------- */
const MT_UI = {};
function masterView(cfg) {
  const ui = MT_UI[cfg.col] || (MT_UI[cfg.col] = { q: '', paste: false });
  const edit = can(cfg.mod, 'edit'); const q = norm(ui.q);
  const rows = Store.all(cfg.col).filter(d => (!cfg.rowFilter || cfg.rowFilter(d)) && (!q || norm(cfg.cols.map(c => d[c.k]).join(' ')).includes(q))).sort((a, b) => String(a[cfg.sort] || '').localeCompare(String(b[cfg.sort] || '')));
  const cell = (c, d) => {
    if (c.show) return '<td>' + (d ? c.show(d) : '') + '</td>';
    const v = d ? d[c.k] : (cfg.defaults || {})[c.k];
    if (!edit || (d && c.lock)) return '<td' + (c.wrap ? ' class="cell-wrap" style="min-width:' + (c.wrap === true ? 220 : c.wrap) + 'px"' : '') + '>' + esc(c.fmt ? c.fmt(v) : v) + '</td>';
    if (c.opts) { const os = c.opts(); if (v && !os.some(o => String(o.v) === String(v))) os.unshift({ v, l: v }); return '<td><select data-c="' + c.k + '">' + os.map(o => '<option value="' + esc(o.v) + '"' + (String(o.v) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(o.l) + '</option>').join('') + '</select></td>'; }
    if (c.type === 'check') return '<td><input type="checkbox" data-c="' + c.k + '"' + (v !== false ? ' checked' : '') + '></td>';
    const okc = d && c.ok && String(v || '').trim() ? (c.ok(d) ? ' v-ok' : ' v-bad') : '';
    return '<td><input data-c="' + c.k + '" value="' + esc(v) + '"' + (okc ? ' class="' + okc.trim() + '" title="' + (okc === ' v-ok' ? 'Verified' : 'Not verified') + '"' : '') + (c.type === 'number' ? ' type="number" step="any" class="right"' : '') + (c.w ? ' style="width:' + c.w + 'px"' : '') + (!d && c.ph ? ' placeholder="' + esc(c.ph) + '"' : '') + '></td>';
  };
  let h = '<div class="toolbar"><input id="mtQ" placeholder="Search…" value="' + esc(ui.q) + '"><span class="muted small">' + rows.length + ' record(s)' + (edit ? ' · edits save automatically' : '') + '</span><span class="grow"></span>' +
    (edit && cfg.paste ? '<button class="btn" data-act="mt-paste-toggle" data-col="' + cfg.col + '">Paste from Excel</button>' : '') + '<button class="btn" data-act="mt-csv" data-col="' + cfg.col + '">Export CSV</button></div>';
  if (edit && cfg.paste && ui.paste) h += '<div class="panel" style="margin-bottom:10px"><div class="small muted">Copy rows from Excel with columns: <b>' + cfg.cols.filter(c => !c.noPaste).map(c => c.l).join(' · ') + '</b>. Existing ' + esc(cfg.cols[0].l) + ' = update, new = add.</div><textarea id="mtPaste" rows="6" class="mono"></textarea><div class="toolbar" style="margin-top:6px"><button class="btn primary" data-act="mt-paste" data-col="' + cfg.col + '">Import</button></div></div>';
  h += '<div class="tbl-wrap"><table><tr>' + cfg.cols.map(c => '<th' + (c.type === 'number' ? ' class="num"' : '') + '>' + esc(c.l) + '</th>').join('') + '<th></th></tr>';
  if (edit && !cfg.noAdd) h += '<tr data-new="1" style="background:#fafbfc">' + cfg.cols.map(c => cell(c, null)).join('') + '<td><button class="btn sm primary" data-act="mt-add" data-col="' + cfg.col + '">Add</button></td></tr>';
  h += rows.map(d => '<tr data-id="' + esc(d.id) + '"' + (cfg.rowCls && cfg.rowCls(d) ? ' class="' + esc(cfg.rowCls(d)) + '"' : '') + '>' + cfg.cols.map(c => cell(c, d)).join('') + '<td class="right nowrap">' + (cfg.extra ? cfg.extra(d) : '') + (edit && (!cfg.canDelete || cfg.canDelete(d) === true) ? '<button class="btn ghost sm danger" data-act="mt-del" data-col="' + cfg.col + '" data-id="' + esc(d.id) + '" data-confirm="Delete?">×</button>' : '') + '</td></tr>').join('');
  h += (rows.length ? '' : '<tr><td colspan="' + (cfg.cols.length + 1) + '" class="empty">No records</td></tr>') + '</table></div>';
  const m = setMain(h); MT_CFG[cfg.col] = cfg;
  $('#mtQ').addEventListener('input', e => { ui.q = e.target.value; clearTimeout(ui.t); ui.t = setTimeout(() => { cfg.view.render(); const i = $('#mtQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
  m.addEventListener('change', async e => {
    const tr = e.target.closest('tr[data-id]'); if (!tr || !e.target.dataset.c) return;
    const d = Store.get(cfg.col, tr.dataset.id); const k = e.target.dataset.c; const c = cfg.cols.find(x => x.k === k);
    let v = c.type === 'check' ? e.target.checked : c.type === 'number' ? num(e.target.value) : e.target.value.trim();
    if (c.upper) v = String(v).toUpperCase();
    const nd = Object.assign({}, d, { [k]: v }); if (cfg.normalize) cfg.normalize(nd, k);
    const err = cfg.validate && cfg.validate(nd, d);
    if (err) { flash(esc(err), 'err'); e.target.value = d[k] == null ? '' : d[k]; return; }
    // a new email address is kept only when the mail check passes
    if (k === cfg.emailKey && v && norm(v) !== norm(d[k] || '')) {
      emailBusy(true, 'Checking ' + v + ' — a short mail is sent to it (about 40 seconds)…');
      const r = (await verifyEmails([v], cfg.verifyContacts ? d.id : null))[v.toLowerCase()]; emailBusy(false);
      if (!r || !r.ok) { flash('Email not saved — ' + esc(v) + ': ' + esc((r && r.reason) || 'check failed'), 'err'); e.target.value = d[k] == null ? '' : d[k]; audit(cfg.col + '.email_rejected', d[cfg.cols[0].k], v + ' · ' + ((r && r.reason) || '')); return; }
      nd.email_verified_at = nowIso(); if (cfg.verifyContacts) { nd.email_ok = v.toLowerCase(); }
    }
    // a vendor mobile is kept only when a WhatsApp to it is delivered
    if (cfg.verifyContacts && k === 'mobile' && nd.mobile && venTen(nd.mobile) !== venTen(d.mobile)) {
      emailBusy(true, 'Checking ' + nd.mobile + ' — a WhatsApp is sent to it (up to 45 seconds)…');
      const r = await verifyMobile(d.id, nd.mobile); emailBusy(false);
      if (!r.ok) { flash('Mobile not saved — ' + esc(nd.mobile) + ': ' + esc(r.reason), 'err'); e.target.value = d[k] == null ? '' : d[k]; audit(cfg.col + '.mobile_rejected', d[cfg.cols[0].k], nd.mobile + ' · ' + r.reason); return; }
      nd.mobile_ok = venTen(nd.mobile);
    }
    const cur = Store.get(cfg.col, d.id) || d; const old = cur[k];
    Object.keys(nd).forEach(x => { if (nd[x] !== cur[x]) cur[x] = nd[x]; });
    Store.put(cfg.col, cur); if (cfg.after) cfg.after(cur, k, old);
    audit(cfg.col + '.edit', cur[cfg.cols[0].k], c.l + ': ' + (c.secret ? '•••' : (old == null ? '' : old) + ' → ' + v) + (nd.email_verified_at && k === cfg.emailKey ? ' (mail check passed)' : ''));
    flash('Saved.'); if (cfg.normalize) cfg.view.render();
  });
}
const MT_CFG = {};
ACTIONS['mt-add'] = async el => {
  const cfg = MT_CFG[el.dataset.col]; if (!requirePerm(cfg.mod, 'edit')) return; const tr = el.closest('tr');
  const d = Object.assign({ id: uid() }, cfg.defaults || {});
  cfg.cols.forEach(c => { const i = $('[data-c="' + c.k + '"]', tr); if (!i) return; let v = c.type === 'check' ? i.checked : c.type === 'number' ? num(i.value) : i.value.trim(); if (c.upper) v = String(v).toUpperCase(); d[c.k] = v; });
  if (cfg.normalize) cfg.normalize(d);
  const err = cfg.validate && cfg.validate(d, null); if (err) { flash(esc(err), 'err'); return; }
  if (cfg.beforeAdd) cfg.beforeAdd(d);
  let emailMsg = '';
  // vendors: saved first, then the email and mobile are checked against the saved record (the server marks it)
  if (cfg.verifyContacts && (d.email || d.mobile)) {
    const em = d.email, mo = d.mobile; d.email = ''; d.mobile = ''; Store.put(cfg.col, d); el.disabled = true;
    emailBusy(true, 'Saved. Checking ' + [em ? em + ' (a short mail)' : '', mo ? mo + ' (a WhatsApp)' : ''].filter(Boolean).join(' and ') + ' — up to a minute…');
    const why = await venVerify(d, em || '', mo || '', null); emailBusy(false); el.disabled = false;
    const bad = String(why).split(' · ');
    if (em && !bad.some(x => x.startsWith('Email'))) d.email = em;
    if (mo && !bad.some(x => x.startsWith('Mobile'))) d.mobile = mo;
    Store.put(cfg.col, d); audit(cfg.col + '.create', d[cfg.cols[0].k], d[cfg.cols[1].k] || '');
    flash('Added.' + (why ? ' Not saved — ' + esc(why) : ' Email and mobile checked.'), why ? 'err' : ''); cfg.view.render(); return;
  }
  if (cfg.emailKey && d[cfg.emailKey]) {
    const em = d[cfg.emailKey]; el.disabled = true;
    emailBusy(true, 'Checking ' + em + ' — a short mail is sent to it (about 40 seconds)…');
    const r = (await verifyEmails([em]))[em.toLowerCase()]; emailBusy(false); el.disabled = false;
    if (r && r.ok) d.email_verified_at = nowIso();
    else { d[cfg.emailKey] = ''; emailMsg = ' Email not saved — ' + esc(em) + ': ' + esc((r && r.reason) || 'check failed'); audit(cfg.col + '.email_rejected', d[cfg.cols[0].k], em + ' · ' + ((r && r.reason) || '')); }
  }
  Store.put(cfg.col, d); audit(cfg.col + '.create', d[cfg.cols[0].k], d[cfg.cols[1].k] || ''); flash('Added.' + emailMsg, emailMsg ? 'err' : ''); cfg.view.render();
  const f = $('tr[data-new] input'); if (f) f.focus();
};
ACTIONS['mt-del'] = el => {
  const cfg = MT_CFG[el.dataset.col]; const d = Store.get(cfg.col, el.dataset.id);
  const why = cfg.inUse && cfg.inUse(d); if (why) { flash(esc(why), 'err'); return; }
  // the whole record goes into the audit line (pictures replaced by a marker), so a wrong delete can be put back by hand
  const copy = JSON.stringify(Object.assign({}, d, d.photo ? { photo: '(photo)' } : {}, d.colour_photo ? { colour_photo: '(swatch)' } : {}));
  Store.del(cfg.col, d.id); audit(cfg.col + '.delete', d[cfg.cols[0].k], (d[cfg.cols[1].k] || '') + ' · record: ' + copy.slice(0, 1500)); cfg.view.render();
};
ACTIONS['mt-paste-toggle'] = el => { const ui = MT_UI[el.dataset.col]; ui.paste = !ui.paste; MT_CFG[el.dataset.col].view.render(); };
ACTIONS['mt-paste'] = async el => {
  const cfg = MT_CFG[el.dataset.col]; const cols = cfg.cols.filter(c => !c.noPaste); let add = 0, upd = 0, bad = 0; const emails = [];
  $('#mtPaste').value.split(/\r?\n/).map(l => l.split('\t')).filter(r => r.join('').trim()).forEach(r => {
    const d0 = {}; cols.forEach((c, i) => { let v = (r[i] || '').replace(/\u00a0/g, ' ').trim(); if (c.type === 'number') v = num(v.replace(/,/g, '')); if (c.upper) v = String(v).toUpperCase(); d0[c.k] = v; });
    const key = cols[0].k; const ex = Store.all(cfg.col).find(x => norm(x[key]) === norm(d0[key]));
    const d = Object.assign(ex ? Object.assign({}, ex) : Object.assign({ id: uid() }, cfg.defaults || {}), d0);
    if (cfg.normalize) cfg.normalize(d);
    if (!d[key] || (cfg.validate && cfg.validate(d, ex))) { bad++; return; }
    // a new / changed email is kept only after the mail check below
    const ek = cfg.emailKey;
    if (ek && d[ek] && norm(d[ek]) !== norm((ex || {})[ek] || '')) { emails.push({ id: d.id, email: d[ek] }); d[ek] = (ex || {})[ek] || ''; }
    Store.put(cfg.col, d); ex ? upd++ : add++;
  });
  audit(cfg.col + '.import', '', add + ' added, ' + upd + ' updated'); MT_UI[cfg.col].paste = false;
  flash(add + ' added, ' + upd + ' updated' + (bad ? ', ' + bad + ' skipped (missing / invalid)' : '') + '.', bad ? 'err' : ''); cfg.view.render();
  if (emails.length) {
    emailBusy(true, 'Checking ' + emails.length + ' email address(es) — a short mail is sent to each (about 40 seconds per 10)…');
    const res = await verifyEmails(emails.map(x => x.email)); emailBusy(false);
    const failed = [];
    emails.forEach(x => {
      const r = res[x.email.toLowerCase()]; const d = Store.get(cfg.col, x.id); if (!d) return;
      if (r && r.ok) { d[cfg.emailKey] = x.email; d.email_verified_at = nowIso(); Store.put(cfg.col, d); }
      else { failed.push(x.email + ' (' + ((r && r.reason) || 'check failed') + ')'); audit(cfg.col + '.email_rejected', d[cfg.cols[0].k], x.email + ' · ' + ((r && r.reason) || '')); }
    });
    flash((emails.length - failed.length) + ' email(s) passed the check' + (failed.length ? '. Not saved: ' + esc(failed.join(', ')) : '.'), failed.length ? 'err' : ''); cfg.view.render();
  }
};
ACTIONS['mt-csv'] = el => { const cfg = MT_CFG[el.dataset.col]; downloadCsv(cfg.col + '-' + todayYmd() + '.csv', [cfg.cols.filter(c => !c.secret).map(c => c.l)].concat(Store.all(cfg.col).map(d => cfg.cols.filter(c => !c.secret).map(c => c.fmt ? c.fmt(d[c.k]) : d[c.k])))); };
function uniq(col, key, label) { return (d, old) => { if (!String(d[key] || '').trim()) return label + ' is required.'; if (Store.all(col).some(x => x.id !== d.id && norm(x[key]) === norm(d[key]))) return label + ' "' + d[key] + '" already exists.'; return ''; }; }

const CDB_UI = { edit: null };
VIEWS.customers = {
  mod: 'masters', render() {
    const edit = can('masters', 'edit');
    const ed = CDB_UI.edit ? Store.get('customers', CDB_UI.edit) : null;
    let h = subTitle('CDB', 'Customer / Brand Database');
    if (edit) {
      h += '<div class="card"><div class="card-h"><b>' + (ed ? 'Edit Brand — ' + esc(ed.name) : 'Add Brand') + '</b>' + (ed ? '<span class="grow"></span><a data-act="cdb-cancel">Cancel edit</a>' : '') + '</div><div class="card-b">' +
        '<div class="row">' +
        '<label>Brand Name *<input id="cdbName" value="' + esc(ed ? ed.name : '') + '"></label>' +
        '<label>Contact Person<input id="cdbPerson" value="' + esc(ed ? ed.contact_person || '' : '') + '"></label>' +
        '<label>Merchandiser<input id="cdbMerch" list="dlDoersC" value="' + esc(ed ? ed.merchandiser || '' : '') + '"><datalist id="dlDoersC">' + Store.all('users').filter(u => u.doer && u.active !== false).sort((a, b) => a.doer.localeCompare(b.doer)).map(u => '<option value="' + esc(u.doer) + '" label="' + esc(doerLabel(u)) + '">' + esc(doerLabel(u)) + '</option>').join('') + '</datalist></label>' +
        '<label>Junior Merchandiser<input id="cdbJunior" list="dlDoersC" value="' + esc(ed ? ed.junior_merchandiser || '' : '') + '"></label>' +
        '<label>Phone<input id="cdbPhone" value="' + esc(ed ? ed.phone || '' : '') + '"></label>' +
        '<label title="Only these numbers can see this brand\'s order status on WhatsApp">WhatsApp numbers (order status)<input id="cdbWa" placeholder="10-digit, comma separated" value="' + esc(ed ? (ed.wa_numbers || []).join(', ') : '') + '" style="min-width:240px"></label>' +
        '</div><div class="row" style="margin-top:8px;align-items:flex-end">' +
        '<label>GSTIN (billing)<input id="cdbGstin" maxlength="15" style="text-transform:uppercase;width:170px" value="' + esc(ed ? ed.gstin || '' : '') + '"></label>' +
        '<button class="btn" data-act="cdb-gst">Fetch from GST</button>' +
        '<label>Billing name<input id="cdbLegal" readonly value="' + esc(ed ? ed.legal_name || '' : '') + '" style="min-width:220px"></label>' +
        '<label style="flex:1;min-width:260px">Billing address<input id="cdbAddr" readonly value="' + esc(ed ? ed.address || '' : '') + '"></label>' +
        '<label>City<input id="cdbCity" readonly value="' + esc(ed ? ed.city || '' : '') + '" style="width:120px"></label>' +
        '<label>State<input id="cdbState" readonly value="' + esc(ed ? ed.state || '' : '') + '" style="width:120px"></label>' +
        '<label>PIN<input id="cdbPin" readonly value="' + esc(ed ? ed.pin || '' : '') + '" style="width:80px"></label>' +
        '<label>Invoice email<input id="cdbEmail" value="' + esc(ed ? ed.email || '' : '') + '"></label>' +
        '<button class="btn primary" data-act="cdb-save">' + (ed ? 'Update' : 'Add Brand') + '</button></div>' +
        '<div class="small muted" style="margin-top:4px">Billing name, address, city, state and PIN come only from the GST portal (Fetch from GST) — they go on the sales invoice and to Tally.</div>' +
        '<div id="cdbMsg" class="small" style="margin-top:6px"></div></div></div>';
    }
    const rows = Store.all('customers').slice().sort((x, y) => String(x.name).localeCompare(String(y.name)));
    h += '<div class="tbl-wrap"><table><tr><th>Customer ID</th><th>Brand Name</th><th>Contact Person</th><th>Merchandiser</th><th>Junior Merchandiser</th><th>Phone</th><th>WhatsApp numbers</th><th>GSTIN / Billing</th><th class="num">Orders</th>' + (edit ? '<th></th>' : '') + '</tr>' +
      (rows.length ? rows.map(c => {
        const oc = Store.all('orders').filter(o => o.customer_id === c.id).length;
        return '<tr' + (CDB_UI.edit === c.id ? ' style="background:var(--accent-bg)"' : '') + '><td class="mono">' + esc(c.code || '') + '</td><td><b>' + esc(c.name) + '</b></td><td>' + esc(c.contact_person || '') + '</td><td>' + esc(c.merchandiser || '') + '</td><td>' + esc(c.junior_merchandiser || '') + '</td><td>' + esc(c.phone || '') + '</td><td>' + esc((c.wa_numbers || []).join(', ')) + '</td><td>' + (c.gstin ? '<span class="mono small">' + esc(c.gstin) + '</span><div class="small">' + esc(c.legal_name || '') + '</div><div class="small muted">' + esc([c.city, c.state, c.pin].filter(Boolean).join(', ')) + '</div>' : '<span class="late-txt small">no GSTIN</span>') + '</td><td class="num">' + (oc || '—') + '</td>' +
          (edit ? '<td class="right nowrap"><button class="btn sm" data-act="cdb-edit" data-id="' + esc(c.id) + '">Edit</button> ' + (oc ? '' : '<button class="btn sm ghost danger" data-act="cdb-del" data-id="' + esc(c.id) + '" data-confirm="Delete?">×</button>') + '</td>' : '') + '</tr>';
      }).join('') : '<tr><td colspan="10" class="empty">No brands yet — add one above</td></tr>') + '</table></div>';
    setMain(h);
    if (edit && !ed) { const n = $('#cdbName'); if (n && !rows.length) n.focus(); }
  }
};
ACTIONS['cdb-edit'] = el => { CDB_UI.edit = el.dataset.id; VIEWS.customers.render(); $('#cdbName').focus(); };
// the customer's billing details from the GST portal (the same lookup as vendors)
ACTIONS['cdb-gst'] = async el => {
  const g = $('#cdbGstin').value.trim().toUpperCase(); const msg = t => { $('#cdbMsg').innerHTML = t; };
  if (gstinError(g)) return msg('<span class="late-txt">GSTIN: ' + esc(gstinError(g)) + '</span>');
  el.disabled = true; msg('Getting the details from the GST portal…');
  const { err, d } = await gstLookup(g); el.disabled = false;
  if (err || !d) return msg('<span class="late-txt">GST portal: ' + esc(err || 'no details') + '</span>');
  if (d.cancelled) msg('<span class="late-txt">This GSTIN is ' + esc(d.status) + '.</span>'); else msg('<span class="ok-txt">Filled from the GST portal — press ' + (CDB_UI.edit ? 'Update' : 'Add Brand') + ' to save.</span>');
  CDB_UI.gst = { gstin: g, legal_name: d.legal_name || d.name || '', address: d.address || '', city: d.city || '', state: d.state || gstState(g), pin: d.pincode || '', status: d.status || '' };
  $('#cdbLegal').value = CDB_UI.gst.legal_name; $('#cdbAddr').value = CDB_UI.gst.address; $('#cdbCity').value = CDB_UI.gst.city; $('#cdbState').value = CDB_UI.gst.state; $('#cdbPin').value = CDB_UI.gst.pin;
};
ACTIONS['cdb-cancel'] = () => { CDB_UI.edit = null; VIEWS.customers.render(); };
ACTIONS['cdb-save'] = () => {
  if (!requirePerm('masters', 'edit')) return;
  const name = $('#cdbName').value.trim();
  if (!name) { $('#cdbMsg').innerHTML = '<span class="late-txt">Brand Name is required.</span>'; return; }
  if (Store.all('customers').some(c => c.id !== CDB_UI.edit && norm(c.name) === norm(name))) { $('#cdbMsg').innerHTML = '<span class="late-txt">This brand already exists.</span>'; return; }
  // WhatsApp numbers that may ask this brand's order status: 10 digits each (a leading 91 / +91 / 0 is dropped)
  const waIn = $('#cdbWa').value.split(/[,;\/\n]+/).map(x => x.replace(/\D/g, '')).filter(Boolean).map(x => x.length === 12 && x.startsWith('91') ? x.slice(2) : x.length === 11 && x.startsWith('0') ? x.slice(1) : x);
  const waBad = waIn.filter(x => !/^[6-9]\d{9}$/.test(x));
  if (waBad.length) { $('#cdbMsg').innerHTML = '<span class="late-txt">Not a 10-digit mobile number: ' + esc(waBad.join(', ')) + '</span>'; return; }
  const d = CDB_UI.edit ? Store.get('customers', CDB_UI.edit) : { id: uid(), code: 'B' + String(Store.all('customers').length + 1).padStart(3, '0') };
  const oldName = d.name; const oldPeople = (d.merchandiser || '') + '|' + (d.junior_merchandiser || '');
  d.name = name; d.contact_person = $('#cdbPerson').value.trim(); d.merchandiser = $('#cdbMerch').value.trim().toUpperCase(); d.junior_merchandiser = $('#cdbJunior').value.trim().toUpperCase(); d.phone = $('#cdbPhone').value.trim();
  const waOld = (d.wa_numbers || []).join(', '); d.wa_numbers = Array.from(new Set(waIn));
  const g = $('#cdbGstin').value.trim().toUpperCase();
  if (g && gstinError(g)) { $('#cdbMsg').innerHTML = '<span class="late-txt">GSTIN: ' + esc(gstinError(g)) + '</span>'; return; }
  const em = $('#cdbEmail').value.trim().toLowerCase(); if (em && emailSyntaxError(em)) { $('#cdbMsg').innerHTML = '<span class="late-txt">Invoice email: ' + esc(emailSyntaxError(em)) + '</span>'; return; }
  if (g !== String(d.gstin || '').toUpperCase()) { if (CDB_UI.gst && CDB_UI.gst.gstin === g) Object.assign(d, { legal_name: CDB_UI.gst.legal_name, address: CDB_UI.gst.address, city: CDB_UI.gst.city, state: CDB_UI.gst.state, pin: CDB_UI.gst.pin, gst_status: CDB_UI.gst.status, gst_checked_at: nowIso() });
    else if (g) { $('#cdbMsg').innerHTML = '<span class="late-txt">Press Fetch from GST for the new GSTIN first.</span>'; return; } else Object.assign(d, { legal_name: '', address: '', city: '', state: '', pin: '' }); }
  else if (CDB_UI.gst && CDB_UI.gst.gstin === g) Object.assign(d, { legal_name: CDB_UI.gst.legal_name, address: CDB_UI.gst.address, city: CDB_UI.gst.city, state: CDB_UI.gst.state, pin: CDB_UI.gst.pin, gst_status: CDB_UI.gst.status, gst_checked_at: nowIso() });
  d.gstin = g; d.email = em; CDB_UI.gst = null;
  Store.put('customers', d);
  // merchant / junior changed: the brand's open packaging-PPT upload tasks move to the new person
  if (CDB_UI.edit && oldPeople !== (d.merchandiser || '') + '|' + (d.junior_merchandiser || '') && typeof pptDoer === 'function') {
    const to = pptDoer(name); const pre = norm(name) + '|';
    const open = Store.all('checklist').filter(t => t.src === 'ppt' && String(t.ref || '').startsWith(pre) && t.active !== false && !Object.keys(t.done || {}).length && to && norm(t.doer) !== norm(to));
    open.forEach(t => { const was = t.doer; t.doer = to; Store.put('checklist', t); audit('checklist.doer', t.title || t.task || '', was + ' → ' + to + ' (CDB merchant changed)'); });
    if (open.length) flash(open.length + ' open packaging PPT task(s) of ' + esc(name) + ' moved to ' + esc(to) + '.');
  }
  if (waOld !== d.wa_numbers.join(', ')) audit('cdb.whatsapp', name, (waOld || '—') + ' → ' + (d.wa_numbers.join(', ') || '—'));
  if (CDB_UI.edit && oldName && norm(oldName) !== norm(name)) {
    Store.all('orders').filter(o => o.customer_id === d.id).forEach(o => { o.customer_name = name; o.brand = name; Store.put('orders', o); });
  }
  audit(CDB_UI.edit ? 'cdb.edit' : 'cdb.create', name, (d.contact_person || '') + (d.merchandiser ? ' · ' + d.merchandiser : '') + (d.junior_merchandiser ? ' · Jr ' + d.junior_merchandiser : ''));
  flash((CDB_UI.edit ? 'Updated' : 'Added') + ': <b>' + esc(name) + '</b>'); CDB_UI.edit = null; VIEWS.customers.render();
};
ACTIONS['cdb-del'] = el => {
  const c = Store.get('customers', el.dataset.id);
  if (Store.all('orders').some(o => o.customer_id === c.id)) { flash('Brand has orders — cannot delete.', 'err'); return; }
  Store.del('customers', c.id); audit('cdb.delete', c.name, ''); VIEWS.customers.render();
};
VIEWS.items = {
  mod: 'masters', render() {
    masterView({
      col: 'items', mod: 'masters', title: 'Articles', view: VIEWS.items, sort: 'code', paste: true,
      cols: [{ k: 'code', l: 'Article', w: 110, upper: true, ph: 'ZT-601' }, { k: 'name', l: 'Style name', ph: 'Style name' },
        { k: 'group', l: 'Category', opts: () => (fieldOptions('category').length ? fieldOptions('category') : ['Shoes', 'Slider', 'Clogs', 'V Shape', 'Eva Slider']).map(v => ({ v, l: v })) },
        { k: 'gender', l: 'Gender', opts: () => [''].concat(GENDERS_()).map(v => ({ v, l: v || '—' })) },
        { k: 'brand', l: 'Brand', opts: () => [{ v: '', l: '—' }].concat(Store.all('customers').map(c => String(c.name || '').trim().toUpperCase()).filter(Boolean).sort().map(v => ({ v, l: v }))) },
        { k: 'sell_price', l: 'Selling price ₹/pair', type: 'number', w: 130 }, { k: 'hsn', l: 'HSN', w: 100 }, { k: '_gst', l: 'GST %', noPaste: true, show: d => num(d.sell_price) > 0 ? siGstRate(d.sell_price) + '%' : '<span class="muted small">—</span>' }],
      validate: (d, old) => uniq('items', 'code', 'Article')(d),
      inUse: d => Store.all('orders').some(o => (o.lines || []).some(l => norm(l.article) === norm(d.code))) ? 'Article is used in orders — cannot delete.' : ''
    });
  }
};

/* ---------- users ---------- */
const US_UI = { q: '' };
const roleName = id => (Store.get('roles', id) || {}).name || '';
const deptList = () => orgList().map(o => o.dept);
const desigList = dept => ((orgList().find(o => o.dept === dept) || {}).desigs || []);
VIEWS.users = {
  mod: 'users', render() {
    const edit = can('users', 'edit'); const q = norm(US_UI.q);
    const rows = Store.all('users').filter(u => !q || norm([u.name, u.doer, u.email, u.department, u.designation, u.mobile, roleName(u.role_id)].join(' ')).includes(q)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const pw = u => { const p = usPwd(u); if (!p) return u.pw_changed_at ? '<span class="muted small" title="Changed by the user on ' + esc(fmtD(u.pw_changed_at)) + '">set by user</span>' : '<span class="muted">—</span>'; return '<span class="mono" data-pw="' + esc(u.id) + '">••••••</span> <button class="btn ghost sm" data-act="us-eye" data-id="' + esc(u.id) + '" title="Show / hide">👁</button>'; };
    let h = '<div class="toolbar"><input id="usQ" placeholder="Search…" value="' + esc(US_UI.q) + '"><span class="muted small">' + rows.length + ' user(s)</span><span class="grow"></span>' +
      (edit && CLOUD ? '<button class="btn" data-act="us-sync">Create logins</button>' : '') + (edit ? '<button class="btn primary" data-act="us-new">+ New user</button>' : '') + '</div>';
    h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Name</th><th>Emp code</th><th>Doer name (FMS)</th><th>Email (login)</th><th>Department</th><th>Designation</th><th>Role</th><th>Password</th><th>Mobile</th><th>Status</th><th></th></tr>' +
      (rows.length ? rows.map(u => '<tr><td>' + esc(u.name) + '</td><td class="mono">' + esc(u.emp_code || '') + '</td><td>' + (doerDupOf(u).length ? '<b class="late-txt" title="Same doer name as ' + esc(doerDupOf(u).map(x => x.name).join(', ')) + ' — open and save to fix">' + esc(u.doer) + ' ⚠</b>' : esc(u.doer || '')) + '</td><td>' + (typeof isMobLogin === 'function' && isMobLogin(u.email) ? '<span class="small muted">📱 mobile login</span>' : esc(u.email || '')) + '</td><td>' + esc(u.department || '') + '</td><td>' + esc(u.designation || '') + '</td><td>' + esc(roleName(u.role_id)) + '</td><td class="nowrap">' + pw(u) + '</td><td>' + esc(u.mobile || '') + '</td><td>' + (u.active === false ? '<span class="muted">Inactive</span>' : 'Active') + '</td><td class="right">' +
        (edit && usCanTouch(u) ? '<button class="btn sm ghost" data-act="us-edit" data-id="' + esc(u.id) + '">Edit</button>' : '') + '</td></tr>').join('') : '<tr><td colspan="11" class="empty">No users</td></tr>') + '</table></div>';
    setMain(h);
    $('#usQ').addEventListener('input', e => { US_UI.q = e.target.value; clearTimeout(US_UI.t); US_UI.t = setTimeout(() => { VIEWS.users.render(); const i = $('#usQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
    if (CLOUD && !US_UI.loaded) usLoadSecrets();
  }
};
// Passwords are never stored or shown (cloud). Local/demo mode shows the demo PIN only.
function usPwd(u) { return CLOUD ? '' : (u.pwd || u.pin_seed); }
async function usLoadSecrets() { US_UI.loaded = true; }
ACTIONS['us-eye'] = el => { const s = $('[data-pw="' + el.dataset.id + '"]'); const u = Store.get('users', el.dataset.id); if (!s || !u || !isSuperAdmin()) return; s.textContent = s.textContent === '••••••' ? (usPwd(u) || '') : '••••••'; };
ACTIONS['us-sync'] = async el => {
  if (!isSuperAdmin()) return; el.disabled = true;
  try { const r = await usCloud({ action: 'sync' }); US_UI.loaded = false; flash(r.created + ' login(s) created.' + (r.skipped.length ? ' No email/mobile: ' + esc(r.skipped.join(', ')) + '.' : '') + (r.failed.length ? ' Failed: ' + esc(r.failed.join('; ')) : ''), r.failed.length ? 'err' : ''); VIEWS.users.render(); }
  catch (e) { flash(esc(e.message), 'err'); el.disabled = false; }
};
// An Admin cannot touch a Super Admin account; nobody changes their own role here.
function usCanTouch(u) { const r = Store.get('roles', u.role_id); return isSuperAdmin() || !(r && r.system); }
function usRoleOpts(cur) { return Store.all('roles').filter(r => isSuperAdmin() || !r.system).sort((a, b) => (b.system ? 2 : b.admin ? 1 : 0) - (a.system ? 2 : a.admin ? 1 : 0)).map(r => '<option value="' + esc(r.id) + '"' + (r.id === cur ? ' selected' : '') + '>' + esc(r.name) + '</option>').join(''); }
async function usCloud(body) {
  const { data, error } = await SB.functions.invoke('nx-users', { body });
  if (error) { let m = error.message; try { const j = await error.context.json(); m = j.error || m; } catch (e) { } throw new Error(m); }
  if (data && data.error) throw new Error(data.error);
  return data;
}
const cloudRole = id => { const r = Store.get('roles', id) || {}; return r.system ? 'superadmin' : r.admin ? 'admin' : 'user'; };
function usDialog(u) {
  const old = $('#usDlg'); if (old) old.remove();
  const isNew = !u; u = u || { role_id: 'r_user', active: true };
  const self = !isNew && ME && u.id === ME.id;
  const d = document.createElement('div'); d.id = 'usDlg'; d.className = 'dlg-back';
  const dept = u.department || '';
  d.innerHTML = '<div class="dlg"><div class="dlg-h">' + (isNew ? 'New user' : esc(u.name)) + '</div><table class="jckv">' +
    '<tr><td class="k">Name *</td><td class="v"><input data-us="name" value="' + esc(u.name || '') + '"></td></tr>' +
    '<tr><td class="k">Email (login)</td><td class="v"><input data-us="email" type="email" placeholder="leave empty: logs in with the mobile number" value="' + esc(isMobLogin(u.email) ? '' : (u.email || '')) + '"' + (isNew || !u.email || (isSuperAdmin() && !self) ? '' : ' disabled') + '>' + (!isNew && u.email && isSuperAdmin() && !self ? '<div class="small muted">Change it to move the login to the new email — the password stays the same.</div>' : '') + '</td></tr>' +
    (isNew ? '' : '<tr><td class="k">Doer name (FMS)</td><td class="v"><input data-us="doer" value="' + esc(u.doer || '') + '"' + (isSuperAdmin() ? '' : ' disabled') + ' style="text-transform:uppercase"></td></tr>') +
    '<tr><td class="k">Employee code</td><td class="v"><input data-us="emp_code" value="' + esc(u.emp_code || '') + '" placeholder="e.g. ZM01005" style="text-transform:uppercase"' + (isSuperAdmin() || can('users', 'edit') ? '' : ' disabled') + '></td></tr>' +
    '<tr><td class="k">Department *</td><td class="v"><select data-us="department">' + selOpts(deptList(), dept) + '</select></td></tr>' +
    '<tr><td class="k">Designation *</td><td class="v"><select data-us="designation">' + selOpts(desigList(dept), u.designation) + '</select></td></tr>' +
    '<tr><td class="k">Reports to</td><td class="v"><select data-us="reports_to">' + selOpts(Store.all('users').filter(x => x.active !== false && x.doer && x.id !== u.id).map(x => String(x.doer).toUpperCase()).sort(), String(u.reports_to || '').toUpperCase(), '—') + '</select></td></tr>' +
    '<tr><td class="k">Role *</td><td class="v"><select data-us="role_id"' + (self ? ' disabled' : '') + '>' + usRoleOpts(u.role_id) + '</select></td></tr>' +
    '<tr><td class="k">Password</td><td class="v"><input data-us="pin" type="text" autocomplete="off"></td></tr>' +
    '<tr><td class="k">Mobile *</td><td class="v"><input data-us="mobile" inputmode="numeric" maxlength="10" value="' + esc(u.mobile || '') + '"></td></tr>' +
    '<tr><td class="k">Status</td><td class="v"><select data-us="active"' + (self ? ' disabled' : '') + '><option value="1">Active</option><option value="0"' + (u.active === false ? ' selected' : '') + '>Inactive</option></select></td></tr>' +
    '</table>' + (!isNew && u.doer ? '<div id="usWork">' + usWorkHtml(u) + '</div>' : '') + '<div class="dlg-f">' + (!isNew && !self && isSuperAdmin() ? '<button class="btn danger" data-us-del>Delete user</button>' : '') + '<span id="usMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-us-cancel>Cancel</button><button class="btn primary" data-us-save>Save</button></div></div>';
  document.body.appendChild(d);
  $('[data-us="name"]', d).focus();
  const g = k => $('[data-us="' + k + '"]', d);
  g('department').addEventListener('change', () => { g('designation').innerHTML = selOpts(desigList(g('department').value), ''); });
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape') d.remove(); });
  d.addEventListener('click', async ev => {
    if (ev.target.closest('[data-us-cancel]')) { d.remove(); return; }
    if (ev.target.closest('[data-us-del]')) { usDelete(u, d); return; }
    const wk = ev.target.closest('[data-uw]'); if (wk) { usWorkChange(u, wk.dataset.uw, wk.dataset.k, d); return; }
    const btn = ev.target.closest('[data-us-save]'); if (!btn) return;
    if (!requirePerm('users', 'edit')) return;
    const v = { emp_code: String(g('emp_code').value || '').trim().toUpperCase(), name: g('name').value.trim(), email: norm(g('email').value), pin: g('pin').value.trim(), role_id: g('role_id').value, department: g('department').value, designation: g('designation').value, reports_to: g('reports_to') ? g('reports_to').value : (u.reports_to || ''), mobile: g('mobile').value.trim(), active: g('active').value === '1' };
    // no email: the login is made on the mobile number (m<mobile>@mobile.zootofashion.com) — WhatsApp OTP, or the mobile + password
    if (!v.email && isMobLogin(u.email)) v.email = norm(u.email);
    if (!v.email && CLOUD) { const me2 = mobLoginEmail(v.mobile); if (me2) v.email = me2; }
    const hadLogin = !isNew && !!u.email;   // cloud: the server says "No login found" if there is none yet, and we create it then
    const oldEmail = norm(u.email || '');
    if (!isNew && u.email && !(isSuperAdmin() && !self)) v.email = oldEmail;   // only a Super Admin moves a login to another email
    const emailMove = !isNew && !!oldEmail && v.email !== oldEmail;
    if (emailMove && !v.email) { $('#usMsg', d).textContent = 'Enter the new email.'; return; }
    const newLogin = !hadLogin && !!v.email;
    if (newLogin && !v.pin) v.pin = v.mobile;
    // a Super Admin can rename the doer: every flow step, setup, brand and task moves to the new name with it
    const typedDoer = !isNew && isSuperAdmin() && g('doer') ? g('doer').value.trim().toUpperCase().replace(/\s+/g, ' ') : '';
    const rename = typedDoer && u.doer && norm(typedDoer) !== norm(u.doer) ? { from: String(u.doer).toUpperCase(), to: typedDoer } : null;
    if (!isNew && isSuperAdmin() && g('doer') && !typedDoer) { $('#usMsg', d).textContent = 'Enter the doer name.'; return; }
    if (rename && Store.all('users').some(x => x.id !== u.id && x.doer && norm(x.doer) === norm(rename.to))) { $('#usMsg', d).textContent = rename.to + ' is already the doer name of another user.'; return; }
    if (rename && !/^[A-Z0-9][A-Z0-9 .\-]{1,30}$/.test(rename.to)) { $('#usMsg', d).textContent = 'Doer name: letters, numbers, space, dot or dash (2–31).'; return; }
    v.doer = rename ? rename.to : uniqueDoer(v.name, u.id, u.doer);   // tasks and FMS steps are assigned by this name, so it must be unique
    const minPin = CLOUD ? 6 : 4;
    const bad = !v.name ? 'Enter the name.' : v.email && v.email !== norm(u.email || '') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email) ? 'Enter a valid email.' :
      Store.all('users').some(x => x.id !== u.id && v.email && norm(x.email) === v.email) ? 'This email already has a user.' :
      !/^[6-9][0-9]{9}$/.test(v.mobile) ? 'Mobile must be 10 digits.' :
      v.pin && v.pin.length < minPin ? 'Password must be at least ' + minPin + ' characters.' :
      v.emp_code && Store.all('users').some(x => x.id !== u.id && norm(x.emp_code || '') === norm(v.emp_code)) ? 'Employee code ' + v.emp_code + ' is already given to ' + (Store.all('users').find(x => x.id !== u.id && norm(x.emp_code || '') === norm(v.emp_code)) || {}).name + '.' :
      !v.department || !v.designation ? 'Choose department and designation.' :
      Store.get('roles', v.role_id) && Store.get('roles', v.role_id).system && !isSuperAdmin() ? 'Only a Super Admin can make a Super Admin.' : '';
    if (bad) { $('#usMsg', d).textContent = bad; return; }
    btn.disabled = true; $('#usMsg', d).textContent = '';
    try {
      if (rename) { const pl = doerRenamePlan(rename.from, rename.to); if (!confirm('Rename doer ' + rename.from + ' → ' + rename.to + '?\n\nIt changes here too:\n' + (pl.lines.length ? pl.lines.join('\n') : '— nothing else uses this name')) ) { btn.disabled = false; return; } }
      if (emailMove && !confirm('Change the login of ' + v.name + ' from ' + oldEmail + ' to ' + v.email + '?\nThey will sign in with the new email from now on (same password).')) { btn.disabled = false; return; }
      if (CLOUD && emailMove) await usCloud({ action: 'email', email: oldEmail, new_email: v.email });
      if (CLOUD) {
        const create = () => usCloud({ action: 'create', email: v.email, password: v.pin, role: cloudRole(v.role_id), name: v.name });
        if (newLogin) await create();
        else {
          try {
            if (v.pin) await usCloud({ action: 'password', email: v.email, password: v.pin });
            if (v.role_id !== u.role_id) await usCloud({ action: 'role', email: v.email, role: cloudRole(v.role_id) });
            if (v.active !== (u.active !== false)) await usCloud({ action: 'active', email: v.email, active: v.active });
          } catch (e) {
            if (!/No login found/i.test(e.message)) throw e;
            if (!v.pin) v.pin = v.mobile;   // first login: password = mobile number
            await create();
          }
        }
      }
      const doc = isNew ? { id: uid() } : Store.get('users', u.id);
      const pin = v.pin; delete v.pin;
      Object.assign(doc, v);
      if (pin && !CLOUD) { doc.pin_hash = await hashPin(doc.email, pin); doc.pwd = pin; delete doc.pin_seed; }
      Store.put('users', doc);
      if (rename) { const pl = doerRenamePlan(rename.from, rename.to); pl.apply(); audit('users.doer_rename', rename.from + ' → ' + rename.to, pl.lines.join(' · ') || 'no other use'); }
      audit(isNew ? 'users.create' : 'users.edit', doc.email, roleName(doc.role_id) + ' · ' + doc.department + ' · ' + doc.designation + (emailMove ? ' · login email ' + oldEmail + ' → ' + doc.email : ''));
      d.remove(); flash(esc(doc.name) + (isNew ? ' added.' : ' saved.')); VIEWS.users.render();
    } catch (e) { btn.disabled = false; $('#usMsg', d).textContent = e.message; }
  });
}
/* Users › a person's work: Task Setup activities, FMS flow steps and recurring checklist tasks named on them.
   A Super Admin can give any one of them to someone else (Change). */
function usWorkList(u) {
  const dn = norm(u.doer || ''); const out = []; if (!dn) return out;
  Object.entries(settings().act_doer || {}).forEach(([k, rs]) => (rs || []).forEach((r, i) => { if (norm(r.doer || '') === dn) out.push({ t: 'act', k: k + '|' + i, what: ((typeof paDef === 'function' && paDef(k) && paDef(k).l) || k) + (r.field ? ' · when ' + r.field + ' = ' + r.value : ''), where: 'Task Setup' }); }));
  Store.all('processes').filter(p => p.active !== false).forEach(p => ((p.spec || {}).steps || []).forEach(st => {
    const r = st.doer || {}; const hit = [r.name, r.default].some(n => n && norm(n) === dn) || (r.rules || []).some(x => norm(x.name || '') === dn);
    if (hit) out.push({ t: 'step', k: p.id + '|' + st.id, what: st.name, where: 'Flow: ' + (p.name || p.code || '') });
  }));
  Store.all('checklist').filter(t => t.active !== false && (t.type || 'Checklist') !== 'Delegation' && !t.src && norm(t.doer || '') === dn).forEach(t => out.push({ t: 'cl', k: t.id, what: t.title || '', where: 'Checklist · ' + (t.frequency || t.freq || '') }));
  return out;
}
function usWorkHtml(u) {
  const L = usWorkList(u); const sa = isSuperAdmin();
  const open = (typeof allTasks === 'function' ? allTasks() : []).filter(t => !t.done && norm(t.doer || '') === norm(u.doer || '')).length;
  return '<div style="margin-top:12px"><b>Work assigned to ' + esc(String(u.doer).toUpperCase()) + '</b> <span class="muted small">' + L.length + ' set · ' + open + ' open task(s) now</span>' +
    (L.length ? '<div style="max-height:240px;overflow:auto;margin-top:6px;border:1px solid var(--line,#e5e7eb);border-radius:8px">' +
      L.map(x => '<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid var(--line,#eef0f3)"><div style="flex:1;min-width:0"><div>' + esc(x.what) + '</div><div class="small muted">' + esc(x.where) + '</div></div>' + (sa ? '<button class="btn sm" data-uw="' + x.t + '" data-k="' + esc(x.k) + '">Change</button>' : '') + '</div>').join('') + '</div>'
      : '<div class="small muted" style="margin-top:4px">No Task Setup activity, flow step or checklist task is set on this person.</div>') + '</div>';
}
function usWorkChange(u, t, k, dlg) {
  if (!isSuperAdmin()) return flash('Only a Super Admin can give work to someone else.', 'err');
  const x = usWorkList(u).find(y => y.t === t && y.k === k); if (!x) return;
  const doers = Array.from(new Set(Store.all('users').filter(v => v.active !== false && v.doer && v.id !== u.id).map(v => String(v.doer).toUpperCase()))).sort();
  formDialog('Give to someone else · ' + x.what, [{ k: 'w', l: 'Work', type: 'static', value: x.what + ' (' + x.where + ')' }, { k: 'to', l: 'New doer', type: 'select', options: [''].concat(doers), value: '', req: true }], 'Change', v => {
    if (!v.to) return 'Pick the new doer.';
    const from = String(u.doer).toUpperCase(), dn = norm(from);
    if (t === 'act') { const [ak, i] = k.split('|'); const st = settings(); st.act_doer = Object.assign({}, st.act_doer || {}); const rs = (st.act_doer[ak] || []).slice(); if (!rs[+i]) return 'Not found — reopen the user.'; rs[+i] = Object.assign({}, rs[+i], { doer: v.to }); st.act_doer[ak] = rs; Store.setSettings(st); }
    else if (t === 'step') { const [pid, sid] = k.split('|'); const p = Store.get('processes', pid); const stp = p && ((p.spec || {}).steps || []).find(z => z.id === sid); if (!stp) return 'Not found — reopen the user.';
      const r = stp.doer || (stp.doer = {}); if (r.name && norm(r.name) === dn) r.name = v.to; if (r.default && norm(r.default) === dn) r.default = v.to; (r.rules || []).forEach(z => { if (norm(z.name || '') === dn) z.name = v.to; }); Store.put('processes', p); }
    else if (t === 'cl') { const c = Store.get('checklist', k); if (!c) return 'Not found — reopen the user.'; c.doer = v.to; Store.put('checklist', c); }
    audit('users.work_move', x.what, x.where + ' · ' + from + ' → ' + v.to);
    if (typeof AT_CACHE !== 'undefined') AT_CACHE.t = 0;
    flash(esc(x.what) + ' now goes to ' + esc(v.to) + '.'); const w = $('#usWork', dlg); if (w) w.innerHTML = usWorkHtml(u);
  });
}
// where a user is still named as a doer: a flow step, Doer Setup or an open task — these must move to someone else first
function usRefs(u) {
  const dn = norm(u.doer || ''); if (!dn) return [];
  const out = [];
  Store.all('processes').filter(p => p.active !== false).forEach(p => ((p.spec || {}).steps || []).forEach(st => {
    const r = st.doer || {}; const names = [r.name, r.default].concat((r.rules || []).map(x => x.name)).filter(Boolean);
    if (names.some(n => norm(n) === dn)) out.push('Flow "' + (p.name || p.code) + '" · step ' + st.name);
  }));
  Object.entries(settings().act_doer || {}).forEach(([k, rs]) => (rs || []).forEach(r => { if (norm(r.doer || '') === dn) out.push('Doer Setup · ' + ((typeof paDef === 'function' && paDef(k) && paDef(k).l) || k)); }));
  const open = (typeof allTasks === 'function' ? allTasks(true) : []).filter(t => !t.done && norm(t.doer || '') === dn);
  if (open.length) out.push(open.length + ' open task(s)');
  return out;
}
function usDelete(u, dlg) {
  if (!isSuperAdmin()) { flash('Only a Super Admin can delete a user.', 'err'); return; }
  if (ME && u.id === ME.id) return;
  const refs = usRefs(u);
  if (refs.length) { $('#usMsg', dlg).textContent = 'Give these to someone else first: ' + refs.slice(0, 6).join('; ') + (refs.length > 6 ? ' … (+' + (refs.length - 6) + ')' : '') + '.'; return; }
  formDialog('Delete ' + u.name, [{ k: 'what', l: 'User', type: 'static', value: u.name + ' · ' + (u.email || 'no login') + ' · ' + (u.department || '') }, { k: 'why', l: 'Reason', type: 'textarea', req: true }], 'Delete user', async v => {
    try {
      if (CLOUD && u.email) await usCloud({ action: 'delete', email: norm(u.email) });
      Store.del('users', u.id);
      audit('users.delete', u.email || u.name, u.name + ' · ' + (u.department || '') + ' · ' + (u.designation || '') + ' · ' + v.why);
      dlg.remove(); flash(esc(u.name) + ' deleted — the login is removed; past records keep the name.'); VIEWS.users.render();
    } catch (e) { flash(esc(e.message), 'err'); }
  }, true);
}
ACTIONS['us-new'] = () => { if (requirePerm('users', 'edit')) usDialog(null); };
ACTIONS['us-edit'] = el => { const u = Store.get('users', el.dataset.id); if (u && usCanTouch(u) && requirePerm('users', 'edit')) usDialog(u); };

/* ---------- access by department / designation ---------- */
const AC_UI = { tab: 'role', role: 'admin', dept: '', desig: '', user: '', open: '' };
const AC_L = { none: 'No access', view: 'View', edit: 'Edit' };
// where a tab stores its settings inside settings.access
function acStore(acc, T) {
  if (T.tab === 'role') return T.role === 'admin' ? (acc.admin = acc.admin || {}) : (acc.role_user = acc.role_user || {});
  if (T.tab === 'dept') return (acc.dept = acc.dept || {})[T.dept] = acc.dept[T.dept] || {};
  if (T.tab === 'desig') { const k = T.dept + '|' + T.desig; return (acc.desig = acc.desig || {})[k] = acc.desig[k] || {}; }
  return (acc.user = acc.user || {})[T.user] = acc.user[T.user] || {};
}
// a module-wide value (old style) is spread to its screens before one screen changes, so "Auto" can work per screen
function acSpread(tgt, mod) { if (!tgt[mod]) return; if (tgt[mod] === 'none') { delete tgt[mod]; return; } navScreens().filter(x => x.mod === mod).forEach(x => { if (!tgt['s:' + x.v]) tgt['s:' + x.v] = tgt[mod]; }); delete tgt[mod]; }
function acPeople(T) {
  return Store.all('users').filter(u => { if (u.active === false) return false; const r = Store.get('roles', u.role_id) || {};
    if (T.tab === 'role') return T.role === 'super' ? !!r.system : T.role === 'admin' ? !r.system && !!r.admin : !r.system && !r.admin;
    if (T.tab === 'person') return u.id === T.user;
    if (r.system || r.admin) return false;
    return u.department === T.dept && (T.tab !== 'desig' || u.designation === T.desig); });
}
VIEWS.roles = {
  mod: 'roles', render() {
    const edit = can('roles', 'edit'); const a = accessOf(); const T = AC_UI;
    const depts = deptList(); if (!T.dept || !depts.includes(T.dept)) T.dept = depts[0] || '';
    const desigs = desigList(T.dept); if (T.tab === 'desig' && !desigs.includes(T.desig)) T.desig = desigs[0] || '';
    const users = Store.all('users').filter(u => u.active !== false).sort((x, y) => x.name.localeCompare(y.name)); if (!users.some(u => u.id === T.user)) T.user = (users[0] || {}).id || '';
    const U = Store.get('users', T.user);
    const scr = navScreens();
    const groups = NAV.filter(g => g.items || g.v).map(g => ({ name: g.menu || g.l, items: (g.items || [g]).map(i => scr.find(x => x.v === i.v)).filter((x, k, arr) => x && arr.indexOf(x) === k) })).filter(g => g.items.length);
    groups.push({ name: 'Other screens', items: scr.filter(x => x.menu === 'Other screens') });   // opened from links / tiles, not from the menu
    groups.push({ name: 'Approvals', items: scr.filter(x => x.menu === 'Approvals') });   // rights without a screen: Edit = may approve
    // Manage Users and Change History are Super Admin only (the server checks it too): shown, but not settable
    const saOnly = x => x.mod === 'users' || !!(navItem(x.v) || {}).sa;
    const dm = (a.dept || {})[T.dept] || {}, gm = (a.desig || {})[T.dept + '|' + T.desig] || {}, ad = a.admin || {}, ru = a.role_user || {}, pu = (a.user || {})[T.user] || {};
    const mv = (o, x) => o['s:' + x.v] || (!(navItem(x.v) || {}).grant && o[x.mod] && o[x.mod] !== 'none' ? o[x.mod] : '');   // a grant-only screen needs itself given
    const deptEff = x => mv(dm, x) || ru['s:' + x.v] || 'none';
    const isSuper = T.tab === 'role' && T.role === 'super' || (T.tab === 'person' && U && (Store.get('roles', U.role_id) || {}).system);
    // own value ('' = Auto) and what Auto gives, for this tab
    const own = x => T.tab === 'role' ? (T.role === 'admin' ? ad['s:' + x.v] || ad[x.mod] || '' : ru['s:' + x.v] || '')
      : T.tab === 'dept' ? mv(dm, x) : T.tab === 'desig' ? mv(gm, x) : pu['s:' + x.v] || '';
    const auto = x => { if (T.tab === 'role') return T.role === 'admin' ? { lv: 'edit', src: 'default' } : { lv: 'none', src: 'default' };
      if (T.tab === 'dept') return { lv: ru['s:' + x.v] || 'none', src: 'Role · User' };
      if (T.tab === 'desig') return { lv: deptEff(x), src: 'Department' };
      return U ? accessFor(U, x.v, x.mod, true) : { lv: 'none', src: '' }; };
    const eff = x => isSuper ? 'edit' : saOnly(x) ? 'none' : own(x) || auto(x).lv;
    const lock = !edit || isSuper;
    const sel = (key, cur, au) => '<select class="ac-' + (cur || (au ? au.lv : '')) + '" data-k="' + esc(key) + '"' + (lock ? ' disabled' : '') + '>' +
      (au ? '<option value=""' + (cur ? '' : ' selected') + '>Auto · ' + AC_L[au.lv] + (au.src && au.src !== 'default' ? ' (' + au.src + ')' : '') + '</option>' : '<option value="">Set all…</option><option value="auto">Auto</option>') +
      Object.entries(AC_L).map(([v, l]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
    // tabs + who
    let h = '<div class="toolbar">' + seg('acTab', [{ v: 'role', l: 'Role' }, { v: 'dept', l: 'Department' }, { v: 'desig', l: 'Designation' }, { v: 'person', l: 'Person' }], T.tab);
    if (T.tab === 'role') h += '<select id="acRole">' + [['admin', 'Admin'], ['user', 'User'], ['super', 'Super Admin']].map(([v, l]) => '<option value="' + v + '"' + (v === T.role ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
    if (T.tab === 'dept' || T.tab === 'desig') h += '<select id="acDept">' + depts.map(x => '<option' + (x === T.dept ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>';
    if (T.tab === 'desig') h += '<select id="acDesig">' + (desigs.length ? desigs.map(x => '<option' + (x === T.desig ? ' selected' : '') + '>' + esc(x) + '</option>').join('') : '<option value="">—</option>') + '</select>';
    if (T.tab === 'person') h += '<select id="acUser">' + users.map(u => '<option value="' + esc(u.id) + '"' + (u.id === T.user ? ' selected' : '') + '>' + esc(u.name) + (u.department ? ' · ' + esc(u.department) : '') + '</option>').join('') + '</select>';
    h += '<span class="grow"></span>' + (lock ? '' : '<button class="btn sm" data-act="ac-clear">Clear all</button>') + '</div>';
    const ppl = acPeople(T);
    h += '<div class="ac-ppl">' + (ppl.length ? ppl.map(u => '<span class="chip">' + esc(u.name) + '</span>').join(' ') : '<span class="small muted">No users</span>') + '</div>';
    h += '<div class="tbl-wrap"><table class="nopage nofilter ac-t"><tr><th>Menu / Screen</th><th class="c">Access</th>' + (T.tab === 'person' ? '<th class="c">Final</th>' : '') + '</tr>' + groups.map(g => {
      const open = T.open === g.name; const c = { none: 0, view: 0, edit: 0 }; g.items.forEach(x => c[eff(x)]++);
      const chips = ['edit', 'view', 'none'].filter(k => c[k]).map(k => '<span class="ac-chip ac-' + k + '">' + AC_L[k] + ' ' + c[k] + '</span>').join(' ');
      let r = '<tr class="ac-m"><td class="click" data-act="ac-open" data-g="' + esc(g.name) + '"><span class="ac-car">' + (open ? '▾' : '▸') + '</span><b>' + esc(g.name) + '</b> <span class="muted small">' + g.items.length + '</span></td><td class="c">' + (open && !lock ? sel('g:' + g.name, '', null) : chips) + '</td>' + (T.tab === 'person' ? '<td class="c">' + chips + '</td>' : '') + '</tr>';
      if (open) r += g.items.map(x => { const f = U && T.tab === 'person' ? accessFor(U, x.v, x.mod) : null;
        if (saOnly(x)) return '<tr class="ac-s"><td>' + esc(x.l) + '</td><td class="c"><span class="ac-chip ac-' + (isSuper ? 'edit">Edit' : 'none">Super Admin only') + '</span></td>' + (T.tab === 'person' ? '<td class="c"><span class="ac-chip ac-' + (isSuper ? 'edit">Edit' : 'none">No access') + '</span></td>' : '') + '</tr>';
        return '<tr class="ac-s"><td>' + esc(x.l) + '</td><td class="c">' + (isSuper ? '<span class="ac-chip ac-edit">Edit</span>' : sel(x.v, own(x), auto(x))) + '</td>' +
          (f ? '<td class="c"><span class="ac-chip ac-' + f.lv + '">' + AC_L[f.lv] + '</span> <span class="small muted">' + esc(f.src) + '</span></td>' : '') + '</tr>'; }).join('');
      return r;
    }).join('') + '</table></div>';
    const m = setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'acTab') { T.tab = e.detail; VIEWS.roles.render(); } });
    const bind = (id, k) => { const el = $('#' + id); if (el) el.addEventListener('change', e => { T[k] = e.target.value; if (k === 'dept') T.desig = ''; VIEWS.roles.render(); }); };
    bind('acRole', 'role'); bind('acDept', 'dept'); bind('acDesig', 'desig'); bind('acUser', 'user');
    if (lock) return;
    m.addEventListener('change', e => {
      const t = e.target; const k = t.dataset.k; if (!k || !requirePerm('roles', 'edit')) return;
      if (k.startsWith('g:') && !t.value) return;
      const val = t.value === 'auto' ? '' : t.value;
      const acc = clone(accessOf()); const tgt = acStore(acc, T);
      const list = k.startsWith('g:') ? groups.find(g => g.name === k.slice(2)).items.filter(x => !saOnly(x)) : [scr.find(x => x.v === k)];
      list.forEach(x => { acSpread(tgt, x.mod); if (val) tgt['s:' + x.v] = val; else delete tgt['s:' + x.v]; });
      const st = settings(); st.access = acc; Store.setSettings(st);
      audit('access.edit', acTitle(), (k.startsWith('g:') ? 'All ' + k.slice(2) : list[0].l) + ' → ' + (val ? AC_L[val] : 'Auto'));
      flash('Saved.'); renderNav(); VIEWS.roles.render();
    });
  }
};
function acTitle() { const T = AC_UI; return T.tab === 'role' ? 'Role · ' + T.role : T.tab === 'dept' ? 'Department · ' + T.dept : T.tab === 'desig' ? 'Designation · ' + T.dept + ' › ' + T.desig : 'Person · ' + ((Store.get('users', T.user) || {}).name || ''); }
ACTIONS['ac-open'] = el => { AC_UI.open = AC_UI.open === el.dataset.g ? '' : el.dataset.g; VIEWS.roles.render(); };
ACTIONS['ac-clear'] = () => {
  if (!requirePerm('roles', 'edit')) return;
  if (!confirm('Clear every setting of ' + acTitle() + ' (all screens go to Auto)?')) return;
  const acc = clone(accessOf()); const tgt = acStore(acc, AC_UI); Object.keys(tgt).forEach(k => delete tgt[k]);
  const st = settings(); st.access = acc; Store.setSettings(st); audit('access.edit', acTitle(), 'cleared — all Auto'); flash('Saved.'); renderNav(); VIEWS.roles.render();
};

/* ---------- settings ---------- */
VIEWS.settings = {
  mod: 'settings', render() {
    const s = settings(); const c = s.calendar; const edit = can('settings', 'edit'); const dis = edit ? '' : ' disabled';
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let h = '<div class="grid2"><div>';
    h += '<div class="panel"><h2 style="margin-top:0">Company</h2><div class="row"><label style="flex:1">Company name<input data-s="company" value="' + esc(s.company) + '"' + dis + '></label><label>GSTIN<input data-s="gstin" value="' + esc(s.gstin) + '"' + dis + '></label></div><label style="margin-top:8px">Address<input data-s="address" value="' + esc(s.address) + '"' + dis + '></label><label style="margin-top:8px">Email<input data-s="email" value="' + esc(s.email || '') + '"' + dis + '></label></div>' +
      '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">Alert emails</h2><label>MOQ over-order alert \u2014 concerned person email(s), comma separated<input data-s="alert_moq_email" value="' + esc(s.alert_moq_email || '') + '"' + dis + ' placeholder="purchase.head@company.com"></label><label style="margin-top:8px">Excess material approval \u2014 CEO email<input data-s="alert_excess_email" value="' + esc(s.alert_excess_email || '') + '"' + dis + '></label><label style="margin-top:8px">No-reply email<input data-s="noreply_email" value="' + esc(s.noreply_email || '') + '"' + dis + '></label></div>' +
      '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">Material timing and borrow</h2><label>Material must be in the store this many days before its process runs<input data-s="material_lead_days" type="number" min="0" max="60" step="1" value="' + esc(s.material_lead_days || (typeof MT_LEAD_DAYS === 'number' ? MT_LEAD_DAYS : 7)) + '"' + dis + ' style="width:120px"></label>' +
      '<label style="margin-top:8px">A job card may lend material only while that process\'s kit is below this percentage<input data-s="borrow_kit_pct" type="number" min="0" max="100" step="1" value="' + esc(s.borrow_kit_pct || (typeof BRW_PCT === 'number' ? BRW_PCT : 40)) + '"' + dis + ' style="width:120px"></label></div>' +
      '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">PO Terms and Conditions</h2><textarea data-s="po_terms" rows="4" style="width:100%"' + dis + '>' + esc(s.po_terms || PO_TERMS_DEFAULT) + '</textarea></div>' +
      '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">QC categories</h2><div class="row">' + itemCats().map(c => '<label style="flex-direction:row;align-items:center;gap:4px;min-width:0"><input type="checkbox" data-qccat="' + esc(c) + '"' + (qcCats().some(x => norm(x) === norm(c)) ? ' checked' : '') + dis + '>' + esc(c) + '</label>').join('') + '</div></div>';
    h += '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">Working calendar (used for every TAT &amp; delay)</h2><div class="row">' +
      [['open', 'Office opens'], ['close', 'Office closes'], ['lunchStart', 'Lunch from'], ['lunchEnd', 'Lunch to']].map(([k, l]) => '<label>' + l + '<input type="time" data-cal="' + k + '" value="' + esc(c[k]) + '"' + dis + '></label>').join('') + '</div>' +
      '<div style="margin-top:10px"><span class="muted small">Weekly off</span><div class="row" style="margin-top:4px">' + days.map((d, i) => '<label style="flex-direction:row;align-items:center;gap:4px;min-width:0"><input type="checkbox" data-off="' + i + '"' + ((c.weeklyOff || []).includes(i) ? ' checked' : '') + dis + '>' + d + '</label>').join('') + '</div></div>' +
      '<div style="margin-top:10px"><span class="muted small">Half-day TAT (1.5 days)</span><div style="margin-top:4px">' + seg('halfDays', [{ v: 'exact', l: 'Exact — 1.5 days = 1.5 × office hours' }, { v: 'truncate', l: 'Sheet style — 1.5 → 1 day' }], c.halfDays, edit ? '' : 'data-locked') + '</div></div></div>';
    // Score breakdown: Super Admin switches parts on/off, sets their weight, and can leave task types out of the score
    { const sa = edit && isSuperAdmin(); const sd = sa ? '' : ' disabled'; const W0 = Object.assign({}, SCORE_W, s.score_w || {}); const off = s.score_off || [];
      const tw = SCORE_PARTS.filter(([k]) => !off.includes(k)).reduce((a, [k]) => a + num(W0[k]), 0) || 1;
      const srcs = Array.from(new Set(allTasks().map(t => t.src0 || t.src).filter(x => x && x !== 'Ticket'))).sort(); const skip = (s.score_skip_src || []).map(norm);
      h += '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">Score breakdown</h2><div class="muted small" style="margin-bottom:6px">Untick a part to leave it out of everyone\'s score for now; the other parts share its weight. ' + (sa ? '' : 'Only a Super Admin can change this.') + '</div>' +
        '<div class="tbl-wrap"><table class="nopage nofilter"><tr><th>Use</th><th>Part</th><th>What it measures</th><th class="num">Weight</th><th class="num">Share now</th></tr>' +
        SCORE_PARTS.map(([k, l, d]) => { const on = !off.includes(k); return '<tr' + (on ? '' : ' class="muted"') + '><td><input type="checkbox" data-scon="' + k + '"' + (on ? ' checked' : '') + sd + '></td><td><b>' + l + '</b></td><td class="small">' + d + '</td><td class="num"><input type="number" min="0" max="100" step="1" style="width:70px" data-scw="' + k + '" value="' + Math.round(num(W0[k]) * 100) + '"' + sd + '></td><td class="num">' + (on ? Math.round(num(W0[k]) * 100 / tw) + '%' : '—') + '</td></tr>'; }).join('') + '</table></div>' +
        '<div style="margin-top:10px"><span class="muted small">Task types counted in the score (untick to leave a type out)</span><div class="row" style="margin-top:4px">' +
        srcs.map(x => '<label style="flex-direction:row;align-items:center;gap:4px;min-width:0"><input type="checkbox" data-scsrc="' + esc(x) + '"' + (skip.includes(norm(x)) ? '' : ' checked') + sd + '> ' + esc(x) + '</label>').join('') + '</div></div></div>'; }
    const OPT_KEYS = [['category', 'Category'], ['style', 'Style'], ['channel', 'Channel'], ['gender', 'Gender'], ['packing', 'Packing'], ['prod_line', 'Production Line'], ['picker', 'Picker Name'], ['process', 'Process'], ['prod_stage', 'Production Stage']];
    h += '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">Dropdown Options</h2>' +
      OPT_KEYS.map(([k, l]) => '<label style="margin-bottom:8px">' + l + '<input data-opt="' + k + '" value="' + esc(optList(k).join(', ')) + '"' + (edit ? '' : ' disabled') + '></label>').join('') + '</div>';
    h += '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">Data</h2><div class="toolbar"><button class="btn" data-act="backup">Download full backup (JSON)</button>' +
      (edit ? '<label class="btn" style="flex-direction:row;color:var(--text)">Restore backup<input type="file" id="restoreFile" accept=".json,application/json" class="hidden"></label>' : '') +
      (edit && (!CLOUD || DEMO) ? '<button class="btn danger" data-act="reset-demo" data-confirm="Erase all & reload demo?">Reset to demo data</button>' : '') + '</div>' +
      '<div class="muted small">Mode: <b>' + (CLOUD ? 'Cloud (Supabase) — data shared by all users' : 'Local — data is saved in this browser only. Fill config.js to go multi-user.') + '</b> · Build ' + NEXUS_BUILD + '</div></div>';
    // rows per page for every table
    const pgs = s.page_size || {}; const PG_OPTS = [['', 'Default'], ['10', '10'], ['15', '15'], ['20', '20'], ['25', '25'], ['50', '50'], ['100', '100'], ['0', 'All']];
    const pgSel = k => '<select data-pgs="' + esc(k) + '"' + dis + '>' + PG_OPTS.filter(o => k !== '_default' || o[0]).map(([v, l]) => '<option value="' + v + '"' + (String(pgs[k] == null ? (k === '_default' ? '20' : '') : pgs[k]) === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
    const screens = []; NAV.forEach(g => (g.items || [g]).forEach(i => { if (i.v && !screens.some(x => x[0] === i.v)) screens.push([i.v, (g.menu ? g.menu + ' · ' : '') + (i.tl || i.l)]); }));
    h += '<div class="panel" style="margin-top:12px"><h2 style="margin-top:0">Rows per page</h2><div class="tbl-wrap"><table class="nopage"><tr><th>Table</th><th>Rows</th></tr>' +
      '<tr><td><b>All tables (default)</b></td><td>' + pgSel('_default') + '</td></tr>' +
      Object.entries(PG_NAMED).map(([k, l]) => '<tr><td>' + esc(l) + '</td><td>' + pgSel(k) + '</td></tr>').join('') +
      screens.map(([k, l]) => '<tr><td>' + esc(l) + '</td><td>' + pgSel(k) + '</td></tr>').join('') + '</table></div></div>';
    h += '</div><div><div class="panel"><h2 style="margin-top:0">Holidays</h2><div class="tbl-wrap"><table><tr><th>Date</th><th>Name</th><th></th></tr>' +
      (s.holidays || []).slice().sort((a, b) => a.date < b.date ? -1 : 1).map(x => '<tr><td>' + esc(fmtD(x.date)) + ' <span class="muted small">' + esc(days[new Date(x.date + 'T00:00').getDay()]) + '</span></td><td>' + esc(x.name) + '</td><td class="right">' + (edit ? '<button class="btn ghost sm danger" data-act="hol-del" data-d="' + esc(x.date) + '">×</button>' : '') + '</td></tr>').join('') + '</table></div>' +
      (edit ? '<div class="row" style="margin-top:8px"><label>Date<input id="holD" type="date"></label><label style="flex:1">Name<input id="holN" placeholder="Diwali"></label><button class="btn" data-act="hol-add">Add</button></div>' : '') + '</div></div></div>';
    const m = setMain(h);
    if (!edit) return;
    m.addEventListener('change', e => {
      const t = e.target; const st = settings();
      if (t.dataset.pgs) { st.page_size = Object.assign({}, st.page_size || {}); if (t.value === '') delete st.page_size[t.dataset.pgs]; else st.page_size[t.dataset.pgs] = t.value; Store.setSettings(st); audit('settings.page_size', t.dataset.pgs, t.value || 'default'); flash('Saved.'); return; }
      if (t.dataset.scon || t.dataset.scw || t.dataset.scsrc != null) {
        if (!isSuperAdmin()) { flash('Only a Super Admin can change the score breakdown.', 'err'); return VIEWS.settings.render(); }
        if (t.dataset.scon) { const off = $$('[data-scon]').filter(x => !x.checked).map(x => x.dataset.scon); if (off.length >= SCORE_PARTS.length) { flash('Keep at least one part in the score.', 'err'); return VIEWS.settings.render(); } st.score_off = off; }
        else if (t.dataset.scw) { const v = Math.max(0, Math.min(100, num(t.value))); st.score_w = Object.assign({}, SCORE_W, st.score_w || {}); st.score_w[t.dataset.scw] = v / 100; }
        else st.score_skip_src = $$('[data-scsrc]').filter(x => !x.checked).map(x => x.dataset.scsrc);
        Store.setSettings(st); audit('settings.score', '', 'off: ' + (st.score_off || []).join(', ') + ' · weights ' + JSON.stringify(st.score_w || {}) + ' · types left out: ' + (st.score_skip_src || []).join(', '));
        flash('Score breakdown saved — every score uses it now.'); return VIEWS.settings.render();
      }
      if (t.dataset.s) { st[t.dataset.s] = t.dataset.s === 'po_terms' ? t.value.split('\n').map(x => x.trim()).filter(Boolean).join('\n') : t.value.trim(); }
      else if (t.dataset.qccat != null) { st.qc_categories = $$('[data-qccat]').filter(x => x.checked).map(x => x.dataset.qccat); }
      else if (t.dataset.cal) { if (!/^\d\d:\d\d$/.test(t.value)) return; st.calendar[t.dataset.cal] = t.value; }
      else if (t.dataset.off != null) { st.calendar.weeklyOff = $$('[data-off]').filter(x => x.checked).map(x => +x.dataset.off); if (st.calendar.weeklyOff.length > 5) { flash('At least 2 working days needed.', 'err'); return VIEWS.settings.render(); } }
      else if (t.dataset.opt) {
        const list = t.value.split(',').map(x => x.trim()).filter(Boolean);
        if (!list.length) { flash('At least one option is required.', 'err'); return VIEWS.settings.render(); }
        st.options = st.options || {}; st.options[t.dataset.opt] = list;
        Store.setSettings(st); audit('settings.options', t.dataset.opt, list.join(', ')); flash('Options saved — all dropdowns updated.'); return;
      }
      else if (t.id === 'restoreFile') return restoreBackup(t.files[0]);
      else return;
      const cc = st.calendar; if (!(cc.open < cc.lunchStart && cc.lunchStart <= cc.lunchEnd && cc.lunchEnd < cc.close)) { flash('Timings must be: open < lunch from ≤ lunch to < close.', 'err'); return; }
      Store.setSettings(st); audit('settings.edit', '', t.dataset.s || t.dataset.cal || (t.dataset.qccat != null ? 'qc categories' : 'weekly off')); flash('Saved. Planned times recalculated.');
    });
    onSeg(e => { if (e.target.dataset.seg === 'halfDays') { const st = settings(); st.calendar.halfDays = e.detail; Store.setSettings(st); audit('settings.edit', '', 'halfDays → ' + e.detail); flash('Saved.'); } });
  }
};
ACTIONS['hol-add'] = () => {
  const d = $('#holD').value, n = $('#holN').value.trim(); if (!d) return flash('Pick a date.', 'err');
  const st = settings(); st.holidays = (st.holidays || []).filter(x => x.date !== d).concat([{ date: d, name: n || 'Holiday' }]);
  Store.setSettings(st); audit('holiday.add', d, n); VIEWS.settings.render();
};
ACTIONS['hol-del'] = el => { const st = settings(); st.holidays = st.holidays.filter(x => x.date !== el.dataset.d); Store.setSettings(st); audit('holiday.delete', el.dataset.d, ''); VIEWS.settings.render(); };
ACTIONS['backup'] = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(DB, null, 1)], { type: 'application/json' })); a.download = 'nexus-backup-' + todayYmd() + '.json'; a.click(); audit('backup', '', 'downloaded'); };
ACTIONS['reset-demo'] = async () => { if (DEMO_SHARED) await SB.from('nx_demo').delete().gte('collection', ''); localStorage.removeItem(DB_KEY); localStorage.removeItem(ME_KEY); location.reload(); };
function restoreBackup(file) {
  if (!file) return; const rd = new FileReader();
  rd.onload = () => {
    let data; try { data = JSON.parse(rd.result); } catch (e) { return flash('Not a valid backup file.', 'err'); }
    if (!data.settings || !Array.isArray(data.users) || !Array.isArray(data.orders)) return flash('Not a Nexus backup.', 'err');
    if (!data.users.some(u => norm(u.email) === norm(ME.email))) return flash('Your email is not in this backup — restore refused so you do not lock yourself out.', 'err');
    COLS.forEach(c => { (data[c] || []).forEach(d => Store.put(c, d)); (DB[c] || []).filter(d => !(data[c] || []).some(x => x.id === d.id)).forEach(d => Store.del(c, d.id)); });
    Store.setSettings(data.settings); audit('restore', '', file.name); flash('Backup restored.'); route();
  };
  rd.readAsText(file);
}

/* ---------- audit ---------- */
const AUD_UI = { q: '' };
VIEWS.audit = {
  mod: 'audit', render() {
    const q = norm(AUD_UI.q);
    const list = Store.all('audit').filter(a => !q || norm(a.user + ' ' + a.action + ' ' + a.ref + ' ' + a.detail).includes(q)).sort((a, b) => a.at < b.at ? 1 : -1);
    setMain('<div class="toolbar"><input id="audQ" placeholder="Search user / action / order…" value="' + esc(AUD_UI.q) + '"><span class="muted small">' + list.length + ' event(s)' + (list.length > 500 ? ', showing latest 500' : '') + '</span></div>' +
      '<div class="tbl-wrap"><table><tr><th>Date &amp; Time</th><th>User</th><th>Action</th><th>Ref</th><th>What changed</th></tr>' + list.slice(0, 500).map(a => '<tr><td class="nowrap">' + fmtD(a.at) + ' ' + new Date(a.at).toLocaleTimeString('en-IN', { hour12: false }) + '</td><td>' + esc(a.user) + (a.on ? '<div class="small muted">on ' + esc(a.on) + '\'s computer</div>' : '') + '</td><td class="mono">' + esc(a.action) + '</td><td>' + esc(a.ref) + '</td><td class="aud-d">' + esc(a.detail) + '</td></tr>').join('') + '</table></div>');
    $('#audQ').addEventListener('input', e => { AUD_UI.q = e.target.value; clearTimeout(AUD_UI.t); AUD_UI.t = setTimeout(() => { VIEWS.audit.render(); const i = $('#audQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
  }
};

boot();

/* Doer name: the key every task, FMS step, checklist and escalation is assigned by.
   First name when free; when another user already has it (two PRIYANKAs), first + last name, then a number. */
function uniqueDoer(name, selfId, current) {
  const taken = d => Store.all('users').some(x => x.id !== selfId && x.doer && norm(x.doer) === norm(d));
  const w = String(name || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (current && !taken(current)) return String(current).toUpperCase();   // keep an existing doer name that is still unique
  const opts = [w[0], w.length > 1 ? w[0] + ' ' + w[w.length - 1] : '', w.join(' ')].filter(Boolean);
  for (const d of opts) if (!taken(d)) return d;
  let i = 2; while (taken(w.join(' ') + ' ' + i)) i++; return w.join(' ') + ' ' + i;
}
/* rename a doer everywhere it is used as the key: FMS steps (every version), Task Setup, escalation setup, brands (CDB),
   checklist / delegated tasks (open and done, so the score stays with the person), tickets, holds, MOM points, decisions */
function doerRenamePlan(from, to) {
  const eq = x => x != null && norm(x) === norm(from); const lines = []; const jobs = [];
  let nSteps = 0; const procs = [];
  Store.all('processes').forEach(p => { const spec = clone(p.spec || {}); let n = 0;
    (spec.steps || []).forEach(st => { const r = st.doer;
      if (typeof r === 'string') { if (eq(r)) { st.doer = to; n++; } return; } if (!r) return;
      if (eq(r.name)) { r.name = to; n++; } if (eq(r.default)) { r.default = to; n++; }
      (r.rules || []).forEach(x => { if (eq(x.name)) { x.name = to; n++; } });
      if (r.was && eq(r.was.default)) { r.was.default = to; n++; } });
    Object.values(spec.doerTables || {}).forEach(tb => Object.keys(tb).forEach(k => { if (eq(tb[k])) { tb[k] = to; n++; } }));
    if (n) { nSteps += n; procs.push(p.name || p.code); jobs.push(() => { p.spec = spec; p.updated_at = nowIso(); p.updated_by = ME.name; Store.put('processes', p); }); } });
  if (nSteps) lines.push('FMS: ' + nSteps + ' step doer(s) in ' + Array.from(new Set(procs)).join(', '));
  const st = clone(settings()); let nSet = 0;
  Object.values(st.act_doer || {}).forEach(rs => (rs || []).forEach(r => { if (eq(r.doer)) { r.doer = to; nSet++; } }));
  if (st.esc && st.esc.l1) Object.keys(st.esc.l1).forEach(k => { if (eq(st.esc.l1[k])) { st.esc.l1[k] = to; nSet++; } });
  if (nSet) { lines.push('Task Setup: ' + nSet); jobs.push(() => Store.setSettings(st)); }
  const cs = Store.all('customers').filter(c => eq(c.merchandiser) || eq(c.junior_merchandiser));
  if (cs.length) { lines.push('Brands (CDB): ' + cs.map(c => c.name).join(', ')); jobs.push(() => cs.forEach(c => { if (eq(c.merchandiser)) c.merchandiser = to; if (eq(c.junior_merchandiser)) c.junior_merchandiser = to; Store.put('customers', c); })); }
  const cl = Store.all('checklist').filter(t => eq(t.doer));
  if (cl.length) { lines.push('Checklist / delegated tasks: ' + cl.length); jobs.push(() => cl.forEach(t => { t.doer = to; if (!t.start && !t.created_at) t.start = '2000-01-01'; Store.put('checklist', t); })); }
  const es = Store.all('escalations').filter(e => eq(e.doer) || eq(e.l1));
  if (es.length) { lines.push('Tickets: ' + es.length); jobs.push(() => es.forEach(e => { if (eq(e.doer)) e.doer = to; if (eq(e.l1)) e.l1 = to; Store.put('escalations', e); })); }
  const hs = Store.all('task_holds').filter(h => eq(h.doer));
  if (hs.length) { lines.push('Holds: ' + hs.length); jobs.push(() => hs.forEach(h => { h.doer = to; Store.put('task_holds', h); })); }
  const ms = Store.all('moms').filter(m => (m.points || []).some(x => eq(x.doer)));
  if (ms.length) { lines.push('MOM points: ' + ms.length + ' MOM(s)'); jobs.push(() => ms.forEach(m => { m.points.forEach(x => { if (eq(x.doer)) x.doer = to; }); Store.put('moms', m); })); }
  const rt = Store.all('users').filter(x => eq(x.reports_to));
  if (rt.length) { lines.push('Reports to (hierarchy): ' + rt.length + ' user(s)'); jobs.push(() => rt.forEach(x => { x.reports_to = to; Store.put('users', x); })); }
  const ds = Store.all('decisions').filter(x => eq(x.owner));
  if (ds.length) { lines.push('Decisions: ' + ds.length); jobs.push(() => ds.forEach(x => { x.owner = to; Store.put('decisions', x); })); }
  return { lines, apply: () => { jobs.forEach(f => f()); if (typeof RES_CACHE !== 'undefined') RES_CACHE.clear(); if (typeof AT_CACHE !== 'undefined') AT_CACHE.t = 0; } };
}
const doerDupOf = u => u.doer ? Store.all('users').filter(x => x.id !== u.id && x.doer && norm(x.doer) === norm(u.doer)) : [];

/* ---- Team Hierarchy: who reports to whom among the STAFF, pulled from Nexus_Payroll (codes and names
   only) and kept in org_chart. Shown as teams: a manager, then the people under them, nested. Nothing is
   saved until the admin has seen the list and pressed Save. ---- */
const OH_UI = { list: null, msg: '', at: 0, q: '', view: 'list', zoom: null };
function ohNexusUser(code) { const c = norm(code); return c ? Store.all('users').find(u => norm(u.doer || '') === c || norm(u.emp_code || '') === c) || null : null; }
async function ohPull() {
  OH_UI.msg = 'Reading the hierarchy from Payroll…'; VIEWS.orgchart.render();
  try {
    const { data, error } = await SB.functions.invoke('nx-hr', { body: { action: 'hierarchy' } });
    let msg = data && data.error; if (error) { msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { } }
    if (msg) { OH_UI.msg = msg; OH_UI.list = null; }
    else { OH_UI.list = (data.list || []).filter(x => x.active && x.category === 'STAFF'); OH_UI.at = Date.now(); OH_UI.msg = ''; }
  } catch (e) { OH_UI.msg = e.message; OH_UI.list = null; }
  VIEWS.orgchart.render();
}
// my team = everyone whose manager chain reaches me (staff only)
function ohTeamOf(code, all) { const out = []; const walk = c => (all || Store.all('org_chart')).filter(x => x.mgr_code === c).forEach(x => { if (!out.includes(x.code)) { out.push(x.code); walk(x.code); } }); walk(norm(code).toUpperCase()); return out; }
VIEWS.orgchart = {
  mod: 'settings', render() {
    // the hierarchy is the Nexus 2.0 users themselves: each user's "Reports to" (Users screen) — nobody else
    const admin = isAdminRole();
    const users = Store.all('users').filter(u => u.active !== false && u.doer);
    const all = users.map(u => ({ code: String(u.doer).toUpperCase(), name: u.name || u.doer, dept: u.department || '', desig: u.designation || '', mgr_code: String(u.reports_to || '').toUpperCase(), uid: u.id }));
    const byCode = {}; all.forEach(x => { byCode[x.code] = x; });
    const q = norm(OH_UI.q);
    const noBoss = all.filter(x => !x.mgr_code && !/\bCEO\b|DIRECTOR/i.test(x.desig));
    const kids = c => all.filter(x => x.mgr_code === c).sort((a, b) => a.name.localeCompare(b.name));
    // a root is a person whose manager is not among the staff (the top, or a manager outside the list)
    const roots = all.filter(x => !x.mgr_code || !byCode[x.mgr_code]).sort((a, b) => kids(b.code).length - kids(a.code).length || a.name.localeCompare(b.name));
    const hit = x => !q || norm(x.name + ' ' + x.code + ' ' + (x.dept || '') + ' ' + (x.desig || '')).includes(q);
    const person = (x, depth) => { const team = ohTeamOf(x.code, all).length;
      return '<tr class="' + (depth ? '' : 'bomfirst') + '"><td style="padding-left:' + (10 + depth * 26) + 'px">' + (depth ? '<span class="muted">↳ </span>' : '') + '<b>' + esc(x.name) + '</b>' + (team ? ' <span class="cnt">' + team + '</span>' : '') + '</td><td>' + esc(x.code) + '</td><td>' + esc(x.dept) + '</td><td>' + esc(x.desig) + '</td><td>' + (x.mgr_code ? esc((byCode[x.mgr_code] || {}).name || x.mgr_code) : '<span class="muted">—</span>') + '</td><td>' + (admin ? '<button class="btn sm" data-act="oh-edit" data-id="' + esc(x.uid) + '">Change</button>' : '') + '</td></tr>'; };
    const tree = (x, depth, seen) => { if (seen.has(x.code)) return ''; seen.add(x.code); const sub = kids(x.code); const mine = hit(x) || sub.some(k => hit(k)); return (q && !mine ? '' : person(x, depth)) + sub.map(k => tree(k, depth + 1, seen)).join(''); };
    const seen = new Set(); let body = roots.map(r => tree(r, 0, seen)).join('');
    all.filter(x => !seen.has(x.code)).forEach(x => { body += tree(x, 0, seen); });   // anyone left out by a loop in the data
    let h = '<div class="toolbar">' +
      seg('ohView', [{ v: 'list', l: 'List' }, { v: 'chart', l: 'Chart' }], OH_UI.view) +
      '<input id="ohQ" placeholder="Search name / code / department…" value="' + esc(OH_UI.q) + '" style="width:240px">' +
      '<span class="muted small">' + all.length + ' users · ' + roots.length + ' at the top</span><span class="grow"></span>' +
      (all.length ? '<button class="btn" data-act="oh-csv">Export CSV</button>' : '') + '</div>';
    if (noBoss.length) h += '<div class="panel" style="margin-bottom:10px"><b>' + noBoss.length + ' user(s) have no "Reports to"</b>: ' + noBoss.map(x => esc(x.name)).join(', ') + '</div>';
    if (OH_UI.view === 'chart' && all.length) h += '<div class="oh-chartbar"><button class="btn sm" data-act="oh-zoom" data-z="-">−</button><span id="ohZoom" class="small">100%</span><button class="btn sm" data-act="oh-zoom" data-z="+">+</button><button class="btn sm" data-act="oh-zoom" data-z="fit">Fit</button><span class="small muted">Drag to move · ' + roots.length + ' at the top · ' + all.length + ' users</span></div><div id="ohChart" class="oh-chart">' + ohChartSvg(all, roots, kids, hit, q) + '</div>';
    else h += '<div class="tbl-wrap"><table><tr><th>Team</th><th>Doer name</th><th>Department</th><th>Designation</th><th>Reports to</th><th></th></tr>' +
      (body || '<tr><td colspan="6" class="empty">No users</td></tr>') + '</table></div>';
    const m = setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'ohView') { OH_UI.view = e.detail; VIEWS.orgchart.render(); } });
    if (OH_UI.view === 'chart') ohChartWire();
    $('#ohQ', m).addEventListener('input', e => { OH_UI.q = e.target.value; VIEWS.orgchart.render(); const i = $('#ohQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
  }
};
/* ---- Team Hierarchy as a chart: top-down tree of cards. A manager whose people have nobody under them gets them
   in a neat column (two columns for a big team) instead of one very wide row. Zoom, Fit and drag to move. ---- */
const OH_COLORS = ['#1a56c8', '#13795b', '#b26a00', '#6d4dc4', '#c0392b', '#0f7b8a', '#8a4b0f', '#2d6a4f', '#5b3fa3', '#a1356c'];
let OH_DEPTS = [];   // each department its own colour, in alphabetical order
function ohDeptColor(d) { const k = norm(d || ''); if (!k) return '#8a96ad'; const i = OH_DEPTS.indexOf(k); return OH_COLORS[(i < 0 ? 0 : i) % OH_COLORS.length]; }
function ohChartSvg(all, roots, kids, hit, q) {
  const W = 196, H = 66, GX = 22, GY = 56, CG = 10, PAD = 24;
  OH_DEPTS = Array.from(new Set(all.map(x => norm(x.dept || '')).filter(Boolean))).sort();
  const cut = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const seen = new Set();
  // size of each subtree: { w, h, stack (column layout), cols }
  const size = x => {
    if (seen.has(x.code)) return { w: 0, h: 0, skip: true }; seen.add(x.code);
    const ch = kids(x.code).filter(k => !seen.has(k.code));
    x._ch = ch;
    if (!ch.length) return (x._s = { w: W, h: H });
    const leaves = ch.every(k => !kids(k.code).length);
    if (leaves && ch.length >= 4) { ch.forEach(k => seen.add(k.code)); const cols = ch.length > 8 ? 2 : 1; const rows = Math.ceil(ch.length / cols);
      return (x._s = { w: Math.max(W, cols * W + (cols - 1) * GX), h: H + GY + rows * H + (rows - 1) * CG, stack: true, cols }); }
    const ss = ch.map(size).filter(z => !z.skip); x._ch = ch.filter(k => k._s);
    const w = Math.max(W, ss.reduce((a, z) => a + z.w, 0) + GX * (ss.length - 1));
    return (x._s = { w, h: H + GY + Math.max(...ss.map(z => z.h)) });
  };
  const tops = roots.slice(); all.forEach(x => { if (!roots.includes(x)) return; });
  const sizes = tops.map(size).filter(z => !z.skip); const tr = tops.filter(t => t._s);
  // anyone not reached (a loop in the data) is drawn as its own top
  all.filter(x => !seen.has(x.code)).forEach(x => { const z = size(x); if (!z.skip) { tr.push(x); sizes.push(z); } });
  const totalW = PAD * 2 + sizes.reduce((a, z) => a + z.w, 0) + GX * 2 * Math.max(0, sizes.length - 1);
  const totalH = PAD * 2 + Math.max(H, ...sizes.map(z => z.h));
  let out = '', lines = '';
  const card = (x, cx, y) => {
    const col = ohDeptColor(x.dept); const dim = q && !hit(x); const on = q && hit(x); const u = ohNexusUser(x.code); const team = ohTeamOf(x.code, all).length;
    return '<g class="oh-card"' + (dim ? ' opacity=".28"' : '') + '><title>' + esc(x.name + ' · ' + (x.desig || '') + ' · ' + (x.dept || '') + ' · ' + x.code) + '</title>' +
      '<rect x="' + (cx - W / 2) + '" y="' + y + '" width="' + W + '" height="' + H + '" rx="10" fill="#fff" stroke="' + (on ? '#b26a00' : '#d9e0ea') + '" stroke-width="' + (on ? 2.5 : 1) + '"/>' +
      '<rect x="' + (cx - W / 2) + '" y="' + y + '" width="5" height="' + H + '" rx="2" fill="' + col + '"/>' +
      '<text x="' + (cx - W / 2 + 14) + '" y="' + (y + 21) + '" class="oh-n">' + esc(cut(x.name, 22)) + '</text>' +
      '<text x="' + (cx - W / 2 + 14) + '" y="' + (y + 38) + '" class="oh-d">' + esc(cut(x.desig || '—', 27)) + '</text>' +
      '<text x="' + (cx - W / 2 + 14) + '" y="' + (y + 54) + '" class="oh-s" fill="' + col + '">' + esc(cut(x.dept || '', 18)) + '</text>' +
      (team ? '<rect x="' + (cx + W / 2 - 42) + '" y="' + (y + 43) + '" width="34" height="16" rx="8" fill="#eef2f8"/><text x="' + (cx + W / 2 - 25) + '" y="' + (y + 55) + '" text-anchor="middle" class="oh-t">👥' + team + '</text>' : '') +
      (u ? '' : '<circle cx="' + (cx + W / 2 - 10) + '" cy="' + (y + 12) + '" r="4" fill="#c3cad6"><title>No Nexus login</title></circle>') + '</g>';
  };
  const elbow = (x1, y1, x2, y2) => { const my = Math.round((y1 + y2) / 2); return 'M' + x1 + ',' + y1 + ' V' + my + ' H' + x2 + ' V' + y2; };
  const place = (x, left, y) => {
    const z = x._s; const cx = left + z.w / 2; out += card(x, cx, y);
    if (!x._ch || !x._ch.length) return;
    if (z.stack) {
      const cols = z.cols, rows = Math.ceil(x._ch.length / cols); const bw = cols * W + (cols - 1) * GX; const bl = cx - bw / 2;
      const y0 = y + H + GY; const spineX = cols === 1 ? cx - W / 2 - 10 : cx;
      x._ch.forEach((k, i) => { const c = cols === 1 ? 0 : Math.floor(i / rows), r = cols === 1 ? i : i % rows; const kcx = bl + c * (W + GX) + W / 2, ky = y0 + r * (H + CG);
        out += card(k, kcx, ky);
        const sx = cols === 1 ? spineX : (c === 0 ? kcx + W / 2 + GX / 2 : kcx - W / 2 - GX / 2);
        lines += '<path d="M' + sx + ',' + (ky + H / 2) + ' H' + (c === 0 && cols > 1 ? kcx + W / 2 : kcx - W / 2) + '" class="oh-l"/>';
      });
      const lastY = y0 + (rows - 1) * (H + CG) + H / 2;
      if (cols === 1) lines += '<path d="M' + cx + ',' + (y + H) + ' V' + (y + H + GY / 2) + ' H' + spineX + ' V' + lastY + '" class="oh-l"/>';
      else lines += '<path d="M' + cx + ',' + (y + H) + ' V' + lastY + '" class="oh-l"/>';
      return;
    }
    let l = left + (z.w - (x._ch.reduce((a, k) => a + k._s.w, 0) + GX * (x._ch.length - 1))) / 2;
    x._ch.forEach(k => { const kc = l + k._s.w / 2; lines += '<path d="' + elbow(cx, y + H, kc, y + H + GY) + '" class="oh-l"/>'; place(k, l, y + H + GY); l += k._s.w + GX; });
  };
  let left = PAD; tr.forEach((t, i) => { place(t, left, PAD); left += t._s.w + GX * 2; });
  return '<svg xmlns="http://www.w3.org/2000/svg" class="oh-svg" width="' + totalW + '" height="' + totalH + '" viewBox="0 0 ' + totalW + ' ' + totalH + '" data-w="' + totalW + '" data-h="' + totalH + '">' +
    '<rect width="' + totalW + '" height="' + totalH + '" fill="#f7f9fd"/>' + lines + out + '</svg>';
}
function ohApplyZoom() {
  const box = $('#ohChart'); const svg = box && box.querySelector('svg'); if (!svg) return;
  const w = +svg.dataset.w, h = +svg.dataset.h;
  const z = OH_UI.zoom == null ? Math.max(0.35, Math.min(1, (box.clientWidth - 8) / w)) : OH_UI.zoom;
  svg.setAttribute('width', Math.round(w * z)); svg.setAttribute('height', Math.round(h * z));
  const t = $('#ohZoom'); if (t) t.textContent = Math.round(z * 100) + '%'; OH_UI.zv = z;
}
function ohChartWire() {
  const box = $('#ohChart'); if (!box) return; ohApplyZoom();
  let drag = null;
  box.addEventListener('mousedown', e => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, l: box.scrollLeft, t: box.scrollTop }; box.classList.add('grab'); e.preventDefault(); });
  window.addEventListener('mousemove', e => { if (!drag) return; box.scrollLeft = drag.l - (e.clientX - drag.x); box.scrollTop = drag.t - (e.clientY - drag.y); });
  window.addEventListener('mouseup', () => { drag = null; box.classList.remove('grab'); });
  // with a search, bring the first match into view
  if (OH_UI.q) { const g = Array.from(box.querySelectorAll('.oh-card')).find(x => !x.getAttribute('opacity')); if (g) { const r = g.getBBox(); box.scrollLeft = Math.max(0, r.x * OH_UI.zv - box.clientWidth / 2); box.scrollTop = Math.max(0, r.y * OH_UI.zv - 80); } }
}
ACTIONS['oh-zoom'] = el => { const z = el.dataset.z; OH_UI.zoom = z === 'fit' ? null : Math.max(0.25, Math.min(1.6, (OH_UI.zv || 1) + (z === '+' ? 0.15 : -0.15))); ohApplyZoom(); };
ACTIONS['oh-pull'] = () => { if (!isAdminRole()) return; ohPull(); };
ACTIONS['oh-save'] = () => {
  if (!isAdminRole() || !OH_UI.list) return;
  const keep = new Set(OH_UI.list.map(x => x.code));
  Store.all('org_chart').filter(x => !keep.has(x.code)).forEach(x => Store.del('org_chart', x.id));
  OH_UI.list.forEach(x => { const u = ohNexusUser(x.code); Store.put('org_chart', { id: 'oc_' + x.code.toLowerCase(), code: x.code, name: x.name, dept: x.dept, desig: x.desig, mgr_code: x.mgr_code, mgr_raw: x.mgr_raw, user_id: u ? u.id : '', synced_at: nowIso() }); });
  audit('org_chart.sync', '', OH_UI.list.length + ' staff from Payroll');
  OH_UI.list = null; flash('Hierarchy saved.'); VIEWS.orgchart.render();
};
ACTIONS['oh-edit'] = el => {
  if (!isAdminRole()) return; const u = Store.get('users', el.dataset.id); if (!u) return;
  const opts = [''].concat(Store.all('users').filter(x => x.active !== false && x.doer && x.id !== u.id).map(x => String(x.doer).toUpperCase()).sort());
  formDialog('Reports to · ' + u.name, [{ k: 'r', l: 'Reports to', type: 'select', options: opts, value: String(u.reports_to || '').toUpperCase() }], 'Save', v => {
    const r = v.r || ''; let m = r, n = 0; while (m && n++ < 60) { if (norm(m) === norm(u.doer)) return 'That would make a loop.'; const mu = Store.all('users').find(x => norm(x.doer || '') === norm(m)); m = mu ? mu.reports_to : ''; }
    const old = u.reports_to || ''; u.reports_to = r; Store.put('users', u); audit('users.reports_to', u.doer, (old || '—') + ' → ' + (r || '—')); VIEWS.orgchart.render(); return '';
  });
};
ACTIONS['oh-csv'] = () => { const us = Store.all('users').filter(u => u.active !== false && u.doer); const by = {}; us.forEach(u => { by[norm(u.doer)] = u; });
  downloadCsv('team-hierarchy-' + todayYmd() + '.csv', [['Name', 'Doer name', 'Department', 'Designation', 'Reports to']].concat(us.map(u => [u.name, u.doer, u.department || '', u.designation || '', u.reports_to ? ((by[norm(u.reports_to)] || {}).name || u.reports_to) : '']))); };
