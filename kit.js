/* Nexus 2.0 — Kits: the only real lock.
   One kit per job card per process. A week before the process is due, PPC gets a task to make the digital kit
   (items and quantities from the BOM, only when the full material is in stock). The digital kit puts a task on
   the Store to build it physically. PPC then approves it, entering what was found — approved means locked:
   that material is issued to that job card's process and no other. Issue = open the kit number and submit.
   Only the Planning Head can break a kit, with a reason. A closed or cancelled job card releases its kits. */
'use strict';

const KIT_UI = { f: 'open', form: false, jc: '', proc: '', open: null };
const KIT_LEAD_DAYS = 7;
const KIT_OPEN = ['Planned', 'Built', 'Approved'];
const kitAll = () => Store.all('kits');
const kitOf = (jc, proc) => kitAll().find(k => norm(k.jc_no) === norm(jc) && norm(k.process) === norm(proc) && k.status !== 'Broken' && k.status !== 'Released');
const kitCanPlan = () => isAdminRole() || can('production', 'edit');
const kitCanBuild = () => can('store', 'edit');
function kitCanBreak() {
  if (isAdminRole()) return true;
  const d = String(ME.department || '').toUpperCase(), g = String(ME.designation || '').toUpperCase();
  return /PLANNING|PPC/.test(d) && /HEAD|MANAGER|INCHARGE/.test(g);
}
/* Held for one job card, out of everyone else's reach: an approved kit not yet issued, or stock LOCKED with the
   Reserve button. A reservation made when the job card was made or at GRN is only in its name (it keeps the stock
   out of the next job card's requirement) — that one may still be borrowed under the borrow rules; a lock may not. */
function kitApprQty(jc, code) { return kitAll().filter(k => k.status === 'Approved' && norm(k.jc_no) === norm(jc)).reduce((s, k) => s + (k.lines || []).filter(l => norm(l.material) === norm(code)).reduce((a, l) => a + num(l.qty), 0), 0); }
// locked with the Reserve button, never more than what is still reserved and not yet issued
function lockedFor(jc, code) {
  const j = jcBy(jc); if (!j || j.status === 'Closed' || j.status === 'Cancelled') return 0;
  const L = (j.lines || []).filter(l => norm((matBy(l.material) || {}).code || l.material) === norm(code)); if (!L.length) return 0;
  const lk = L.reduce((a, l) => a + num(l.locked), 0); if (lk <= 1e-9) return 0;
  const left = Math.max(0, L.reduce((a, l) => a + num(l.reserved), 0) - (typeof issuedToJc === 'function' ? issuedToJc(j.no, code) : 0));
  return r3(Math.min(lk, left));
}
function kitHeldFor(jc, code) { return r3(Math.max(kitApprQty(jc, code), lockedFor(jc, code))); }
function kitHeld(code) {
  const jcs = new Set(kitAll().filter(k => k.status === 'Approved').map(k => norm(k.jc_no)));
  Store.all('job_cards').forEach(j => { if ((j.lines || []).some(l => num(l.locked) > 0)) jcs.add(norm(j.no)); });
  return r3([...jcs].reduce((s, n) => { const j = jcBy(n); return s + kitHeldFor(j ? j.no : n, code); }, 0));
}
// what the store holds that no job card has locked (stock only reserved in a job card's name counts as free here)
const kitFreeNotLocked = code => r3(Math.max(0, stockOf(code) - kitHeld(code)));
// free as seen from ONE job card: what the store holds minus every lock minus this job card's own reserve that is not
// locked yet — i.e. open stock plus stock only reserved in other job cards' names. Its own reserve shows as Reserved.
function kitFreeFor(jc, code) {
  const j = jcBy(jc); const own = j ? (j.lines || []).filter(l => norm((matBy(l.material) || {}).code || l.material) === norm(code)).reduce((a, l) => a + num(l.reserved), 0) : 0;
  const ownLeft = Math.max(0, own - (j && typeof issuedToJc === 'function' ? issuedToJc(j.no, code) : 0));
  return r3(Math.max(0, kitFreeNotLocked(code) - Math.max(0, ownLeft - lockedFor(jc, code))));
}
// lock everything this job card has reserved and not yet issued
function kitLockAll(j) {
  const out = []; const by = {};
  (j.lines || []).forEach(l => { const c = (matBy(l.material) || {}).code || l.material; (by[norm(c)] = by[norm(c)] || { c, L: [] }).L.push(l); });
  Object.values(by).forEach(({ c, L }) => {
    let left = r3(Math.max(0, L.reduce((a, l) => a + num(l.reserved), 0) - (typeof issuedToJc === 'function' ? issuedToJc(j.no, c) : 0)));
    const was = r3(L.reduce((a, l) => a + num(l.locked), 0));
    L.forEach(l => { const t = r3(Math.min(num(l.reserved), left)); l.locked = t; left = r3(left - t); });
    const now = r3(L.reduce((a, l) => a + num(l.locked), 0)); if (Math.abs(now - was) > 1e-9) out.push(c + ' ' + qtyFmt(was) + ' → ' + qtyFmt(now));
  });
  return out;
}
// kitted already (any live kit), so the next kit of the same process does not take it twice
function kitTaken(jc, proc, code) { return kitAll().filter(k => KIT_OPEN.concat(['Issued']).includes(k.status) && norm(k.jc_no) === norm(jc) && norm(k.process) === norm(proc)).reduce((s, k) => s + (k.lines || []).filter(l => norm(l.material) === norm(code)).reduce((a, l) => a + num(l.qty), 0), 0); }

// the processes on a job card, in BOM order
// a line with no process on it goes into one 'GENERAL' kit
const kitProcKey = l => String(l.process || '').trim().toUpperCase() || 'GENERAL';
function kitProcesses(j) { return Array.from(new Set((j.lines || []).map(kitProcKey))); }
// when a process is due: the O2D step of that name on the order, else the job card's Plan date
function kitProdDate(j, proc) {
  try {
    const o = (typeof jcInstOf === 'function' && jcInstOf(j.no)) || Store.all('orders').find(x => norm(x.no) === norm(j.order_no || ''));
    if (o && typeof resolveOrder === 'function') { const r = resolveOrder(o); if (r) { const id = r.order.find(i => norm((r.steps[i] || {}).name || '') === norm(proc)); const s = id ? r.steps[id] : null; if (s && s.planned) return ymdOf(new Date(s.planned)); } }
  } catch (e) { }
  return typeof mtPlanDate === 'function' ? mtPlanDate(j) : '';
}
// what the kit of this job card + process still has to hold
function kitNeedRows(j, proc) {
  const g = {};
  (j.lines || []).filter(l => norm(kitProcKey(l)) === norm(proc)).forEach(l => { const k = norm(l.material); const r = g[k] || (g[k] = { material: (matBy(l.material) || {}).code || l.material, uom: l.uom || (matBy(l.material) || {}).uom || '', required: 0 }); r.required += num(l.required); });
  return Object.values(g).map(r => {
    r.issued = issuedToJc(j.no, r.material); r.taken = kitTaken(j.no, proc, r.material);
    r.toKit = r3(Math.max(0, r.required - r.issued - r.taken)); r.free = r3(freeStock(r.material)); r.short = r3(Math.max(0, r.toKit - r.free));
    return r;
  }).filter(r => r.toKit > 1e-9);
}
function kitConsumables() {
  return Store.all('materials').filter(m => norm(m.group) === 'consumable item').map(m => ({ m, stock: stockOf(m.code), min: num(m.min_level) })).sort((a, b) => (a.stock < a.min) === (b.stock < b.min) ? String(a.m.name).localeCompare(String(b.m.name)) : a.stock < a.min ? -1 : 1);
}
function kitTaskClose(kind, kit, how) {
  Store.all('checklist').filter(t => t.kind === kind && ((kit.id && t.kit_id === kit.id) || (t.jc_no && norm(t.jc_no) === norm(kit.jc_no) && norm(t.process || '') === norm(kit.process))) && !(t.done && t.done.once)).forEach(t => {
    t.done = t.done || {}; t.done.once = { at: nowIso(), by: 'System', remark: how, photos: 0, files: 0, log: '' }; t.done_at = nowIso(); Store.put('checklist', t);
  });
}

