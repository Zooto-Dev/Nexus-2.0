/* Nexus 2.0 — Production Planner: the whole planning workbook, every sheet a real spreadsheet.
   Tabs: one master per department (the live monthly plan the material dates read),
   Weekly Plan (the frozen week, one row per date + department + job card),
   Daily Actual (what really ran: correct article qty, substitute job card and qty, spill),
   Summary (per department: planned, actual, substitute, spill, adherence) and
   Tracker (per job card: planned qty and what every stage has done).
   The old Line Plan board is gone: planning happens here. */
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

function pmOrderOf(jc) {
  const j = jcBy(jc); if (!j) return {};
  return Store.all('orders').find(o => (o.lines || []).some(l => norm(l.jc_no) === norm(jc))) || {};
}
function pmInfo(jc) {
  const j = jcBy(jc); if (!j) return null;
  const o = pmOrderOf(jc); const l = (o.lines || []).find(x => norm(x.jc_no) === norm(jc)) || {};
  return {
    j, brand: j.brand || o.brand || o.customer_name || '', merchant: ((o.extra || {}).merchant || o.merchant || o.created_by || ''),
    article: j.article || l.article || '', colour: j.colour || l.colour || '', category: j.category || o.category || '', qty: num(l.qty) || 0
  };
}
function pmFullKit(jc, dept) {
  const j = jcBy(jc); if (!j || typeof kitProcRows !== 'function') return '';
  const rows = kitProcRows(j).filter(r => norm(r.process) === norm(dept));
  if (!rows.length) return '';
  const short = rows.filter(r => r.short > 1e-9).length;
  return short ? short + ' of ' + rows.length + ' short' : 'Ready';
}
// what production has already made for a job card in one department: correct article plus substitute
const pmSubQ = a => (a.sub_jc && daPlanOf(a)) ? num(a.sub_qty) : 0;
const pmHasPlan = (jc, dept) => wpAll().concat(pmAll()).some(r => norm(r.jc_no) === norm(jc) && norm(r.dept || '') === norm(dept));
function pmDone(jc, dept) {
  return r3(daAll().filter(a => norm(a.dept || '') === norm(dept))
    .reduce((s, a) => s + (norm(a.jc_no) === norm(jc) ? num(a.qty) : 0) + (norm(a.sub_jc || '') === norm(jc) ? pmSubQ(a) : 0), 0));
}
function pmToBePlan(row, rowsAbove) {
  const q = num(row.qty); if (!row.jc_no || q <= 0) return '';
  const prior = rowsAbove.reduce((s, r) => s + num(r.qty), 0);
  return r3(q - Math.min(q, Math.max(0, pmDone(row.jc_no, row.dept) - prior)));
}
function pmStatus(row, tbp) {
  if (!row.jc_no || num(row.qty) <= 0 || tbp === '') return '';
  if (tbp <= 1e-9) return 'Done';
  return tbp < num(row.qty) - 1e-9 ? 'Running' : 'Planned';
}
// the sheet's Material Notes rollup: each department's latest master note for the job card, same notes grouped
function pmNotes(jc) {
  const map = new Map();
  pmDepts().forEach(d => {
    const rs = pmAll().filter(r => norm(r.dept) === norm(d) && norm(r.jc_no) === norm(jc) && String(r.notes || '').trim() !== '');
    if (!rs.length) return;
    const note = String(rs[rs.length - 1].notes).trim();
    if (!map.has(note)) map.set(note, []);
    map.get(note).push(pmCap(d));
  });
  return Array.from(map.entries()).map(([n, ds]) => ds.join('/') + ': ' + n).join(' | ');
}

