/* Nexus 2.0 — Production Planner: the planning workbook, every sheet a real spreadsheet.
   Sheets (tabs along the bottom, as in Excel): one master per department (the live monthly plan the
   material dates read), Weekly Plan (one row per date + department + job card), Daily Actual (what
   really ran: planned article qty, substitute job card and qty, spill), Summary and Tracker.
   Every computed column follows the team's Excel workbook formula for formula. */
'use strict';

const PM_UI = { tab: '', q: '', from: '', to: '' };
const pmAll = () => Store.all('plan_master').filter(r => !r.cancelled);
const wpAll = () => Store.all('plan_weekly').filter(r => !r.cancelled);
const daAll = () => Store.all('plan_actual').filter(r => !r.cancelled);
const pmDepts = () => (typeof lpLines === 'function' ? lpLines() : ['CUTTING', 'CLOSING', 'MOULDING', 'SLIDER', 'SHOES', 'PACKING']);
const pmCap = d => d.charAt(0) + d.slice(1).toLowerCase();
const pmCanEdit = () => can('production', 'edit');
const pmDeptOk = d => pmDepts().some(x => norm(x) === norm(d));
const pmJc = v => { v = String(v || '').trim().toUpperCase(); return /^\d+$/.test(v) ? 'ZF-' + v.padStart(4, '0') : v; };
const pmTxt = v => String(v == null ? '' : v).trim();
const pmHas = v => pmTxt(v) !== '';
const PM_KIT = ['Ready', 'Partial', 'Pending', 'To Check', 'Not Required'];
const PM_STATUS = ['Planned', 'Rescheduled', 'Completed', 'On Hold', 'Cancelled'];
const pmSortRows = L => L.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.created_at || a.id || '').localeCompare(String(b.created_at || b.id || '')));

function pmOrderOf(jc) {
  const j = jcBy(jc); if (!j) return {};
  return Store.all('orders').find(o => (o.lines || []).some(l => norm(l.jc_no) === norm(jc))) || {};
}
function pmInfo(jc) {
  const j = jcBy(jc); if (!j) return null;
  const o = pmOrderOf(jc); const l = (o.lines || []).find(x => norm(x.jc_no) === norm(jc)) || {};
  return {
    j, brand: j.brand || o.brand || o.customer_name || '', merchant: (typeof brandPeople === 'function' ? brandPeople(j.brand || o.brand || o.customer_name || '').merchant : '') || (o.extra || {}).merchant || o.merchant || '',
    article: j.article || l.article || '', colour: j.colour || l.colour || '', category: j.category || o.category || '', qty: num(l.qty) || 0
  };
}
// a name field of a plan row: what was typed on the row wins, else the job card's own
const pmField = (r, k) => pmTxt(r[k]) || pmTxt((pmInfo(r.jc_no) || {})[k]);
const pmMasterRows = (dept, jc) => pmSortRows(pmAll().filter(r => norm(r.dept) === norm(dept) && (jc == null || norm(r.jc_no) === norm(jc))));
// the sheet's lookup order for a job card's names: Weekly Plan first, then each department master in order
function pmLookup(jc, k, deptFirst) {
  if (!jc) return '';
  const tries = [];
  if (deptFirst) tries.push(wpAll().filter(w => norm(w.jc_no) === norm(jc) && norm(w.dept || '') === norm(deptFirst)));
  tries.push(pmSortRows(wpAll().filter(w => norm(w.jc_no) === norm(jc))));
  if (deptFirst) tries.push(pmMasterRows(deptFirst, jc));
  pmDepts().forEach(d => tries.push(pmMasterRows(d, jc)));
  for (const L of tries) for (const r of L) { const v = pmField(r, k); if (v) return v; }
  return pmTxt((pmInfo(jc) || {})[k]) || 'Not found';
}
function pmAutoKit(jc, dept) {
  const j = jcBy(jc); if (!j || typeof kitProcRows !== 'function') return '';
  const rows = kitProcRows(j).filter(r => norm(r.process) === norm(dept));
  if (!rows.length) return '';
  const short = rows.filter(r => r.short > 1e-9).length;
  return !short ? 'Ready' : short < rows.length ? 'Partial' : 'Pending';
}

/* ---- the sheet's formulas ---- */
const daKey = r => (r.date && r.dept && r.jc_no) ? r.date + '|' + norm(r.dept) + '|' + norm(r.jc_no) : '';
const daPlanOf = r => daKey(r) ? wpAll().find(w => w.date === r.date && norm(w.dept || '') === norm(r.dept) && norm(w.jc_no) === norm(r.jc_no)) || null : null;
// a substitute counts only on a daily row that matches a weekly plan, so it runs in the plan's department
const pmSubQ = a => (pmHas(a.sub_jc) && daPlanOf(a)) ? num(a.sub_qty) : 0;
const pmActQ = a => daPlanOf(a) ? num(a.qty) : 0;
const pmHasPlan = (jc, dept) => wpAll().concat(pmAll()).some(r => norm(r.jc_no) === norm(jc) && norm(r.dept || '') === norm(dept));
// made in one department for a job card: its own actual plus what it produced as someone's substitute
function pmMade(jc, dept) {
  return r3(daAll().filter(a => norm(a.dept || '') === norm(dept))
    .reduce((s, a) => s + (norm(a.jc_no) === norm(jc) ? pmActQ(a) : 0) + (norm(a.sub_jc || '') === norm(jc) ? pmSubQ(a) : 0), 0));
}
const pmSubMade = (jc, dept) => r3(daAll().filter(a => norm(a.dept || '') === norm(dept) && norm(a.sub_jc || '') === norm(jc)).reduce((s, a) => s + pmSubQ(a), 0));
// Master I: O − MIN(O, MAX(0, made − entered qty of the same job card on the rows above))
function pmToBePlan(row, dept) {
  if (!pmHas(row.jc_no) || !pmHas(row.qty)) return '';
  const L = pmMasterRows(dept, row.jc_no); const i = L.findIndex(x => x.id === row.id);
  const prior = L.slice(0, i < 0 ? L.length : i).reduce((s, r) => s + num(r.qty), 0);
  const q = num(row.qty);
  return r3(q - Math.min(q, Math.max(0, pmMade(row.jc_no, dept) - prior)));
}
// Weekly I: P − MIN(P, MAX(0, made as a substitute in this department − entered qty of the same job card + department above))
function pmWeeklyQty(row) {
  if (!pmHas(row.jc_no) || !pmHas(row.qty) || !row.dept) return '';
  const L = pmSortRows(wpAll().filter(w => norm(w.jc_no) === norm(row.jc_no) && norm(w.dept || '') === norm(row.dept)));
  const i = L.findIndex(x => x.id === row.id);
  const prior = L.slice(0, i < 0 ? L.length : i).reduce((s, r) => s + num(r.qty), 0);
  const q = num(row.qty);
  return r3(q - Math.min(q, Math.max(0, pmSubMade(row.jc_no, row.dept) - prior)));
}
// Weekly N: each department master's first row note for the job card, departments with the same note grouped
function pmNotes(jc) {
  const notes = pmDepts().map(d => { const r = pmMasterRows(d, jc)[0]; return { d, n: r ? pmTxt(r.notes) : '' }; });
  const out = [];
  notes.forEach((x, i) => {
    if (!x.n || notes.slice(0, i).some(y => y.n === x.n)) return;
    out.push(notes.filter(y => y.n === x.n).map(y => pmCap(y.d)).join('/') + ': ' + x.n);
  });
  return out.join(' | ');
}
// Daily K: on the first row of a date|department|job card, once anything is entered: MAX(0, planned − actual − substitutes)
function pmSpill(row, rowsOf) {
  const k = daKey(row); if (!k) return '';
  const w = daPlanOf(row); if (!w || !pmHas(w.qty)) return '';
  const same = rowsOf().filter(x => daKey(x) === k);
  if (!same.length || same[0].id !== row.id) return '';
  if (!same.some(x => pmHas(x.qty) || pmHas(x.sub_qty))) return '';
  return r3(Math.max(0, num(w.qty) - same.reduce((s, x) => s + num(x.qty) + num(x.sub_qty), 0)));
}

