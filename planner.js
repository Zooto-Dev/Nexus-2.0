/* Nexus 2.0 — Production Planner: the department masters, exactly as the planning sheet works.
   One tab per department. Every row is one job card planned on one date for that department.
   Yellow in the sheet = you type it here: Plan Date, Job Card, Line, Notes, Plan Qty.
   Blue in the sheet = it works itself out here: Order date, Brand, Merchant, Article, Colour,
   Category, Dispatch date, To Be Plan, Full Kit and Plan Status.
   The grid behaves like the sheet: arrow keys and Enter move, Ctrl+D copies the cell above,
   and a block copied out of Excel pastes straight in. */
'use strict';

const PM_UI = { dept: '', q: '', from: '', to: '' };
const pmAll = () => Store.all('plan_master').filter(r => !r.cancelled);
const pmDepts = () => (typeof lpLines === 'function' ? lpLines() : ['CUTTING', 'CLOSING', 'MOULDING', 'SLIDER', 'SHOES', 'PACKING']);
const pmDept = () => PM_UI.dept || pmDepts()[0] || 'CUTTING';
const pmCanEdit = () => can('production', 'edit');

function pmOrderOf(jc) {
  const j = jcBy(jc); if (!j) return {};
  return Store.all('orders').find(o => (o.lines || []).some(l => norm(l.jc_no) === norm(jc))) || {};
}
// what the sheet pulls in from the customer order the moment a job card number is typed
function pmInfo(jc) {
  const j = jcBy(jc); if (!j) return null;
  const o = pmOrderOf(jc); const l = (o.lines || []).find(x => norm(x.jc_no) === norm(jc)) || {};
  return {
    j, order_date: o.order_date || '', brand: j.brand || o.brand || o.customer_name || '',
    merchant: ((o.extra || {}).merchant || o.merchant || o.created_by || ''),
    article: j.article || l.article || '', colour: j.colour || l.colour || '',
    category: j.category || o.category || '', qty: num(l.qty) || 0,
    dispatch: (typeof lpDispatch === 'function' ? lpDispatch(j) : '') || o.po_expiry_date || ''
  };
}
// Full Kit: the sheet had this typed by hand — here it comes from the kit itself
function pmFullKit(jc, dept) {
  const j = jcBy(jc); if (!j || typeof kitProcRows !== 'function') return '';
  const rows = kitProcRows(j).filter(r => norm(r.process) === norm(dept));
  if (!rows.length) return '';
  const short = rows.filter(r => r.short > 1e-9).length;
  return short ? short + ' of ' + rows.length + ' short' : 'Ready';
}
// what this row still has to produce: its plan qty, less whatever production already ate beyond the rows above it
function pmDone(jc, dept) {
  return r3(Store.all('line_actuals').filter(a => norm(a.dept || a.line || '') === norm(dept))
    .reduce((s, a) => s + (norm(a.jc_no) === norm(jc) ? num(a.qty) : 0) + (norm(a.sub_jc || '') === norm(jc) ? num(a.sub_qty) : 0), 0));
}
function pmToBePlan(row, rowsAbove) {
  const q = num(row.qty); if (!row.jc_no || q <= 0) return '';
  const prior = rowsAbove.reduce((s, r) => s + num(r.qty), 0);
  return r3(q - Math.min(q, Math.max(0, pmDone(row.jc_no, row.dept) - prior)));
}
function pmStatus(row, tbp) {
  if (!row.jc_no || num(row.qty) <= 0) return '';
  if (tbp === '' ) return '';
  if (tbp <= 1e-9) return 'Done';
  return tbp < num(row.qty) - 1e-9 ? 'Running' : 'Planned';
}

/* ---- rows on screen ---- */
function pmRows() {
  const d = pmDept(); const q = norm(PM_UI.q);
  let rows = pmAll().filter(r => norm(r.dept) === norm(d));
  if (PM_UI.from) rows = rows.filter(r => !r.date || r.date >= PM_UI.from);
  if (PM_UI.to) rows = rows.filter(r => !r.date || r.date <= PM_UI.to);
  if (q) rows = rows.filter(r => { const i = pmInfo(r.jc_no) || {}; return [r.jc_no, i.brand, i.article, i.colour, r.notes].some(x => norm(x || '').includes(q)); });
  return rows.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.at || '').localeCompare(String(b.at || '')));
}
function pmBlank(dept) { return { id: uid(), dept, date: '', jc_no: '', line: '', notes: '', qty: '', _new: true }; }