/* ---- shared grid plumbing: one grid on screen, saved as cells are left ---- */
let PM_GRID = null, PM_T = null, PM_SAVE = null;
const pmDirty = () => { clearTimeout(PM_T); const tag = $('#pmTag'); if (tag) tag.textContent = 'saving…'; PM_T = setTimeout(() => { if (PM_SAVE) PM_SAVE(); }, 700); };
function pmTag(saved, bad) {
  const base = saved + ' row(s) saved' + (bad ? ' · ' + bad + ' adhoori (laal cell baad mein theek kar lena, data saved hai)' : '') + ' · ' + fmtDT(nowIso());
  const tag = $('#pmTag'); if (tag) tag.textContent = base;
  let tries = 0;
  const check = () => {
    const t2 = $('#pmTag'); if (!t2) return;
    const stuck = (typeof RETRY_Q !== 'undefined' && RETRY_Q.size) || 0;
    const pend = typeof pendingWrites !== 'undefined' ? pendingWrites : 0;
    if (stuck) t2.innerHTML = '<span class="late-txt"><b>Dhyan do:</b> ' + stuck + ' row cloud tak nahi pahunchi — internet ya login check karo, page band mat karo</span>';
    else if (pend > 0 && tries < 10) { t2.textContent = base + ' · cloud mein ja raha hai…'; tries++; setTimeout(check, 1500); }
    else if (!pend) t2.textContent = base + ' · cloud mein saved';
  };
  setTimeout(check, 1500);
}
function pmStore(col, rowsOnGrid, want, make) {
  // want(r) → false: not worth saving yet · 'bad': wrong · true: save; make(r) → the stored document
  const keep = new Set(); let saved = 0, bad = 0;
  rowsOnGrid.forEach(r => {
    const w = want(r);
    if (w === false) return;
    if (w === 'bad') bad++;
    keep.add(r.id);
    const cur = Store.get(col, r.id) || { id: r.id };
    Store.put(col, Object.assign(cur, make(r)));
    saved++;
  });
  const onScreen = new Set(rowsOnGrid.map(x => x.id));
  // a row still on screen but no longer wanted (cleared by the user) is the only one deleted
  Store.all(col).filter(x => onScreen.has(x.id) && !keep.has(x.id)).forEach(x => Store.del(col, x.id));
  RES_CACHE.clear(); pmTag(saved, bad);
}
const pmRange = r => (!PM_UI.from || !r.date || r.date >= PM_UI.from) && (!PM_UI.to || !r.date || r.date <= PM_UI.to);
const pmFind = (r, extra) => { const q = norm(PM_UI.q); if (!q) return true; const i = pmInfo(r.jc_no) || {}; return [r.jc_no, i.brand, i.article, i.colour, r.notes].concat(extra || []).some(x => norm(x || '').includes(q)); };
const pmSortRows = L => L.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.at || a.id || '').localeCompare(String(b.at || b.id || '')));

