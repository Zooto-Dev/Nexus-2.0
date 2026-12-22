/* Nexus 2.0 — Task Setup: ONE place for the doer, TAT and conditions of every task.
   - Nexus activities (PA_DEFS): settings.act_doer / act_tat / act_mode
   - Auto tasks (TASK_DEFS + any new autoDoer kind): settings.act_doer / act_tat
   - FMS steps (every live process): written into the process spec (same as FMS Builder → Save)
   - Tasks whose doer is picked on the document itself are listed read-only.
   NEW AUTO TASK? call autoTask(title, autoDoer('<kind>', fallback), days, { kind: '<kind>', … }) and add the kind
   to TASK_DEFS; an unlisted kind still shows up here on its own once autoDoer has seen it or a task carries it. */
'use strict';

// tasks raised automatically by Nexus: kind → label, area, start, default due (days), hard-coded fallback, automatic doer rule
const TASK_DEFS = [
  { k: 'ppt', l: 'Packaging PPT upload', area: 'Orders', start: 'Order punched for an article without a PPT', due: 3, auto: 'Junior merchant of the brand (CDB)' },
  { k: 'debit_note', l: 'Debit Note', area: 'After GRN', start: 'GRN saved with reject / short', due: 0, fb: 'ACCOUNTS' },
  { k: 'tally_entry', l: 'Tally Entry', area: 'After GRN', start: 'Every GRN saved', due: 1, fb: 'ACCOUNTS' },
  { k: 'issue_balance', l: 'Issue balance', area: 'Store', start: 'Short issue, rest tomorrow', due: 1, fb: 'STORE' },
  { k: 'stock_adj', l: 'Stock adjustment approval', area: 'Store', start: 'Stock adjustment entered', due: 0, fb: 'STORE' },
  { k: 'kit_plan', l: 'Kit planning', area: 'Kit', start: 'Job card process coming up', due: 0, fb: 'PPC' },
  { k: 'kit_build', l: 'Kit build', area: 'Kit', start: 'Kit planned', due: 1, fb: 'STORE' },
  { k: 'kit_approve', l: 'Kit approval', area: 'Kit', start: 'Kit built', due: 0, fb: 'PPC' },
  { k: 'kit_return', l: 'Kit return', area: 'Kit', start: 'Job card closed / kit broken', due: 0, fb: 'STORE' },
  { k: 'borrow_due', l: 'Borrow: material due back', area: 'Borrow', start: 'Lender job card about to run', due: 0, fb: 'PURCHASE' },
  { k: 'borrow_late', l: 'Borrow: vendor late', area: 'Borrow', start: 'PO late while a job card waits', due: 0, fb: 'PURCHASE' },
  { k: 'borrow_lost', l: 'Borrow: buy again', area: 'Borrow', start: 'Borrowed PO dropped', due: 0, fb: 'PURCHASE' }
];
// tasks whose doer is picked by a person on the document — shown so the list is complete, not editable here
const TASK_PER_DOC = [
  { l: 'Material inwarding follow-up', start: 'PO approved', tat: 'PO expected date', doer: 'Same as Material Inwarding' },
  { l: 'Dispatch: make invoice', start: 'Dispatch report made', tat: 'Same day', doer: 'Picked on the dispatch report' },
  { l: 'Dispatch: fill pending details', start: 'Invoice made', tat: 'Same day', doer: 'Picked on the dispatch report' },
  { l: 'Sample approval', start: 'Sample received at the gate', tat: 'Same day', doer: 'Person who asked for the sample' },
  { l: 'Delegated task', start: 'Task delegated', tat: 'Date given', doer: 'Picked when delegating' },
  { l: 'MOM action point', start: 'MOM saved', tat: 'Date given', doer: 'Picked in the MOM' },
  { l: 'CEO decision', start: 'Decision saved', tat: 'Target date', doer: 'Owner picked in the decision' },
  { l: 'Checklist task', start: 'As scheduled', tat: 'As scheduled', doer: 'Set on each checklist task' },
  { l: 'Raised ticket', start: 'Ticket assigned', tat: 'Critical 4 hours · High 1 day · Normal 2 days · Low 3 days', doer: 'Picked when assigning the ticket' }
];
const TASK_DOC_KINDS = ['dsp_invoice', 'dsp_details', 'sample_approve', 'po_inw', 'ea', 'mom', 'decision'];
// activities that have an automatic doer: picking a person makes it fixed; the setup person is the fallback otherwise
const ACT_AUTO = { inward: 'Person who raised the PO', swatch: 'Merchant of the brand (CDB)', ppt: 'Junior merchant of the brand (CDB)' };
ACT_FIELD.ppt = 'brand';
// the backup row of an automatic doer, in plain words
const ACT_AUTO_FB = { inward: 'PO raiser has no Nexus login', swatch: 'Brand has no merchant in the CDB', ppt: 'Brand has no merchant in the CDB' };
const TASK_SEEN = new Set();
const actMode = k => ((settings().act_mode || {})[k] === 'fixed' ? 'fixed' : 'auto');
const actFixed = k => !!ACT_AUTO[k] && actMode(k) === 'fixed';
function actDef(k) { const d = actRules(k).find(x => !x.field); return d ? d.doer : ''; }
// a condition rule (field value → doer) wins over everything but an amendment
function actCond(k, val) { if (!ACT_FIELD[k] || !val) return ''; const r = actRules(k).find(x => x.field && norm(x.value) === norm(val)); return r ? r.doer : ''; }
// due days of an auto task: Task Setup TAT, else what the code asked for
function taskDue(k, days) { const t = k && !paDef(k) && (settings().act_tat || {})[k]; return t && t.value != null && t.value !== '' ? num(t.value) : days; }
const taskDef = k => TASK_DEFS.find(d => d.k === k);
const tsHuman = k => String(k).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
function taskKinds() {
  const known = new Set(TASK_DEFS.map(d => d.k).concat(PA_DEFS.map(d => d.k), TASK_DOC_KINDS));
  const extra = new Set(Array.from(TASK_SEEN));
  Store.all('checklist').forEach(t => { if (t.auto && t.kind) extra.add(t.kind); });
  return TASK_DEFS.concat(Array.from(extra).filter(k => !known.has(k)).sort().map(k => ({ k, l: tsHuman(k), area: 'Other', start: 'Raised by Nexus', due: 0, fb: '' })));
}