// Runs on Home and on the Kits screen: PPC tasks a week before a process is due; kits of dead job cards released
function kitRun() {
  if (typeof autoTask !== 'function' || typeof mtOpenJcs !== 'function') return;
  const horizon = ymdOf(new Date(Date.now() + KIT_LEAD_DAYS * 86400000));
  mtOpenJcs().forEach(j => kitProcesses(j).forEach(proc => {
    if (kitOf(j.no, proc)) return;
    const d = kitProdDate(j, proc); if (!d || d > horizon) return;
    if (!kitNeedRows(j, proc).length) return;
    if (Store.all('checklist').some(t => t.kind === 'kit_plan' && norm(t.jc_no) === norm(j.no) && norm(t.process || '') === norm(proc))) return;
    autoTask('Make the digital kit — ' + j.no + ' · ' + proc + ' (due ' + fmtD(d) + ')', autoDoer('kit_plan', 'PPC'), 0, { kind: 'kit_plan', jc_no: j.no, process: proc, party: j.no, ref: proc }, 'Kit');
  }));
  const live = new Set(mtOpenJcs().map(j => norm(j.no)));
  kitAll().filter(k => KIT_OPEN.includes(k.status) && !live.has(norm(k.jc_no))).forEach(k => {
    const was = k.status; k.status = 'Released'; k.released_at = nowIso(); k.released_why = 'job card closed or cancelled'; Store.put('kits', k);
    kitTaskClose('kit_build', k, 'released'); kitTaskClose('kit_approve', k, 'released');
    if (was === 'Approved') autoTask('Return kit ' + k.no + ' to stock — ' + k.jc_no + ' · ' + k.process + ' (job card closed)', autoDoer('kit_return', 'STORE'), 0, { kind: 'kit_return', kit_id: k.id, party: k.jc_no, ref: k.no }, 'Kit');
    audit('kit.release', k.no, k.jc_no + ' · ' + k.process + ' · was ' + was);
  });
}

/* ---------------- actions ---------------- */
ACTIONS['kit-new'] = () => { KIT_UI.form = !KIT_UI.form; KIT_UI.jc = ''; KIT_UI.proc = ''; VIEWS.kits.render(); };
ACTIONS['kit-make'] = () => {
  if (!kitCanPlan()) { flash('Only PPC can make a digital kit.', 'err'); return; }
  const j = jcBy(KIT_UI.jc); const proc = KIT_UI.proc; const msg = t => { $('#kitMsg').innerHTML = '<span class="late-txt">' + t + '</span>'; };
  if (!j || !proc) return msg('Pick the job card and the process.');
  if (kitOf(j.no, proc)) return msg('This process already has kit ' + kitOf(j.no, proc).no + '.');
  const rows = kitNeedRows(j, proc); if (!rows.length) return msg('Nothing left to kit for this process.');
  const lines = []; let bad = '';
  rows.forEach(r => { const q = num(($('[data-kq="' + r.material + '"]') || {}).value); if (q <= 0) return; if (q > r.toKit + 1e-9) bad = bad || r.material + ': more than the job card needs (' + qtyFmt(r.toKit) + ').'; else if (q > r.free + 1e-9) bad = bad || r.material + ': only ' + qtyFmt(r.free) + ' is free.'; else lines.push({ material: r.material, uom: r.uom, qty: r3(q), need: r.toKit }); });
  if (bad) return msg(esc(bad));
  const missing = rows.filter(r => r.short > 1e-9); if (missing.length) return msg('Kit pending — not enough in stock: ' + esc(missing.map(r => r.material + ' (short ' + qtyFmt(r.short) + ')').join(', ')) + '. A kit is made only when the full material of the process is in.');
  if (!lines.length) return msg('No quantity to kit.');
  const k = Store.put('kits', { id: uid(), no: nextNo('kits', 'KIT'), jc_no: j.no, process: proc, brand: j.brand || '', article: j.article || '', colour: j.colour || '', prod_date: kitProdDate(j, proc), lines, status: 'Planned', by: ME.name, at: nowIso() });
  kitTaskClose('kit_plan', k, 'digital kit made');
  if (typeof autoTask === 'function') autoTask('Build kit ' + k.no + ' — ' + j.no + ' · ' + proc + ' (' + lines.length + ' items)', autoDoer('kit_build', 'STORE'), 1, { kind: 'kit_build', kit_id: k.id, party: j.no, ref: k.no }, 'Kit');
  audit('kit.plan', k.no, j.no + ' · ' + proc + ' · ' + lines.map(l => l.material + '×' + qtyFmt(l.qty)).join(', '));
  KIT_UI.form = false; KIT_UI.open = k.id; flash(esc(k.no) + ' made — the Store has a task to build it.'); VIEWS.kits.render();
};
ACTIONS['kit-built'] = el => {
  if (!kitCanBuild()) return; const k = Store.get('kits', el.dataset.id); if (!k || k.status !== 'Planned') return;
  k.status = 'Built'; k.built_by = ME.name; k.built_at = nowIso(); Store.put('kits', k);
  kitTaskClose('kit_build', k, 'built');
  if (typeof autoTask === 'function') autoTask('Approve kit ' + k.no + ' — ' + k.jc_no + ' · ' + k.process, autoDoer('kit_approve', 'PPC'), 0, { kind: 'kit_approve', kit_id: k.id, party: k.jc_no, ref: k.no }, 'Kit');
  audit('kit.built', k.no, k.jc_no + ' · ' + k.process); flash(esc(k.no) + ' built — waiting for PPC to approve it.'); VIEWS.kits.render();
};
ACTIONS['kit-approve'] = el => {
  if (!kitCanPlan()) { flash('Only PPC can approve a kit.', 'err'); return; }
  const k = Store.get('kits', el.dataset.id); if (!k || k.status !== 'Built') return;
  formDialog('Approve ' + k.no + ' · ' + k.jc_no + ' · ' + k.process, k.lines.map(l => ({ k: l.material, l: ((matBy(l.material) || {}).name || l.material) + ' — found (of ' + qtyFmt(l.qty) + ' ' + l.uom + ')', type: 'number', value: l.qty, req: true })), 'Approve — lock the kit', v => {
    const shorts = [];
    k.lines.forEach(l => { const f = num(v[l.material]); if (f < 0 || f > num(l.qty) + 1e-9) { shorts.length = 0; shorts.push(null); return; } if (f < num(l.qty) - 1e-9) shorts.push({ material: l.material, gap: r3(num(l.qty) - f) }); l.found = r3(f); });
    if (shorts.some(x => x === null)) return 'Found cannot be more than the kit quantity or less than 0.';
    k.lines.forEach(l => { l.planned_qty = l.qty; l.qty = l.found != null ? l.found : l.qty; });
    k.status = 'Approved'; k.approved_by = ME.name; k.approved_at = nowIso(); Store.put('kits', k);
    kitTaskClose('kit_approve', k, 'approved');
    shorts.forEach(x => { if (typeof stockAdjNew === 'function') stockAdjNew(x.material, -x.gap, 'Short in kit ' + k.no + ' · ' + k.jc_no + ' · ' + k.process, 'kit', k.no); });
    audit('kit.approve', k.no, k.jc_no + ' · ' + k.process + (shorts.length ? ' · short: ' + shorts.map(x => x.material + ' −' + qtyFmt(x.gap)).join(', ') : ''));
    flash(esc(k.no) + ' approved and locked.' + (shorts.length ? ' ' + shorts.length + ' shortfall(s) raised as stock adjustments.' : '')); VIEWS.kits.render(); return '';
  });
};
ACTIONS['kit-sendback'] = el => {
  if (!kitCanPlan()) return; const k = Store.get('kits', el.dataset.id); if (!k || k.status !== 'Built') return;
  reasonDialog('Send ' + k.no + ' back to the Store', 'Send back', why => {
    k.status = 'Planned'; k.sent_back = why; Store.put('kits', k); kitTaskClose('kit_approve', k, 'sent back');
    if (typeof autoTask === 'function') autoTask('Build kit ' + k.no + ' again — ' + k.jc_no + ' · ' + k.process + ' (' + why + ')', autoDoer('kit_build', 'STORE'), 0, { kind: 'kit_build', kit_id: k.id, party: k.jc_no, ref: k.no }, 'Kit');
    audit('kit.sendback', k.no, why); flash(esc(k.no) + ' sent back to the Store.'); VIEWS.kits.render();
  });
};
// Issue = open the kit number and submit: every line goes to the job card, already approved by PPC
ACTIONS['kit-issue'] = el => {
  if (!kitCanBuild()) return; const k = Store.get('kits', el.dataset.id); if (!k || k.status !== 'Approved') return;
  const j = jcBy(k.jc_no); if (!j) { flash('Job card not found.', 'err'); return; }
  formDialog('Issue ' + k.no + ' · ' + k.jc_no + ' · ' + k.process, [{ k: 'line', l: 'Line', type: 'select', options: [''].concat(Store.all('prod_lines').filter(x => x.active !== false).map(x => x.name).filter(Boolean)) }, { k: 'picker', l: 'Picker name', req: true },
    { k: 'what', l: 'Items', type: 'static', value: k.lines.map(l => ((matBy(l.material) || {}).name || l.material) + ' × ' + qtyFmt(l.qty) + ' ' + l.uom).join(', ') }], 'Issue the kit', v => {
    const slip = k.no;
    k.lines.forEach(l => { if (num(l.qty) <= 0) return; Store.put('issues', { id: uid(), no: nextNo('issues', 'ISS'), slip_no: slip, req_qty: num(l.qty), date: todayYmd(), material: l.material, qty: num(l.qty), source: 'KIT', to_jc: k.jc_no, to_dept: 'Production', process: k.process, line: v.line || '', picker: v.picker, issue_type: 'Kit', req_no: k.no, kit_id: k.id, status: 'Approved', approved_by: k.approved_by, approved_at: nowIso(), by: ME.name, at: nowIso() }); });
    k.status = 'Issued'; k.issued_by = ME.name; k.issued_at = nowIso(); k.line = v.line || ''; k.picker = v.picker; Store.put('kits', k);
    audit('kit.issue', k.no, k.jc_no + ' · ' + k.process + ' · ' + k.lines.length + ' items → ' + (v.line || 'line') + ' · ' + v.picker);
    flash(esc(k.no) + ' issued to ' + esc(k.jc_no) + '.'); VIEWS.kits.render(); return '';
  });
};
ACTIONS['kit-break'] = el => {
  if (!kitCanBreak()) { flash('Only the Planning Head can break a kit.', 'err'); return; }
  const k = Store.get('kits', el.dataset.id); if (!k || !KIT_OPEN.includes(k.status)) return;
  reasonDialog('Break ' + k.no + ' · ' + k.jc_no + ' · ' + k.process + ' — the material goes back to common stock', 'Break the kit', why => {
    const was = k.status; k.status = 'Broken'; k.broken_by = ME.name; k.broken_at = nowIso(); k.broken_why = why; Store.put('kits', k);
    kitTaskClose('kit_build', k, 'broken'); kitTaskClose('kit_approve', k, 'broken');
    if (was === 'Approved' && typeof autoTask === 'function') autoTask('Return kit ' + k.no + ' to stock — ' + k.jc_no + ' · ' + k.process + ' (broken: ' + why + ')', autoDoer('kit_return', 'STORE'), 0, { kind: 'kit_return', kit_id: k.id, party: k.jc_no, ref: k.no }, 'Kit');
    audit('kit.break', k.no, k.jc_no + ' · ' + k.process + ' · was ' + was + ' · ' + why); flash(esc(k.no) + ' broken — material is common stock again.'); VIEWS.kits.render();
  }, true);
};
ACTIONS['kit-open'] = el => { KIT_UI.open = KIT_UI.open === el.dataset.id ? null : el.dataset.id; VIEWS.kits.render(); };