/* ---- 1. the department masters ---- */
function pmOverCols() {
  const ov = (key, label, fn, w) => ({ key, label, w, fmt: fn });
  return [
    ov('brand', 'Brand', r => r.jc_no && pmInfo(r.jc_no) ? pmInfo(r.jc_no).brand : r.jc_no && !jcBy(r.jc_no) ? 'job card nahi mila' : '', 108),
    ov('merchant', 'Merchant', r => r.jc_no && pmInfo(r.jc_no) ? pmInfo(r.jc_no).merchant : '', 88),
    ov('article', 'Article', r => r.jc_no && pmInfo(r.jc_no) ? pmInfo(r.jc_no).article : '', 190),
    ov('colour', 'Colour', r => r.jc_no && pmInfo(r.jc_no) ? pmInfo(r.jc_no).colour : '', 110),
    ov('category', 'Catagory', r => r.jc_no && pmInfo(r.jc_no) ? pmInfo(r.jc_no).category : '', 90)
  ];
}
const pmOverSave = r => ({ brand: String(r.brand || '').trim(), merchant: String(r.merchant || '').trim(), article: String(r.article || '').trim(), colour: String(r.colour || '').trim(), category: String(r.category || '').trim() });
function masterCols(dept) {
  const auto = (label, fn, w, x) => Object.assign({ key: label, label, ro: true, w: w || 100, fmt: fn }, x || {});
  const above = row => { const L = pmSortRows(pmAll().filter(r => norm(r.dept) === norm(dept))); const i = L.findIndex(x => x.id === row.id); return L.slice(0, i < 0 ? L.length : i).filter(x => norm(x.jc_no) === norm(row.jc_no)); };
  return [
    { key: 'date', label: 'Plan Date', type: 'date', w: 100 },
    { key: 'jc_no', label: 'Job Card', w: 92, list: 'dlPmJc', cls: r => r.jc_no && !jcBy(r.jc_no) ? 'bad' : '' }
  ].concat(pmOverCols(), [
    auto('To Be Plan', r => { const v = pmToBePlan(r, above(r)); return v === '' ? '' : qtyFmt(v); }, 84, { num: true }),
    auto('Full Kit', r => r.jc_no ? pmFullKit(r.jc_no, dept) : '', 92, { cls: r => { const k = r.jc_no ? pmFullKit(r.jc_no, dept) : ''; return k && k !== 'Ready' ? 'bad' : ''; } }),
    { key: 'notes', label: 'Material / Planning Notes', w: 210 },
    auto('Plan Status', r => pmStatus(r, pmToBePlan(r, above(r))), 84),
    { key: 'qty', label: 'Plan Qty (Entered)', type: 'number', w: 108, num: true }
  ]);
}
function masterTab(m, dept) {
  const rows = pmSortRows(pmAll().filter(r => norm(r.dept) === norm(dept) && pmRange(r) && pmFind(r))).map(r => Object.assign({}, r));
  PM_GRID = sheetGrid($('#pmHost', m), {
    cols: masterCols(dept), rows, minRows: 60,
    blank: () => ({ id: uid(), dept, date: '', jc_no: '', notes: '', qty: '' }),
    onEdit: row => { row.jc_no = pmJc(row.jc_no); },
    onDirty: pmCanEdit() ? pmDirty : null,
    locked: pmCanEdit() ? '' : 'Ye sheet aapke liye sirf dekhne ki hai — type kiya hua save nahi hota.'
  });
  PM_SAVE = () => pmStore('plan_master', PM_GRID.rows(),
    r => { const typed = [r.jc_no, r.date, r.notes, r.qty, r.brand, r.merchant, r.article, r.colour, r.category].some(v => String(v == null ? '' : v).trim() !== ''); if (!typed) return false; const jc = String(r.jc_no || '').trim(); return (jc && r.date && jcBy(jc)) ? true : 'bad'; },
    r => Object.assign({ dept, date: r.date || '', jc_no: pmJc(r.jc_no), notes: String(r.notes || '').trim(), qty: num(r.qty) }, pmOverSave(r)));
}