/* ---- grid plumbing: one grid on screen, saved as cells are left ---- */
let PM_GRID = null, PM_T = null, PM_SAVE = null;
let PM_PENDING = false;
const PM_KEEP = {};
const pmKeep = () => (PM_KEEP[PM_UI.tab] = PM_KEEP[PM_UI.tab] || {});
const pmFlush = () => { clearTimeout(PM_T); if (PM_SAVE && PM_PENDING) { try { PM_SAVE(); } catch (e) { console.error(e); } } };
const pmDirty = () => { PM_PENDING = true; clearTimeout(PM_T); const tag = $('#pmTag'); if (tag) tag.textContent = 'saving…'; PM_T = setTimeout(() => { if (PM_SAVE) PM_SAVE(); }, 700); };
function pmTag(saved, bad) {
  const base = saved + ' row(s) saved' + (bad ? ' · ' + bad + ' incomplete (fix the red cells; the data is saved)' : '') + ' · ' + fmtDT(nowIso());
  const tag = $('#pmTag'); if (tag) tag.textContent = base;
  let tries = 0;
  const check = () => {
    const t2 = $('#pmTag'); if (!t2) return;
    const stuck = (typeof RETRY_Q !== 'undefined' && RETRY_Q.size) || 0;
    const pend = typeof pendingWrites !== 'undefined' ? pendingWrites : 0;
    if (stuck) t2.innerHTML = '<span class="late-txt"><b>Attention:</b> ' + stuck + ' row(s) not saved to the cloud — check the internet or your login, and keep this page open</span>';
    else if (pend > 0 && tries < 10) { t2.textContent = base + ' · saving to the cloud…'; tries++; setTimeout(check, 1500); }
    else if (!pend) t2.textContent = base + ' · saved to the cloud';
  };
  setTimeout(check, 1500);
}
// only the cells this person changed are written, onto the latest copy of the row: someone else's work on the
// same sheet is never written back over, and a save with nothing changed writes nothing
function pmStore(col, grid, want, make) {
  PM_PENDING = false;
  let saved = 0;
  grid.takeTouched().forEach(({ row: r, keys }) => {
    const w = want(r); const ex = Store.get(col, r.id);
    if (w === false) { if (ex) { Store.del(col, r.id); saved++; } return; }
    const m = make(r);
    const doc = ex ? Object.assign({}, ex) : Object.assign({ id: r.id }, m);
    if (ex) Object.keys(m).forEach(k => { if (keys.has(k)) doc[k] = m[k]; });
    if (ex && Object.keys(m).every(k => JSON.stringify(doc[k]) === JSON.stringify(ex[k]))) return;
    Store.put(col, doc); saved++;
  });
  const bad = grid.rows().filter(r => want(r) === 'bad').length;
  RES_CACHE.clear(); pmTag(saved, bad);
  // a plan date moved: the stock goes to whoever needs it first now
  if (saved && col !== 'plan_actual' && typeof mtRebookByNeed === 'function') mtRebookByNeed('plan changed');
}
const pmRange = r => (!PM_UI.from || !r.date || r.date >= PM_UI.from) && (!PM_UI.to || !r.date || r.date <= PM_UI.to);
const pmFind = (r, extra) => { const q = norm(PM_UI.q); if (!q) return true; return [r.jc_no, pmField(r, 'brand'), pmField(r, 'article'), pmField(r, 'colour'), r.notes].concat(extra || []).some(x => norm(x || '').includes(q)); };
const pmLock = () => pmCanEdit() ? '' : 'This sheet is view-only for you — typing is not saved.';
const pmJcBad = r => pmHas(r.jc_no) && !jcBy(r.jc_no) && !pmHas(r.brand) && !pmHas(r.article) ? 'bad' : '';
function pmNameCols() {
  const ov = (key, label, w) => ({ key, label, w, fmt: r => r.jc_no ? pmTxt((pmInfo(r.jc_no) || {})[key]) || (key === 'brand' && !jcBy(r.jc_no) ? 'job card not found' : '') : '' });
  return [ov('brand', 'Brand', 100), ov('merchant', 'Merchant', 84), ov('article', 'Article', 150), ov('colour', 'Colour', 96), ov('category', 'Category', 84)];
}
const pmNameSave = r => ({ brand: pmTxt(r.brand), merchant: pmTxt(r.merchant), article: pmTxt(r.article), colour: pmTxt(r.colour), category: pmTxt(r.category) });
const pmAutoCol = (label, fn, w, x) => Object.assign({ key: '_' + label, label, ro: true, w: w || 100, fmt: fn }, x || {});
const pmKitCls = (r, dept) => { const k = pmTxt(r.kit) || (r.jc_no && dept ? pmAutoKit(r.jc_no, dept) : ''); return k && k !== 'Ready' && k !== 'Not Required' ? 'cf-orange' : k === 'Ready' ? 'cf-green' : ''; };