/* ---------------- screen ---------------- */
const kitChip = k => '<span class="st ' + ({ Planned: 'Pending', Built: 'Pending', Approved: 'Done', Issued: 'Done', Broken: 'Late', Released: 'Waiting' })[k.status] + '">' + esc(k.status === 'Approved' ? 'Approved · locked' : k.status) + '</span>';
VIEWS.kits = {
  mod: 'production', render() {
    try { kitRun(); } catch (e) { console.error(e); }
    if (KIT_UI.tab !== 'kits') return kitTabRender();
    const plan = kitCanPlan(), build = kitCanBuild();
    let list = kitAll().slice().sort((a, b) => a.at < b.at ? 1 : -1);
    if (KIT_UI.f === 'open') list = list.filter(k => KIT_OPEN.includes(k.status)); else if (KIT_UI.f === 'mine') list = list.filter(k => (build && k.status === 'Planned') || (plan && k.status === 'Built') || (build && k.status === 'Approved'));
    // what is due: processes within a week with no kit yet
    const due = []; const horizon = ymdOf(new Date(Date.now() + KIT_LEAD_DAYS * 86400000));
    if (typeof mtOpenJcs === 'function') mtOpenJcs().forEach(j => kitProcesses(j).forEach(proc => { if (kitOf(j.no, proc)) return; const d = kitProdDate(j, proc); const rows = kitNeedRows(j, proc); if (!rows.length) return; due.push({ j, proc, d, rows, short: rows.filter(r => r.short > 1e-9), soon: d && d <= horizon }); }));
    due.sort((a, b) => (a.d || '9999') < (b.d || '9999') ? -1 : 1);
    let h = '<div class="toolbar">' + kitTabs() + seg('kitf', [{ v: 'mine', l: 'With me' }, { v: 'open', l: 'Open kits' }, { v: 'all', l: 'All' }], KIT_UI.f) + '<span class="grow"></span>' +
      (plan ? '<button class="btn ' + (KIT_UI.form ? '' : 'primary') + '" data-act="kit-new">' + (KIT_UI.form ? 'Close' : '+ Digital kit') + '</button>' : '') + '</div>';
    if (KIT_UI.form && plan) {
      const jcs = (typeof mtOpenJcs === 'function' ? mtOpenJcs() : []).slice().sort((a, b) => String(a.no).localeCompare(String(b.no)));
      const j = jcBy(KIT_UI.jc); const procs = j ? kitProcesses(j) : [];
      const rows = j && KIT_UI.proc ? kitNeedRows(j, KIT_UI.proc) : [];
      const dueD = j && KIT_UI.proc ? kitProdDate(j, KIT_UI.proc) : '';
      h += '<div class="card"><div class="card-b"><div class="inwform">' + kvTable([
        ['Job card *', '<select id="kitJc"><option value="">Select…</option>' + jcs.map(x => '<option value="' + esc(x.no) + '"' + (x.no === KIT_UI.jc ? ' selected' : '') + '>' + esc(x.no + ' · ' + (x.brand || '') + ' · ' + (x.article || '') + (x.colour ? ' ' + x.colour : '')) + '</option>').join('') + '</select>'],
        ['Process *', '<select id="kitProc"' + (j ? '' : ' disabled') + '><option value="">' + (j ? 'Select…' : 'pick the job card first') + '</option>' + procs.map(p => '<option' + (p === KIT_UI.proc ? ' selected' : '') + '>' + esc(p) + '</option>').join('') + '</select>'],
        ['Production date', dueD ? fmtD(dueD) : '<span class="muted">—</span>']
      ]) + '<div></div></div>';
      if (rows.length) {
        h += '<div class="tbl-wrap" style="margin-top:10px"><table class="nofilter nopage"><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Required</th><th class="num">Issued</th><th class="num">Already kitted</th><th class="num">To kit</th><th class="num">Free stock</th><th class="num">Kit qty</th><th>Status</th></tr>' +
          rows.map(r => { const m = matBy(r.material) || {}; return '<tr><td><b>' + esc(r.material) + '</b></td><td>' + esc(m.name || '') + '</td><td>' + esc(r.uom) + '</td><td class="num">' + qtyFmt(r.required) + '</td><td class="num">' + qtyFmt(r.issued) + '</td><td class="num">' + (r.taken ? qtyFmt(r.taken) : '') + '</td><td class="num"><b>' + qtyFmt(r.toKit) + '</b></td><td class="num">' + qtyFmt(r.free) + '</td><td><input class="qty right" type="number" min="0" step="any" data-kq="' + esc(r.material) + '" value="' + Math.min(r.toKit, r.free) + '"></td><td>' + (r.short > 1e-9 ? '<span class="st Late">short ' + qtyFmt(r.short) + '</span>' : '<span class="st Done">ok</span>') + '</td></tr>'; }).join('') + '</table></div>';
        const cons = kitConsumables();
        if (cons.length) h += '<div class="small muted" style="margin:10px 0 4px">Consumables in stock (not part of the kit)</div><div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Item</th><th class="num">Stock</th><th>UOM</th><th class="num">Min level</th><th></th></tr>' +
          cons.slice(0, 12).map(c => '<tr><td>' + esc(c.m.name) + '</td><td class="num">' + qtyFmt(c.stock) + '</td><td>' + esc(c.m.uom || '') + '</td><td class="num">' + (c.min ? qtyFmt(c.min) : '') + '</td><td>' + (c.min && c.stock < c.min ? '<span class="st Pending">low</span>' : '') + '</td></tr>').join('') + '</table></div>';
      } else if (j && KIT_UI.proc) h += '<div class="small muted" style="margin-top:8px">Nothing left to kit for this process.</div>';
      h += '</div><div class="card-f"><button class="btn primary" data-act="kit-make"' + (rows.length ? '' : ' disabled') + '>Make digital kit</button><span id="kitMsg" class="small"></span></div></div>';
    }
    if (due.length && (plan || build)) h += '<div class="card" style="margin-top:12px"><div class="card-b"><div class="dh3" style="padding:0 0 6px">Kits due<span class="n' + (due.some(x => x.soon) ? ' red' : '') + '">' + due.filter(x => x.soon).length + '</span><span class="muted small" style="margin-left:8px">processes due within ' + KIT_LEAD_DAYS + ' days with no kit yet</span></div>' +
      '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th>Job Card</th><th>Article</th><th>Process</th><th>Production date</th><th class="num">Items</th><th>Material</th></tr>' +
      due.slice(0, 40).map(x => '<tr' + (x.soon ? '' : ' class="muted"') + '><td><b>' + esc(x.j.no) + '</b></td><td>' + esc((x.j.brand || '') + ' · ' + (x.j.article || '')) + '</td><td>' + esc(x.proc) + '</td><td class="nowrap">' + (x.d ? fmtD(x.d) : '<span class="muted">not planned</span>') + '</td><td class="num">' + x.rows.length + '</td><td>' + (x.short.length ? '<span class="st Late">short: ' + esc(x.short.map(r => r.material).join(', ')) + '</span>' : '<span class="st Done">all in stock</span>') + '</td></tr>').join('') + '</table></div></div></div>';
    h += '<div class="tbl-wrap" style="margin-top:12px"><table><tr><th>Kit</th><th>Job Card</th><th>Article</th><th>Process</th><th>Production date</th><th class="num">Items</th><th>Status</th><th>By</th><th>When</th><th></th></tr>' +
      (list.length ? list.map(k => '<tr class="click' + (KIT_UI.open === k.id ? ' lp-sel' : '') + '" data-act="kit-open" data-id="' + esc(k.id) + '"><td><b>' + esc(k.no) + '</b></td><td>' + esc(k.jc_no) + '</td><td>' + esc((k.brand || '') + ' · ' + (k.article || '') + (k.colour ? ' ' + k.colour : '')) + '</td><td>' + esc(k.process) + '</td><td class="nowrap">' + (k.prod_date ? fmtD(k.prod_date) : '') + '</td><td class="num">' + (k.lines || []).length + '</td><td>' + kitChip(k) + '</td><td>' + esc(k.status === 'Issued' ? k.issued_by : k.status === 'Approved' ? k.approved_by : k.status === 'Built' ? k.built_by : k.by) + '</td><td class="nowrap">' + fmtDT(k.status === 'Issued' ? k.issued_at : k.status === 'Approved' ? k.approved_at : k.status === 'Built' ? k.built_at : k.at) + '</td>' +
        '<td class="nowrap">' + (k.status === 'Planned' && build ? '<button class="btn sm primary" data-act="kit-built" data-id="' + esc(k.id) + '">Built</button> ' : '') + (k.status === 'Built' && plan ? '<button class="btn sm primary" data-act="kit-approve" data-id="' + esc(k.id) + '">Approve</button> <button class="btn sm" data-act="kit-sendback" data-id="' + esc(k.id) + '">Send back</button> ' : '') + (k.status === 'Approved' && build ? '<button class="btn sm primary" data-act="kit-issue" data-id="' + esc(k.id) + '">Issue</button> ' : '') + (KIT_OPEN.includes(k.status) && kitCanBreak() ? '<button class="btn sm danger" data-act="kit-break" data-id="' + esc(k.id) + '">Break</button>' : '') + '</td></tr>').join('')
        : '<tr><td colspan="10" class="empty">No kits</td></tr>') + '</table></div>';
    const o = KIT_UI.open ? Store.get('kits', KIT_UI.open) : null;
    if (o) h += '<div class="card" style="margin-top:12px"><div class="card-b"><h2 style="margin:0 0 8px">' + esc(o.no) + ' · ' + esc(o.jc_no) + ' · ' + esc(o.process) + ' ' + kitChip(o) + '</h2>' +
      '<div class="small muted">Made by ' + esc(o.by) + ' ' + fmtDT(o.at) + (o.built_at ? ' · built by ' + esc(o.built_by) + ' ' + fmtDT(o.built_at) : '') + (o.approved_at ? ' · approved by ' + esc(o.approved_by) + ' ' + fmtDT(o.approved_at) : '') + (o.issued_at ? ' · issued by ' + esc(o.issued_by) + ' ' + fmtDT(o.issued_at) + (o.picker ? ' to ' + esc(o.picker) : '') : '') + (o.broken_at ? ' · <span class="late-txt">broken by ' + esc(o.broken_by) + ' ' + fmtDT(o.broken_at) + ': ' + esc(o.broken_why) + '</span>' : '') + (o.sent_back ? ' · sent back: ' + esc(o.sent_back) : '') + '</div>' +
      '<div class="tbl-wrap" style="margin-top:8px"><table class="nofilter nopage"><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Planned</th><th class="num">In kit</th></tr>' + (o.lines || []).map(l => '<tr><td><b>' + esc(l.material) + '</b></td><td>' + esc((matBy(l.material) || {}).name || '') + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + qtyFmt(l.planned_qty != null ? l.planned_qty : l.qty) + '</td><td class="num' + (l.planned_qty != null && num(l.qty) < num(l.planned_qty) - 1e-9 ? ' late-txt' : '') + '"><b>' + qtyFmt(l.qty) + '</b></td></tr>').join('') + '</table></div></div></div>';
    const m = setMain(h);
    onSeg(e => { if (kitTabSeg(e)) return; if (e.target.dataset.seg === 'kitf') { KIT_UI.f = e.detail; VIEWS.kits.render(); } });
    m.addEventListener('change', e => { if (e.target.id === 'kitJc') { KIT_UI.jc = e.target.value; KIT_UI.proc = ''; VIEWS.kits.render(); } else if (e.target.id === 'kitProc') { KIT_UI.proc = e.target.value; VIEWS.kits.render(); } });
  }
};