/* ---- 2. Weekly Plan: the frozen week, exactly the sheet's columns ---- */
function weeklyCols() {
  const auto = (label, fn, w, x) => Object.assign({ key: label, label, ro: true, w: w || 100, fmt: fn }, x || {});
  const above = row => { const L = pmSortRows(wpAll().slice()); const i = L.findIndex(x => x.id === row.id); return L.slice(0, i < 0 ? L.length : i).filter(x => norm(x.jc_no) === norm(row.jc_no) && norm(x.dept || '') === norm(row.dept || '')); };
  const sub = (jc, dept) => r3(daAll().filter(a => norm(a.dept || '') === norm(dept) && norm(a.sub_jc || '') === norm(jc)).reduce((s, a) => s + pmSubQ(a), 0));
  const wq = row => { const q = num(row.qty); if (!row.jc_no || !row.dept || q <= 0) return ''; const prior = above(row).reduce((s, r) => s + num(r.qty), 0); return r3(q - Math.min(q, Math.max(0, sub(row.jc_no, row.dept) - prior))); };
  return [
    { key: 'date', label: 'Date', type: 'date', w: 100 },
    { key: 'jc_no', label: 'Job Card', w: 92, list: 'dlPmJc', cls: r => r.jc_no && !jcBy(r.jc_no) ? 'bad' : '' }
  ].concat(pmOverCols(), [
    auto('Qty', r => { const v = wq(r); return v === '' ? '' : qtyFmt(v); }, 80, { num: true }),
    { key: 'dept', label: 'Department', w: 104, list: 'dlPmDept', cls: r => r.dept && !pmDeptOk(r.dept) ? 'bad' : '' },
    auto('Full Kit', r => r.jc_no && r.dept && pmDeptOk(r.dept) ? pmFullKit(r.jc_no, r.dept) : '', 92, { cls: r => { const k = r.jc_no && r.dept && pmDeptOk(r.dept) ? pmFullKit(r.jc_no, r.dept) : ''; return k && k !== 'Ready' ? 'bad' : ''; } }),
    { key: 'mat_notes', label: 'Material Notes', w: 220, fmt: r => r.jc_no ? pmNotes(r.jc_no) : '' },
    { key: 'notes', label: 'Plan Notes', w: 160 },
    { key: 'qty', label: 'Plan Qty (Entered)', type: 'number', w: 108, num: true }
  ]);
}
function weeklyTab(m) {
  const rows = pmSortRows(wpAll().filter(r => pmRange(r) && pmFind(r, [r.dept]))).map(r => Object.assign({}, r));
  PM_GRID = sheetGrid($('#pmHost', m), {
    cols: weeklyCols(), rows, minRows: 60,
    blank: () => ({ id: uid(), date: '', jc_no: '', dept: '', notes: '', qty: '' }),
    onEdit: row => { row.jc_no = pmJc(row.jc_no); row.dept = String(row.dept || '').toUpperCase(); },
    onDirty: pmCanEdit() ? pmDirty : null,
    locked: pmCanEdit() ? '' : 'Ye sheet aapke liye sirf dekhne ki hai — type kiya hua save nahi hota.'
  });
  PM_SAVE = () => pmStore('plan_weekly', PM_GRID.rows(),
    r => { const typed = [r.jc_no, r.date, r.dept, r.notes, r.mat_notes, r.qty, r.brand, r.merchant, r.article, r.colour, r.category].some(v => String(v == null ? '' : v).trim() !== ''); if (!typed) return false; const jc = String(r.jc_no || '').trim(); return (jc && r.date && jcBy(jc) && pmDeptOk(r.dept)) ? true : 'bad'; },
    r => Object.assign({ date: r.date || '', jc_no: pmJc(r.jc_no), dept: String(r.dept || '').trim().toUpperCase(), notes: String(r.notes || '').trim(), qty: num(r.qty), mat_notes: String(r.mat_notes || '').trim() }, pmOverSave(r)));
}