// what every sheet's grid shares: the user's colour rules for that sheet, Ctrl+F to the search box, row delete
const pmSheetId = () => PM_UI.tab;
const pmRules = () => Store.all('sheet_rules').filter(r => r.sheet === pmSheetId()).sort((a, b) => num(a.seq) - num(b.seq));
function pmGridOpts(col, freeze) {
  return {
    freeze, keep: pmKeep(), rules: pmRules, onRules: k => pmRulesDialog(k),
    onFind: () => { const q = $('#pmQ'); if (q) { q.focus(); q.select(); } },
    onDeleteRows: list => {
      if (!pmCanEdit()) return;
      list.forEach(r => { if (Store.get(col, r.id)) Store.del(col, r.id); });
      RES_CACHE.clear(); audit('plan.rows_delete', pmSheetId(), list.length + ' row(s) deleted from ' + col); pmTag(0, 0);
    }
  };
}
function pmRulesDialog(colKey) {
  const cols = (PM_UI.tab === 'WEEKLY' ? weeklyCols() : PM_UI.tab === 'DAILY' ? dailyCols(() => []) : masterCols(PM_UI.tab)).filter(c => !c.btn);
  const show = () => {
    const old = $('#pmCf'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'pmCf'; d.className = 'dlg-back';
    const L = pmRules(); const can = pmCanEdit();
    const lab = k => (cols.find(c => c.key === k) || { label: k }).label;
    const opl = k => (SH_CF_OPS.find(x => x[0] === k) || [k, k])[1];
    d.innerHTML = '<div class="dlg" style="max-width:720px"><div class="dlg-h">Conditional formatting — ' + esc(pmTabLabel(PM_UI.tab)) + '</div>' +
      '<div class="small muted" style="margin-bottom:8px">The rule at the top applies first. Rules are shared — everyone who opens this sheet sees the same colours.</div>' +
      '<table class="nofilter nopage"><tr><th>Column</th><th>Condition</th><th>Value</th><th>Colour</th><th>Apply to</th><th></th></tr>' +
      (L.length ? L.map(r => '<tr><td>' + esc(lab(r.col)) + '</td><td>' + esc(opl(r.op)) + '</td><td>' + esc(r.v || '') + (r.op === 'between' ? ' – ' + esc(r.v2 || '') : '') + '</td><td><span class="cf-chip cf-' + esc(r.color) + '">' + esc((SH_CF_COLORS.find(x => x[0] === r.color) || ['', r.color])[1]) + '</span></td><td>' + (r.whole ? 'Whole row' : 'Cell only') + '</td><td>' + (can ? '<button class="btn sm" data-up="' + esc(r.id) + '" title="Move up">↑</button> <button class="btn sm danger" data-del="' + esc(r.id) + '">Remove</button>' : '') + '</td></tr>').join('')
        : '<tr><td colspan="6" class="empty">No rules yet</td></tr>') + '</table>' +
      (can ? '<div class="dlg-h" style="margin-top:14px;font-size:14px">New rule</div><div class="pm-cf-form">' +
        '<label>Column<select data-k="col">' + cols.map(c => '<option value="' + esc(c.key) + '"' + (c.key === colKey ? ' selected' : '') + '>' + esc(c.label) + '</option>').join('') + '</select></label>' +
        '<label>Condition<select data-k="op">' + SH_CF_OPS.map(x => '<option value="' + x[0] + '">' + esc(x[1]) + '</option>').join('') + '</select></label>' +
        '<label>Value<input data-k="v" placeholder="e.g. 0 or 20/12/2026"></label>' +
        '<label>Value 2 <span class="muted">(Between only)</span><input data-k="v2"></label>' +
        '<label>Colour<select data-k="color">' + SH_CF_COLORS.map(x => '<option value="' + x[0] + '">' + esc(x[1]) + '</option>').join('') + '</select></label>' +
        '<label>Apply to<select data-k="whole"><option value="">The cell only</option><option value="1">The whole row</option></select></label></div>' : '') +
      '<div class="dlg-f"><span id="pmCfMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-x>Close</button>' + (can ? '<button class="btn primary" data-add>Add rule</button>' : '') + '</div></div>';
    document.body.appendChild(d);
    d.addEventListener('keydown', e => { if (e.key === 'Escape') d.remove(); });
    d.addEventListener('click', e => {
      if (e.target === d || e.target.closest('[data-x]')) { d.remove(); return; }
      const del = e.target.closest('[data-del]');
      if (del) { const r = Store.get('sheet_rules', del.dataset.del); if (r) { Store.del('sheet_rules', r.id); audit('sheet_rule.delete', pmSheetId(), lab(r.col) + ' ' + opl(r.op) + ' ' + (r.v || '')); } show(); VIEWS.planner.render(); return; }
      const up = e.target.closest('[data-up]');
      if (up) { const L2 = pmRules(); const i = L2.findIndex(x => x.id === up.dataset.up); if (i > 0) { L2.splice(i - 1, 0, L2.splice(i, 1)[0]); L2.forEach((x, j) => { if (num(x.seq) !== j) Store.put('sheet_rules', Object.assign({}, x, { seq: j })); }); } show(); VIEWS.planner.render(); return; }
      if (!e.target.closest('[data-add]')) return;
      const v = {}; d.querySelectorAll('[data-k]').forEach(i => { v[i.dataset.k] = i.value.trim(); });
      const needV = !['blank', 'notblank', 'past', 'today', 'future'].includes(v.op);
      if (needV && v.v === '') { $('#pmCfMsg', d).textContent = 'Enter a value.'; return; }
      if (v.op === 'between' && v.v2 === '') { $('#pmCfMsg', d).textContent = 'Between needs both values.'; return; }
      const col = cols.find(c => c.key === v.col);
      if (col && col.type === 'date' && needV && v.op !== 'next' && !shDate(v.v)) { $('#pmCfMsg', d).textContent = 'Enter a date for a date column, like 20/12/2026.'; return; }
      const rule = { id: uid(), sheet: pmSheetId(), col: v.col, op: v.op, v: needV ? v.v : '', v2: v.op === 'between' ? v.v2 : '', color: v.color, whole: !!v.whole, seq: pmRules().length };
      Store.put('sheet_rules', rule); audit('sheet_rule.add', pmSheetId(), lab(rule.col) + ' ' + opl(rule.op) + ' ' + rule.v + ' → ' + rule.color);
      show(); VIEWS.planner.render();
    });
  };
  show();
}
const pmTabLabel = t => t === 'WEEKLY' ? 'Weekly Plan' : t === 'DAILY' ? 'Daily Actual' : pmCap(t);

/* ---- 1. the department masters ---- */
function masterCols(dept) {
  const tbp = r => pmToBePlan(r, dept);
  return [
    { key: 'date', label: 'Plan Date', type: 'date', w: 100, cls: r => { const v = tbp(r); return r.date && r.date < todayYmd() && v !== '' && v > 1e-9 && pmTxt(r.status) !== 'Cancelled' ? 'cf-red' : ''; } },
    { key: 'jc_no', label: 'Job Card', w: 92, list: 'dlPmJc', cls: pmJcBad }
  ].concat(pmNameCols(), [
    pmAutoCol('To Be Plan', r => { const v = tbp(r); return v === '' ? '' : qtyFmt(v); }, 84, { num: true, cls: r => { const v = tbp(r); return v === '' ? '' : v <= 1e-9 ? 'cf-green' : v < num(r.qty) ? 'cf-yellow' : ''; } }),
    { key: 'kit', label: 'Full Kit', w: 96, choices: PM_KIT, fmt: r => r.jc_no ? pmAutoKit(r.jc_no, dept) : '', cls: r => pmKitCls(r, dept) },
    { key: 'notes', label: 'Material / Planning Notes', w: 170 },
    { key: 'status', label: 'Plan Status', w: 96, choices: PM_STATUS, fmt: r => { const v = tbp(r); return v === '' ? '' : v <= 1e-9 ? 'Completed' : 'Planned'; },
      cls: r => ({ Completed: 'cf-green', 'On Hold': 'cf-orange', Rescheduled: 'cf-blue', Cancelled: 'cf-grey' })[pmTxt(r.status) || (tbp(r) !== '' && tbp(r) <= 1e-9 ? 'Completed' : '')] || '' },
    { key: 'qty', label: 'Plan Qty (Entered)', type: 'number', w: 88, num: true }
  ]);
}
function masterTab(host, dept) {
  const rows = pmMasterRows(dept).filter(r => pmRange(r) && pmFind(r)).map(r => Object.assign({}, r));
  PM_GRID = sheetGrid(host, Object.assign(pmGridOpts('plan_master', 2), {
    rowCls: r => pmTxt(r.status) === 'Cancelled' ? 'cf-strike' : '',
    cols: masterCols(dept), rows, minRows: 60,
    blank: () => ({ id: uid(), dept, date: '', jc_no: '', notes: '', qty: '' }),
    onEdit: row => { row.jc_no = pmJc(row.jc_no); },
    onDirty: pmCanEdit() ? pmDirty : null, locked: pmLock()
  }));
  PM_SAVE = () => pmStore('plan_master', PM_GRID,
    r => { if (![r.jc_no, r.date, r.notes, r.qty, r.kit, r.status, r.brand, r.merchant, r.article, r.colour, r.category].some(pmHas)) return false;
      return (pmHas(r.jc_no) && r.date && pmHas(r.qty)) ? true : 'bad'; },
    r => Object.assign({ dept, date: r.date || '', jc_no: pmJc(r.jc_no), notes: pmTxt(r.notes), qty: pmHas(r.qty) ? num(r.qty) : '', kit: pmTxt(r.kit), status: pmTxt(r.status) }, pmNameSave(r)));
}

/* ---- the day lock: a Weekly Plan or Daily Actual row can be changed only on the day it was entered (India time);
   after that only the Super Admin may change or delete it. The database enforces the same rule. ---- */
const pmIstDay = iso => { const t = new Date(iso).getTime(); return isNaN(t) ? '' : new Date(t + 330 * 60000).toISOString().slice(0, 10); };
const pmEnteredDay = (col, r) => { const d = Store.get(col, r.id); return d ? pmIstDay(d.created_at || d.updated_at || '') : ''; };
const pmDayLocked = (col, r) => { if (isSuperAdmin()) return false; const d = pmEnteredDay(col, r); return !!d && d < pmIstDay(nowIso()); };
const pmLockMsg = 'Locked — Weekly Plan and Daily Actual rows can be changed or deleted only on the day they are entered. Ask the Super Admin to change an older row.';
const pmLockOpts = col => ({ rowLocked: r => pmDayLocked(col, r), rowLockMsg: pmLockMsg });

/* ---- 2. Weekly Plan ---- */
function weeklyCols() {
  return [
    { key: 'date', label: 'Date', type: 'date', w: 100, cls: r => r.date === todayYmd() ? 'cf-blue' : '' },
    { key: 'jc_no', label: 'Job Card', w: 92, list: 'dlPmJc', cls: pmJcBad }
  ].concat(pmNameCols(), [
    pmAutoCol('Qty', r => { const v = pmWeeklyQty(r); return v === '' ? '' : qtyFmt(v); }, 80, { num: true }),
    { key: 'dept', label: 'Department', w: 104, choices: pmDepts },
    { key: 'kit', label: 'Full Kit', w: 96, choices: PM_KIT, fmt: r => r.jc_no && r.dept ? pmAutoKit(r.jc_no, r.dept) : '', cls: r => pmKitCls(r, r.dept) },
    { key: 'mat_notes', label: 'Material Notes', w: 170, fmt: r => r.jc_no ? pmNotes(r.jc_no) : '' },
    { key: 'notes', label: 'Plan Notes', w: 130 },
    { key: 'qty', label: 'Plan Qty (Entered)', type: 'number', w: 88, num: true }
  ]);
}
function weeklyTab(host) {
  const rows = pmSortRows(wpAll().filter(r => pmRange(r) && pmFind(r, [r.dept]))).map(r => Object.assign({}, r));
  PM_GRID = sheetGrid(host, Object.assign(pmGridOpts('plan_weekly', 2), pmLockOpts('plan_weekly'), {
    cols: weeklyCols(), rows, minRows: 60,
    blank: () => ({ id: uid(), date: '', jc_no: '', dept: '', notes: '', qty: '' }),
    onEdit: row => { row.jc_no = pmJc(row.jc_no); },
    onDirty: pmCanEdit() ? pmDirty : null, locked: pmLock()
  }));
  PM_SAVE = () => pmStore('plan_weekly', PM_GRID,
    r => { if (![r.jc_no, r.date, r.dept, r.notes, r.mat_notes, r.qty, r.kit, r.brand, r.merchant, r.article, r.colour, r.category].some(pmHas)) return false;
      return (pmHas(r.jc_no) && r.date && pmDeptOk(r.dept) && pmHas(r.qty)) ? true : 'bad'; },
    r => Object.assign({ date: r.date || '', jc_no: pmJc(r.jc_no), dept: pmTxt(r.dept).toUpperCase(), notes: pmTxt(r.notes), qty: pmHas(r.qty) ? num(r.qty) : '', kit: pmTxt(r.kit), mat_notes: pmTxt(r.mat_notes) }, pmNameSave(r)));
}

/* ---- 3. Daily Actual ---- */
function dailyCols(rowsOf) {
  // a +Sub row repeats the key of the plan row above it: the plan and its actual live on the first row only
  const isSubRow = row => { const k = daKey(row); if (!k) return false; const same = rowsOf().filter(x => daKey(x) === k); return same.length > 1 && same[0].id !== row.id; };
  const subBad = r => pmHas(r.sub_jc) && !daPlanOf(r);
  const KEY_MSG = 'This row belongs to the plan above — change the date, department or job card on the plan row (the first row of the group); its substitute rows follow.';
  return [
    { key: 'date', label: 'Production Date', type: 'date', w: 110, merge: true, roIf: isSubRow, roMsg: KEY_MSG },
    { key: 'dept', label: 'Department', w: 104, choices: pmDepts, merge: true, roIf: isSubRow, roMsg: KEY_MSG },
    { key: 'jc_no', label: 'Planned Job Card', w: 110, list: 'dlPmJc', merge: true, roIf: isSubRow, roMsg: KEY_MSG },
    pmAutoCol('Planned Article', r => { if (!daKey(r)) return ''; const w = daPlanOf(r); return w ? pmField(w, 'article') : 'Not in plan'; }, 190,
      { merge: true, cls: r => daKey(r) && !daPlanOf(r) ? 'bad' : '' }),
    pmAutoCol('Planned Qty', r => { const w = daPlanOf(r); return w && pmHas(w.qty) ? qtyFmt(w.qty) : ''; }, 92, { num: true, merge: true }),
    { key: 'qty', label: 'Actual Planned Article Qty', type: 'number', w: 120, num: true, merge: true, roIf: r => isSubRow(r) || (!!daKey(r) && !daPlanOf(r) && !pmHas(r.qty)),
      roMsg: 'An actual goes on a Weekly Plan row only — this job card is not planned for this date and department. If another date\'s job card was made, enter it as a substitute on the planned row.',
      cls: r => { if (!pmHas(r.qty) || !daKey(r)) return ''; const w = daPlanOf(r); if (!w) return 'bad'; return num(r.qty) >= num(w.qty) ? 'cf-green' : 'cf-yellow'; } },
    { key: 'sub_jc', label: 'Substitute Job Card', w: 110, list: 'dlPmJc', cls: r => subBad(r) ? 'bad' : '' },
    pmAutoCol('Substitute Article', r => pmHas(r.sub_jc) ? pmLookup(r.sub_jc, 'article', r.dept) : '', 190),
    { key: 'sub_qty', label: 'Substitute Qty', type: 'number', w: 100, num: true, roIf: r => !pmHas(r.sub_jc) && !pmHas(r.sub_qty), roMsg: 'Enter the substitute job card first, then its qty.',
      cls: r => pmHas(r.sub_qty) && !pmHas(r.sub_jc) ? 'bad' : '' },
    pmAutoCol('Spill Qty', r => { const v = pmSpill(r, rowsOf); return v === '' ? '' : qtyFmt(v); }, 84, { num: true, merge: true, cls: r => num(pmSpill(r, rowsOf)) > 0 ? 'bad' : '' }),
    { key: 'reason', label: 'Reason / Remarks', w: 220 },
    { key: '_sub', label: 'Substitute', ro: true, btn: true, w: 104, fmt: r => !daKey(r) ? '' : isSubRow(r) ? '✕ Remove' : '+ Substitute',
      cls: r => daKey(r) && isSubRow(r) ? 'sh-btn-x' : '', onClick: row => {
        if (!daKey(row) || !pmCanEdit()) return;
        if (isSubRow(row) && pmDayLocked('plan_actual', row)) { flash(pmLockMsg, 'err'); return; }
        if (isSubRow(row)) {   // a substitute row added by mistake goes, saved or not
          if (Store.get('plan_actual', row.id)) { Store.del('plan_actual', row.id); audit('plan.substitute_remove', row.jc_no, 'Substitute row removed' + (pmHas(row.sub_jc) ? ': ' + row.sub_jc + ' ' + (row.sub_qty || '') : '')); RES_CACHE.clear(); }
          PM_GRID.removeRow(row); flash('Substitute row removed.'); return;
        }
        const L = PM_GRID.rows(); const k = daKey(row);
        let i = L.findIndex(x => x.id === row.id); if (i < 0) return;
        while (i + 1 < L.length && daKey(L[i + 1]) === k) i++;
        const nr = { id: uid(), date: row.date, dept: row.dept, jc_no: row.jc_no, qty: '', sub_jc: '', sub_qty: '', reason: '', _k: k };
        L.splice(i + 1, 0, nr);
        PM_GRID.redraw(); PM_GRID.select(nr, 'sub_jc'); flash('Substitute row added — type the job card that ran instead, then its qty.');
      } }
  ];
}
function dailyTab(host) {
  const have = new Set(daAll().map(daKey).filter(Boolean));
  // each weekly row shows up here on its own until something is entered against it
  const echo = wpAll().filter(w => w.date && w.dept && w.jc_no && !have.has(daKey(w)))
    .map(w => ({ id: 'da' + w.id, _echo: true, date: w.date, dept: pmTxt(w.dept).toUpperCase(), jc_no: w.jc_no, qty: '', sub_jc: '', sub_qty: '', reason: '' }));
  const flat = pmSortRows(daAll().map(r => Object.assign({}, r)).concat(echo).filter(r => pmRange(r) && pmFind(r, [r.dept, r.sub_jc, r.reason])));
  const groups = new Map(); const rows = [];
  flat.forEach(r => { const k = daKey(r) || ('#' + r.id); r._k = daKey(r); if (!groups.has(k)) { groups.set(k, []); rows.push(groups.get(k)); } groups.get(k).push(r); });
  rows.splice(0, rows.length, ...[].concat(...rows));
  PM_GRID = sheetGrid(host, Object.assign(pmGridOpts('plan_actual', 3), pmLockOpts('plan_actual'), {
    groupKey: daKey,
    cols: dailyCols(() => PM_GRID ? PM_GRID.rows() : rows), rows, minRows: 60,
    blank: () => ({ id: uid(), date: '', dept: '', jc_no: '', qty: '', sub_jc: '', sub_qty: '', reason: '' }),
    onEdit: (row, key) => {
      row.jc_no = pmJc(row.jc_no); row.sub_jc = pmJc(row.sub_jc);
      if (['jc_no', 'dept', 'date'].includes(key) && PM_GRID) {
        const old = row._k; const nk = daKey(row);
        if (old && old !== nk) PM_GRID.rows().forEach(x => { if (x !== row && x._k === old) { ['date', 'dept', 'jc_no'].forEach(f => { if (x[f] !== row[f]) { x[f] = row[f]; PM_GRID.mark(x, f); } }); x._k = nk; } });
        row._k = nk;
      }
      if (['jc_no', 'dept', 'date'].includes(key) && daKey(row) && !daPlanOf(row))
        { flash(esc(row.jc_no) + ' is not in the ' + esc(shDisp(row.date)) + ' ' + esc(pmCap(row.dept)) + ' Weekly Plan. Daily Actual takes planned job cards only — a job card from another date goes as a substitute on the planned row.', 'err'); return; }
      if (!pmHas(row.sub_jc) || !['sub_jc', 'dept', 'jc_no', 'date'].includes(key)) return;
      if (!daPlanOf(row)) flash('A substitute counts only on a row that matches the Weekly Plan (same date, department and job card), so it stays in the planned department.', 'err');
      else if (!pmHasPlan(row.sub_jc, row.dept)) flash(esc(row.sub_jc) + ' is not in the ' + esc(pmCap(row.dept)) + ' plan yet — that is fine. When it is planned, what it made now comes off its plan automatically.');
    },
    onDirty: pmCanEdit() ? pmDirty : null, locked: pmLock()
  }));
  PM_SAVE = () => pmStore('plan_actual', PM_GRID,
    r => {
      const filled = [r.qty, r.sub_jc, r.sub_qty, r.reason].some(pmHas);
      if (r._echo && !filled) return false;   // an untouched weekly echo stays virtual
      if (!filled && ![r.date, r.dept, r.jc_no].some(pmHas)) return false;
      const ok = pmHas(r.jc_no) && r.date && pmDeptOk(r.dept) && daPlanOf(r) && (pmHas(r.sub_jc) === pmHas(r.sub_qty));
      return ok ? true : 'bad';
    },
    r => ({ date: r.date || '', dept: pmTxt(r.dept).toUpperCase(), jc_no: pmTxt(r.jc_no).toUpperCase(), qty: pmHas(r.qty) ? num(r.qty) : '',
      sub_jc: pmTxt(r.sub_jc).toUpperCase(), sub_qty: pmHas(r.sub_qty) ? num(r.sub_qty) : '', reason: pmTxt(r.reason) }));
}

/* ---- 4. Summary: per department ---- */
function summaryHtml() {
  const keys = new Map();
  pmSortRows(daAll().slice()).forEach(r => { const k = daKey(r); if (!k) return; if (!keys.has(k)) keys.set(k, []); keys.get(k).push(r); });
  const spillOf = {};
  keys.forEach(same => { const v = pmSpill(same[0], () => same); if (v !== '') spillOf[norm(same[0].dept)] = r3((spillOf[norm(same[0].dept)] || 0) + v); });
  let tb = 0, tc = 0, td = 0, te = 0;
  const rows = pmDepts().map(d => {
    const planned = r3(wpAll().filter(w => norm(w.dept || '') === norm(d)).reduce((s, w) => s + num(pmWeeklyQty(w)), 0));
    const day = daAll().filter(a => norm(a.dept || '') === norm(d));
    const actual = r3(day.reduce((s, a) => s + pmActQ(a), 0));
    const sub = r3(day.reduce((s, a) => s + pmSubQ(a), 0));
    const sp = spillOf[norm(d)] || 0;
    tb += planned; tc += actual; td += sub; te += sp;
    return { d: pmCap(d), planned, actual, sub, sp };
  });
  const pct = (a, b) => b > 0 ? Math.round(a * 100 / b) + '%' : '0%';
  const pcls = (a, b) => { if (!(b > 0)) return ''; const p = a * 100 / b; return p >= 95 ? ' cf-green' : p >= 80 ? ' cf-yellow' : ' cf-red'; };
  return '<div class="tbl-wrap pm-sheet"><table class="nofilter nopage" style="max-width:900px"><tr><th>Department</th><th class="num">Weekly Planned</th><th class="num">Correct Article Actual</th><th class="num">Substitute Output</th><th class="num">Spill Qty</th><th class="num">Plan Adherence</th><th class="num">Total Output</th></tr>' +
    rows.map(r => '<tr><td><b>' + esc(r.d) + '</b></td><td class="num">' + qtyFmt(r.planned) + '</td><td class="num">' + qtyFmt(r.actual) + '</td><td class="num">' + qtyFmt(r.sub) + '</td><td class="num ' + (r.sp > 0 ? 'late-txt' : '') + '">' + qtyFmt(r.sp) + '</td><td class="num' + pcls(r.actual, r.planned) + '">' + pct(r.actual, r.planned) + '</td><td class="num"><b>' + qtyFmt(r.actual + r.sub) + '</b></td></tr>').join('') +
    '<tr class="tt"><td><b>TOTAL</b></td><td class="num"><b>' + qtyFmt(tb) + '</b></td><td class="num"><b>' + qtyFmt(tc) + '</b></td><td class="num"><b>' + qtyFmt(td) + '</b></td><td class="num"><b>' + qtyFmt(te) + '</b></td><td class="num"><b>' + pct(tc, tb) + '</b></td><td class="num"><b>' + qtyFmt(tc + td) + '</b></td></tr></table></div>';
}

/* ---- 5. Tracker: every job card in the Weekly Plan or run as a substitute ---- */
function trackerHtml() {
  const depts = pmDepts();
  const packDepts = depts.filter(d => norm(d) === 'packing').length ? depts.filter(d => norm(d) === 'packing') : depts.slice(-1);
  const made = (jc, ds) => r3(ds.reduce((s, d) => s + pmMade(jc, d), 0));
  // planned in a department: the master's plan, or the Weekly Plan's when that department has no master row for the job card
  const planned1 = (jc, d) => { const sum = L => r3(L.filter(r => norm(r.dept || '') === norm(d) && norm(r.jc_no) === norm(jc)).reduce((s, r) => s + num(r.qty), 0)); return sum(pmAll()) || sum(wpAll()); };
  const planned = (jc, ds) => r3(ds.reduce((s, d) => s + planned1(jc, d), 0));
  const jcs = Array.from(new Set(wpAll().map(w => pmTxt(w.jc_no).toUpperCase()).concat(daAll().map(a => pmTxt(a.sub_jc).toUpperCase())).filter(Boolean))).sort();
  const q = norm(PM_UI.q);
  const bal = (p, m) => p > 0 ? r3(p - m) : '';
  const rows = jcs.map(jc => {
    const qty = depts.map(d => planned(jc, [d])).find(v => v > 0) || '';
    const cutM = made(jc, ['CUTTING']), cloM = made(jc, ['CLOSING']), pacM = made(jc, packDepts);
    return { jc, brand: pmLookup(jc, 'brand'), article: pmLookup(jc, 'article'), colour: pmLookup(jc, 'colour'), qty,
      cutM, cutB: bal(planned(jc, ['CUTTING']), cutM), cloM, cloB: bal(planned(jc, ['CLOSING']), cloM), pacM, pacB: bal(planned(jc, packDepts), pacM) };
  }).filter(r => !q || [r.jc, r.brand, r.article, r.colour].some(x => norm(x).includes(q)));
  const cell = (v, isBal) => '<td class="num' + (isBal && v !== '' ? (num(v) > 0 ? ' cf-red' : ' cf-green') : '') + '">' + (v === '' ? '' : qtyFmt(v)) + '</td>';
  return '<div class="tbl-wrap pm-sheet"><table><tr><th>Brand</th><th>Job Card No</th><th>Article</th><th>Colour</th><th class="num">Qty</th><th class="num">Total Cutting</th><th class="num">Balance</th><th class="num">Total Closing</th><th class="num">Balance</th><th class="num">Total Packing</th><th class="num">Balance</th></tr>' +
    (rows.length ? rows.map(r => '<tr><td>' + esc(r.brand) + '</td><td><b>' + esc(r.jc) + '</b></td><td>' + esc(r.article) + '</td><td>' + esc(r.colour) + '</td>' +
      cell(r.qty) + cell(r.cutM) + cell(r.cutB, 1) + cell(r.cloM) + cell(r.cloB, 1) + cell(r.pacM) + cell(r.pacB, 1) + '</tr>').join('')
      : '<tr><td colspan="11" class="empty">No job cards in the Weekly Plan yet</td></tr>') + '</table></div>';
}

/* ---- the screen: one thin bar on top, the sheet filling the window, sheet tabs along the bottom ---- */
function pmFit() {
  const h = $('#pmBody'); if (!h) return;
  const tabs = $('#pmTabs'); const top = h.getBoundingClientRect().top + window.scrollY;
  h.style.height = Math.max(260, window.innerHeight - top - (tabs ? tabs.offsetHeight : 0) - 4) + 'px';
}
let PM_FIT_ON = false;
const PM_HID_ID = 'pm_hidden_sheets';
const pmHidden = () => ((Store.get('sheet_rules', PM_HID_ID) || {}).tabs || []).slice();
function pmSetHidden(list, what, tab) {
  const cur = Store.get('sheet_rules', PM_HID_ID) || { id: PM_HID_ID, sheet: '__hidden' };
  Store.put('sheet_rules', Object.assign({}, cur, { tabs: list }));
  audit(what === 'hide' ? 'sheet.hide' : 'sheet.unhide', 'Production Plan', tab);
}
function pmTabMenu(x, y, v, label, allTabs) {
  shClosePops();
  const hid = pmHidden(), can = pmCanEdit();
  const visible = allTabs.filter(t => !hid.includes(t.v));
  const items = [];
  if (v && can) items.push(visible.length > 1 ? '<a data-h="' + esc(v) + '">Hide sheet “' + esc(label) + '”</a>' : '<a class="muted">The last visible sheet cannot be hidden</a>');
  if (hid.length) items.push('<div class="sh-pop-sep"></div><div class="small muted" style="padding:4px 8px">Unhide</div>' +
    hid.map(h => { const t = allTabs.find(a => a.v === h); return t ? (can ? '<a data-u="' + esc(h) + '">' + esc(t.l) + '</a>' : '<a class="muted">' + esc(t.l) + '</a>') : ''; }).join('') +
    (can && hid.length > 1 ? '<a data-u="*"><b>Unhide all</b></a>' : ''));
  if (!can) items.push('<div class="small muted" style="padding:4px 8px">Hiding and unhiding sheets needs edit access to Production.</div>');
  if (!items.length) return;
  const pop = document.createElement('div'); pop.className = 'sh-pop sh-menu'; pop.id = 'shPop';
  pop.innerHTML = items.join('');
  document.body.appendChild(pop);
  pop.style.left = Math.max(8, Math.min(x, window.innerWidth - 280)) + 'px';
  pop.style.top = Math.max(8, Math.min(y - pop.offsetHeight - 4, window.innerHeight - pop.offsetHeight - 8)) + 'px';
  pop.addEventListener('mousedown', ev => {
    const a = ev.target.closest('a[data-h],a[data-u]'); if (!a) return; ev.preventDefault(); shClosePops();
    if (a.dataset.h) { const h = a.dataset.h; pmSetHidden(hid.concat([h]), 'hide', h); if (PM_UI.tab === h) PM_UI.tab = ''; flash('Sheet hidden — right-click any sheet tab to unhide it.'); }
    else { const u = a.dataset.u; pmSetHidden(u === '*' ? [] : hid.filter(x => x !== u), 'unhide', u === '*' ? 'all' : u); if (u !== '*') PM_UI.tab = u; }
    VIEWS.planner.render();
  });
  setTimeout(() => document.addEventListener('mousedown', shOutside), 0);
}
VIEWS.planner = {
  mod: 'production', render(param) {
    // anything typed but not yet saved is saved before the sheet is rebuilt, whatever rebuilds it
    pmFlush();
    const ae = document.activeElement; const hadFocus = !!(ae && ae.closest && ae.closest('#pmBody'));
    const depts = pmDepts();
    const allTabs = depts.map(d => ({ v: d, l: pmCap(d) })).concat([{ v: 'WEEKLY', l: 'Weekly Plan' }, { v: 'DAILY', l: 'Daily Actual' }, { v: 'SUMMARY', l: 'Summary' }, { v: 'TRACKER', l: 'Tracker' }]);
    const hidden = pmHidden();
    let tabs = allTabs.filter(x => !hidden.includes(x.v)); if (!tabs.length) tabs = allTabs;
    if (param && tabs.some(t => norm(t.v) === norm(param))) PM_UI.tab = param.toUpperCase();
    if (!PM_UI.tab || !tabs.some(t => t.v === PM_UI.tab)) PM_UI.tab = tabs[0].v;
    const t = PM_UI.tab; const grid = !['SUMMARY', 'TRACKER'].includes(t);
    PM_GRID = null; PM_SAVE = null;
    const open = typeof mtOpenJcs === 'function' ? mtOpenJcs() : [];
    let h = '<div class="pm-bar">' +
      (grid ? '<span class="small">From</span> <input type="date" id="pmFrom" value="' + esc(PM_UI.from) + '"> <span class="small">To</span> <input type="date" id="pmTo" value="' + esc(PM_UI.to) + '"> ' : '') +
      (t !== 'SUMMARY' ? '<input id="pmQ" placeholder="Find job card, article, brand…" value="' + esc(PM_UI.q) + '" style="width:220px">' : '') +
      '<span class="grow"></span><span id="pmTag" class="small muted"></span> ' +
      (grid ? '<button class="btn" id="pmCfBtn" title="Colour rules">Conditional formatting</button> <button class="btn" onclick="shHelp()" title="F1">Shortcut keys</button> ' : '') +
      '<button class="btn" onclick="window.print()">Print</button></div>';
    if (grid && !pmCanEdit()) h += '<div class="small" style="margin:0 0 6px;padding:7px 10px;background:var(--pending-bg);border:1px solid var(--line);border-radius:5px"><b>View only.</b> You do not have edit access to Production, so this sheet will not take typing. Ask the Super Admin for access.</div>';
    h += '<datalist id="dlPmJc">' + open.map(j => '<option value="' + esc(j.no) + '">' + esc((j.brand || '') + ' · ' + (j.article || '') + (j.colour ? ' · ' + j.colour : '')) + '</option>').join('') + '</datalist>';
    h += '<div id="pmBody" class="pm-body">' + (t === 'SUMMARY' ? summaryHtml() : t === 'TRACKER' ? trackerHtml() : '') + '</div>';
    h += '<div id="pmTabs" class="pm-tabs">' + tabs.map(x => '<button data-pmt="' + esc(x.v) + '" class="pm-tab' + (x.v === t ? ' on' : '') + '" title="Right-click to hide or unhide sheets">' + esc(x.l) + '</button>').join('') +
      (hidden.filter(v => allTabs.some(a => a.v === v)).length ? '<button class="pm-tab pm-tab-hid" data-pmhid title="Unhide sheets">' + hidden.filter(v => allTabs.some(a => a.v === v)).length + ' hidden ▴</button>' : '') +
      (grid ? '<span class="pm-hint">▾ filter · Ctrl+Z undo · Ctrl+Shift+L clear filters · grey cells fill themselves · saves automatically</span>' : '') + '</div>';
    const m = setMain(h);
    pmFit();   // the sheet needs its height before it is drawn, so a kept scroll position can be restored
    if (grid) {
      const host = $('#pmBody', m);
      if (depts.includes(t)) masterTab(host, t); else if (t === 'WEEKLY') weeklyTab(host); else dailyTab(host);
      if (hadFocus && PM_GRID) PM_GRID.focus();
    }
    pmFit();
    if (!PM_FIT_ON) { PM_FIT_ON = true; window.addEventListener('resize', pmFit); }
    m.addEventListener('click', e => {
      if (e.target.closest('#pmCfBtn')) { pmRulesDialog(''); return; }
      const hb = e.target.closest('[data-pmhid]'); if (hb) { const r = hb.getBoundingClientRect(); pmTabMenu(r.left, r.top, '', '', allTabs); return; }
      const b = e.target.closest('[data-pmt]'); if (!b) return;
      pmFlush();
      PM_UI.tab = b.dataset.pmt; VIEWS.planner.render();
    });
    m.addEventListener('contextmenu', e => {
      const b = e.target.closest('[data-pmt]'); if (!b) return; e.preventDefault();
      const r = b.getBoundingClientRect(); pmTabMenu(e.clientX, r.top, b.dataset.pmt, b.textContent, allTabs);
    });
    m.addEventListener('change', e => {
      if (e.target.id === 'pmFrom') { PM_UI.from = e.target.value; VIEWS.planner.render(); }
      else if (e.target.id === 'pmTo') { PM_UI.to = e.target.value; VIEWS.planner.render(); }
    });
    let tm; m.addEventListener('input', e => {
      if (e.target.id !== 'pmQ') return;
      clearTimeout(tm); tm = setTimeout(() => { pmFlush(); PM_UI.q = e.target.value; VIEWS.planner.render(); const i = $('#pmQ'); if (i) { i.focus(); i.selectionStart = i.value.length; } }, 350);
    });
  }
};