function pmRowHtml(r, seen) {
  const i = r.jc_no ? pmInfo(r.jc_no) : null;
  const above = seen[norm(r.jc_no)] || [];
  const tbp = i ? pmToBePlan(r, above) : '';
  if (r.jc_no) (seen[norm(r.jc_no)] = above).push(r);
  const kit = r.jc_no ? pmFullKit(r.jc_no, r.dept) : '';
  const bad = r.jc_no && !i;
  const auto = v => '<td class="pm-auto">' + (v ? esc(v) : '') + '</td>';
  return '<tr data-pm="' + esc(r.id) + '"' + (bad ? ' class="pm-bad"' : '') + '>' +
    '<td><input data-p="date" type="date" value="' + esc(r.date || '') + '"></td>' +
    auto(i && i.order_date ? fmtD(i.order_date) : '') +
    '<td><input data-p="jc_no" list="dlPmJc" value="' + esc(r.jc_no || '') + '" placeholder="ZF-0000"></td>' +
    auto(i ? i.brand : bad ? 'job card nahi mila' : '') + auto(i ? i.merchant : '') + auto(i ? i.article : '') +
    auto(i ? i.colour : '') + auto(i ? i.category : '') +
    '<td class="num pm-auto">' + (tbp === '' ? '' : qtyFmt(tbp)) + '</td>' +
    auto(i && i.dispatch ? fmtD(i.dispatch) : '') +
    '<td><input data-p="line" value="' + esc(r.line || '') + '" style="width:80px"></td>' +
    '<td class="pm-auto' + (kit && kit !== 'Ready' ? ' late-txt' : kit ? ' ok-txt' : '') + '">' + esc(kit) + '</td>' +
    '<td><input data-p="notes" value="' + esc(r.notes || '') + '" style="min-width:160px"></td>' +
    '<td class="pm-auto">' + esc(pmStatus(r, tbp)) + '</td>' +
    '<td><input data-p="qty" type="number" min="0" step="1" class="right" value="' + esc(r.qty === '' || r.qty == null ? '' : r.qty) + '" style="width:90px"></td>' +
    '<td>' + (pmCanEdit() ? '<button class="btn ghost sm danger" data-act="pm-del" data-id="' + esc(r.id) + '">×</button>' : '') + '</td></tr>';
}