/* ---- 3. Daily Actual: the sheet's exact logic — planned from the weekly row, spill on the key's first row ---- */
const daKey = r => (r.date && r.dept && r.jc_no) ? r.date + '|' + norm(r.dept) + '|' + norm(r.jc_no) : '';
function pmArtOf(jc) {
  if (!jc) return '';
  const i = pmInfo(jc); if (i && String(i.article || '').trim()) return i.article;
  const hit = wpAll().concat(pmAll()).filter(r => norm(r.jc_no) === norm(jc) && String(r.article || '').trim() !== '');
  return hit.length ? hit[hit.length - 1].article : '';
}
const daPlanOf = r => daKey(r) ? wpAll().find(w => w.date === r.date && norm(w.dept || '') === norm(r.dept) && norm(w.jc_no) === norm(r.jc_no)) || null : null;
function dailyCols(allRows) {
  const auto = (label, fn, w, x) => Object.assign({ key: label, label, ro: true, w: w || 100, fmt: fn }, x || {});
  // a +Sub row repeats the key of the plan row above it: the plan, and its actual, live on the first row only
  const isSubRow = row => { const k = daKey(row); if (!k) return false; const same = allRows().filter(x => daKey(x) === k); return same.length > 1 && same[0].id !== row.id; };
  const spill = row => {
    const k = daKey(row); if (!k) return '';
    const same = allRows().filter(x => daKey(x) === k);
    if (!same.length || same[0].id !== row.id) return '';
    const w = daPlanOf(row); if (!w) return '';
    if (!same.some(x => String(x.qty === 0 ? '0' : x.qty || '').trim() !== '' || String(x.sub_qty === 0 ? '0' : x.sub_qty || '').trim() !== '')) return '';
    const got = same.reduce((s, x) => s + num(x.qty) + num(x.sub_qty), 0);
    return r3(Math.max(0, num(w.qty) - got));
  };
  return [
    { key: 'date', label: 'Production Date', type: 'date', w: 110 },
    { key: 'dept', label: 'Department', w: 104, list: 'dlPmDept', cls: r => r.dept && !pmDeptOk(r.dept) ? 'bad' : '' },
    { key: 'jc_no', label: 'Planned Job Card', w: 110, list: 'dlPmJc', cls: r => r.jc_no && !jcBy(r.jc_no) ? 'bad' : '' },
    auto('Planned Article', r => { if (!r.jc_no) return ''; if (isSubRow(r)) return '↳ upar wale plan ka substitute'; const w = daPlanOf(r); if (!w) return daKey(r) ? 'Plan mein nahi' : ''; return String(w.article || '').trim() || pmArtOf(r.jc_no); }, 180,
      { cls: r => daKey(r) && !daPlanOf(r) ? 'bad' : '' }),
    auto('Planned Qty', r => { if (isSubRow(r)) return ''; const w = daPlanOf(r); return w ? qtyFmt(w.qty) : ''; }, 92, { num: true }),
    { key: 'qty', label: 'Actual Planned Article Qty', type: 'number', w: 120, num: true, roIf: isSubRow, roMsg: 'Ye substitute row hai — planned article ka actual upar wali (pehli) row mein bharo.' },
    { key: 'sub_jc', label: 'Substitute Job Card', w: 110, list: 'dlPmJc', cls: r => r.sub_jc && (!daPlanOf(r) || !pmHasPlan(r.sub_jc, r.dept)) ? 'bad' : '' },
    auto('Substitute Article', r => r.sub_jc ? (pmArtOf(r.sub_jc) || 'Not found') : '', 180),
    { key: 'sub_qty', label: 'Substitute Qty', type: 'number', w: 100, num: true },
    auto('Spill Qty', r => { const v = spill(r); return v === '' ? '' : qtyFmt(v); }, 84, { num: true, cls: r => num(spill(r)) > 0 ? 'bad' : '' }),
    { key: 'reason', label: 'Reason / Remarks', w: 220 },
    { key: '_sub', label: '', ro: true, btn: true, w: 54, fmt: r => daKey(r) ? '+Sub' : '', onClick: row => {
        if (!daKey(row) || !pmCanEdit()) return;
        const L = PM_GRID.rows(); const i = L.findIndex(x => x.id === row.id); if (i < 0) return;
        L.splice(i + 1, 0, { id: uid(), date: row.date, dept: row.dept, jc_no: row.jc_no, qty: '', sub_jc: '', sub_qty: '', reason: '' });
        PM_GRID.redraw(); flash('Nayi substitute row jud gayi — sirf Substitute Job Card aur Qty bharo.');
      } }
  ];
}
function dailyTab(m) {
  const have = new Set(daAll().map(daKey).filter(Boolean));
  const echo = wpAll().filter(w => w.date && w.dept && w.jc_no && !have.has(w.date + '|' + norm(w.dept) + '|' + norm(w.jc_no)))
    .map(w => ({ id: 'da' + w.id, _echo: true, date: w.date, dept: String(w.dept).toUpperCase(), jc_no: w.jc_no, qty: '', sub_jc: '', sub_qty: '', reason: '' }));
  const rows = pmSortRows(daAll().map(r => Object.assign({}, r)).concat(echo).filter(r => pmRange(r) && pmFind(r, [r.dept, r.sub_jc, r.reason])));
  PM_GRID = sheetGrid($('#pmHost', m), {
    cols: dailyCols(() => PM_GRID ? PM_GRID.rows() : rows), rows, minRows: 60,
    blank: () => ({ id: uid(), date: '', dept: '', jc_no: '', qty: '', sub_jc: '', sub_qty: '', reason: '' }),
    onEdit: (row, key) => {
      row.jc_no = pmJc(row.jc_no); row.sub_jc = pmJc(row.sub_jc); row.dept = String(row.dept || '').toUpperCase();
      if (!row.sub_jc || !['sub_jc', 'dept', 'jc_no', 'date'].includes(key)) return;
      if (!daPlanOf(row)) flash('Substitute tabhi ginega jab ye row Weekly Plan se match kare (same date, department, job card) — department plan wala hi rahega.', 'err');
      else if (!pmHasPlan(row.sub_jc, row.dept)) flash(esc(row.sub_jc) + ' ka ' + esc(pmCap(row.dept)) + ' mein koi plan nahi — substitute usi department mein chalega jisme plan hai.', 'err');
    },
    onDirty: pmCanEdit() ? pmDirty : null,
    locked: pmCanEdit() ? '' : 'Ye sheet aapke liye sirf dekhne ki hai — type kiya hua save nahi hota.'
  });
  PM_SAVE = () => pmStore('plan_actual', PM_GRID.rows(),
    r => { const jc = String(r.jc_no || '').trim();
      const filled = [r.qty, r.sub_qty].some(v => String(v === 0 ? '0' : v == null ? '' : v).trim() !== '') || String(r.sub_jc || '').trim() !== '' || String(r.reason || '').trim() !== '';
      if (r._echo && !filled) return false;   // an untouched weekly echo stays virtual
      if (!filled && ![r.date, r.dept, r.jc_no].some(v => String(v == null ? '' : v).trim() !== '')) return false;
      return (jc && r.date && pmDeptOk(r.dept) && (jcBy(jc) || daPlanOf(r)) && (!String(r.sub_jc || '').trim() || pmHasPlan(r.sub_jc, r.dept))) ? true : 'bad'; },
    r => ({ date: r.date || '', dept: String(r.dept || '').trim().toUpperCase(), jc_no: String(r.jc_no || '').trim().toUpperCase(), qty: r.qty === '' || r.qty == null ? '' : num(r.qty),
      sub_jc: String(r.sub_jc || '').trim().toUpperCase(), sub_qty: r.sub_qty === '' ? '' : num(r.sub_qty), reason: String(r.reason || '').trim() }));
}