/* ---------------- Full kit: reserve by date range, process-wise view, kit status ----------------
   Reserve locks material to one job card: free stock first, then from job cards that are planned LATER
   (the one that can wait longest gives up first). A job card planned earlier is never robbed.
   Everything is written to the audit log, and the Store sees item · job card · process · quantity. */
Object.assign(KIT_UI, { tab: 'kits', from: '', to: '', view: '', sel: [], q: '', np: false });

const kitTabs = () => seg('kittab', [{ v: 'kits', l: 'Kits' }, { v: 'reserve', l: 'Reserve' }, { v: 'status', l: 'Kit status' }, { v: 'stock', l: 'Reserved stock' }, { v: 'borrow', l: 'Borrow log' }], KIT_UI.tab);
function kitTabSeg(e) { if (e.target.dataset.seg !== 'kittab') return false; KIT_UI.tab = e.detail; KIT_UI.view = ''; VIEWS.kits.render(); return true; }
const kitDot = r => r.short <= 1e-9 ? '<span class="st Done">Full</span>' : num(r.lent) >= r.short - 1e-9 ? '<span class="st Pending">Lent out</span>' : (r.issued + r.reserved) > 1e-9 ? '<span class="st Pending">Part</span>' : '<span class="st Late">Short</span>';

// one row per process + item of a job card, with what is already issued and locked
function kitProcRows(j) {
  const g = {};
  (j.lines || []).forEach(l => {
    const code = (matBy(l.material) || {}).code || l.material; if (!code) return;
    const key = kitProcKey(l) + '|' + norm(code);
    const r = g[key] || (g[key] = { process: kitProcKey(l), code, name: (matBy(l.material) || {}).name || '', uom: l.uom || (matBy(l.material) || {}).uom || '', required: 0, reserved: 0 });
    r.required += num(l.required); r.reserved += num(l.reserved);
  });
  const rows = Object.values(g); const iss = {};
  rows.forEach(r => { const k = norm(r.code); if (iss[k] == null) iss[k] = issuedToJc(j.no, r.code); const t = r3(Math.min(iss[k], r.required)); r.issued = t; iss[k] = r3(iss[k] - t); });
  rows.forEach(r => {
    const L = typeof brwLentOf === 'function' ? brwLentOf(j.no, r.code, r.process) : [];
    r.lent = r3(L.reduce((a, b) => a + brwLeft(b), 0));
    r.lentTo = Array.from(new Set(L.map(b => b.to_jc))).join(', ');
    r.lentDue = L.map(b => b.po_expected).filter(Boolean).sort().pop() || '';
    r.lentPo = Array.from(new Set(L.map(b => b.po_no).filter(Boolean))).join(', ');
    r.borrowed = typeof brwOwes === 'function' ? r3(Math.min(brwOwes(j.no, r.code), r.reserved)) : 0;
    r.short = r3(Math.max(0, r.required - r.issued - r.reserved));
  });
  return rows;
}
function kitSum(j) { const rows = kitProcRows(j); return { rows, items: rows.length, full: rows.filter(r => r.short <= 1e-9).length, short: rows.filter(r => r.short > 1e-9).length }; }