/* ---------- screen ---------- */
const TS_UI = { area: 'act' };
const TS_UNITS = [['hours', 'Working hours'], ['days', 'Working days'], ['by', 'Same day, by this time (17.5 = 17:30)']];
function tsUnitSel(attrs, val, units, dis) { return '<select ' + attrs + (dis ? ' disabled' : '') + '>' + units.map(([v, l]) => '<option value="' + v + '"' + (v === val ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>'; }
function tsDoerSel(attrs, val, autoLbl, ph, dis) {
  return '<select ' + attrs + (dis ? ' disabled' : '') + '>' + (autoLbl ? '<option value="__auto"' + (val === '__auto' ? ' selected' : '') + '>Automatic: ' + esc(autoLbl) + '</option>' : '') +
    doerOpts(allDoers(), val === '__auto' ? '' : val, ph || 'Not set') + '</select>';
}
// one flat row: task | starts when | TAT if | TAT | unit | doer if | doer | action
function tsRow(first, task, start, tIf, tVal, tUnit, dIf, dCell, act) {
  return '<tr' + (first ? ' class="bomfirst"' : '') + '><td><b>' + esc(task) + '</b></td><td>' + esc(start || '') + '</td><td>' + esc(tIf || '') + '</td><td>' + (tVal || '') + '</td><td>' + (tUnit || '') + '</td><td>' + esc(dIf || '') + '</td><td>' + (dCell || '') + '</td><td class="nowrap">' + (act || '') + '</td></tr>';
}
const TS_HEAD = '<tr><th>Task</th><th>Starts when</th><th>TAT applies</th><th class="num">TAT</th><th>Unit</th><th>Doer applies</th><th>Doer</th><th></th></tr>';
function tsZip(task, start, tats, doers, act) {
  const n = Math.max(tats.length, doers.length, 1); let h = '';
  for (let i = 0; i < n; i++) { const t = tats[i] || {}, d = doers[i] || {}; h += tsRow(i === 0, task, t.start != null ? t.start : start, t.if, t.val, t.unit, d.if, d.cell, i === 0 ? act : d.act); }
  return h;
}
// doer rows of one activity / auto task: conditions, then the default, then the fallback of an automatic doer
function tsDoerRows(k, fb, ed) {
  const out = []; const f = ACT_FIELD[k]; const auto = ACT_AUTO[k];
  if (k === 'swatch') return [{ if: 'Always', cell: tsDoerSel('data-ts="mode" data-k="swatch"', actFixed('swatch') ? actDef('swatch') : '__auto', auto, '', !ed) }];
  actRules(k).filter(r => r.field).forEach((r, i) => out.push({ if: tsHuman(r.field) + ' is ' + r.value, cell: tsDoerSel('data-ts="cond" data-k="' + k + '" data-v="' + esc(r.value) + '"', r.doer, '', '', !ed), act: ed ? '<button class="btn sm" data-act="ts-delcond" data-k="' + k + '" data-v="' + esc(r.value) + '">Remove</button>' : '' }));
  const els = out.length ? 'Otherwise' : 'Always';
  if (auto) {
    out.push({ if: els, cell: tsDoerSel('data-ts="mode" data-k="' + k + '"', actFixed(k) ? actDef(k) : '__auto', auto, '', !ed) });
    if (!actFixed(k)) out.push({ if: ACT_AUTO_FB[k] || 'Automatic finds nobody', cell: tsDoerSel('data-ts="def" data-k="' + k + '"', actDef(k), '', 'Nobody (no task)', !ed) });
  } else out.push({ if: els, cell: tsDoerSel('data-ts="def" data-k="' + k + '"', actDef(k), '', fb ? 'Not set (goes to ' + fb + ')' : 'Not set', !ed) });
  return out;
}
const tsAddBtn = (k, ed) => ed && ACT_FIELD[k] && k !== 'swatch' ? '<button class="btn sm" data-act="ts-addcond" data-k="' + k + '">+ Condition</button>' : '';

function tsActHtml() {
  const ed = isAdminRole(); let h = '';
  PA_DEFS.forEach(d => { const t = paTat(d.k);
    h += tsZip(d.l, PA_START[d.k], [{ if: 'Always', val: '<input class="qty right" type="number" min="0" step="any" data-ts="tat" data-k="' + d.k + '" value="' + esc(t.value) + '"' + (ed ? '' : ' disabled') + '>', unit: tsUnitSel('data-ts="unit" data-k="' + d.k + '"', t.unit, TS_UNITS, !ed) }], tsDoerRows(d.k, '', ed), tsAddBtn(d.k, ed)); });
  return h;
}
function tsAutoHtml() {
  const ed = isAdminRole(); let h = '';
  taskKinds().forEach(d => { const v = taskDue(d.k, d.due);
    h += tsZip(d.l, d.start, [{ if: 'Always', val: '<input class="qty right" type="number" min="0" step="1" data-ts="tat" data-k="' + d.k + '" value="' + esc(v) + '"' + (ed ? '' : ' disabled') + '>', unit: tsUnitSel('disabled', 'days', [['days', 'Days']], true) }], tsDoerRows(d.k, d.fb, ed), tsAddBtn(d.k, ed)); });
  return h;
}
function tsDocHtml() { return TASK_PER_DOC.map(d => tsRow(true, d.l, d.start, 'Always', esc(d.tat), '', 'Always', esc(d.doer), '')).join(''); }

/* ---------- FMS steps ---------- */
function tsWithSpec(spec, fn) { const o = B.draft; B.draft = spec; try { return fn(); } finally { B.draft = o; } }
const tsTrigs = st => (Array.isArray(st.trigger) ? st.trigger : [st.trigger]).filter(Boolean);
function tsFmsHtml(p) {
  const ed = can('builder', 'edit'); const spec = p.spec || {}; let h = '';
  tsWithSpec(spec, () => (spec.steps || []).forEach(st => {
    const tats = tsTrigs(st).map((t, i) => {
      const step = t.step && spec.steps.find(s => s.id === t.step);
      const start = t.type === 'instanceStart' ? 'Order punch' : t.type === 'afterStep' ? 'After "' + (step ? step.name : t.step) + '"' : t.type === 'beforeDate' ? 'Before ' + fieldLabel(t.field) : t.type === 'afterDate' ? 'After ' + fieldLabel(t.field) : 'On ' + fieldLabel(t.field);
      const tt = t.tat || st.tat; const at = 'data-ts="ftat" data-p="' + p.id + '" data-s="' + st.id + '" data-i="' + i + '"';
      if (t.type === 'external' && !tt) return { start, if: t.when ? condText(t.when) : 'Always', val: '', unit: 'On the date' };
      const units = t.type === 'beforeDate' ? [['days', 'Working days before']] : TS_UNITS.slice(0, 2);
      return { start, if: (t.when ? condText(t.when) : (i ? 'Otherwise' : 'Always')) + (t.orNext ? ' (when ready, else next)' : ''),
        val: '<input class="qty right" type="number" min="0" step="any" ' + at + ' data-f="value" value="' + esc((tt || {}).value || 0) + '"' + (ed ? '' : ' disabled') + '>', unit: tsUnitSel(at + ' data-f="unit"', (tt || {}).unit || 'days', units, !ed) };
    });
    const r = typeof st.doer === 'string' ? { type: 'fixed', name: st.doer } : (st.doer || {}); const at = 'data-ts="fdoer" data-p="' + p.id + '" data-s="' + st.id + '"';
    let doers;
    if (r.type === 'byCondition') doers = (r.rules || []).map((x, i) => ({ if: condText(x.when), cell: tsDoerSel(at + ' data-i="' + i + '"', x.name, '', '', !ed) })).concat([{ if: 'Otherwise', cell: tsDoerSel(at + ' data-i="def"', r.default || '', '', '', !ed) }]);
    else if (r.type === 'field' || r.type === 'lookup') doers = [{ if: 'Always', cell: tsDoerSel(at + ' data-i="one"', '__auto', r.type === 'field' ? fieldLabel(r.field) : fieldLabel(r.by) + ' → ' + r.table, '', !ed) }];
    else { const was = r.was; doers = [{ if: 'Always', cell: tsDoerSel(at + ' data-i="one"', r.name || '', was ? (was.type === 'field' ? fieldLabel(was.field) : fieldLabel(was.by) + ' → ' + was.table) : '', '', !ed) }]; }
    h += tsZip(st.name, '', tats, doers, ed ? '<a class="btn sm" href="#/builder">Conditions</a>' : '');
  }));
  return h;
}
function tsAreas() { return [{ v: 'act', l: 'Nexus activities' }, { v: 'auto', l: 'Auto tasks' }].concat(Store.all('processes').filter(p => p.active).map(p => ({ v: 'p:' + p.id, l: 'FMS · ' + (p.name || p.code) })), [{ v: 'doc', l: 'Picked on the document' }]); }
function atSetupHtml() {
  const areas = tsAreas(); if (!areas.some(a => a.v === TS_UI.area)) TS_UI.area = 'act';
  const p = TS_UI.area.startsWith('p:') ? Store.get('processes', TS_UI.area.slice(2)) : null;
  const body = TS_UI.area === 'auto' ? tsAutoHtml() : TS_UI.area === 'doc' ? tsDocHtml() : p ? tsFmsHtml(p) : tsActHtml();
  return '<div class="toolbar">' + seg('tsArea', areas, TS_UI.area) + '</div><div class="tbl-wrap"><table class="bomflat nopage nofilter">' + TS_HEAD + body + '</table></div>';
}

/* ---------- saving ---------- */
const tsLabel = k => (paDef(k) || taskDef(k) || { l: tsHuman(k) }).l;
function tsSaveSettings(fn, what, k, val) { const st = settings(); fn(st); Store.setSettings(st); AT_CACHE.t = 0; audit('settings.task_setup', tsLabel(k), what + ': ' + (val === '' || val == null ? 'Not set' : val)); flash('Saved.'); }
function tsChange(el) {
  const k = el.dataset.k, kind = el.dataset.ts, v = el.value;
  if (kind === 'ftat' || kind === 'fdoer') return tsFmsChange(el);
  if (!isAdminRole()) { flash('Only an admin can change Task Setup.', 'err'); return; }
  const rules = st => { st.act_doer = st.act_doer || {}; return (st.act_doer[k] = (st.act_doer[k] || []).filter(r => r.doer)); };
  const setDef = (st, d) => { const rs = rules(st).filter(r => r.field); if (d) rs.push({ field: '', value: '', doer: d }); st.act_doer[k] = rs; };
  if (kind === 'tat' || kind === 'unit') return tsSaveSettings(st => { st.act_tat = st.act_tat || {}; const cur = Object.assign({}, paDef(k) ? paTat(k) : { value: taskDue(k, (taskDef(k) || {}).due || 0), unit: 'days' }); if (kind === 'tat') cur.value = num(v); else cur.unit = v; st.act_tat[k] = cur; }, kind === 'tat' ? 'TAT' : 'TAT unit', k, v);
  if (kind === 'def') return tsSaveSettings(st => setDef(st, v), ACT_AUTO[k] ? 'Fallback doer' : 'Doer', k, v);
  if (kind === 'mode') { tsSaveSettings(st => { st.act_mode = st.act_mode || {}; if (v === '__auto') st.act_mode[k] = 'auto'; else { st.act_mode[k] = 'fixed'; setDef(st, v); } }, 'Doer', k, v === '__auto' ? 'Automatic (' + ACT_AUTO[k] + ')' : v); VIEWS.alltasks.render(); return; }
  if (kind === 'cond') return tsSaveSettings(st => { const r = rules(st).find(x => x.field && norm(x.value) === norm(el.dataset.v)); if (r && v) r.doer = v; }, tsHuman(ACT_FIELD[k]) + ' ' + el.dataset.v + ' doer', k, v);
}
ACTIONS['ts-addcond'] = el => {
  if (!isAdminRole()) return; const k = el.dataset.k; const f = ACT_FIELD[k]; if (!f) return;
  const used = actRules(k).filter(r => r.field).map(r => norm(r.value));
  const vals = (f === 'brand' ? Store.all('customers').map(c => String(c.name || '').trim()) : vendorNames()).filter(x => x && !used.includes(norm(x))).sort();
  if (!vals.length) { flash('No ' + f + ' left to add.', 'err'); return; }
  formDialog('Condition · ' + tsLabel(k), [{ k: 'value', l: tsHuman(f), type: 'select', options: vals, value: vals[0] }, { k: 'doer', l: 'Doer', type: 'select', options: allDoers(), value: allDoers()[0] }], 'Add', v => {
    if (!v.value || !v.doer) return 'Pick both';
    tsSaveSettings(st => { st.act_doer = st.act_doer || {}; st.act_doer[k] = (st.act_doer[k] || []).filter(r => r.doer).concat([{ field: f, value: v.value, doer: v.doer }]); }, 'Condition added: ' + tsHuman(f) + ' ' + v.value, k, v.doer);
    VIEWS.alltasks.render(); return '';
  });
};
ACTIONS['ts-delcond'] = el => {
  if (!isAdminRole()) return; const k = el.dataset.k, val = el.dataset.v;
  tsSaveSettings(st => { st.act_doer[k] = (st.act_doer[k] || []).filter(r => !(r.field && norm(r.value) === norm(val))); }, 'Condition removed: ' + tsHuman(ACT_FIELD[k]) + ' ' + val, k, '');
  VIEWS.alltasks.render();
};
// FMS: change the live process in place (same as FMS Builder → Save): running orders follow, the old copy stays in History
function tsFmsChange(el) {
  if (!can('builder', 'edit')) { flash('You cannot edit FMS flows.', 'err'); VIEWS.alltasks.render(); return; }
  const p = Store.get('processes', el.dataset.p); if (!p) return; const spec = clone(p.spec); const st = spec.steps.find(s => s.id === el.dataset.s); if (!st) return;
  let what = '';
  if (el.dataset.ts === 'ftat') {
    const list = tsTrigs(st); const i = +el.dataset.i; const t = list[i]; const f = el.dataset.f; const val = f === 'value' ? num(el.value) : el.value;
    if (t.tat) t.tat[f] = val;
    else if (t.when) t.tat = Object.assign({ value: 0, unit: 'days' }, clone(st.tat || {}), { [f]: val });
    else {   // the step's own TAT: freeze other conditional triggers that borrowed it, so only this row changes
      list.forEach(x => { if (x !== t && x.when && !x.tat && st.tat) x.tat = clone(st.tat); });
      st.tat = Object.assign({ value: 0, unit: 'days' }, st.tat || {}, { [f]: val });
    }
    what = 'TAT ' + (t.when ? 'when ' + tsWithSpec(spec, () => condText(t.when)) : '') + ' → ' + (t.tat || st.tat).value + ' ' + (t.tat || st.tat).unit;
  } else {
    const r = typeof st.doer === 'string' ? { type: 'fixed', name: st.doer } : clone(st.doer || {}); const i = el.dataset.i; const v = el.value;
    if (r.type === 'byCondition') { if (i === 'def') r.default = v; else r.rules[+i].name = v; st.doer = r; }
    else if (v === '__auto') st.doer = r.was || r;
    else if (r.type === 'field' || r.type === 'lookup') st.doer = { type: 'fixed', name: v, was: r };
    else st.doer = Object.assign(r, { type: 'fixed', name: v });
    what = 'Doer ' + (i !== 'one' && i !== 'def' && r.type === 'byCondition' ? 'when ' + tsWithSpec(spec, () => condText(r.rules[+i].when)) + ' ' : '') + '→ ' + (v === '__auto' ? 'automatic' : v);
    if (!v) { flash('Pick a doer.', 'err'); VIEWS.alltasks.render(); return; }
  }
  const v = validateSpec(spec); if (v.errors.length) { flash(v.errors[0], 'err'); VIEWS.alltasks.render(); return; }
  p.spec = spec; p.updated_at = nowIso(); p.updated_by = ME.name; Store.put('processes', p); RES_CACHE.clear(); AT_CACHE.t = 0;
  if (B.pid === p.id && !B.dirty) B.draft = clone(spec);
  audit('fms.save', p.code + ' v' + p.version, st.name + ': ' + what); flash('Saved. Running orders follow the change.');
  VIEWS.alltasks.render();
}