/* ---- 4. Summary: the sheet's totals per department ---- */
function summaryHtml() {
  const spillAll = {};   // spill per dept, computed the sheet's way: per key, planned less everything made
  const keys = new Map();
  daAll().forEach(r => { const k = daKey(r); if (!k) return; if (!keys.has(k)) keys.set(k, []); keys.get(k).push(r); });
  keys.forEach((same, k) => {
    const dept = k.split('|')[1]; const w = daPlanOf(same[0]); if (!w) return;
    if (!same.some(x => String(x.qty === 0 ? '0' : x.qty || '').trim() !== '' || String(x.sub_qty === 0 ? '0' : x.sub_qty || '').trim() !== '')) return;
    const got = same.reduce((s, x) => s + num(x.qty) + num(x.sub_qty), 0);
    spillAll[dept] = r3((spillAll[dept] || 0) + Math.max(0, num(w.qty) - got));
  });
  let tb = 0, tc = 0, td = 0, te = 0;
  const rows = pmDepts().map(d => {
    const planned = r3(wpAll().filter(w => norm(w.dept || '') === norm(d)).reduce((s, w) => s + num(w.qty), 0));
    const actual = r3(daAll().filter(a => norm(a.dept || '') === norm(d)).reduce((s, a) => s + num(a.qty), 0));
    const sub = r3(daAll().filter(a => norm(a.dept || '') === norm(d)).reduce((s, a) => s + pmSubQ(a), 0));
    const sp = spillAll[norm(d)] || 0;
    tb += planned; tc += actual; td += sub; te += sp;
    return { d: pmCap(d), planned, actual, sub, sp };
  });
  const pct = (a, b) => b > 0 ? Math.round(a * 100 / b) + '%' : '0%';
  return '<div class="tbl-wrap" style="max-width:900px"><table class="nofilter nopage"><tr><th>Department</th><th class="num">Weekly Planned</th><th class="num">Correct Article Actual</th><th class="num">Substitute Output</th><th class="num">Spill Qty</th><th class="num">Plan Adherence</th><th class="num">Total Output</th></tr>' +
    rows.map(r => '<tr><td><b>' + esc(r.d) + '</b></td><td class="num">' + qtyFmt(r.planned) + '</td><td class="num">' + qtyFmt(r.actual) + '</td><td class="num">' + qtyFmt(r.sub) + '</td><td class="num ' + (r.sp > 0 ? 'late-txt' : '') + '">' + qtyFmt(r.sp) + '</td><td class="num">' + pct(r.actual, r.planned) + '</td><td class="num"><b>' + qtyFmt(r.actual + r.sub) + '</b></td></tr>').join('') +
    '<tr class="tt"><td><b>TOTAL</b></td><td class="num"><b>' + qtyFmt(tb) + '</b></td><td class="num"><b>' + qtyFmt(tc) + '</b></td><td class="num"><b>' + qtyFmt(td) + '</b></td><td class="num"><b>' + qtyFmt(te) + '</b></td><td class="num"><b>' + pct(tc, tb) + '</b></td><td class="num"><b>' + qtyFmt(tc + td) + '</b></td></tr></table></div>';
}