// what one Reserve click would lock: free stock first, then job cards planned after this one
// what Reserve can take straight away: in the store and in no job card's name (reserve or lock)
function kitOpenFree(code) { const A = mtAll(); const k = norm(code); return r3(Math.max(0, A.byMat[k] ? (A.free[k] || 0) : mtFreeNow(code))); }
function kitResPlan(j) {
  const A = mtAll(); const g = {};
  (j.lines || []).forEach((l, li) => {
    const code = (matBy(l.material) || {}).code || l.material; if (!code) return;
    const k = norm(code); const r = g[k] || (g[k] = { code, uom: l.uom || (matBy(l.material) || {}).uom || '', idxs: [], required: 0, reserved: 0 });
    r.idxs.push(li); r.required += num(l.required); r.reserved += num(l.reserved);
  });
  return Object.values(g).map(r => {
    const k = norm(r.code);
    const want = r3(Math.max(0, r.required - issuedToJc(j.no, r.code) - r.reserved));
    const o = Object.assign(r, { want, fromFree: 0, from: [], add: 0, short: want });
    if (want <= 1e-9) return o;
    o.fromFree = r3(Math.min(want, Math.max(0, A.byMat[k] ? (A.free[k] || 0) : mtFreeNow(r.code))));
    const left = r3(want - o.fromFree);
    if (left > 1e-9 && typeof brwPlanFor === 'function') { const bp = brwPlanFor(j, r.code, left); o.from = bp.from; o.why = bp.why; o.cap = bp.cap; o.po = bp.po ? bp.po.p.no : ''; }
    o.add = r3(o.fromFree + o.from.reduce((a, x) => a + x.qty, 0)); o.short = r3(want - o.add);
    return o;
  }).filter(r => r.want > 1e-9);
}
function kitResApply(j, plan, reason) {
  const log = [];
  plan.filter(p => p.add > 1e-9).forEach(p => {
    if (p.from.length && typeof brwMake === 'function') brwMake(j, p.code, p.uom, p.from, reason);
    let add = p.add;
    p.idxs.forEach(li => {
      if (add <= 1e-9) return; const l = j.lines[li];
      const t = r3(Math.min(Math.max(0, num(l.required) - num(l.reserved)), add));
      if (t <= 1e-9) return; l.reserved = r3(num(l.reserved) + t); add = r3(add - t);
    });
    log.push(p.code + ' +' + qtyFmt(p.add) + (p.from.length ? ' (borrowed from ' + p.from.map(f => f.jc + ' ' + qtyFmt(f.qty)).join(', ') + ')' : ''));
  });
  const lk = kitLockAll(j);   // the Reserve button locks: nobody may borrow this stock any more
  j.kit_res_at = nowIso(); j.kit_res_by = ME.name; Store.put('job_cards', j);
  audit('kit.reserve', j.no, (log.join(' · ') || 'nothing more taken') + (lk.length ? ' · locked: ' + lk.join(', ') : ''));
  RES_CACHE.clear(); return log;
}