VIEWS.planner = {
  mod: 'production', render(param) {
    const depts = pmDepts();
    if (param && depts.some(d => norm(d) === norm(param))) PM_UI.dept = param.toUpperCase();
    if (!PM_UI.dept || !depts.some(d => norm(d) === norm(PM_UI.dept))) PM_UI.dept = depts[0] || 'CUTTING';
    const edit = pmCanEdit();
    const rows = pmRows(); const seen = {};
    const open = (typeof mtOpenJcs === 'function' ? mtOpenJcs() : []);

    let h = '<div class="toolbar">' + seg('pmd', depts.map(d => ({ v: d, l: d.charAt(0) + d.slice(1).toLowerCase() })), PM_UI.dept) + '</div>';
    h += '<div class="toolbar"><span class="small">From</span> <input type="date" id="pmFrom" value="' + esc(PM_UI.from) + '"> <span class="small">To</span> <input type="date" id="pmTo" value="' + esc(PM_UI.to) + '">' +
      ' <input id="pmQ" placeholder="Find job card, article, brand…" value="' + esc(PM_UI.q) + '" style="width:230px"><span class="grow"></span>' +
      (edit ? '<button class="btn" data-act="pm-row">+ Row</button> <button class="btn" data-act="pm-rows10">+ 10 rows</button> <button class="btn primary" data-act="pm-save">Save</button>' : '') +
      ' <button class="btn" onclick="window.print()">Print</button></div>';
    h += '<datalist id="dlPmJc">' + open.map(j => '<option value="' + esc(j.no) + '">' + esc((j.brand || '') + ' · ' + (j.article || '') + (j.colour ? ' · ' + j.colour : '')) + '</option>').join('') + '</datalist>';
    h += '<div class="tbl-wrap"><table class="pmgrid nofilter nopage" id="pmTbl"><tr>' +
      ['Plan Date', 'Order date', 'Job Card', 'Brand', 'Merchant', 'Article', 'Colour', 'Catagory', 'To Be Plan', 'Dispatch date', 'Line', 'Full Kit', 'Material / Planning Notes', 'Plan Status', 'Plan Qty (Entered)', '']
        .map((t, n) => '<th' + (n === 8 || n === 14 ? ' class="num"' : '') + '>' + t + '</th>').join('') + '</tr>' +
      rows.map(r => pmRowHtml(r, seen)).join('') +
      (edit ? pmRowHtml(pmBlank(PM_UI.dept), seen) : '') + '</table></div>';
    const tot = rows.reduce((s, r) => s + num(r.qty), 0);
    h += '<div class="small" style="margin-top:8px"><b>' + rows.length + '</b> row(s) · Plan Qty total <b>' + qtyFmt(tot) + '</b>' +
      '<span class="muted"> · peele khaane type karne ke liye, neele khud bharte hain · Enter se niche, Ctrl+D se upar wali value, Excel se seedha paste</span></div>';

    const m = setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'pmd') { PM_UI.dept = e.detail; VIEWS.planner.render(); } });
    if (!edit) return;
    const tbl = $('#pmTbl', m);
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'pmFrom') { PM_UI.from = t.value; VIEWS.planner.render(); }
      else if (t.id === 'pmTo') { PM_UI.to = t.value; VIEWS.planner.render(); }
    });
    let tm; m.addEventListener('input', e => {
      if (e.target.id === 'pmQ') { clearTimeout(tm); tm = setTimeout(() => { PM_UI.q = e.target.value; VIEWS.planner.render(); const i = $('#pmQ'); if (i) { i.focus(); i.selectionStart = i.value.length; } }, 350); return; }
      const tr = e.target.closest('tr[data-pm]'); if (!tr) return;
      if (e.target.dataset.p === 'jc_no') pmRefreshRow(tr);
      if (tr === tbl.lastElementChild && pmRowFilled(tr)) tbl.insertAdjacentHTML('beforeend', pmRowHtml(pmBlank(PM_UI.dept), {}));
    });
    excelGrid(tbl, { rowSel: 'tr[data-pm]', addRow: () => tbl.insertAdjacentHTML('beforeend', pmRowHtml(pmBlank(PM_UI.dept), {})), importText: pmPaste });
  }
};
const pmRowFilled = tr => Array.from(tr.querySelectorAll('input')).some(i => String(i.value).trim() !== '');
// the moment a job card number lands in the cell, the blue columns fill themselves
function pmRefreshRow(tr) {
  const jc = $('[data-p="jc_no"]', tr).value.trim();
  const i = jc ? pmInfo(jc) : null; const tds = tr.querySelectorAll('td');
  const set = (n, v) => { if (tds[n]) tds[n].textContent = v || ''; };
  tr.classList.toggle('pm-bad', !!jc && !i);
  set(1, i && i.order_date ? fmtD(i.order_date) : '');
  set(3, i ? i.brand : jc ? 'job card nahi mila' : ''); set(4, i ? i.merchant : ''); set(5, i ? i.article : '');
  set(6, i ? i.colour : ''); set(7, i ? i.category : '');
  set(9, i && i.dispatch ? fmtD(i.dispatch) : '');
  const kit = jc && i ? pmFullKit(jc, PM_UI.dept) : '';
  if (tds[11]) { tds[11].textContent = kit; tds[11].className = 'pm-auto' + (kit && kit !== 'Ready' ? ' late-txt' : kit ? ' ok-txt' : ''); }
}
// a block copied out of the sheet: Plan Date, Job Card, Line, Notes, Plan Qty are read, the rest is worked out
function pmPaste(txt) {
  const tbl = $('#pmTbl'); if (!tbl) return;
  const lines = String(txt).replace(/\r/g, '').split('\n').filter(x => x.trim() !== '');
  const head = /plan\s*date|job\s*card/i.test(lines[0] || '') ? lines.shift() : null;
  const cols = head ? head.split(/\t|,/).map(x => norm(x)) : null;
  const pick = (cells, names, fallback) => {
    if (cols) { const i = cols.findIndex(c => names.some(n => c.includes(n))); if (i >= 0) return (cells[i] || '').trim(); }
    return (cells[fallback] || '').trim();
  };
  let n = 0;
  lines.forEach(ln => {
    const c = ln.split('\t').length > 1 ? ln.split('\t') : ln.split(',');
    const jc = pick(c, ['job card'], 2); if (!jc && !pick(c, ['plan date'], 0)) return;
    const r = pmBlank(PM_UI.dept);
    r.date = pmDate(pick(c, ['plan date'], 0)); r.jc_no = jc.toUpperCase();
    r.line = pick(c, ['line'], 10); r.notes = pick(c, ['notes'], 12);
    r.qty = num(String(pick(c, ['plan qty', 'qty'], 14)).replace(/,/g, '')) || '';
    tbl.insertAdjacentHTML('beforeend', pmRowHtml(r, {})); n++;
  });
  flash(n + ' row(s) pasted — check them and press Save.');
}
// the sheet writes dates every which way: 2026-12-08, 08/12/2026, 8 Dec 2026
function pmDate(s) {
  s = String(s || '').trim(); if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0'); }
  const d = new Date(s); return isNaN(d) ? '' : ymdOf(d);
}