/* ---- 5. Tracker: per job card, planned and done at every stage ---- */
function trackerHtml() {
  const made = (jc, depts) => r3(daAll().filter(a => depts.some(d => norm(a.dept || '') === norm(d)))
    .reduce((s, a) => s + (norm(a.jc_no) === norm(jc) ? num(a.qty) : 0) + (norm(a.sub_jc || '') === norm(jc) ? pmSubQ(a) : 0), 0));
  const planned = (jc, depts) => r3(pmAll().filter(r => depts.some(d => norm(r.dept) === norm(d)) && norm(r.jc_no) === norm(jc)).reduce((s, r) => s + num(r.qty), 0));
  const packDepts = pmDepts().filter(d => !['CUTTING', 'CLOSING'].includes(norm(d).toUpperCase()));
  const jcs = Array.from(new Set(pmAll().map(r => norm(r.jc_no)).filter(Boolean)));
  const q = norm(PM_UI.q);
  const rows = jcs.map(k => {
    const r0 = pmAll().find(r => norm(r.jc_no) === k); const jc = r0.jc_no.toUpperCase();
    const i = pmInfo(jc) || {};
    const typed = k2 => { const hit = pmAll().filter(r => norm(r.jc_no) === k && String(r[k2] || '').trim() !== ''); return hit.length ? hit[hit.length - 1][k2] : ''; };
    i.brand = i.brand || typed('brand'); i.article = i.article || typed('article'); i.colour = i.colour || typed('colour');
    const qty = pmDepts().map(d => planned(jc, [d])).find(v => v > 0) || '';
    const cutP = planned(jc, ['CUTTING']), cutM = made(jc, ['CUTTING']);
    const cloP = planned(jc, ['CLOSING']), cloM = made(jc, ['CLOSING']);
    const pacP = planned(jc, packDepts), pacM = made(jc, packDepts);
    return { jc, brand: i.brand || '', article: i.article || '', colour: i.colour || '', qty, cutM, cutB: cutP > 0 ? r3(cutP - cutM) : '', cloM, cloB: cloP > 0 ? r3(cloP - cloM) : '', pacM, pacB: pacP > 0 ? r3(pacP - pacM) : '' };
  }).filter(r => !q || [r.jc, r.brand, r.article, r.colour].some(x => norm(x).includes(q)))
    .sort((a, b) => String(a.jc).localeCompare(String(b.jc)));
  const cell = (v, bal) => '<td class="num' + (bal && num(v) > 0 ? ' late-txt' : '') + '">' + (v === '' ? '' : qtyFmt(v)) + '</td>';
  return '<div class="tbl-wrap"><table><tr><th>Brand</th><th>Job Card No</th><th>Article</th><th>Colour</th><th class="num">Qty</th><th class="num">Total Cutting</th><th class="num">Balance</th><th class="num">Total Closing</th><th class="num">Balance</th><th class="num">Total Packing</th><th class="num">Balance</th></tr>' +
    (rows.length ? rows.map(r => '<tr><td>' + esc(r.brand) + '</td><td><b>' + esc(r.jc) + '</b></td><td>' + esc(r.article) + '</td><td>' + esc(r.colour) + '</td>' +
      cell(r.qty) + cell(r.cutM) + cell(r.cutB, 1) + cell(r.cloM) + cell(r.cloB, 1) + cell(r.pacM) + cell(r.pacB, 1) + '</tr>').join('')
      : '<tr><td colspan="11" class="empty">Masters mein abhi koi job card nahi</td></tr>') + '</table></div>';
}