ACTIONS['kit-reserve'] = el => {
  if (!kitCanPlan()) return; const j = jcBy(el.dataset.jc); if (!j) return;
  const plan = kitResPlan(j); const can = plan.filter(p => p.add > 1e-9);
  if (!plan.length) {   // nothing short: the button only locks what is reserved
    const rows = kitProcRows(j).filter(r => r.reserved - r.issued > 1e-9);
    const unl = rows.filter(r => lockedFor(j.no, r.code) + 1e-9 < r.reserved - r.issued);
    if (!unl.length) { flash(esc(j.no) + ' has everything it needs and all of it is locked.'); return; }
    const t = '<div class="tbl-wrap"><table class="kr-tbl nopage nofilter"><tr><th>Process</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Reserved</th><th class="num">Locked now</th><th class="num">Will be locked</th></tr>' +
      rows.map(r => '<tr><td>' + esc(r.process) + '</td><td><b>' + esc(r.code) + '</b></td><td class="kr-name">' + esc(r.name) + '</td><td>' + esc(r.uom) + '</td><td class="num">' + qtyFmt(r.reserved - r.issued) + '</td><td class="num">' + qtyFmt(lockedFor(j.no, r.code)) + '</td><td class="num"><b>' + qtyFmt(r.reserved - r.issued) + '</b></td></tr>').join('') + '</table></div>';
    formDialog('Lock material for ' + j.no, [{ k: 'a', l: 'Job card', type: 'static', value: j.no + ' · ' + (j.article || '') }, { k: 't', l: 'Nothing is short. Locking keeps this stock for ' + j.no + ' — no other job card can borrow it.', type: 'html', value: t }], 'Lock', () => {
      const lk = kitLockAll(j); j.kit_res_at = nowIso(); j.kit_res_by = ME.name; Store.put('job_cards', j); audit('kit.lock', j.no, lk.join(', ') || 'nothing new'); RES_CACHE.clear();
      flash(esc(j.no) + ' locked — ' + lk.length + ' item(s).'); KIT_UI.view = j.no; VIEWS.kits.render(); return '';
    });
    return;
  }
  // nothing can be locked: the dialog still opens, so the reasons (and Raise PO) can be seen
  const none = !can.length;
  const pull = can.filter(p => p.from.length);
  // one row per source: free stock, or each job card that lends (with the date its process for this item runs);
  // the item's own figures are merged across its rows
  const srcRows = p => {
    const L = [];
    if (p.fromFree > 1e-9) L.push({ src: '<b>Free stock</b>', when: '', qty: p.fromFree });
    p.from.forEach(x => { const d = jcBy(x.jc); const pd = d && x.process && typeof mtProcDate === 'function' ? mtProcDate(d, x.process) : x.plan;
      L.push({ src: '<b>' + esc(x.jc) + '</b>' + (d && d.article ? ' <span class="small muted">' + esc(d.article) + '</span>' : ''), when: (x.process ? esc(x.process) + ' · ' : '') + (pd ? fmtD(pd) : '—'), qty: x.qty }); });
    // job cards that hold the item but cannot lend it: one row each, with the rule that stops it
    const noPoMe = /no approved PO pending|already borrowed/i.test(p.why || '');
    if (p.short > 1e-9 && !noPoMe && typeof brwWhyNot === 'function') brwWhyNot(p.code, j.no).forEach(x => L.push({
      src: '<b>' + esc(x.jc) + '</b>' + (x.j && x.j.article ? ' <span class="small muted">' + esc(x.j.article) + '</span>' : '') + ' <span class="small muted">holds ' + qtyFmt(x.held) + '</span><div class="small late-txt">Cannot lend: ' + esc(x.why) + '</div>',
      when: esc(x.when), qty: 0 }));
    if (!L.length || (noPoMe && !L.some(x => x.qty > 1e-9))) {
      // the borrower has no PO of its own for this item: nothing can be borrowed until one is raised
      const noPo = /no approved PO pending/i.test(p.why || '');
      const jl = (j.lines || []).find(l => norm((matBy(l.material) || {}).code || l.material) === norm(p.code)) || {};
      const ven = jl.supplier || (matBy(p.code) || {}).vendor || '';
      const whyTxt = /planned later can spare/i.test(p.why || '') ? 'No other job card holds this item' : (p.why ? p.why.charAt(0).toUpperCase() + p.why.slice(1) : 'Nothing available');
      L.push({ src: '<span class="muted">' + esc(whyTxt) + '</span>' +
        (noPo ? (window.can('purchase', 'edit') ?   /* window.can: this action has its own local 'can' (the items it locks) */ ' <button class="btn sm primary" data-act="kr-raise-po" data-ven="' + esc(ven) + '" data-code="' + esc(p.code) + '" data-jc="' + esc(j.no) + '">Raise PO</button>' : ' <span class="small pend-txt">Ask Purchase to raise a PO</span>') : ''), when: '', qty: 0 });
    }
    return L;
  };
  const tbl = '<div class="tbl-wrap"><table class="kr-tbl nopage nofilter"><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Required</th><th class="num">Already reserved</th><th class="num">Need now</th><th class="num" title="In the store and in no job card name — this can be taken straight away">Free stock</th><th>Taken from</th><th>Its process date</th><th class="num">Qty taken</th><th class="num">Still short</th></tr>' +
    plan.slice().sort((a, b) => (b.add > 1e-9) - (a.add > 1e-9)).map(p => { const L = srcRows(p); const rs = L.length > 1 ? ' rowspan="' + L.length + '"' : '';
      return L.map((x, n) => '<tr class="' + (n === 0 ? 'kr-first' : 'kr-more') + '">' +
        (n === 0 ? '<td' + rs + '><b>' + esc(p.code) + '</b></td><td class="kr-name"' + rs + '>' + esc((matBy(p.code) || {}).name || '') + '</td><td' + rs + '>' + esc(p.uom || '') + '</td><td class="num"' + rs + '>' + qtyFmt(p.required) + '</td><td class="num"' + rs + '>' + qtyFmt(p.reserved) + '</td><td class="num"' + rs + '><b>' + qtyFmt(p.want) + '</b></td><td class="num"' + rs + '>' + qtyFmt(kitOpenFree(p.code)) + '</td>' : '') +
        '<td class="kr-from">' + x.src + '</td><td class="nowrap">' + x.when + '</td><td class="num">' + (x.qty > 1e-9 ? '<b>' + qtyFmt(x.qty) + '</b>' : '') + '</td>' +
        (n === 0 ? '<td class="num ' + (p.short > 1e-9 ? 'late-txt' : 'ok-txt') + '"' + rs + '>' + (p.short > 1e-9 ? '<b>' + qtyFmt(p.short) + '</b>' : '✓') + '</td>' : '') + '</tr>').join(''); }).join('') + '</table></div>';
  const f = [{ k: 'a', l: 'Job card', type: 'static', value: j.no + ' · ' + (j.article || '') + (j.colour ? ' · ' + j.colour : '') }, { k: 't', l: '', type: 'html', value: tbl }];
  if (pull.length && !brwCanDo()) { flash('This needs material from other job cards — only the Planning Head or a Super Admin can do it.', 'err'); return; }
  if (pull.length) f.push({ k: 'why', l: 'Reason', type: 'textarea', req: true });
  // items it already holds that are not locked yet (the Reserve button locks them)
  const toLock = kitProcRows(j).filter(r => r.reserved - r.issued > 1e-9 && lockedFor(j.no, r.code) + 1e-9 < r.reserved - r.issued);
  const waitPo = plan.filter(p => p.short > 1e-9).map(p => esc(p.code) + ' ' + qtyFmt(p.short) + (p.po ? ' (waiting for ' + esc(p.po) + ')' : ' (no PO — raise one)')).join(', ');
  if (none) f.push({ k: 'n', l: '', type: 'html', value: '<div class="pend-txt" style="margin-top:6px">Nothing more can be taken now — no free stock, and no job card planned after ' + esc(j.no) + ' can lend these items.' +
    (toLock.length ? ' Reserve will lock the ' + toLock.length + ' item(s) ' + esc(j.no) + ' already has.' : ' Everything ' + esc(j.no) + ' already has is locked.') + (waitPo ? '<br>Still short: ' + waitPo + '.' : '') + '</div>' });
  if (none && !toLock.length) { formDialog('Reserve material for ' + j.no, f, 'Close', () => ''); return; }   // nothing to do: no button that does nothing
  formDialog('Reserve material for ' + j.no, f, none ? 'Lock' : 'Reserve', v => {
    kitResApply(j, plan, (v || {}).why || ''); KIT_UI.view = j.no;
    flash(none ? toLock.length + ' item(s) locked to ' + esc(j.no) + ' — nothing more could be taken' + (waitPo ? '. Still short: ' + waitPo : '') + '.'
      : can.length + ' item(s) reserved to ' + esc(j.no) + (pull.length ? ' · taken from ' + pull.reduce((a, p) => a + p.from.length, 0) + ' later job card(s)' : '') + (toLock.length ? ' · ' + toLock.length + ' item(s) locked' : '') + '. Everything it has is now locked.');
    VIEWS.kits.render(); return '';
  }, pull.length > 0);
};
// from the reserve dialog: open a new PO with this item's vendor picked, so the job card's shortage is on it
ACTIONS['kr-raise-po'] = el => {
  const ven = el.dataset.ven, code = el.dataset.code, jc = el.dataset.jc;
  const d = $('#fxDlg'); if (d) d.remove();
  PO_UI.form = true; PO_UI.editId = null; go('po');
  setTimeout(() => {
    const sel = $('#npVen');
    if (sel && ven && [...sel.options].some(o => o.value === ven)) { sel.value = ven; sel.dispatchEvent(new Event('change', { bubbles: true })); flash('New PO for ' + esc(ven) + ' — ' + esc(code) + ' for ' + esc(jc) + ' is in the list.'); }
    else flash('Pick the vendor for ' + esc(code) + (ven ? ' (' + esc(ven) + ' has nothing in the net requirement)' : '') + '.', 'err');
  }, 350);
};
ACTIONS['kit-res-view'] = el => { KIT_UI.view = KIT_UI.view === el.dataset.jc ? '' : el.dataset.jc; VIEWS.kits.render(); };
ACTIONS['kit-sel-all'] = () => { KIT_UI.sel = kitStatJcs().map(j => j.no); VIEWS.kits.render(); };
ACTIONS['kit-sel-none'] = () => { KIT_UI.sel = []; VIEWS.kits.render(); };

