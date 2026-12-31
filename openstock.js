/* ---------- Opening Stock: stock that was already in the godown before Nexus ----------
   One entry per item. Store enters it (one by one or CSV upload); it counts in stock only after approval. */
const OS_UI = { q: '', msg: '' };
const osAll = () => Store.all('opening_stock');
const osLive = code => osAll().find(x => norm(x.material) === norm(code) && x.status !== 'Rejected');   // one opening per item
// approvers: Super Admin, the usual approvers, and the users listed in settings.os_approvers (they may approve their own entries)
const osExtra = () => !!ME && (settings().os_approvers || []).includes(ME.id);
const osCanApprove = () => isSuperAdmin() || canApprove() || osExtra();
const osSelfOk = () => isSuperAdmin() || osExtra();
// the item typed or picked in the search box: 'Name — CODE' from the list, or a bare code, or an exact item name
function osPickCode(v) {
  v = String(v || '').trim(); if (!v) return '';
  const tail = v.split(' — ').pop().trim(); if (osMat(tail)) return osMat(tail).code;
  const byName = Store.all('materials').filter(m => norm(m.name) === norm(v)); return byName.length === 1 ? byName[0].code : v;
}
function osMat(code) { return Store.all('materials').find(m => norm(m.code) === norm(code)) || null; }
function osNo() { return nextNo('opening_stock', 'OPS'); }
// check one row; returns an error text or ''
function osCheck(r, seen) {
  const m = osMat(r.material); if (!m) return 'Item code ' + (r.material || '—') + ' is not in Items';
  if (!(num(r.qty) > 0)) return 'Qty must be more than 0';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) return 'Date must be YYYY-MM-DD';
  const live = osLive(m.code); if (live) return m.code + ' already has opening stock (' + live.no + ', ' + live.status + ')';
  if (seen && seen.has(norm(m.code))) return m.code + ' is twice in this file';
  return '';
}
function osSave(rows) {
  const seen = new Set(); let n = 0;
  rows.forEach(r => {
    const m = osMat(r.material); if (!m || osLive(m.code) || seen.has(norm(m.code))) return;   // checked again here: never two live entries for one item
    seen.add(norm(m.code)); n++;
    const d = Store.put('opening_stock', { id: uid(), no: osNo(), date: r.date, material: m.code, uom: m.uom, qty: num(r.qty), rate: num(m.price), rack: r.rack || m.rack || '', status: 'Pending', by: ME.name, at: nowIso() });
    audit('opening_stock.add', d.no, m.code + ' × ' + qtyFmt(d.qty) + ' ' + (m.uom || '') + ' @ ' + money(d.rate) + ' · ' + d.date);
  });
  return n;
}
VIEWS.openstock = {
  mod: 'store', render() {
    const edit = can('store', 'edit'); const appr = osCanApprove();
    const q = norm(OS_UI.q); const msg = OS_UI.msg; OS_UI.msg = '';   // an error shows once
    const list = osAll().map(x => ({ x, m: osMat(x.material) || {} })).filter(r => !q || norm(r.x.no + ' ' + r.x.material + ' ' + (r.m.name || '') + ' ' + r.x.status).includes(q)).sort((a, b) => (a.x.no < b.x.no ? 1 : -1));
    const pend = osAll().filter(x => x.status === 'Pending');
    const mats = Store.all('materials').filter(m => !osLive(m.code)).sort((a, b) => a.code.localeCompare(b.code));
    let h = '<div class="toolbar"><input id="osQ" placeholder="Search item / no…" value="' + esc(OS_UI.q) + '"><span class="grow"></span>' +
      (appr && pend.length ? '<button class="btn primary" data-act="os-sel" disabled>Approve selected (0)</button><button class="btn" data-act="os-sel-no" disabled>Reject selected</button>' : '') +
      (appr && pend.length ? '<button class="btn" data-act="os-approve-all" data-confirm="Approve all ' + pend.length + ' pending?">Approve all (' + pend.length + ')</button>' : '') +
      (isSuperAdmin() ? '<button class="btn" data-act="os-appr" title="Who approves opening stock">👥 Approvers</button>' : '') +
      '<button class="btn" data-act="os-template">CSV template</button>' +
      (edit ? '<label class="btn">Upload CSV<input type="file" id="osFile" accept=".csv,text/csv" class="hidden"></label>' : '') +
      '<button class="btn" data-act="os-csv">Export CSV</button></div>';
    if (edit) h += '<div class="panel os-add"><table class="nopage nofilter"><tr><th>Item</th><th>UOM</th><th class="num">Qty</th><th class="num">Rate</th><th>Rack</th><th>Date</th><th></th></tr><tr>' +
      '<td><input id="osMat" list="dlOsMat" placeholder="Type item name or code…" autocomplete="off" style="min-width:320px"><datalist id="dlOsMat">' + mats.map(m => '<option value="' + esc(m.name + ' — ' + m.code) + '">' + esc((m.uom || '') + (m.rack ? ' · rack ' + m.rack : '')) + '</option>').join('') + '</datalist></td>' +
      '<td id="osUom"></td><td><input id="osQty" type="number" min="0" step="any" class="num"></td><td id="osRate" class="num"></td>' +
      '<td><input id="osRack"></td><td><input id="osDate" type="date" value="' + todayYmd() + '"></td><td><button class="btn primary" data-act="os-add">Add</button></td></tr></table>' +
      (msg ? '<div class="late-txt small">' + esc(msg) + '</div>' : '') + '</div>';
    h += '<div class="tbl-wrap"><table><tr>' + (appr ? '<th style="width:28px" class="nofilter"><input type="checkbox" id="osAllCk" title="Select all pending"></th>' : '') + '<th>No</th><th>Date</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Value</th><th>Rack</th><th>Entered by</th><th>Status</th><th>Approved by</th><th></th></tr>' +
      list.map(({ x, m }) => '<tr' + (x.status === 'Rejected' ? ' class="muted"' : '') + '>' + (appr ? '<td>' + (x.status === 'Pending' && (x.by !== ME.name || osSelfOk()) ? '<input type="checkbox" data-osck="' + esc(x.id) + '">' : '') + '</td>' : '') + '<td class="nowrap">' + esc(x.no) + '</td><td class="nowrap">' + fmtD(x.date) + '</td><td><b>' + esc(x.material) + '</b></td><td>' + esc(m.name || '') + '</td><td>' + esc(x.uom || m.uom || '') + '</td>' +
        '<td class="num">' + qtyFmt(x.qty) + '</td><td class="num">' + money(x.rate) + '</td><td class="num">' + money(num(x.qty) * num(x.rate)) + '</td><td>' + esc(x.rack || '') + '</td><td>' + esc(x.by) + '<div class="small muted">' + fmtDT(x.at) + '</div></td>' +
        '<td>' + (x.status === 'Approved' ? '<span class="ok-txt">Approved</span>' : x.status === 'Rejected' ? '<span class="late-txt">Rejected</span>' : 'Pending') + '</td><td>' + esc(x.approved_by || '') + (x.approved_at ? '<div class="small muted">' + fmtDT(x.approved_at) + '</div>' : '') + '</td>' +
        '<td class="nowrap">' + (x.status === 'Pending' && appr ? '<button class="btn sm primary" data-act="os-approve" data-id="' + esc(x.id) + '">Approve</button><button class="btn sm" data-act="os-reject" data-id="' + esc(x.id) + '" data-confirm="Reject ' + esc(x.no) + '?">Reject</button>' : '') +
        (x.status === 'Pending' && edit && x.by === ME.name ? '<button class="btn sm ghost danger" data-act="os-del" data-id="' + esc(x.id) + '" data-confirm="Delete ' + esc(x.no) + '?">Delete</button>' : '') + '</td></tr>').join('') + '</table></div>';
    setMain(h);
    $('#osQ').addEventListener('input', e => { OS_UI.q = e.target.value; clearTimeout(OS_UI.t); OS_UI.t = setTimeout(() => { VIEWS.openstock.render(); const i = $('#osQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
    const sel = $('#osMat'); if (sel) sel.addEventListener('input', () => { const m = osMat(osPickCode(sel.value)) || {}; $('#osUom').textContent = m.uom || ''; $('#osRate').innerHTML = m.code ? poRateCell(m.code) : ''; $('#osRack').value = m.rack || ''; });
    const f = $('#osFile'); if (f) f.addEventListener('change', e => { const file = e.target.files[0]; if (file) osUpload(file); e.target.value = ''; });
  }
};
ACTIONS['os-add'] = () => {
  if (!requirePerm('store', 'edit')) return;
  const r = { material: osPickCode($('#osMat').value), qty: $('#osQty').value, rack: $('#osRack').value.trim(), date: $('#osDate').value };
  const err = osCheck(r); if (err) { OS_UI.msg = err; VIEWS.openstock.render(); return; }
  OS_UI.msg = ''; osSave([r]); flash('Opening stock added — waiting for approval.'); VIEWS.openstock.render();
};
function osSetStatus(x, st) {
  x.status = st; x.approved_by = ME.name; x.approved_at = nowIso(); Store.put('opening_stock', x);
  audit('opening_stock.' + (st === 'Approved' ? 'approve' : 'reject'), x.no, x.material + ' × ' + qtyFmt(x.qty));
}
ACTIONS['os-approve'] = el => { if (!osCanApprove()) return; const x = Store.get('opening_stock', el.dataset.id); if (!x || x.status !== 'Pending') return; if (x.by === ME.name && !osSelfOk()) { flash('You entered ' + esc(x.no) + ' — someone else must approve it.', 'err'); return; } osSetStatus(x, 'Approved'); const nj = typeof mtTopUp === 'function' ? mtTopUp([x.material], 'opening stock ' + x.no) : 0; flash(esc(x.no) + ' approved — added to stock.' + (nj ? ' Booked for ' + nj + ' job card(s) that were waiting for it.' : '')); VIEWS.openstock.render(); };
ACTIONS['os-reject'] = el => { if (!osCanApprove()) return; const x = Store.get('opening_stock', el.dataset.id); if (!x || x.status !== 'Pending') return; osSetStatus(x, 'Rejected'); VIEWS.openstock.render(); };
ACTIONS['os-approve-all'] = () => { if (!osCanApprove()) return; const p = osAll().filter(x => x.status === 'Pending' && (x.by !== ME.name || osSelfOk())); p.forEach(x => osSetStatus(x, 'Approved')); const nj = p.length && typeof mtTopUp === 'function' ? mtTopUp(p.map(x => x.material), 'opening stock') : 0; flash(p.length + ' approved — added to stock.' + (nj ? ' Booked for ' + nj + ' job card(s) that were waiting for it.' : '') + (osAll().some(x => x.status === 'Pending') ? ' Your own entries wait for someone else.' : '')); VIEWS.openstock.render(); };
ACTIONS['os-del'] = el => { const x = Store.get('opening_stock', el.dataset.id); if (!x || x.status !== 'Pending' || x.by !== ME.name) return; Store.del('opening_stock', x.id); audit('opening_stock.delete', x.no, x.material); VIEWS.openstock.render(); };
ACTIONS['os-template'] = () => downloadCsv('opening-stock-template.csv', [['Item Code', 'Qty', 'Rack', 'Date (YYYY-MM-DD)']].concat(Store.all('materials').filter(m => !osLive(m.code)).sort((a, b) => a.code.localeCompare(b.code)).map(m => [m.code, '', m.rack || '', todayYmd()])));
ACTIONS['os-csv'] = () => downloadCsv('opening-stock-' + todayYmd() + '.csv', [['No', 'Date', 'Item Code', 'Item Name', 'UOM', 'Qty', 'Rate', 'Value', 'Rack', 'Entered by', 'Status', 'Approved by']].concat(osAll().map(x => { const m = osMat(x.material) || {}; return [x.no, x.date, x.material, m.name || '', x.uom || m.uom || '', x.qty, x.rate, num(x.qty) * num(x.rate), x.rack || '', x.by, x.status, x.approved_by || '']; })));
// CSV: Item Code, Qty, Rack, Date (rate is always the approved item price) — rows with no Qty are skipped (the template lists every item)
function osParseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(s => s.trim())).filter(r => r.some(Boolean));
}
function osUpload(file) {
  if (!requirePerm('store', 'edit')) return;
  const rd = new FileReader();
  rd.onload = () => {
    const all = osParseCsv(String(rd.result || '').replace(/^﻿/, ''));
    if (all.length && /item|code/i.test(all[0][0] || '')) all.shift();
    const seen = new Set(); const good = [], bad = [];
    all.forEach((c, i) => {
      if (!c[1]) return;   // no qty → not counted
      const old = c.length >= 5;   // an older file with a Rate column: the rate is ignored
      const d = (c[old ? 4 : 3] || '').trim(); const dm = d.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
      const r = { line: i + 2, material: c[0], qty: c[1], rack: c[old ? 3 : 2] || '', date: dm ? dm[3] + '-' + dm[2].padStart(2, '0') + '-' + dm[1].padStart(2, '0') : (d || todayYmd()) };
      const err = osCheck(r, seen); if (err) bad.push({ r, err }); else { good.push(r); seen.add(norm(r.material)); }
    });
    const old = $('#osDlg'); if (old) old.remove();
    const dlg = document.createElement('div'); dlg.id = 'osDlg'; dlg.className = 'dlg-back';
    dlg.innerHTML = '<div class="dlg hx-dlg"><div class="dlg-h">' + esc(file.name) + ' · ' + good.length + ' OK · ' + bad.length + ' with errors</div>' +
      (bad.length ? '<div class="tbl-wrap hx-wrap"><table class="nopage nofilter"><tr><th class="num">Line</th><th>Item Code</th><th class="num">Qty</th><th>Error</th></tr>' + bad.map(b => '<tr><td class="num">' + b.r.line + '</td><td>' + esc(b.r.material) + '</td><td class="num">' + esc(b.r.qty) + '</td><td class="late-txt">' + esc(b.err) + '</td></tr>').join('') + '</table></div>' : '') +
      (good.length ? '<div class="tbl-wrap hx-wrap"><table class="nopage nofilter"><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Qty</th><th class="num">Rate</th><th>Rack</th><th>Date</th></tr>' + good.map(r => { const m = osMat(r.material); return '<tr><td>' + esc(m.code) + '</td><td>' + esc(m.name) + '</td><td>' + esc(m.uom || '') + '</td><td class="num">' + qtyFmt(r.qty) + '</td><td class="num">' + poRateCell(m.code) + '</td><td>' + esc(r.rack || m.rack || '') + '</td><td>' + fmtD(r.date) + '</td></tr>'; }).join('') + '</table></div>' : '') +
      '<div class="dlg-f"><span class="grow"></span><button class="btn" data-os-x>Cancel</button>' + (good.length ? '<button class="btn primary" data-os-ok>Save ' + good.length + ' row(s)</button>' : '') + '</div></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', ev => {
      if (ev.target.closest('[data-os-x]') || ev.target === dlg) { dlg.remove(); return; }
      if (ev.target.closest('[data-os-ok]')) { dlg.remove(); osSave(good); flash(good.length + ' opening stock row(s) added — waiting for approval.'); VIEWS.openstock.render(); }
    });
  };
  rd.readAsText(file);
}

// tick the entries to approve or reject together; the buttons show how many are ticked
function osSelSync() { const n = $$('[data-osck]:checked').length; $$('[data-act="os-sel"]').forEach(b => { b.disabled = !n; b.textContent = 'Approve selected (' + n + ')'; }); $$('[data-act="os-sel-no"]').forEach(b => { b.disabled = !n; b.textContent = 'Reject selected' + (n ? ' (' + n + ')' : ''); }); }
document.addEventListener('change', e => { if (e.target.id === 'osAllCk') { $$('[data-osck]').forEach(c => { c.checked = e.target.checked; }); osSelSync(); } else if (e.target.dataset && e.target.dataset.osck !== undefined) osSelSync(); });
function osSelDo(st) {
  if (!osCanApprove()) return;
  const L = $$('[data-osck]:checked').map(c => Store.get('opening_stock', c.dataset.osck)).filter(x => x && x.status === 'Pending' && (x.by !== ME.name || osSelfOk()));
  if (!L.length) return;
  if (st === 'Rejected' && !confirm('Reject ' + L.length + ' opening stock entr' + (L.length > 1 ? 'ies' : 'y') + '?')) return;
  L.forEach(x => osSetStatus(x, st));
  flash(L.length + (st === 'Approved' ? ' approved — added to stock.' : ' rejected.')); VIEWS.openstock.render();
}
ACTIONS['os-sel'] = () => osSelDo('Approved');
ACTIONS['os-sel-no'] = () => osSelDo('Rejected');

// Super Admin: users who approve opening stock (their own entries too)
ACTIONS['os-appr'] = () => {
  if (!isSuperAdmin()) return; const sel = new Set(settings().os_approvers || []);
  const us = Store.all('users').filter(u => u.active !== false).sort((a, b) => (a.name || '') < (b.name || '') ? -1 : 1);
  formDialog('Opening stock approvers', [{ type: 'html', value: '<div class="small muted" style="margin-bottom:6px">Ticked users can approve opening stock, also the entries they made themselves. Super Admin and the usual approvers always can.</div>' +
    '<div class="tbl-wrap" style="max-height:50vh;overflow:auto"><table class="nopage nofilter no-card"><tr><th></th><th>Name</th><th>Department</th></tr>' +
    us.map(u => '<tr><td><input type="checkbox" class="os-u" value="' + esc(u.id) + '"' + (sel.has(u.id) ? ' checked' : '') + '></td><td>' + esc(u.name || '') + '</td><td>' + esc(u.department || '') + '</td></tr>').join('') + '</table></div>' }],
  'Save', () => {
    const ids = $$('.os-u').filter(x => x.checked).map(x => x.value);
    Store.setSettings(Object.assign({}, settings(), { os_approvers: ids }));
    audit('settings.os_approvers', 'Opening stock', ids.map(id => (Store.get('users', id) || {}).name || id).join(', ') || '(none)');
    flash('Opening stock approvers saved.'); VIEWS.openstock.render(); return '';
  });
};
