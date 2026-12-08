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

/* ---- the sheet ---- */
function pmRows() {
  const d = pmDept(); const q = norm(PM_UI.q);
  let rows = pmAll().filter(r => norm(r.dept) === norm(d));
  if (PM_UI.from) rows = rows.filter(r => !r.date || r.date >= PM_UI.from);
  if (PM_UI.to) rows = rows.filter(r => !r.date || r.date <= PM_UI.to);
  if (q) rows = rows.filter(r => { const i = pmInfo(r.jc_no) || {}; return [r.jc_no, i.brand, i.article, i.colour, r.notes].some(x => norm(x || '').includes(q)); });
  return rows.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.at || '').localeCompare(String(b.at || '')));
}
const pmBlank = () => ({ id: uid(), dept: pmDept(), date: '', jc_no: '', line: '', notes: '', qty: '', _new: true });
const pmI = r => (r._i && norm(r._i.no) === norm(r.jc_no)) ? r._i : (r._i = Object.assign({ no: r.jc_no }, pmInfo(r.jc_no) || {}));

// every row above this one with the same job card, so To Be Plan can take them off
function pmAbove(row) {
  const all = pmRows(); const i = all.indexOf(row);
  return all.slice(0, i < 0 ? all.length : i).filter(x => norm(x.jc_no) === norm(row.jc_no));
}
function pmCols() {
  const auto = (key, fn, w) => ({ key, label: key, ro: true, w: w || 100, fmt: fn });
  return [
    { key: 'date', label: 'Plan Date', type: 'date', w: 104 },
    Object.assign(auto('Order date', r => r.jc_no && pmI(r).order_date ? shDisp(pmI(r).order_date) : '', 96)),
    { key: 'jc_no', label: 'Job Card', w: 92, list: 'dlPmJc', cls: r => r.jc_no && !jcBy(r.jc_no) ? 'bad' : '' },
    auto('Brand', r => r.jc_no ? pmI(r).brand : '', 108),
    auto('Merchant', r => r.jc_no ? pmI(r).merchant : '', 90),
    auto('Article', r => r.jc_no ? pmI(r).article : '', 190),
    auto('Colour', r => r.jc_no ? pmI(r).colour : '', 118),
    auto('Catagory', r => r.jc_no ? pmI(r).category : '', 96),
    Object.assign(auto('To Be Plan', r => { const v = pmToBePlan(r, pmAbove(r)); return v === '' ? '' : qtyFmt(v); }, 84), { num: true }),
    auto('Dispatch date', r => r.jc_no && pmI(r).dispatch ? shDisp(pmI(r).dispatch) : '', 102),
    { key: 'line', label: 'Line', w: 70 },
    Object.assign(auto('Full Kit', r => r.jc_no ? pmFullKit(r.jc_no, r.dept || pmDept()) : '', 92),
      { cls: r => { const k = r.jc_no ? pmFullKit(r.jc_no, r.dept || pmDept()) : ''; return k && k !== 'Ready' ? 'bad' : ''; } }),
    { key: 'notes', label: 'Material / Planning Notes', w: 210 },
    auto('Plan Status', r => pmStatus(r, pmToBePlan(r, pmAbove(r))), 88),
    { key: 'qty', label: 'Plan Qty (Entered)', type: 'number', w: 110, num: true }
  ];
}