function kitStatJcs() {
  const q = norm(KIT_UI.q);
  return (typeof mtOpenJcs === 'function' ? mtOpenJcs() : []).filter(j => !q || [j.no, j.article, j.colour, j.brand, j.order_no].some(x => norm(x || '').includes(q)))
    .sort((a, b) => String(mtPlanDate(a) || '9999').localeCompare(String(mtPlanDate(b) || '9999')) || String(a.no).localeCompare(String(b.no)));
}

/* ---- Reserve tab: pick a date range, every job card planned in it, one Reserve button each ---- */
function kitResHtml() {
  const from = KIT_UI.from || todayYmd(), to = KIT_UI.to || ymdOf(new Date(Date.now() + 30 * 86400000));
  const plan = kitCanPlan();
  const jcs = (typeof mtOpenJcs === 'function' ? mtOpenJcs() : []).map(j => ({ j, d: mtPlanDate(j) })).filter(x => x.d && x.d >= from && x.d <= to).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : String(a.j.no).localeCompare(String(b.j.no)));
  const unplanned = (typeof mtOpenJcs === 'function' ? mtOpenJcs() : []).filter(j => !mtPlanDate(j)).sort((a, b) => String(a.no).localeCompare(String(b.no)));
  if (KIT_UI.np) unplanned.forEach(j => jcs.push({ j, d: '' }));
  const noPlan = unplanned.length;
  let h = '<div class="toolbar">' + kitTabs() + '<span class="grow"></span><span class="small">From</span> <input type="date" id="krFrom" value="' + esc(from) + '"> <span class="small">To</span> <input type="date" id="krTo" value="' + esc(to) + '"> <label class="small"><input type="checkbox" id="krNp"' + (KIT_UI.np ? ' checked' : '') + '> No plan date too</label></div>';
  h += '<div class="tbl-wrap"><table><tr><th>Job Card</th><th>Brand</th><th>Article</th><th>Colour</th><th>Plan Date</th><th class="num">Items</th><th class="num">Full</th><th class="num">Short</th><th>Status</th><th></th></tr>' +
    (jcs.length ? jcs.map(x => { const s = kitSum(x.j); const ok = s.short === 0;
      return '<tr><td><b>' + esc(x.j.no) + '</b></td><td>' + esc(x.j.brand || '') + '</td><td>' + esc(x.j.article || '') + '</td><td>' + esc(x.j.colour || '') + '</td><td>' + (x.d ? fmtD(x.d) : '<span class="muted">—</span>') + '</td><td class="num">' + s.items + '</td><td class="num">' + s.full + '</td><td class="num">' + (s.short || '') + '</td>' +
        '<td>' + (ok ? '<span class="st Done">Full kit</span>' : '<span class="st Late">' + s.short + ' short</span>') + '</td>' +
        '<td class="nowrap">' + (plan && !ok ? '<button class="btn sm primary" data-act="kit-reserve" data-jc="' + esc(x.j.no) + '">Reserve</button> ' : '') +
        '<button class="btn sm ghost" data-act="kit-res-view" data-jc="' + esc(x.j.no) + '">View</button></td></tr>'; }).join('')
      : '<tr><td colspan="10" class="empty">No job card planned between ' + fmtD(from) + ' and ' + fmtD(to) + '</td></tr>') + '</table></div>';
  if (noPlan && !KIT_UI.np) h += '<div class="small muted" style="margin-top:6px">' + noPlan + ' open job card(s) have no Line Plan date — tick "No plan date too" to list them.</div>';
  const vj = KIT_UI.view ? jcBy(KIT_UI.view) : null;
  if (vj) h += kitViewHtml(vj);
  return h;
}
function kitViewHtml(j) {
  const rows = kitProcRows(j).sort((a, b) => String(a.process).localeCompare(String(b.process)) || String(a.code).localeCompare(String(b.code)));
  return '<div class="card" style="margin-top:12px"><div class="card-b"><h2 style="margin:0 0 4px">' + esc(j.no) + ' · ' + esc(j.article || '') + (j.colour ? ' · ' + esc(j.colour) : '') + '</h2>' +
    '<div class="small muted">Plan date ' + (mtPlanDate(j) ? fmtD(mtPlanDate(j)) : '—') + (j.kit_res_at ? ' · last reserved by ' + esc(j.kit_res_by || '') + ' ' + fmtDT(j.kit_res_at) : '') + '</div>' +
    '<div class="tbl-wrap" style="margin-top:8px"><table class="nofilter nopage"><tr><th>Process</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Required</th><th class="num">Issued</th><th class="num">Reserved</th><th class="num" title="Locked for this job card with the Reserve button">Locked</th><th class="num" title="In the store and not locked by any job card">Free stock</th><th class="num">Lent out</th><th>Back on</th><th class="num">Borrowed in</th><th class="num">Short</th><th>Status</th></tr>' +
    (rows.length ? rows.map(r => '<tr><td>' + esc(r.process) + '</td><td><b>' + esc(r.code) + '</b></td><td>' + esc(r.name) + '</td><td>' + esc(r.uom) + '</td><td class="num">' + qtyFmt(r.required) + '</td><td class="num">' + (r.issued ? qtyFmt(r.issued) : '') + '</td><td class="num"><b>' + qtyFmt(r.reserved) + '</b></td><td class="num">' + qtyFmt(lockedFor(j.no, r.code)) + '</td><td class="num">' + qtyFmt(kitFreeFor(j.no, r.code)) + '</td><td class="num">' + (r.lent ? qtyFmt(r.lent) + ' <span class="small muted">' + esc(r.lentTo) + '</span>' : '') + '</td><td class="small">' + (r.lent ? esc(r.lentPo || '') + (r.lentDue ? ' · ' + fmtD(r.lentDue) : '') : '') + '</td><td class="num">' + (r.borrowed ? qtyFmt(r.borrowed) : '') + '</td><td class="num ' + (r.short ? 'late-txt' : '') + '">' + (r.short ? qtyFmt(r.short) : '') + '</td><td>' + kitDot(r) + '</td></tr>').join('')
      : '<tr><td colspan="14" class="empty">No BOM line</td></tr>') + '</table></div></div></div>';
}