/* ---- the screen ---- */
VIEWS.planner = {
  mod: 'production', render(param) {
    const depts = pmDepts();
    const tabs = depts.map(d => ({ v: d, l: pmCap(d) })).concat([{ v: 'WEEKLY', l: 'Weekly Plan' }, { v: 'DAILY', l: 'Daily Actual' }, { v: 'SUMMARY', l: 'Summary' }, { v: 'TRACKER', l: 'Tracker' }]);
    if (param && tabs.some(t => norm(t.v) === norm(param))) PM_UI.tab = param.toUpperCase();
    if (!PM_UI.tab || !tabs.some(t => t.v === PM_UI.tab)) PM_UI.tab = depts[0] || 'CUTTING';
    const t = PM_UI.tab; const grid = !['SUMMARY', 'TRACKER'].includes(t);
    PM_GRID = null; PM_SAVE = null;
    const open = (typeof mtOpenJcs === 'function' ? mtOpenJcs() : []);
    let h = '<div class="toolbar">' + seg('pmd', tabs, t) + '</div>';
    if (t !== 'SUMMARY') h += '<div class="toolbar">' +
      (grid ? '<span class="small">From</span> <input type="date" id="pmFrom" value="' + esc(PM_UI.from) + '"> <span class="small">To</span> <input type="date" id="pmTo" value="' + esc(PM_UI.to) + '"> ' : '') +
      '<input id="pmQ" placeholder="Find job card, article, brand…" value="' + esc(PM_UI.q) + '" style="width:220px"><span class="grow"></span><span id="pmTag" class="small muted"></span> <button class="btn" onclick="window.print()">Print</button></div>';
    h += '<datalist id="dlPmJc">' + open.map(j => '<option value="' + esc(j.no) + '">' + esc((j.brand || '') + ' · ' + (j.article || '') + (j.colour ? ' · ' + j.colour : '')) + '</option>').join('') + '</datalist>' +
      '<datalist id="dlPmDept">' + depts.map(d => '<option value="' + esc(d) + '">').join('') + '</datalist>';
    h += t === 'SUMMARY' ? summaryHtml() : t === 'TRACKER' ? trackerHtml() : '<div id="pmHost"></div>';
    if (grid) h += '<div class="small muted" style="margin-top:6px">Har column ke ▾ se filter aur sort · date DD/MM/YYYY, qty sirf number · Ctrl+Z undo · Ctrl+Arrow se data ke kinare tak · Ctrl+Shift+L se filter saaf · grey khaane khud bharte hain · apne aap save hota hai</div>';
    if (grid && !pmCanEdit()) h = h.replace('<div id="pmHost">', '<div class="small" style="margin:0 0 6px;padding:7px 10px;background:var(--pending-bg);border:1px solid var(--line);border-radius:5px"><b>Sirf dekhne ke liye.</b> Aapke paas Production edit ka adhikar nahi hai, isliye is sheet mein type nahi hoga. Adhikar Super Admin se khulwao.</div><div id="pmHost">');
    const m = setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'pmd') { if (PM_SAVE) { clearTimeout(PM_T); PM_SAVE(); } PM_UI.tab = e.detail; VIEWS.planner.render(); } });
    if (grid) {
      if (depts.includes(t)) masterTab(m, t); else if (t === 'WEEKLY') weeklyTab(m); else dailyTab(m);
      m.addEventListener('change', e => {
        if (e.target.id === 'pmFrom') { PM_UI.from = e.target.value; VIEWS.planner.render(); }
        else if (e.target.id === 'pmTo') { PM_UI.to = e.target.value; VIEWS.planner.render(); }
      });
    }
    let tm; m.addEventListener('input', e => {
      if (e.target.id !== 'pmQ') return;
      clearTimeout(tm); tm = setTimeout(() => { PM_UI.q = e.target.value; VIEWS.planner.render(); const i = $('#pmQ'); if (i) { i.focus(); i.selectionStart = i.value.length; } }, 350);
    });
  }
};