let PM_GRID = null, PM_T = null;
function pmSave() {
  if (!pmCanEdit() || !PM_GRID) return;
  const keep = new Set(); let saved = 0, bad = 0;
  PM_GRID.rows().forEach(r => {
    const jc = String(r.jc_no || '').trim().toUpperCase();
    if (!jc && !r.date && !String(r.notes || '').trim() && !num(r.qty)) return;
    if (!jc || !r.date || !jcBy(jc)) { bad++; return; }
    r.jc_no = jc; keep.add(r.id);
    const cur = Store.get('plan_master', r.id) || { id: r.id };
    Store.put('plan_master', Object.assign(cur, { dept: pmDept(), date: r.date, jc_no: jc, line: String(r.line || '').trim(), notes: String(r.notes || '').trim(), qty: num(r.qty) }));
    saved++;
  });
  const onScreen = new Set(PM_GRID.rows().map(x => x.id));
  pmAll().filter(x => norm(x.dept) === norm(pmDept()) && onScreen.has(x.id) && !keep.has(x.id)).forEach(x => Store.del('plan_master', x.id));
  RES_CACHE.clear();
  const tag = $('#pmTag'); if (tag) tag.textContent = saved + ' row(s) saved' + (bad ? ' · ' + bad + ' adhoori' : '') + ' · ' + fmtDT(nowIso());
}
const pmDirty = () => { clearTimeout(PM_T); const tag = $('#pmTag'); if (tag) tag.textContent = 'saving…'; PM_T = setTimeout(pmSave, 700); };

VIEWS.planner = {
  mod: 'production', render(param) {
    const depts = pmDepts();
    if (param && depts.some(d => norm(d) === norm(param))) PM_UI.dept = param.toUpperCase();
    if (!PM_UI.dept || !depts.some(d => norm(d) === norm(PM_UI.dept))) PM_UI.dept = depts[0] || 'CUTTING';
    const edit = pmCanEdit();
    const open = (typeof mtOpenJcs === 'function' ? mtOpenJcs() : []);

    let h = '<div class="toolbar">' + seg('pmd', depts.map(d => ({ v: d, l: d.charAt(0) + d.slice(1).toLowerCase() })), PM_UI.dept) + '</div>' +
      '<div class="toolbar"><span class="small">From</span> <input type="date" id="pmFrom" value="' + esc(PM_UI.from) + '"> <span class="small">To</span> <input type="date" id="pmTo" value="' + esc(PM_UI.to) + '">' +
      ' <input id="pmQ" placeholder="Find job card, article, brand…" value="' + esc(PM_UI.q) + '" style="width:220px"><span class="grow"></span>' +
      '<span id="pmTag" class="small muted"></span> <button class="btn" onclick="window.print()">Print</button></div>' +
      '<datalist id="dlPmJc">' + open.map(j => '<option value="' + esc(j.no) + '">' + esc((j.brand || '') + ' · ' + (j.article || '') + (j.colour ? ' · ' + j.colour : '')) + '</option>').join('') + '</datalist>' +
      '<div id="pmHost"></div>' +
      '<div class="small muted" style="margin-top:6px">Har column ke \u25be se filter aur sort \u00b7 date sirf DD/MM/YYYY, qty sirf number \u00b7 Ctrl+Z se undo \u00b7 grey khaane khud bharte hain · type karte hi chalu · F2 ya double click se andar · Tab daayein, Enter niche · Shift+arrow se range · Ctrl+C aur Ctrl+V Excel ke saath · kone ka chhota chaukor niche kheencho · Delete se khaali · apne aap save hota hai</div>';

    const m = setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'pmd') { pmSave(); PM_UI.dept = e.detail; VIEWS.planner.render(); } });
    const rows = pmRows().map(r => Object.assign({}, r));
    PM_GRID = sheetGrid($('#pmHost', m), {
      cols: pmCols(), rows, blank: pmBlank, minRows: 60,
      onEdit: (row, key) => { if (key === 'jc_no') { row.jc_no = String(row.jc_no || '').toUpperCase(); row._i = null; } },
      onDirty: edit ? pmDirty : null
    });
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'pmFrom') { PM_UI.from = t.value; VIEWS.planner.render(); }
      else if (t.id === 'pmTo') { PM_UI.to = t.value; VIEWS.planner.render(); }
    });
    let tm; m.addEventListener('input', e => {
      if (e.target.id !== 'pmQ') return;
      clearTimeout(tm); tm = setTimeout(() => { PM_UI.q = e.target.value; VIEWS.planner.render(); const i = $('#pmQ'); if (i) { i.focus(); i.selectionStart = i.value.length; } }, 350);
    });
  }
};