ACTIONS['pm-row'] = () => { const t = $('#pmTbl'); if (t) { t.insertAdjacentHTML('beforeend', pmRowHtml(pmBlank(PM_UI.dept), {})); const r = t.lastElementChild.querySelector('input'); if (r) r.focus(); } };
ACTIONS['pm-rows10'] = () => { const t = $('#pmTbl'); if (!t) return; for (let i = 0; i < 10; i++) t.insertAdjacentHTML('beforeend', pmRowHtml(pmBlank(PM_UI.dept), {})); };
ACTIONS['pm-del'] = el => {
  if (!pmCanEdit()) return; const id = el.dataset.id; const live = Store.get('plan_master', id);
  const tr = el.closest('tr'); if (tr) tr.remove();
  if (live) { Store.del('plan_master', id); audit('plan.del', live.dept + ' ' + (live.date || ''), live.jc_no + ' × ' + qtyFmt(live.qty)); RES_CACHE.clear(); }
};
ACTIONS['pm-save'] = () => {
  if (!pmCanEdit()) return;
  const tbl = $('#pmTbl'); if (!tbl) return;
  const keep = new Set(); let saved = 0, bad = 0;
  $$('tr[data-pm]', tbl).forEach(tr => {
    const g = k => { const i = $('[data-p="' + k + '"]', tr); return i ? i.value.trim() : ''; };
    const jc = g('jc_no').toUpperCase(), date = g('date'), qty = num(g('qty'));
    if (!jc && !date && !g('notes') && !qty) return;
    if (!jc || !date) { bad++; tr.classList.add('pm-bad'); return; }
    if (!jcBy(jc)) { bad++; tr.classList.add('pm-bad'); return; }
    const id = tr.dataset.pm; keep.add(id);
    const cur = Store.get('plan_master', id) || { id };
    Store.put('plan_master', Object.assign(cur, { dept: PM_UI.dept, date, jc_no: jc, line: g('line'), notes: g('notes'), qty }));
    saved++;
  });
  pmAll().filter(r => norm(r.dept) === norm(PM_UI.dept) && !keep.has(r.id) && $('tr[data-pm="' + r.id + '"]', tbl)).forEach(r => Store.del('plan_master', r.id));
  audit('plan.save', PM_UI.dept, saved + ' row(s)');
  RES_CACHE.clear();
  flash(saved + ' row(s) saved' + (bad ? ' · ' + bad + ' row(s) need a Plan Date and a job card that exists' : '') + '.', bad ? 'err' : '');
  VIEWS.planner.render();
};