/* ---- Kit status tab: tick any number of job cards, see every process and item, green or red ---- */
function kitStatHtml() {
  const list = kitStatJcs(); const sel = new Set(KIT_UI.sel.map(norm));
  let h = '<div class="toolbar">' + kitTabs() + '<span class="grow"></span><input id="kitQ" placeholder="Find a job card…" value="' + esc(KIT_UI.q) + '" style="width:220px"> <button class="btn sm" data-act="kit-sel-all">Select all</button> <button class="btn sm ghost" data-act="kit-sel-none">Clear</button></div>';
  h += '<div class="tbl-wrap"><table class="nofilter nopage"><tr><th style="width:40px"></th><th>Job Card</th><th>Brand</th><th>Article</th><th>Colour</th><th>Plan Date</th><th class="num">Items</th><th>Status</th></tr>' +
    (list.length ? list.map(j => { const s = kitSum(j);
      return '<tr><td class="c"><input type="checkbox" data-kitsel="' + esc(j.no) + '"' + (sel.has(norm(j.no)) ? ' checked' : '') + '></td><td><b>' + esc(j.no) + '</b></td><td>' + esc(j.brand || '') + '</td><td>' + esc(j.article || '') + '</td><td>' + esc(j.colour || '') + '</td><td>' + (mtPlanDate(j) ? fmtD(mtPlanDate(j)) : '—') + '</td><td class="num">' + s.items + '</td><td>' + (s.short ? '<span class="st Late">' + s.short + ' short</span>' : '<span class="st Done">Full kit</span>') + '</td></tr>'; }).join('')
      : '<tr><td colspan="8" class="empty">No open job card</td></tr>') + '</table></div>';
  const picked = KIT_UI.sel.map(jcBy).filter(Boolean);
  if (!picked.length) return h + '<div class="small muted" style="margin-top:10px">Tick the job cards above to see their full kit status.</div>';
  const out = []; picked.forEach(j => kitProcRows(j).forEach(r => out.push(Object.assign({ jc: j.no, article: j.article || '', plan: mtPlanDate(j) }, r))));
  out.sort((a, b) => String(a.jc).localeCompare(String(b.jc)) || String(a.process).localeCompare(String(b.process)) || String(a.code).localeCompare(String(b.code)));
  const full = out.filter(r => r.short <= 1e-9).length; const lentOut = out.filter(r => num(r.lent) > 1e-9).length;
  h += '<div class="small" style="margin:12px 0 6px"><b>' + picked.length + '</b> job card(s) · <b>' + out.length + '</b> process-item line(s) · <span class="ok-txt">' + full + ' full</span> · <span class="late-txt">' + (out.length - full) + ' short</span>' + (lentOut ? ' · <span class="pend-txt">' + lentOut + ' lent out</span>' : '') + '</div>';
  h += '<div class="tbl-wrap"><table><tr><th>Job Card</th><th>Article</th><th>Plan Date</th><th>Process</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Required</th><th class="num">Issued</th><th class="num">Reserved</th><th class="num" title="Locked for this job card with the Reserve button">Locked</th><th class="num" title="In the store and not locked by any job card">Free stock</th><th class="num">Lent out</th><th>Back on</th><th class="num">Borrowed in</th><th class="num">Short</th><th>Status</th></tr>' +
    out.map(r => '<tr><td><b>' + esc(r.jc) + '</b></td><td>' + esc(r.article) + '</td><td>' + (r.plan ? fmtD(r.plan) : '—') + '</td><td>' + esc(r.process) + '</td><td><b>' + esc(r.code) + '</b></td><td>' + esc(r.name) + '</td><td>' + esc(r.uom) + '</td><td class="num">' + qtyFmt(r.required) + '</td><td class="num">' + (r.issued ? qtyFmt(r.issued) : '') + '</td><td class="num">' + qtyFmt(r.reserved) + '</td><td class="num">' + qtyFmt(lockedFor(r.jc, r.code)) + '</td><td class="num">' + qtyFmt(kitFreeFor(r.jc, r.code)) + '</td><td class="num">' + (r.lent ? qtyFmt(r.lent) + ' <span class="small muted">' + esc(r.lentTo) + '</span>' : '') + '</td><td class="small">' + (r.lent ? esc(r.lentPo || '') + (r.lentDue ? ' · ' + fmtD(r.lentDue) : '') : '') + '</td><td class="num">' + (r.borrowed ? qtyFmt(r.borrowed) : '') + '</td><td class="num ' + (r.short ? 'late-txt' : '') + '">' + (r.short ? qtyFmt(r.short) : '') + '</td><td>' + kitDot(r) + '</td></tr>').join('') + '</table></div>';
  return h;
}

/* ---- Reserved stock tab: the Store's list — which job card holds how much of which item ---- */
function kitStockHtml() {
  const out = [];
  (typeof mtOpenJcs === 'function' ? mtOpenJcs() : []).forEach(j => kitProcRows(j).forEach(r => { if (num(r.reserved) <= 1e-9) return; out.push({ jc: j.no, article: j.article || '', brand: j.brand || '', plan: mtPlanDate(j), process: r.process, code: r.code, name: r.name, uom: r.uom, reserved: r.reserved }); }));
  out.sort((a, b) => String(a.code).localeCompare(String(b.code)) || String(a.plan || '9999').localeCompare(String(b.plan || '9999')) || String(a.jc).localeCompare(String(b.jc)));
  const tot = {}; out.forEach(r => { tot[norm(r.code)] = r3((tot[norm(r.code)] || 0) + r.reserved); });
  let h = '<div class="toolbar">' + kitTabs() + '<span class="grow"></span><span class="small muted">' + out.length + ' line(s) locked</span></div>';
  h += '<div class="tbl-wrap"><table><tr><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Stock</th><th class="num">Reserved (all)</th><th class="num">Free</th><th>Job Card</th><th>Brand</th><th>Article</th><th>Plan Date</th><th>Process</th><th class="num">Reserved</th></tr>' +
    (out.length ? out.map(r => '<tr><td><b>' + esc(r.code) + '</b></td><td>' + esc(r.name) + '</td><td>' + esc(r.uom) + '</td><td class="num">' + qtyFmt(stockOf(r.code)) + '</td><td class="num">' + qtyFmt(tot[norm(r.code)] || 0) + '</td><td class="num">' + qtyFmt(mtFreeNow(r.code)) + '</td><td><b>' + esc(r.jc) + '</b></td><td>' + esc(r.brand) + '</td><td>' + esc(r.article) + '</td><td>' + (r.plan ? fmtD(r.plan) : '—') + '</td><td>' + esc(r.process) + '</td><td class="num"><b>' + qtyFmt(r.reserved) + '</b></td></tr>').join('')
      : '<tr><td colspan="12" class="empty">Nothing is reserved</td></tr>') + '</table></div>';
  return h;
}

function kitTabRender() {
  const m = setMain(KIT_UI.tab === 'reserve' ? kitResHtml() : KIT_UI.tab === 'status' ? kitStatHtml() : KIT_UI.tab === 'borrow' ? brwHtml() : kitStockHtml());
  onSeg(e => { if (kitTabSeg(e)) return; if (e.target.dataset.seg === 'brwf') { BRW_UI.f = e.detail; VIEWS.kits.render(); } });
  m.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'krFrom') { KIT_UI.from = t.value; VIEWS.kits.render(); }
    else if (t.id === 'krTo') { KIT_UI.to = t.value; VIEWS.kits.render(); }
    else if (t.id === 'krNp') { KIT_UI.np = t.checked; VIEWS.kits.render(); }
    else if (t.dataset.kitsel) { const no = t.dataset.kitsel; KIT_UI.sel = t.checked ? KIT_UI.sel.concat([no]) : KIT_UI.sel.filter(x => norm(x) !== norm(no)); VIEWS.kits.render(); }
  });
  let tm; m.addEventListener('input', e => { if (e.target.id !== 'kitQ') return; clearTimeout(tm); tm = setTimeout(() => { KIT_UI.q = e.target.value; VIEWS.kits.render(); const i = $('#kitQ'); if (i) { i.focus(); i.selectionStart = i.value.length; } }, 350); });
}
