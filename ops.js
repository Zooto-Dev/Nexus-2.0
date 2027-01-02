/* Nexus 2.0 — daily work screens: Home, My Tasks, Punch, Orders, Order, Dispatch, Tracker. */
'use strict';

// a step that "finishes by itself" (job card made, BOM made, material in, dispatched) is never closed by a click:
// its button opens the screen where the work is done, with this job card already picked
function autoStepLink(def, o) {
  const rule = def && def.status && def.status.type === 'auto' ? def.status.rule : '';
  const jc = o && o.kind === 'jc' ? o.no : '';
  if (rule === 'job_card_created') return jc ? '#/jobcards/' + encodeURIComponent(jc) : '#/jobcards';
  if (rule === 'bom_created') return o && o.kind === 'jc' ? '#/bom/' + encodeURIComponent((o.customer_name || '') + '|' + (o.line.article || '')) : '#/bom';
  if (rule === 'order_dispatched') return '#/dispatch';
  if (rule === 'material_received') return '#/mattrack';
  return '';
}
// the job card material still waiting for a PO (Material Tracking rows with something left in To order)
function jcPosPending(o) {
  const keys = new Set((o.lines || []).map(l => norm(l.jc_no || '')).filter(Boolean));
  return typeof mtAll === 'function' ? (mtAll().rows || []).filter(r => r.j && keys.has(norm(r.j.no)) && num(r.toOrder) > 1e-9) : [];
}
ACTIONS['jc-pos-pending'] = el => {
  const o = fmsGet(el.dataset.o); if (!o) return;
  if (typeof fmsAutoRun === 'function') fmsAutoRun(true);
  const L = jcPosPending(o);
  if (!L.length) { flash('Every required PO is raised for ' + esc(o.no) + ' — this step closes by itself.'); route(); return; }
  const tbl = '<div class="tbl-wrap" style="max-height:60vh;overflow:auto"><table class="bomflat"><tr><th>Job Card</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Required</th><th class="num">Reserved</th><th class="num">PO raised</th><th class="num">To order</th><th>Vendor</th></tr>' +
    L.map(r => { const m = matBy(r.material) || {}; return '<tr><td><b>' + esc(r.j.no) + '</b></td><td>' + esc(r.material) + '</td><td>' + esc(m.name || '') + '</td><td>' + esc(m.uom || r.uom || '') + '</td><td class="num">' + qtyFmt(r.required) + '</td><td class="num">' + qtyFmt(r.resEff || 0) + '</td><td class="num">' + qtyFmt(r.poOrdered || 0) + '</td><td class="num late-txt"><b>' + qtyFmt(r.toOrder) + '</b></td><td>' + esc(r.vendor || m.vendor || '') + '</td></tr>'; }).join('') + '</table></div>' +
    '<div class="small" style="margin-top:8px">This step closes by itself once every line here has a PO. <a href="#/netreq" data-fx-cancel>Raise POs in Net Requirement →</a></div>';
  // the step can also be closed by hand (e.g. material bought another way, or not needed): a reason is required
  const r = resolveOrder(o); const sid = el.dataset.s; const s = r && sid && r.steps[sid]; const def = r && sid && r.spec.steps.find(x => x.id === sid);
  if (!s || !canMarkStep(def, s, r.spec)) { formDialog(o.no + ' · POs still to raise · ' + L.length + ' item(s)', [{ k: 'x', type: 'html', value: tbl }], 'Close', () => ''); return; }
  formDialog(o.no + ' · POs still to raise · ' + L.length + ' item(s)', [{ k: 'x', type: 'html', value: tbl },
    { k: 'why', l: 'Close this step by hand — reason *', type: 'textarea', value: '' }], 'Mark done manually', v => {
    const why = String(v.why || '').trim(); if (why.length < 5) return 'Write why the step is closed by hand (at least a few words).';
    markStepDone(o.id, sid, 'Closed by hand: ' + why);
    audit('fms.step_manual', o.no, (s.name || 'All required POs raised') + ' closed by hand with ' + L.length + ' item(s) still without a PO — ' + why);
    route(); return '';
  });
};
function stepDoneBtn(o, s, def, spec) {
  if (isDispatchStep(def, spec)) return can('dispatch', 'edit') ? '<a href="#/dispatch">Dispatch →</a>' : '<span class="muted small">via Dispatch</span>';
  // "Release all POs": the doer / a tracker editor closes it straight away; others can see what is still to raise
  if (def && def.status && def.status.type === 'auto' && def.status.rule === 'all_pos_raised') return canMarkStep(def, s, spec) ? '<button class="btn sm primary" data-act="step-done" data-o="' + esc(o.id) + '" data-s="' + esc(s.id) + '">Done</button>' : '<button class="btn sm" data-act="jc-pos-pending" data-o="' + esc(o.id) + '" data-s="' + esc(s.id) + '">POs pending</button>';
  if (def && def.status && def.status.type === 'auto') {
    const l = autoStepLink(def, o);
    return l ? '<a class="btn sm primary" href="' + l + '">' + (def.status.rule === 'job_card_created' ? 'Make job card' : def.status.rule === 'bom_created' ? 'Make BOM' : 'Open') + '</a>' : '<span class="muted small">closes by itself</span>';
  }
  if (!canMarkStep(def, s, spec)) return '';
  return '<button class="btn sm primary" data-act="step-done" data-o="' + esc(o.id) + '" data-s="' + esc(s.id) + '">Done</button>';
}
// Planned Dispatch Date: never a back date when the step is closed; shown on the order page; a Super Admin can change it (with a reason)
const capNoPast = k => /dispatch/i.test(String(k || ''));
function pdHtml(inst) {
  const v = (inst.extra || {}).planned_dispatch_date; if (!v && !isSuperAdmin()) return '';
  return '<span class="pill" style="background:#eef4ff;color:#1d4ed8">Planned dispatch: <b>' + (v ? fmtD(v) : '—') + '</b></span>' + (isSuperAdmin() ? '<a class="small noprint" data-act="pd-edit" data-o="' + esc(inst.id) + '">✎ Edit</a>' : '');
}
ACTIONS['pd-edit'] = el => {
  if (!isSuperAdmin()) return flash('Only a Super Admin can change the Planned Dispatch Date.', 'err');
  const inst = fmsGet(el.dataset.o); if (!inst) return; const old = (inst.extra || {}).planned_dispatch_date || '';
  formDialog('Planned Dispatch Date · ' + (inst.no || ''), [{ k: 'date', l: 'Planned Dispatch Date', type: 'date', value: old, req: true }, { k: 'why', l: 'Reason', type: 'textarea', req: true }], 'Save', v => {
    if (!v.date) return 'Pick a date.'; if (v.date === old) return 'The date is the same.';
    inst.extra = Object.assign({}, inst.extra || {}, { planned_dispatch_date: v.date }); fmsPut(inst);
    const p = Store.all('prod_plans').find(x => norm(x.jc_no) === norm(inst.no));
    if (p && p.dispatch_date !== v.date) { p.history = (p.history || []).concat([{ at: nowIso(), by: ME.name, old: p.dispatch_date, new: v.date, reason: v.why + ' (Super Admin)' }]); p.dispatch_date = v.date; Store.put('prod_plans', p); }
    audit('o2d.dispatch_date', inst.no, (old ? fmtD(old) : '—') + ' → ' + fmtD(v.date) + ' · ' + v.why);
    flash('Planned Dispatch Date changed to ' + fmtD(v.date) + '.'); route();
  });
};
ACTIONS['step-done'] = el => {
  const tr = el.closest('tr'); const note = tr && tr.querySelector('input[data-note]'); const nv = note ? note.value.trim() : '';
  const o = fmsGet(el.dataset.o); const r = o && resolveOrder(o); const def = r && r.spec.steps.find(x => x.id === el.dataset.s);
  const need = def && needAny(def.need) ? def.need : null;
  if (!def || (!def.capture && !need)) { markStepDone(el.dataset.o, el.dataset.s, nv); route(); return; }
  const f = def.capture ? ((r.spec.fields || []).find(x => x.key === def.capture.field) || { label: def.capture.field, type: 'date' }) : null;
  const bag = { photos: [], files: [], remark: '', date: '' };
  const old = $('#capDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'capDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg"><div class="dlg-h">' + esc(o.no) + ' · ' + esc(def.name) + '</div><table class="jckv">' +
    (f ? '<tr><td class="k">' + esc(f.label) + ' *</td><td class="v">' + (f.options ? '<select id="capVal"><option value=""></option>' + f.options.filter(Boolean).map(x => '<option>' + esc(x) + '</option>').join('') + '</select>' : '<input id="capVal" type="' + (f.type === 'datetime' ? 'datetime-local' : f.type === 'date' ? 'date' : 'text') + '"' + (capNoPast(def.capture.field) ? ' min="' + todayYmd() + '"' : '') + ' value="' + esc((o.extra || {})[def.capture.field] || '') + '">') + '</td></tr>' : '') +
    (need ? needRows(need, !!need.attach, !!need.remark) : '') + '</table>' +
    '<div class="dlg-f"><span id="capMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-cap-x>Cancel</button><button class="btn primary" data-cap-ok>Done</button></div></div>';
  document.body.appendChild(d); if (f) $('#capVal').focus();
  if (need) needWire(d, bag);
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-cap-x]')) { d.remove(); return; }
    if (!ev.target.closest('[data-cap-ok]')) return;
    const v = f ? $('#capVal').value.trim() : '';
    if (f && !v) { $('#capMsg').textContent = 'Enter ' + f.label + '.'; return; }
    if (f && capNoPast(def.capture.field) && v.slice(0, 10) < todayYmd()) { $('#capMsg').textContent = f.label + ' cannot be a back date — pick today or later.'; return; }
    if (need) { const bad = needCheck(d, need, bag, !!need.attach, !!need.remark); if (bad) { $('#capMsg').textContent = bad; return; } }
    d.remove(); markStepDone(el.dataset.o, el.dataset.s, nv || bag.remark, v, need ? bag : null); route();
  });
};
function dueToday(s) { const d = s.planned; return d && ymdOf(d) === todayYmd(); }

/* ---------------- Home: one person's dashboard (Admin can pick anyone) ---------------- */
const HT_UI = { who: '', f: 'all', heldAll: false, team: null, tab: 'work' };
function personTasks(doer) {
  const now = new Date(), today = todayYmd(), since = new Date(Date.now() - 30 * 86400000), cal = calInfo();
  const late = (p, a) => { if (!p || !a || a <= p) return 0; try { return cal.workMinutesBetween(p, a); } catch (e) { return Math.round((a - p) / 60000); } };
  const openSt = p => p && p < now ? 'Delayed' : p && ymdOf(p) === today ? 'Pending' : 'Upcoming';
  const out = [];
  fmsDocs().forEach(o => {
    if (o.priority === 'Cancelled') return;
    const r = resolveOrder(o); if (!r) return;
    r.order.forEach(id => {
      const s = r.steps[id]; if (!s || norm(s.doer) !== norm(doer) || !stepShown(s)) return;
      const def = r.spec.steps.find(x => x.id === id);
      const base = { task: s.name + (s.per && s.per !== 'jc' ? ' (per ' + s.per + ')' : ''), ref: s.per === 'order' ? (o.order_no || o.no) : o.no, party: o.customer_name || o.brand || '', what: o.kind === 'jc' ? (o.line.article || '') + (o.line.colour ? ' · ' + o.line.colour : '') : (o.article || ''), src: o.kind === 'sample' ? 'Sample' : 'FMS', planned: s.planned || null, photos: fmsPhotos(o) };
      if (s.status === 'Pending' || s.status === 'Late') out.push(Object.assign(base, { status: s.status === 'Late' ? 'Delayed' : openSt(s.planned), delay: s.status === 'Late' ? s.delayMinutes : 0, btn: stepDoneBtn(o, s, def, r.spec) }));
      else if (s.actual && new Date(s.actual) >= since) out.push(Object.assign(base, { status: 'Completed', done: new Date(s.actual), delay: s.delayMinutes || 0 }));
    });
  });
  clRows(ymdOf(since), ymdOf(new Date(Date.now() + 7 * 86400000)), t => norm(t.doer) === norm(doer)).forEach(r => {
    const base = { task: r.task, ref: r.t.ref || (r.type === 'Delegation' ? '' : r.freq), party: r.t.party || '', src: r.t.demo ? 'Demo' : (r.t.src && typeof clSrcLabel === 'function' ? clSrcLabel(r.t) : r.type), id: r.t.id, planned: r.planned };
    if (r.actual) { if (r.actual >= since) out.push(Object.assign(base, { status: r.kind === 'blocked' ? (r.ok ? 'Excused' : 'Not done') : 'Completed', done: r.actual, delay: r.delay, why: r.remark || '' })); return; }
    const st = r.status === 'Overdue' ? 'Delayed' : r.status;
    out.push(Object.assign(base, { status: st, delay: r.status === 'Overdue' ? r.delay : 0, btn: r.status === 'Upcoming' && !clEarlyOk(r.t) ? '' : clDoneBtn(r.t, r.ymd) }));
  });
  // Nexus work, and Payroll Admin / HR tickets (resolved in Payroll, so no button here)
  allTasks().filter(x => (x.src0 === 'Nexus' || x.src0 === 'HR Ticket') && norm(x.owner) === norm(doer)).forEach(x => {
    const hr = x.src0 === 'HR Ticket';
    const base = { task: x.task, ref: x.ref, party: x.party, src: hr ? 'Payroll ticket' : 'Nexus', planned: x.planned };
    if (x.done) { if (x.actual >= since) out.push(Object.assign(base, { status: 'Completed', done: x.actual, delay: x.delay })); return; }
    out.push(Object.assign(base, { status: x.status === 'Delayed' ? 'Delayed' : x.status, delay: x.delay, btn: hr ? '<span class="small muted">Resolve in Payroll</span>' : '<a class="btn sm" href="' + esc(x.link) + '">Open</a>' }));
  });
  return out;
}
// pictures that make an FMS task clear: the sample photo, or each article's job card photo (BOM photo before the job card exists)
// returns references ({ col, id }), not the pictures: the list shows a 📷 per photo and fetches it on a tap
function fmsPhotos(o) {
  if (o.kind === 'sample') return phHas('samples', o) ? [{ col: 'samples', id: o.id }] : [];
  const out = [];
  (o.lines || []).forEach(l => {
    const j = l.jc_no && jcBy(l.jc_no);
    const b = !(j && phHas('job_cards', j)) && Store.all('boms').filter(x => norm(x.article) === norm(l.article) && (!x.brand || norm(x.brand) === norm(o.customer_name || '')) && phHas('boms', x) && (!l.colour || !x.colour || norm(x.colour) === norm(l.colour))).sort((a, c) => (c.version || 0) - (a.version || 0))[0];
    const ref = j && phHas('job_cards', j) ? { col: 'job_cards', id: j.id } : b ? { col: 'boms', id: b.id } : null; if (ref && !out.some(x => x.col === ref.col && x.id === ref.id)) out.push(ref);
  });
  return out.slice(0, 4);
}
function homeData(who) {
  const sa = isSuperAdmin(); const self = norm(who) === norm(ME.doer);
  const since = new Date(Date.now() - 30 * 86400000);
  const tasks = personTasks(who);
  const names = new Set(Store.all('users').filter(u => u.doer && norm(u.doer) === norm(who)).map(u => u.name));
  const pa = paRows();
  const paDone = pa.filter(r => r.actual && r.actual >= since && names.has(r.by));
  const paMine = self || sa ? pa.filter(r => paOpen(r) && (sa || paDef(r.k).can(r))) : [];
  const done = tasks.filter(t => t.status === 'Completed');
  const doneN = done.length + paDone.length, onTime = done.filter(t => !t.late).length + paDone.filter(r => !(r.delay > 0)).length;
  // other people's work that cannot start because this person's step is late
  const held = [];
  allOpenSteps().forEach(x => {
    if (x.step.status !== 'Late' || norm(x.step.doer) !== norm(who)) return;
    const r = resolveOrder(x.order); if (!r) return;
    (x.spec.steps || []).forEach(d => {
      const after = (Array.isArray(d.trigger) ? d.trigger : [d.trigger]).some(t => t && t.type === 'afterStep' && t.step === x.step.id);
      const ds = r.steps[d.id]; if (!after || !ds || ds.status === 'Done' || norm(ds.doer) === norm(who)) return;
      held.push({ what: d.name, doer: ds.doer || '', ref: x.order.no, party: x.order.customer_name, because: x.step.name, planned: x.step.planned, delay: x.step.delayMinutes || 0 });
    });
  });
  // group activities (PO approval, invoice approval, issuance…) only on one's own home: the viewer is the one others wait on
  (self ? paMine : []).filter(r => r.status === 'Late' && !actDoer(r) && paDef(r.k).next).forEach(r => held.push({ what: paDef(r.k).next, doer: '', ref: r.ref, party: r.party, because: r.act, planned: r.planned, delay: r.delay }));
  held.sort((a, b) => b.delay - a.delay);
  // escalations: only the tickets this person is part of (doer, Level 1 or Level 2 owner)
  try { escRun(); } catch (e) { console.error(e); }
  const tickets = Store.all('tickets').filter(t => ticketEscalated(t) && names.has(t.by));
  const escAll = Store.all('escalations').filter(e => e.status === 'Open' && escInvolved(e, who)).sort((a, b) => b.level - a.level || (a.planned < b.planned ? -1 : 1));
  const escs = escAll.filter(e => norm(e.doer) === norm(who));          // this person's own escalated tasks
  const escToMe = escAll.filter(e => norm(e.doer) !== norm(who));       // others' tasks escalated to this person (Level 1 / Level 2)
  const sc = scoreOf(who, 30, true);
  return { tasks, done, doneN, onTime, score: sc ? Math.round(sc.quality) : null, sc, held, tickets, escs, escToMe, open: paMine.filter(r => r.status === 'Pending').sort((a, b) => a.planned - b.planned) };
}
function homeTaskTable(tasks) {
  const order = { Delayed: 0, 'Not done': 1, Pending: 2, Upcoming: 3, Completed: 4, Excused: 5 };
  const list = tasks.filter(t => HT_UI.f === 'all' || t.status === HT_UI.f).sort((a, b) => order[a.status] - order[b.status] ||
    (a.status === 'Delayed' ? b.delay - a.delay : a.status === 'Completed' ? b.done - a.done : (a.planned || 0) - (b.planned || 0)));
  const cls = { Delayed: 'Late', Pending: 'Pending', Upcoming: 'Waiting', Completed: 'Done', 'Not done': 'Late', Excused: 'Cancelled' };
  const n = k => k === 'all' ? tasks.length : tasks.filter(t => t.status === k).length;
  return '<div class="dcard"><div class="dh3">My tasks<span class="grow"></span>' +
    seg('htf', ['all', 'Delayed', 'Pending', 'Upcoming', 'Completed'].map(k => ({ v: k, l: (k === 'all' ? 'All' : k) + ' ' + n(k) })), HT_UI.f) + '</div>' +
    '<div class="tbl-wrap"><table data-pg="home_tasks"><tr><th class="num">#</th><th>Task</th><th>Reference</th><th>Party</th><th>Planned</th><th>Completed</th><th>Status</th><th class="num">Delay</th><th></th></tr>' +
    (list.length ? list.map((t, i) => '<tr><td class="num">' + (i + 1) + '</td><td>' + esc(t.task) + '<div class="muted small">' + esc(t.src) + (t.what ? ' · ' + esc(t.what) : '') + '</div>' + taskExtraHtml(t.id) + ((t.photos || []).length ? '<div class="tphotos">' + t.photos.map(r => typeof r === 'string' ? photoThumb(r) : phIcon(r.col, r.id)).join(' ') + '</div>' : '') + '</td><td><b>' + esc(t.ref || '') + '</b></td><td>' + esc(t.party || '') + '</td><td class="nowrap">' + (t.planned ? fmtDT(t.planned) : '') + '</td><td class="nowrap">' + (t.done ? fmtDT(t.done) : '') + '</td>' +
      '<td><span class="st ' + (cls[t.status] || 'Waiting') + '">' + t.status + '</span>' + (t.why ? '<div class="small muted">' + esc(t.why) + '</div>' : '') + '</td><td class="num' + (t.late ? ' late-txt' : '') + '">' + (t.delay ? (typeof fmtDelayH === 'function' && t.holdMin != null ? fmtDelayH(t) : fmtDelay(t.delay)) : '') + '</td><td class="right">' + (t.btn || '') + '</td></tr>').join('')
      : '<tr><td colspan="9" class="empty">No tasks</td></tr>') + '</table></div></div>';
}
VIEWS.home = {
  mod: 'dashboard', render() {
    const pick = isSuperAdmin();   // only the Super Admin can look at someone else's Home
    if (!HT_UI.who || !pick) HT_UI.who = ME.doer || '';
    const who = HT_UI.who; const self = norm(who) === norm(ME.doer); const sa = isSuperAdmin();
    const doers = Array.from(new Set(Store.all('users').filter(u => u.active !== false && u.doer).map(u => u.doer).concat(who ? [who] : []))).sort();
    const D = homeData(who); const T = D.tasks;
    const names = new Set(Store.all('users').filter(u => u.doer && norm(u.doer) === norm(who)).map(u => u.name));
    const cnt = k => T.filter(t => t.status === k).length;
    const person = self ? ME.name : (Store.all('users').find(u => norm(u.doer) === norm(who)) || {}).name || who;

    // header
    let h = '<div class="dhd"><div><h1>Good ' + (new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening') + ', ' + esc(ME.name.split(' ')[0]) + '</h1><div class="muted small">' + new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + esc(settings().company || '') + '</div></div><span class="grow"></span>' +
      (pick ? '<label class="small muted">Showing <select id="htWho">' + doers.map(d => '<option' + (norm(d) === norm(who) ? ' selected' : '') + '>' + esc(d) + '</option>').join('') + '</select></label>' + (who && !self ? '<button class="btn sm primary" data-act="sx-open" data-t="doer" data-k="' + esc(who) + '">Full summary</button>' : '') : '') +
      '<button class="btn sm" data-act="find-email">✉ Find email</button>' +
      '<button class="btn sm" data-act="home-feedback">Feedback</button>' +
      '<button class="btn sm primary" data-act="home-ticket">+ Raise Ticket</button>' +
      (sa && Store.all('checklist').some(t => t.demo) ? '<button class="btn sm danger" data-act="ht-demo-del" data-confirm="Remove all demo tasks?">Remove demo tasks</button>' : '') + '</div>';

    // Super Admin looking at their own Home: approvals, 2nd escalations, MIS score, bottlenecks
    if (sa && self) {
      h += saHomeHtml(names);
      setMain(h);
      onSeg(e => { const k = e.target.dataset.seg;
        if (k === 'sxTab') { if (e.detail !== 'score') SX_UI.open = null; SX_UI.tab = e.detail; VIEWS.home.render(); window.scrollTo(0, 0); return; }
        if (k === 'sdWho') SD_UI.who = e.detail; else if (k === 'sdF') SD_UI.f = e.detail; else
        if (k === 'mrf') MR_UI.f = e.detail; else if (k === 'sxView') SX_UI.view = e.detail; else if (k === 'sxGran') SX_UI.gran = e.detail; else if (k === 'sxMx') SX_UI.mx = e.detail;
        else if (k === 'pfPer') PF_UI.per = e.detail; else if (k === 'pfSort') PF_UI.sort = e.detail; else return;
        VIEWS.home.render(); });
      sxBind(); if (typeof pfBind === 'function') pfBind();
      const w0 = $('#htWho'); if (w0) w0.addEventListener('change', () => { HT_UI.who = w0.value; VIEWS.home.render(); });
      $('#main').addEventListener('change', e => { if (e.target.id === 'saFrom' || e.target.id === 'saTo') { SA_UI[e.target.id === 'saFrom' ? 'from' : 'to'] = e.target.value; VIEWS.home.render(); } });
      return;
    }
    // summary cards
    const ring = D.sc ? D.sc.score.toFixed(1) : '—';
    const ringCol = D.score == null ? 'var(--line)' : D.score >= 90 ? 'var(--done)' : D.score >= 70 ? 'var(--pending)' : 'var(--late)';
    const card = (f, v, l, sub, cls) => '<a class="dk-c' + (HT_UI.f === f ? ' on' : '') + '" data-act="ht-f" data-f="' + f + '"><span class="l">' + l + '</span><span class="v ' + (cls || '') + '">' + v + '</span><span class="s">' + sub + '</span></a>';
    h += '<div class="dk">' +
      '<div class="dk-c dk-score"><div class="ring" style="background:conic-gradient(' + ringCol + ' ' + (D.score || 0) + '%, var(--line2) 0)"><b>' + ring + '</b></div><div><span class="l">Score · 30 days</span><span class="s">' + (D.sc ? D.sc.completed + ' of ' + D.sc.total + ' done · ' + D.sc.onTime + ' on time' : 'no tasks yet') + '</span></div></div>' +
      card('Delayed', cnt('Delayed'), 'Delayed', 'past planned time', 'late-txt') +
      card('Pending', cnt('Pending'), 'Pending today', 'due before tonight', 'pend-txt') +
      card('Upcoming', cnt('Upcoming'), 'Upcoming', 'planned later', '') +
      card('Completed', cnt('Completed'), 'Completed', 'last 30 days', 'done-txt') +
      '<a class="dk-c" data-act="ht-held"><span class="l">Held up</span><span class="v ' + (D.held.length ? 'late-txt' : '') + '">' + D.held.length + '</span><span class="s">others waiting on ' + (self ? 'you' : esc(who)) + '</span></a></div>';

    // tabs like the Super Admin home: each section in exactly one tab
    const S = { work: '', held: '', esc: '', team: '', score: '', req: '', act: '', co: '' };
    if (self && typeof pcTeamCard === 'function' && isPcUser()) S.work += pcTeamCard();
    if (self && typeof longHoldCard === 'function' && holdOk()) S.work += longHoldCard();
    if (typeof escL1Card === 'function' && Store.all('escalations').some(e => e.status === 'Open' && e.level === 1 && norm(e.l1 || '') === norm(who))) S.work += escL1Card(who);
    if (self && typeof sampleApprCard === 'function') S.work += sampleApprCard(false);
    if (self && typeof sadjHomeCard === 'function' && typeof sadjCanApprove === 'function' && sadjCanApprove()) S.work += sadjHomeCard();
    S.work += homeTaskTable(T);
    S.score += myScoreCard(who);
    const heldShow = HT_UI.heldAll ? D.held : D.held.slice(0, 6);
    S.held += '<div class="dcard" id="heldCard"><div class="dh3">' + (self ? 'Held up because of me' : 'Held up because of ' + esc(person)) + '<span class="n">' + D.held.length + '</span></div>' +
      (D.held.length ? heldShow.map(x => '<div class="dl"><div><div class="t">' + esc(x.what) + (x.doer ? ' <span class="muted">· ' + esc(x.doer) + '</span>' : '') + '</div><div class="m">' + esc([x.ref, x.party].filter(Boolean).join(' · ')) + '</div><div class="m">Waiting on ' + (self ? 'my' : esc(person) + '\'s') + ' <b>' + esc(x.because) + '</b> · planned ' + fmtDT(x.planned) + '</div></div><div class="d">' + fmtDelay(x.delay) + '</div></div>').join('') +
        (D.held.length > 6 ? '<div class="dl-more"><a data-act="ht-held-all">' + (HT_UI.heldAll ? 'Show less' : 'Show all ' + D.held.length) + '</a></div>' : '') : '<div class="dl-empty">Nothing is held up</div>') + '</div>';
    const escLine = e => { const role = norm(e.doer) === norm(who) ? 'Doer' : norm(e.l1) === norm(who) ? 'Level 1' : 'Level 2';
      return '<a class="dl" href="#/escalations"><div><div class="t">' + esc(e.task) + '</div><div class="m">' + esc(e.no) + ' · ' + esc([e.ref, e.party].filter(Boolean).join(' · ')) + ' · ' + esc(e.doer) + '</div><div class="m">L' + e.level + ' · ' + role + (e.commit_at ? ' · new date ' + fmtDT(e.commit_at) : '') + '</div></div><div class="d">L' + e.level + '</div></a>'; };
    // this person's own tasks that escalated (+ their tickets that escalated)
    const escN = D.tickets.length + D.escs.length;
    S.esc += '<div class="dcard"><div class="dh3">Escalations<span class="n' + (escN ? ' red' : '') + '">' + escN + '</span><span class="grow"></span><a class="small" href="#/escalations">All</a></div>' +
      (escN ? D.escs.slice(0, 6).map(escLine).join('') +
        D.tickets.slice(0, 3).map(t => '<a class="dl" href="#/tickets"><div><div class="t">' + esc(t.subject) + '</div><div class="m">Ticket ' + esc(t.no) + ' · ' + esc(t.dept) + ' · ' + esc(t.by) + '</div></div><div class="d">' + Math.floor((Date.now() - new Date(t.at)) / 3600000) + 'h</div></a>').join('')
        : '<div class="dl-empty">No escalations</div>') + '</div>';
    // others' tasks escalated to this person (Level 1 / Level 2 owner)
    if (D.escToMe.length) S.esc += '<div class="dcard"><div class="dh3">' + (self ? 'Escalated to me' : 'Escalated to ' + esc(person)) + '<span class="n red">' + D.escToMe.length + '</span><span class="grow"></span><a class="small" href="#/escalations">All</a></div>' + D.escToMe.slice(0, 6).map(escLine).join('') + '</div>';

    // the team of a head of department: score and what is still open with each person
    const tmList = typeof teamOf === 'function' ? teamOf(who) : [];
    if (tmList.length) S.team = HT_UI.tab === 'team' ? sxTeamHtml(who, tmList) + (SX_UI.open ? '' : teamCard(who)) : ' ';   // score view + every person's open work (the score only counts tasks whose plan date has come)   // the Score view of the Super Admin, for me + the people under me
    // requests this person sent for approval
    S.req += myRequestsCard(names);
    if (typeof feedbackCard === 'function') S.req += feedbackCard(names);
    // open activities (purchase / store / approvals)
    if (self || sa) S.act += '<div class="dcard"><div class="dh3">' + (sa ? 'Open activities (everyone)' : 'My open activities') + '<span class="n">' + D.open.length + '</span></div><div class="tbl-wrap"><table><tr><th>Activity</th><th>Reference</th><th>Party</th><th>Responsible</th><th>Planned</th><th>Status</th></tr>' +
      (D.open.length ? D.open.slice(0, 60).map(r => '<tr><td>' + esc(r.act) + '</td><td><b>' + esc(r.ref) + '</b></td><td>' + esc(r.party) + '</td><td>' + esc(paDef(r.k).grp) + '</td><td class="nowrap">' + fmtDT(r.planned) + '</td><td><span class="st Pending">Pending</span></td></tr>').join('') : '<tr><td colspan="6" class="empty">Nothing open</td></tr>') + '</table></div></div>';

    // company overview for Admin
    if (isAdminRole()) {
      const orders = Store.all('orders'); const openOrders = orders.map(o => ({ o, st: orderState(o) })).filter(x => x.st.open);
      const late = allOpenSteps().filter(x => x.step.status === 'Late');
      const pos = openPOs(); const poOver = pos.filter(p => p.expected && p.expected < todayYmd());
      const reqs = Store.all('requisitions').filter(r => r.status === 'Pending');
      const swPend = []; Store.all('inwards').filter(invApproved).forEach(i => (i.qc || []).forEach(q => { if (q.result === 'Mismatch' && !q.m_status) swPend.push(q); }));
      const jcOpen = Store.all('job_cards').filter(j => j.status !== 'Closed');
      const smPend = Store.all('inwards').filter(i => i.status === 'Pending GRN' && i.inv_status === 'Approved' && (i.qc || []).some(q => !q.result));
      const payPend = Store.all('dispatches').filter(d => !d.cancelled && d.payment !== 'Received');
      const month = todayYmd().slice(0, 7);
      const dspQty = Store.all('dispatches').filter(d => !d.cancelled && (d.date || '').startsWith(month)).reduce((s2, d) => s2 + d.lines.reduce((a2, l) => a2 + num(l.qty), 0), 0);
      S.co += '<div class="dsec">Company</div><div class="dk dk-co">' +
        '<a class="dk-c" href="#/orders"><span class="l">Open orders</span><span class="v">' + openOrders.length + '</span></a>' +
        '<a class="dk-c" href="#/orders/late"><span class="l">Late steps</span><span class="v ' + (late.length ? 'late-txt' : '') + '">' + late.length + '</span></a>' +
        '<a class="dk-c" href="#/dispatch"><span class="l">Ready to dispatch</span><span class="v">' + readyForDispatch().length + '</span></a>' +
        '<div class="dk-c"><span class="l">Dispatched this month</span><span class="v">' + qtyFmt(dspQty) + '</span></div>' +
        '<a class="dk-c" href="#/tickets"><span class="l">Open tickets</span><span class="v">' + Store.all('tickets').filter(t => t.status !== 'Closed').length + '</span></a></div>';
      const dep = (name, view, items) => '<tr class="click" data-act="go" data-v="' + view + '"><td><b>' + name + '</b></td>' + [0, 1].map(k => items[k] ? '<td>' + esc(items[k][0]) + '</td><td class="num' + (items[k][2] ? ' late-txt' : '') + '">' + items[k][1] + '</td>' : '<td></td><td></td>').join('') + '</tr>';
      const byDoer = {}; late.forEach(x => { const k = x.step.doer || '—'; const b2 = byDoer[k] || (byDoer[k] = { n: 0, d: 0 }); b2.n++; b2.d += x.step.delayMinutes; });
      const lateRows = Object.entries(byDoer).sort((a2, b2) => b2[1].n - a2[1].n);
      const stage = {}; openOrders.forEach(x => { stage[x.st.label] = (stage[x.st.label] || 0) + 1; });
      S.co += '<div class="grid2"><div class="dcard"><div class="dh3">Departments</div><div class="tbl-wrap"><table class="nopage"><tr><th>Department</th><th>Item</th><th class="num">Count</th><th>Item</th><th class="num">Count</th></tr>' +
        dep('Purchase', 'purchasedash', [['open PO', pos.length, false], ['overdue', poOver.length, poOver.length > 0]]) +
        dep('Merchant', 'swatch', [['QC mismatch', swPend.length, swPend.length > 0], ['open JCs', jcOpen.length, false]]) +
        dep('Store', 'issuance', [['req to issue', reqs.length, false], ['QC pending', smPend.length, false]]) +
        dep('Production', 'planning', [['orders in flow', openOrders.length, false], ['late steps', late.length, late.length > 0]]) +
        dep('Accounts', 'invoices', [['payment pending', payPend.length, false]]) +
        dep('Dispatch', 'dispatch', [['ready', readyForDispatch().length, false]]) + '</table></div></div>' +
        '<div class="dcard"><div class="dh3">Late by doer</div><div class="tbl-wrap"><table class="nopage"><tr><th>Doer</th><th class="num">Late</th><th class="num">Avg delay</th></tr>' +
        (lateRows.length ? lateRows.map(([k, b2]) => '<tr><td>' + esc(k) + '</td><td class="num late-txt">' + b2.n + '</td><td class="num">' + fmtDelay(Math.round(b2.d / b2.n)) + '</td></tr>').join('') : '<tr><td colspan="3" class="empty">Nothing late</td></tr>') + '</table></div>' +
        '<div class="dh3" style="border-top:1px solid var(--line2)">Open orders by stage</div><div class="tbl-wrap"><table class="nopage"><tr><th>Stage</th><th class="num">Orders</th></tr>' +
        (Object.keys(stage).length ? Object.entries(stage).sort((a2, b2) => b2[1] - a2[1]).map(([k, n2]) => '<tr><td>' + esc(k) + '</td><td class="num">' + n2 + '</td></tr>').join('') : '<tr><td colspan="2" class="empty">No open orders</td></tr>') + '</table></div></div></div>';
      if (sa) {
        const board = scoreRows(ymdOf(new Date(Date.now() - 30 * 86400000)), todayYmd());
        S.co += '<div class="dcard"><div class="dh3">People score · last 30 days<span class="grow"></span><a class="small" href="#/scorecard">Scorecard</a></div><div class="tbl-wrap"><table><tr><th>Doer</th><th>Department</th><th class="num">Total</th><th class="num">Done</th><th class="num">On time</th><th class="num">Overdue</th><th class="num">Score</th><th class="num">Level 2</th></tr>' +
          (board.length ? board.map(r => '<tr class="click" data-act="ht-who" data-d="' + esc(r.doer) + '"><td>' + esc(r.doer) + '</td><td>' + esc(r.dept) + '</td><td class="num">' + r.total + '</td><td class="num">' + r.completed + '</td><td class="num">' + r.onTime + '</td><td class="num' + (r.overdue ? ' late-txt' : '') + '">' + r.overdue + '</td><td class="num"><b class="' + scoreCls(r.score) + '">' + r.score.toFixed(2) + '</b></td><td class="num' + (r.esc2 ? ' late-txt' : '') + '">' + r.esc2 + '</td></tr>').join('') : '<tr><td colspan="8" class="empty">No tasks yet</td></tr>') + '</table></div></div>';
      }
    }
    const escN2 = D.tickets.length + D.escs.length + D.escToMe.length;
    const tabs = [{ v: 'work', l: 'My work' }, { v: 'held', l: 'Held up' + (D.held.length ? ' · ' + D.held.length : '') }, { v: 'esc', l: 'Escalations' + (escN2 ? ' · ' + escN2 : '') }]
      .concat(S.team ? [{ v: 'team', l: 'My team' }] : [], [{ v: 'score', l: 'Score' }, { v: 'req', l: 'My requests' }], S.act ? [{ v: 'act', l: 'Open activities' }] : [], S.co ? [{ v: 'co', l: 'Company' }] : []);
    if (!tabs.some(t => t.v === HT_UI.tab)) HT_UI.tab = 'work';
    h += '<div class="toolbar" style="margin-top:6px">' + seg('htTab', tabs, HT_UI.tab) + '</div>' + (S[HT_UI.tab] || '<div class="panel empty">Nothing here</div>');
    const m = setMain(h);
    if (HT_UI.tab === 'team' && typeof sxBind === 'function') sxBind();
    const w = $('#htWho'); if (w) w.addEventListener('change', () => { HT_UI.who = w.value; HT_UI.heldAll = false; VIEWS.home.render(); });
    onSeg(e => { const sk = e.target.dataset.seg; if (sk === 'htTab') { if (e.detail !== 'team') SX_UI.open = null; HT_UI.tab = e.detail; VIEWS.home.render(); return; } if (sk === 'sxView' || sk === 'sxGran' || sk === 'sxMx') { SX_UI[sk === 'sxView' ? 'view' : sk === 'sxGran' ? 'gran' : 'mx'] = e.detail; VIEWS.home.render(); return; } if (e.target.dataset.seg === 'htf') { HT_UI.f = e.detail; VIEWS.home.render(); } if (e.target.dataset.seg === 'mrf') { MR_UI.f = e.detail; VIEWS.home.render(); } });
    return m;
  }
};
ACTIONS['ht-f'] = el => { HT_UI.f = HT_UI.f === el.dataset.f ? 'all' : el.dataset.f; HT_UI.tab = 'work'; VIEWS.home.render(); };
ACTIONS['ht-held'] = () => { HT_UI.tab = 'held'; VIEWS.home.render(); };
ACTIONS['ht-held-all'] = () => { HT_UI.heldAll = !HT_UI.heldAll; HT_UI.tab = 'held'; VIEWS.home.render(); };
ACTIONS['ht-who'] = el => { if (!el.dataset.d) return; SX_UI.open = null; HT_UI.who = el.dataset.d; HT_UI.f = 'all'; VIEWS.home.render(); window.scrollTo(0, 0); };
ACTIONS['ht-demo-del'] = () => {
  if (!isSuperAdmin()) return;
  const d = Store.all('checklist').filter(t => t.demo); d.forEach(t => Store.del('checklist', t.id));
  audit('checklist.demo_removed', String(d.length), ''); flash(d.length + ' demo tasks removed.'); VIEWS.home.render();
};

function nextStepsOf(x) {
  const deps = (x.spec.steps || []).filter(d => (Array.isArray(d.trigger) ? d.trigger : [d.trigger]).some(t => t && t.type === 'afterStep' && t.step === x.step.id));
  return deps.map(d => d.name).join(', ');
}

/* ---------------- My Tasks ---------------- */
const TASK_UI = { who: 'mine', when: 'open', q: '' };
function taskTable(list, compact) {
  if (!list.length) return '<div class="tbl-wrap"><div class="empty">No open tasks</div></div>';
  return '<div class="tbl-wrap"><table class="bomflat"><tr><th>Job card</th><th>Brand</th><th>Article</th><th>Priority</th><th>Step</th>' + (compact ? '' : '<th>Doer</th>') + '<th>Planned</th><th>Status</th><th class="num">Delay</th>' + (compact ? '' : '<th>Note</th>') + '<th></th></tr>' +
    list.map(x => '<tr><td><a href="#/order/' + esc(x.order.id) + '">' + esc(x.step.per === 'order' ? (x.order.order_no || x.order.no) : x.order.no) + '</a></td><td>' + esc(x.order.customer_name) + '</td><td>' + esc(x.order.line ? x.order.line.article + (x.order.line.colour ? ' · ' + x.order.line.colour : '') : (x.order.article || '')) + '</td><td>' + (x.order.priority === 'Urgent' ? '<span class="late-txt">Urgent</span>' : esc(x.order.priority || '')) + '</td>' +
      '<td>' + esc(x.step.name) + (x.step.per && x.step.per !== 'jc' ? ' <span class="muted small">per ' + x.step.per + '</span>' : '') + '</td>' + (compact ? '' : '<td>' + esc(x.step.doer || '') + '</td>') +
      '<td class="nowrap">' + fmtDT(x.step.planned) + '</td><td>' + stHtml(x.step.status) + '</td><td class="num late-txt">' + fmtDelay(x.step.delayMinutes) + '</td>' +
      (compact ? '' : '<td><input data-note placeholder="optional" style="min-width:120px"></td>') + '<td class="right">' + stepDoneBtn(x.order, x.step, x.def, x.spec) + '</td></tr>').join('') + '</table></div>';
}
/* My Tasks: everyone sees only their own work, split into tabs (like the Super Admin home).
   Admin / PC can look at anyone; a HOD at the people of their department. */
const MYT_UI = { tab: 'fms', who: '', st: 'open' };
function mtScope() {
  const me = String((ME && ME.doer) || '').toUpperCase();
  if (atAll()) return { me, list: allDoers(), all: true, label: 'Everyone' };
  const tm = myTeam(); if (tm.length) return { me, list: [me].concat(tm), all: false, label: 'Me + my team' };
  return { me, list: [me], all: false, label: '' };
}
VIEWS.tasks = {
  mod: 'tasks', render() {
    const sc = mtScope(); if (!MYT_UI.who || (MYT_UI.who !== '*' && !sc.list.some(d => norm(d) === norm(MYT_UI.who)) && norm(MYT_UI.who) !== norm(sc.me))) MYT_UI.who = sc.me;
    if (MYT_UI.who === '*' && !sc.label) MYT_UI.who = sc.me;
    const set = MYT_UI.who === '*' ? new Set(sc.list.map(norm)) : new Set([norm(MYT_UI.who)]); const one = MYT_UI.who !== '*';
    const mine = d => set.has(norm(d || ''));
    const since = new Date(Date.now() - 30 * 86400000);
    const rows = allTasks().filter(t => mine(t.doer || t.owner) && !t.demo && !t.dup);
    const kind = t => t.key.startsWith('fms|') ? 'fms' : t.key.startsWith('cl|') || t.key.startsWith('tk|') ? 'cl' : t.key.startsWith('pa|') ? 'pa' : 'other';
    const openOf = k => rows.filter(t => kind(t) === k && !t.done && t.status !== 'Upcoming' && t.status !== 'Waiting').length;
    const tickets = Store.all('escalations').filter(e => e.status === 'Open' && mine(e.doer));
    const tabs = [{ v: 'fms', l: 'Order steps (FMS) · ' + openOf('fms') }, { v: 'cl', l: 'Checklist, delegated & tickets · ' + openOf('cl') }, { v: 'pa', l: 'Nexus work · ' + openOf('pa') }, { v: 'tk', l: 'Tickets · ' + tickets.length }, { v: 'sc', l: 'Score' }];
    let h = '<div class="toolbar">' + seg('mtTab', tabs, MYT_UI.tab) +
      (sc.list.length > 1 ? '<select id="mtWho"><option value="' + esc(sc.me) + '"' + (norm(MYT_UI.who) === norm(sc.me) ? ' selected' : '') + '>Me (' + esc(sc.me || '-') + ')</option>' + (sc.label ? '<option value="*"' + (MYT_UI.who === '*' ? ' selected' : '') + '>' + esc(sc.label) + '</option>' : '') +
        sc.list.filter(d => norm(d) !== norm(sc.me)).map(d => '<option' + (norm(d) === norm(MYT_UI.who) ? ' selected' : '') + '>' + esc(d) + '</option>').join('') + '</select>' : '') + '</div>';
    if (MYT_UI.tab === 'tk') h += escTable(tickets.sort((a, b) => (a.planned || '') < (b.planned || '') ? -1 : 1), false);
    else if (MYT_UI.tab === 'sc') {
      if (one) h += myScoreCard(MYT_UI.who);
      else { const sr = scoreRows(ymdAdd(todayYmd(), -30), todayYmd()).filter(r => mine(r.doer)); const f1 = x => (Math.round(x * 10) / 10).toFixed(1);
        h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Doer</th><th>Department</th><th class="num">Total</th><th class="num">Done</th><th class="num">On time</th><th class="num">Late</th><th class="num">Overdue</th><th class="num">On-time %</th><th class="num">Score</th></tr>' +
          (sr.length ? sr.map(r => '<tr><td><b>' + esc(r.doer) + '</b></td><td>' + esc(r.dept) + '</td><td class="num">' + r.total + '</td><td class="num">' + r.completed + '</td><td class="num">' + r.onTime + '</td><td class="num">' + r.late + '</td><td class="num">' + r.overdue + '</td><td class="num">' + f1(r.onTimePct) + '</td><td class="num"><b class="' + scoreCls(r.score) + '">' + r.score.toFixed(2) + '</b></td></tr>').join('') : '<tr><td colspan="9" class="empty">No tasks in the last 30 days</td></tr>') + '</table></div>'; }
    } else {
      const k = MYT_UI.tab; const list = rows.filter(t => kind(t) === k);
      const pick = st => list.filter(t => st === 'all' ? !t.done || (t.actual && t.actual >= since) : st === 'open' ? !t.done && ['Delayed', 'Pending', 'On hold'].includes(t.status) : st === 'done' ? t.done && t.actual >= since : st === 'today' ? !t.done && t.planned && ymdOf(t.planned) === todayYmd() : t.status === st);
      h += '<div class="toolbar">' + seg('mtSt', [{ v: 'open', l: 'Open · ' + pick('open').length }, { v: 'Delayed', l: 'Delayed · ' + pick('Delayed').length }, { v: 'today', l: 'Today · ' + pick('today').length }, { v: 'Upcoming', l: 'Upcoming · ' + pick('Upcoming').length }, { v: 'done', l: 'Done (30 days) · ' + pick('done').length }], MYT_UI.st) + '</div>';
      const shown = pick(MYT_UI.st).sort((a, b) => MYT_UI.st === 'done' ? b.actual - a.actual : (b.delay - a.delay) || ((a.planned || 0) - (b.planned || 0)));
      if (k === 'fms' && MYT_UI.st !== 'done' && MYT_UI.st !== 'Upcoming') {   // open FMS steps keep their Done button
        const keys = new Set(shown.map(t => t.key));
        h += taskTable(allOpenSteps().filter(x => keys.has('fms|' + x.order.id + '|' + x.step.id)), one);
      } else {
        const tk = new Map(Store.all('escalations').filter(e => e.status === 'Open').map(e => [e.key, e]));
        h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Process</th><th>Task</th><th>Reference</th><th>Party</th>' + (one ? '' : '<th>Doer</th>') + '<th>Planned</th><th>Actual</th><th>Status</th><th class="num">Delay</th><th>Ticket</th><th></th></tr>' +
          (shown.length ? shown.map(t => '<tr><td>' + esc(t.proc || '') + '</td><td>' + esc(t.task) + '</td><td><b>' + esc(t.ref || '') + '</b></td><td>' + esc(t.party || '') + '</td>' + (one ? '' : '<td>' + esc(t.doer) + '</td>') +
            '<td class="nowrap">' + (t.planned ? fmtDT(t.planned) : '') + '</td><td class="nowrap">' + (t.actual ? fmtDT(t.actual) : '') + '</td><td><span class="st ' + (t.status === 'Done on time' ? 'Done' : t.status === 'Delayed' || t.status === 'Done late' ? 'Late' : t.status === 'Pending' ? 'Pending' : 'Waiting') + '">' + esc(t.status) + '</span></td>' +
            '<td class="num' + (t.late ? ' late-txt' : '') + '">' + (t.delay ? fmtDelayH(t) : '') + '</td><td>' + (tk.get(t.key) ? esc(tk.get(t.key).no) : '') + '</td><td><a href="' + esc(t.link) + '">Open</a></td></tr>').join('')
            : '<tr><td colspan="' + (one ? 10 : 11) + '" class="empty">Nothing here</td></tr>') + '</table></div>';
      }
    }
    setMain(h);
    onSeg(e => { const g = e.target.dataset.seg; if (g === 'mtTab') MYT_UI.tab = e.detail; else if (g === 'mtSt') MYT_UI.st = e.detail; else return; VIEWS.tasks.render(); });
    const w = $('#mtWho'); if (w) w.addEventListener('change', () => { MYT_UI.who = w.value; VIEWS.tasks.render(); });
  }
};

/* ---------------- Punch order ---------------- */
const CORE_FIELDS = ['created_at', 'order_no', 'order_date', 'brand', 'buyer_po', 'po_expiry_date', 'tooling_no', 'channel', 'category', 'priority', 'qty'];
function GENDERS_() { return optList('gender'); }
function PACKS_() { return optList('packing'); }
let PUNCH = null;
function blankLine() { return { article: '', style: '', colour: '', gender: '', size_run: '', sizes: [], qty: 0, pack: '', pack_qty: '' }; }
// "6-10" / "6X10" -> [6..10]; "S,M,L" -> list; single -> [value]
function parseSizeRun(str) {
  const t = String(str || '').trim().replace(/\s+/g, '');
  if (!t) return [];
  const m = t.match(/^(\d+)[xX×\-](\d+)$/);
  if (m) { const a = +m[1], b = +m[2]; if (b >= a && b - a <= 30) { const out = []; for (let k = a; k <= b; k++) out.push(String(k)); return out; } }
  if (t.includes(',')) return t.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
  return [t.toUpperCase()];
}
// the highest Job Card number the cloud holds right now — one small query, not a full sync
async function jcCloudMax() {
  if (!(CLOUD && !SANDBOX && CLOUD_OK && SB)) return 0;
  try {
    const { data, error } = await SB.from('nx_docs').select('collection,data').in('collection', ['orders', 'job_cards']);
    if (error || !data) return 0;
    let max = 0; const scan = no => { if (no && String(no).startsWith('ZF-')) max = Math.max(max, parseInt(String(no).slice(3), 10) || 0); };
    data.forEach(r => { const d = r.data || {}; if (r.collection === 'job_cards') scan(d.no); else (d.lines || []).forEach(l => scan(l.jc_no)); });
    return max;
  } catch (e) { console.warn(e); return 0; }
}
async function jcFresh() {
  if (!(CLOUD && !SANDBOX && CLOUD_OK && SB)) return;
  for (let i = 0; i < 50 && pendingWrites; i++) await new Promise(r => setTimeout(r, 100));   // let my own saves finish first
  SYNC_BUSY = false; try { await cloudSync(); } catch (e) { console.warn(e); }
}
// after saving: if the cloud already has another order with one of these JC numbers, take new numbers
async function jcUniqueCheck(o) {
  if (!CLOUD || SANDBOX || !SB) return;
  for (let tries = 0; tries < 3; tries++) {
    const { data, error } = await SB.from('nx_docs').select('id,data').eq('collection', 'orders').neq('id', o.id);
    if (error) return;
    const taken = new Set(); (data || []).forEach(r => ((r.data || {}).lines || []).forEach(x => x.jc_no && taken.add(norm(x.jc_no))));
    Store.all('job_cards').forEach(j => { if (norm(j.order_no || '') !== norm(o.no)) taken.add(norm(j.no)); });
    const clash = o.lines.some(l => taken.has(norm(l.jc_no)));
    if (!clash) return;
    await jcFresh(); let seq = jcNoBase();
    o.lines.forEach(l => { seq += 1; l.jc_no = 'ZF-' + String(seq).padStart(4, '0'); }); o.no = o.lines[0].jc_no;
    Store.put('orders', o); audit('order.renumber', o.no, 'another order took the earlier number'); flash('Another order took that Job Card number — this order is now ' + esc(o.no) + '.', 'err');
    if (curView().v === 'punch') VIEWS.punch.render();
  }
}
function jcNoBase() {
  let max = 0;
  const scan = no => { if (no && String(no).startsWith('ZF-')) max = Math.max(max, parseInt(String(no).slice(3), 10) || 0); };
  Store.all('job_cards').forEach(j => scan(j.no));
  Store.all('orders').forEach(o => (o.lines || []).forEach(l => scan(l.jc_no)));
  return max;
}
function lineQty(l) { return (l.sizes && l.sizes.length) ? l.sizes.reduce((a, x) => a + num(x.qty), 0) : num(l.qty); }
function sizeSummary(l) { return (l.sizes && l.sizes.length) ? l.sizes.filter(x => num(x.qty) > 0).map(x => x.size + ':' + qtyFmt(x.qty)).join(' · ') : (l.size || ''); }
function newPunch(order) {
  PUNCH = order ? clone(order) : { id: null, order_date: todayYmd(), brand: '', customer_id: '', buyer_po: '', po_expiry_date: '', tooling_no: '', channel: '', category: '', priority: '', remarks: '', extra: {}, lines: [] };
  if (!PUNCH.lines.length || PUNCH.lines[PUNCH.lines.length - 1].article) PUNCH.lines.push(blankLine());
}
function fieldOptions(key) { const p = activeProcess(); const f = p && p.spec.fields.find(x => x.key === key); return f && f.options ? f.options.filter(o => o !== '') : []; }
function lineSel(f, opts, val) { return '<select data-f="' + f + '"><option value=""></option>' + opts.map(o => '<option' + (norm(o) === norm(val || '') ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>'; }
VIEWS.punch = {
  mod: 'orders', edit: true, render(param) {
    if (param) { const o = Store.get('orders', param); if (!o) return go('orders'); if (dispatchedQty(o).total > 0) { flash('Dispatched orders cannot be edited.', 'err'); return go('order', o.id); }
      const jcs = Store.all('job_cards').filter(j => norm(j.order_no || '') === norm(o.no) && j.status !== 'Cancelled'); if (jcs.length) { flash('This order has job card ' + esc(jcs.map(j => j.no).join(', ')) + ' — it cannot be edited now. Cancel the job card and make a new one for a change.', 'err'); return go('order', o.id); } if (!PUNCH || PUNCH.id !== o.id) newPunch(o); }
    else if (!PUNCH || PUNCH.id) newPunch();
    const proc = activeProcess();
    if (!proc) { setMain('<div class="panel">No active FMS flow. Activate one in FMS Builder first.</div>'); return; }
    const extra = proc.spec.fields.filter(f => f.source === 'form' && !CORE_FIELDS.includes(f.key));
    const P = PUNCH;
    let h = (P.id ? '<h1>Edit ' + esc(P.no) + '</h1>' : '') + '<div class="panel punch">';

    h += '<datalist id="dlArt">' + Store.all('items').map(i => '<option value="' + esc(i.code) + '">' + esc(i.name + ' · ' + (i.group || '')) + '</option>').join('') + '</datalist>';
    h += '<div class="hdr">' +
      '<label>Order date<input id="pDate" type="date" value="' + esc(P.order_date) + '"></label>' +
      '<label>Brand *<select id="pBrand">' + selOpts(Store.all('customers').filter(c => brandOk(c.name)).map(c => c.name).sort(), P.brand || P.customer_name) + '</select></label>' +
      '<label>Buyer PO no *<input id="pPo" value="' + esc(P.buyer_po) + '"></label>' +
      '<label>PO expiry date *<input id="pExp" type="date" value="' + esc(P.po_expiry_date) + '"></label>' +
      '<label>Tooling / Mould no<input id="pTool" value="' + esc(P.tooling_no) + '"></label>' +
      '<label>Category *<select id="pCat">' + selOpts(optList('category'), P.category) + '</select></label>' +
      '<label>Channel *<select id="pChan">' + selOpts(optList('channel'), P.channel) + '</select></label>' +
      '<label>Priority' + seg('priority', [{ v: '', l: 'Normal' }, { v: 'Urgent', l: 'Urgent' }], P.priority === 'Urgent' ? 'Urgent' : '') + '</label>' +
      '<label>Remarks<input id="pRem" value="' + esc(P.remarks) + '"></label>' +
      extra.map(f => '<label>' + esc(f.label) + (f.options && f.options.length <= 4 ? seg('x_' + f.key, f.options, (P.extra || {})[f.key]) :
        '<input data-extra="' + esc(f.key) + '" type="' + (f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text') + '" value="' + esc((P.extra || {})[f.key]) + '"' + (f.options ? ' list="dl_' + esc(f.key) + '"' : '') + '>' + (f.options ? '<datalist id="dl_' + esc(f.key) + '">' + f.options.map(o => '<option value="' + esc(o) + '">').join('') + '</datalist>' : '')) + '</label>').join('') +
      '</div>';
    h += '<table class="lines"><tr><th style="width:28px">#</th><th style="min-width:260px">Article</th><th style="width:150px">Style</th><th style="width:100px">Colour</th><th style="width:95px">Gender</th><th style="width:95px">Size Run</th><th class="num" style="width:80px">Total Qty</th><th style="width:115px">Packing</th><th style="width:170px">Asst/Solid Qty</th><th style="width:30px"></th></tr>' +
      P.lines.map((l, i) => {
        let row = '<tr data-i="' + i + '"><td class="muted">' + (i + 1) + '</td>' +
          '<td><input data-f="article" list="dlArt" value="' + esc(l.article) + '" title="' + esc(l.article) + '" autocomplete="off"></td>' +
          '<td><select data-f="style">' + styleOpts(l.style) + '</select></td>' +
          '<td><input data-f="colour" value="' + esc(l.colour) + '"></td>' +
          '<td>' + lineSel('gender', GENDERS_(), l.gender) + '</td>' +
          '<td><input data-f="size_run" placeholder="6-10" value="' + esc(l.size_run || l.size || '') + '" title="Enter size run (6-10 or 6X10)"></td>' +
          '<td class="num"><b data-lq>' + (lineQty(l) ? qtyFmt(lineQty(l)) : '') + '</b></td>' +
          '<td>' + lineSel('pack', PACKS_(), l.pack) + '</td>' +
          '<td class="small" data-lsum>' + (l.sizes && l.sizes.length && !l._szo
            ? '<a data-act="punch-sz-toggle" data-i="' + i + '" title="Edit size-wise qty">' + esc(sizeSummary(l) || 'sizes') + ' ✎</a>'
            : '<span class="muted">' + esc(sizeSummary(l)) + '</span>') + '</td>' +
          '<td><button class="btn ghost sm" data-act="punch-del" data-i="' + i + '" title="Remove">×</button></td></tr>';
        // size-wise entry row: open while entering; collapses once done so the next article is safe to type
        if (l.sizes && l.sizes.length && !l._szo) return row;
        row += '<tr class="szrow" data-sz-for="' + i + '"><td></td><td colspan="9">' +
          ((l.sizes && l.sizes.length) ? '<div class="szgrid"><span class="muted small" style="align-self:center">Asst/Solid Qty \u2014 size-wise:</span>' +
            l.sizes.map((sz, k) => '<span class="szbox"><input data-szl data-i="' + i + '" data-k="' + k + '" value="' + esc(sz.size) + '" title="Size"><input type="number" min="0" data-szq data-i="' + i + '" data-k="' + k + '" value="' + (sz.qty || '') + '" placeholder="qty" title="Qty for size ' + esc(sz.size) + '"></span>').join('') +
            '<a data-act="punch-size-add" data-i="' + i + '" class="small">+ size</a>' +
            '<button class="btn sm" data-act="punch-sz-done" data-i="' + i + '">Done ✓</button></div>'
            : '') + '</td></tr>';
        return row;
      }).join('') +
      '<tr><td></td><td colspan="4"><a data-act="punch-add">+ Add article</a></td><td></td><td class="num"><b id="pTq"></b></td><td></td><td></td><td></td></tr></table>';
    h += '<div class="toolbar" style="margin:12px 0 0"><button class="btn primary" data-save data-act="punch-save">' + (P.id ? 'Save changes' : 'Save order') + '</button>' +
      (P.id ? '<a href="#/order/' + esc(P.id) + '" data-act="punch-cancel">Cancel</a>' : '<button class="btn" data-act="punch-draft">' + (P.draft_no ? 'Update draft ' + esc(P.draft_no) : 'Keep as draft') + '</button><a data-act="punch-clear">Clear</a>') + '<span class="grow"></span><button class="btn sm" data-act="punch-last" title="Alt + L">Repeat last order</button><button class="btn ghost sm" data-act="punch-keys" title="F1">Shortcut keys</button><span id="pMsg" class="small"></span></div></div>' + (P.id || typeof draftsHtml !== 'function' ? '' : draftsHtml());
    const m = setMain(h);
    punchTotals();
    m.addEventListener('input', e => {
      if (e.target.dataset.szq != null) { const l = PUNCH.lines[+e.target.dataset.i]; l.sizes[+e.target.dataset.k].qty = num(e.target.value); const tr = $('tr[data-i="' + e.target.dataset.i + '"]'); $('[data-lq]', tr).textContent = lineQty(l) ? qtyFmt(lineQty(l)) : ''; const sm = $('[data-lsum]', tr); if (sm) sm.textContent = sizeSummary(l); punchTotals(); }
      if (e.target.dataset.szl != null) { PUNCH.lines[+e.target.dataset.i].sizes[+e.target.dataset.k].size = e.target.value.trim().toUpperCase(); }
    });
    m.addEventListener('change', e => {
      punchLineChange(e);
      if (e.target.dataset.f === 'size_run') {
        punchCollect();
        const i = +e.target.closest('tr').dataset.i; const l = PUNCH.lines[i];
        const run = parseSizeRun(e.target.value);
        if (l._szo && l.sizes && l.sizes.length === run.length && run.every((szn, k) => norm(l.sizes[k].size) === norm(szn))) return; // same run fired again — skip re-render
        l.size_run = e.target.value.trim().toUpperCase();
        l.sizes = run.map(szn => { const ex = (l.sizes || []).find(x => norm(x.size) === norm(szn)); return { size: szn, qty: ex ? ex.qty : '' }; });
        l._szo = true;
        VIEWS.punch.render(PUNCH.id);
        const first = $('tr[data-sz-for="' + i + '"] [data-szq]'); if (first) first.focus();
      }
    });
    m.addEventListener('paste', punchPaste);
    m.addEventListener('keydown', e => {
      if (punchKeys(e)) return;
      if (e.key !== 'Enter') return;
      if (e.target.dataset.szq != null) {
        e.preventDefault();
        const boxes = $$('[data-szq][data-i="' + e.target.dataset.i + '"]'); const at = boxes.indexOf(e.target);
        if (at < boxes.length - 1) return boxes[at + 1].focus();
        // last size box done: close this line's size grid and move to the next article
        const i2 = +e.target.dataset.i;
        punchCollect(); PUNCH.lines[i2]._szo = false;
        if (i2 === PUNCH.lines.length - 1) PUNCH.lines.push(blankLine());
        VIEWS.punch.render(PUNCH.id);
        const nx = $('tr[data-i="' + (i2 + 1) + '"] [data-f="article"]'); if (nx) nx.focus();
        return;
      }
      if (!e.target.dataset.f) return;
      e.preventDefault(); punchCollect();
      const tr = e.target.closest('tr'); const i = +tr.dataset.i;
      if (e.target.dataset.f === 'size_run') { e.target.dispatchEvent(new Event('change', { bubbles: true })); return; }
      const flat = $$('[data-f]', tr); const at = flat.indexOf(e.target);
      if (at < flat.length - 1) return flat[at + 1].focus();
      if (i === PUNCH.lines.length - 1) { PUNCH.lines.push(blankLine()); VIEWS.punch.render(PUNCH.id); }
      const next = $('tr[data-i="' + (i + 1) + '"] [data-f="article"]'); if (next) next.focus();
    });
    if (!P.brand && !P.customer_name) $('#pBrand').focus();
  }
};
/* ---------- order punch shortcut keys (F1 lists them) ---------- */
const PUNCH_KEYS = [
  ['Enter', 'Next box; on the last box of a row, the next row'], ['Ctrl + S  /  Ctrl + Enter', 'Save order'],
  ['Alt + N', 'Add a new article row'], ['Alt + D', 'Copy this row below (change only the colour / sizes)'],
  ['Ctrl + D', 'Copy this box from the row above'], ['Ctrl + ↑ / Ctrl + ↓', 'Same box in the row above / below'],
  ['Alt + Q', 'Open the size-wise qty of this row'], ['Esc (in size-wise qty)', 'Close the size-wise qty'],
  ['Alt + C', 'Same article in more colours: type the colours, one row each'], ['Alt + R', 'Size-wise qty in one go: 10 (every size) · 10 20 20 20 10 · 1-2-2-2-1 x 10'],
  ['Alt + L', 'Repeat the last order of this brand'], ['Ctrl + V (from Excel)', 'Paste many rows at once: Article, Style, Colour, Gender, Size Run, Total Qty, Packing, Asst/Solid Qty'],
  ['Alt + Delete', 'Remove this row'], ['F1', 'This list']
];
ACTIONS['punch-keys'] = () => {
  const old = document.getElementById('pKeys'); if (old) old.remove();
  const d = document.createElement('div'); d.className = 'dlg-back'; d.id = 'pKeys';
  d.innerHTML = '<div class="dlg" style="max-width:560px"><div class="dlg-h">Order punch shortcut keys</div><table class="jckv">' + PUNCH_KEYS.map(k => '<tr><td class="k"><b>' + esc(k[0]) + '</b></td><td class="v">' + esc(k[1]) + '</td></tr>').join('') +
    '</table><div class="dlg-f"><span class="grow"></span><button class="btn primary" data-x>OK</button></div></div>';
  document.body.appendChild(d);
  d.addEventListener('click', ev => { if (ev.target === d || ev.target.closest('[data-x]')) d.remove(); });
  d.addEventListener('keydown', ev => { if (ev.key === 'Escape' || ev.key === 'F1') { ev.preventDefault(); d.remove(); } });
  d.querySelector('[data-x]').focus();
};
function punchKeys(e) {
  const t = e.target; const ctrl = e.ctrlKey || e.metaKey;
  const trI = t.closest && t.closest('tr[data-i]'), trS = t.closest && t.closest('tr[data-sz-for]');
  const i = trI ? +trI.dataset.i : trS ? +trS.dataset.szFor : -1;
  const focusF = (r, f) => { const el = $('tr[data-i="' + r + '"] [data-f="' + f + '"]'); if (el) { el.focus(); if (el.select) try { el.select(); } catch (x) {} } return !!el; };
  const stop = () => { e.preventDefault(); e.stopPropagation(); return true; };
  if (e.key === 'F1') { stop(); ACTIONS['punch-keys'](); return true; }
  if (ctrl && (e.code === 'KeyS' || e.key === 'Enter')) { stop(); ACTIONS['punch-save'](); return true; }
  if (e.altKey && e.code === 'KeyN') { stop(); ACTIONS['punch-add'](); return true; }
  if (e.altKey && e.code === 'KeyL') { stop(); ACTIONS['punch-last'](); return true; }
  if (i < 0) return false;
  const f = t.dataset.f;
  if (e.altKey && e.code === 'KeyC') { stop(); punchColours(i); return true; }
  if (e.altKey && e.code === 'KeyR') { stop(); punchQtyAll(i); return true; }
  if (e.altKey && e.code === 'KeyD') {
    stop(); punchCollect(); const c = clone(PUNCH.lines[i]); c.jc_no = ''; c._szo = false; PUNCH.lines.forEach(l => { l._szo = false; });
    PUNCH.lines.splice(i + 1, 0, c); VIEWS.punch.render(PUNCH.id); focusF(i + 1, 'colour'); return true;
  }
  if (e.altKey && (e.key === 'Delete' || e.code === 'Delete')) { stop(); ACTIONS['punch-del']({ dataset: { i: String(i) } }); focusF(Math.min(i, PUNCH.lines.length - 1), 'article'); return true; }
  if (e.altKey && e.code === 'KeyQ') {
    stop(); punchCollect(); const l = PUNCH.lines[i];
    if (!(l.sizes || []).length) { flash('Enter the Size Run first (e.g. 6-10).', 'err'); focusF(i, 'size_run'); return true; }
    l._szo = true; VIEWS.punch.render(PUNCH.id); const q = $('tr[data-sz-for="' + i + '"] [data-szq]'); if (q) q.focus(); return true;
  }
  if (e.key === 'Escape' && trS) { stop(); punchCollect(); PUNCH.lines[i]._szo = false; VIEWS.punch.render(PUNCH.id); focusF(i, 'pack'); return true; }
  if (ctrl && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && f) { stop(); focusF(i + (e.key === 'ArrowUp' ? -1 : 1), f); return true; }
  if (ctrl && e.code === 'KeyD' && f) {
    stop(); if (i < 1) return true; const up = $('tr[data-i="' + (i - 1) + '"] [data-f="' + f + '"]'); if (!up) return true;
    t.value = up.value; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true }));
    if (f !== 'size_run') punchCollect(); return true;
  }
  return false;
}
// size-wise qty from one line of text: "10" = every size 10 · "10 20 20 20 10" = in size-run order · "6:10 7:20" · "1-2-2-2-1 x 10" = ratio × cartons
function punchQtyText(l, txt) {
  const t = String(txt || '').trim().toLowerCase(); if (!t) return '';
  if (!(l.sizes || []).length) l.sizes = parseSizeRun(l.size_run).map(sz => ({ size: sz, qty: '' }));
  if (!l.sizes.length) return 'Enter the Size Run first (e.g. 6-10)';
  if (t.includes(':')) {
    const pairs = t.split(/[\s,;]+/).filter(Boolean).map(x => x.split(':')); if (pairs.some(x => x.length !== 2 || x[1] === '' || isNaN(+x[1]))) return 'Write it as size:qty, e.g. 6:10 7:20';
    pairs.forEach(([sz, q]) => { const ex = l.sizes.find(x => norm(x.size) === norm(sz)); if (ex) ex.qty = num(q); else l.sizes.push({ size: sz.trim().toUpperCase(), qty: num(q) }); }); return '';
  }
  const m = t.match(/^([\d\s\-,\/]+?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/);
  const parts = (m ? m[1] : t).split(/[\s\-,\/]+/).filter(Boolean); const mul = m ? num(m[2]) : 1;
  if (parts.some(x => isNaN(+x))) return 'Only numbers, e.g. 10 or 10 20 20 20 10 or 1-2-2-2-1 x 10';
  if (parts.length === 1 && !m) { l.sizes.forEach(x => { x.qty = num(parts[0]); }); return ''; }
  if (parts.length !== l.sizes.length) return 'Size Run ' + (l.size_run || '') + ' has ' + l.sizes.length + ' sizes (' + l.sizes.map(x => x.size).join(', ') + ') — give ' + l.sizes.length + ' numbers, you gave ' + parts.length;
  l.sizes.forEach((x, k) => { x.qty = num(parts[k]) * mul; }); return '';
}
function punchQtyAll(i) {
  punchCollect(); const l = PUNCH.lines[i];
  if (!(l.sizes || []).length && !parseSizeRun(l.size_run).length) { flash('Enter the Size Run first (e.g. 6-10).', 'err'); return; }
  const run = (l.sizes || []).length ? l.sizes.map(x => x.size) : parseSizeRun(l.size_run);
  formDialog('Size-wise qty · ' + (l.article || 'row ' + (i + 1)) + ' · sizes ' + run.join(', '), [{ k: 'q', l: 'Qty', value: '', req: true }], 'OK', v => {
    const err = punchQtyText(l, v.q); if (err) return err;
    l.qty = lineQty(l); l._szo = false; VIEWS.punch.render(PUNCH.id); const nx = $('tr[data-i="' + i + '"] [data-f="pack"]'); if (nx) nx.focus(); return '';
  });
}
function punchColours(i) {
  punchCollect(); const l = PUNCH.lines[i];
  formDialog('More colours · ' + (l.article || 'row ' + (i + 1)), [{ k: 'c', l: 'Colours (comma or new line)', type: 'textarea', req: true }], 'Add rows', v => {
    const cs = Array.from(new Set(String(v.c || '').split(/[\n,;]+/).map(x => x.trim().toUpperCase()).filter(Boolean)));
    if (!cs.length) return 'Type at least one colour';
    const rows = cs.map(c => Object.assign(clone(l), { colour: c, jc_no: '', _szo: false }));
    if (!String(l.colour || '').trim()) PUNCH.lines.splice(i, 1, ...rows); else PUNCH.lines.splice(i + 1, 0, ...rows);
    PUNCH.lines.forEach(x => { x._szo = false; }); if (PUNCH.lines[PUNCH.lines.length - 1].article) PUNCH.lines.push(blankLine()); VIEWS.punch.render(PUNCH.id); flash(cs.length + ' row(s) added.'); return '';
  });
}
ACTIONS['punch-last'] = () => {
  punchCollect(); const P = PUNCH; if (!P.brand) { flash('Pick the brand first.', 'err'); const b = $('#pBrand'); if (b) b.focus(); return; }
  const last = Store.all('orders').filter(o => norm(o.customer_name || o.brand) === norm(P.brand) && o.id !== P.id).sort((a, b) => String(b.created_at || b.order_date || '').localeCompare(String(a.created_at || a.order_date || '')))[0];
  if (!last) { flash('No earlier order of ' + esc(P.brand) + '.', 'err'); return; }
  const add = (last.lines || []).map(l => ({ article: l.article || '', style: l.style || '', colour: l.colour || '', gender: l.gender || '', size_run: l.size_run || l.size || '', sizes: (l.sizes || []).length ? l.sizes.map(x => ({ size: x.size, qty: x.qty })) : parseSizeRun(l.size_run || l.size).map(sz => ({ size: sz, qty: '' })), qty: lineQty(l), pack: l.pack || '', pack_qty: '' }));
  P.lines = P.lines.filter(l => l.article || lineQty(l) > 0).concat(add); P.lines.push(blankLine());
  if (!P.category && last.category) P.category = last.category; if (!P.channel && last.channel) P.channel = last.channel;
  VIEWS.punch.render(P.id); flash(add.length + ' row(s) copied from ' + esc(last.no) + ' (' + fmtD(last.order_date || last.created_at) + ') — change the qty and Buyer PO.');
};
// paste many rows from Excel: columns in screen order, or by a header row (Article, Style, Colour, Gender, Size Run, Total Qty, Packing, Asst/Solid Qty)
const PASTE_COLS = ['article', 'style', 'colour', 'gender', 'size_run', 'total', 'pack', 'szqty'];
function punchPaste(e) {
  const t = e.target; if (!t || !t.dataset || !t.dataset.f) return;
  const txt = (e.clipboardData || window.clipboardData).getData('text') || '';
  if (!/[\t\n]/.test(txt.trim())) return;   // a single value: normal paste
  e.preventDefault(); punchCollect();
  let rows = txt.replace(/\r/g, '').split('\n').filter(r => r.trim() !== '').map(r => r.split('\t').map(x => x.trim()));
  const i0 = +t.closest('tr[data-i]').dataset.i; let start = Math.max(0, PASTE_COLS.indexOf(t.dataset.f === 'size_run' ? 'size_run' : t.dataset.f));
  let map = PASTE_COLS.slice(start);
  const hdr = rows[0].map(norm);
  const hk = h => /article/.test(h) ? 'article' : /style/.test(h) ? 'style' : /colou?r/.test(h) ? 'colour' : /gender/.test(h) ? 'gender' : /size\s*run|^size$/.test(h) ? 'size_run' : /total/.test(h) ? 'total' : /pack/.test(h) ? 'pack' : /asst|solid|size.?wise|qty/.test(h) ? 'szqty' : '';
  if (hdr.some(h => /article/.test(h))) { map = hdr.map(hk); rows = rows.slice(1); }
  const pick = (list, v) => list.find(x => norm(x) === norm(v)) || '';
  const bad = [];
  rows.forEach((r, n) => {
    const idx = i0 + n; while (PUNCH.lines.length <= idx) PUNCH.lines.push(blankLine());
    const l = PUNCH.lines[idx]; const get = k => { const c = map.indexOf(k); return c >= 0 && c < r.length ? r[c] : null; };
    if (get('article') != null) l.article = get('article').toUpperCase();
    if (get('style') != null) l.style = pick(optList('style'), get('style')) || (get('style') ? (bad.push('row ' + (idx + 1) + ' style ' + get('style')), '') : '');
    if (get('colour') != null) l.colour = get('colour').toUpperCase();
    if (get('gender') != null) l.gender = pick(GENDERS_(), get('gender'));
    if (get('pack') != null) l.pack = pick(PACKS_(), get('pack'));
    if (get('size_run') != null) { l.size_run = get('size_run').toUpperCase(); l.sizes = parseSizeRun(l.size_run).map(sz => ({ size: sz, qty: '' })); }
    if (get('szqty')) { const err = punchQtyText(l, get('szqty')); if (err) bad.push('row ' + (idx + 1) + ': ' + err); }
    else if (get('total') && (l.sizes || []).length === 1) l.sizes[0].qty = num(get('total'));
    l.qty = lineQty(l); l._szo = false;
    const it = Store.all('items').find(x => norm(x.code) === norm(l.article)); if (it) { if (!l.style && it.name) l.style = pick(optList('style'), it.name); if (!l.gender && it.gender) l.gender = it.gender; }
  });
  if (PUNCH.lines[PUNCH.lines.length - 1].article) PUNCH.lines.push(blankLine());
  VIEWS.punch.render(PUNCH.id);
  flash(rows.length + ' row(s) pasted.' + (bad.length ? ' Check: ' + esc(bad.slice(0, 4).join(' · ')) + (bad.length > 4 ? ' …' : '') : ''), bad.length ? 'err' : '');
}
function punchLineChange(e) {
  if (e.target.dataset.f !== 'article') return;
  e.target.title = e.target.value;
  const tr = e.target.closest('tr[data-i]'); const v = e.target.value.trim();
  const it = Store.all('items').find(x => norm(x.code) === norm(v) || norm(x.name) === norm(v));
  if (!it) return;
  e.target.value = it.code;
  const st = $('[data-f="style"]', tr); if (!st.value && it.name && optList('style').some(x => norm(x) === norm(it.name))) st.value = optList('style').find(x => norm(x) === norm(it.name));
  const g = $('[data-f="gender"]', tr); if (!g.value && it.gender) g.value = it.gender;
  const cat = $('#pCat');
  if (cat && !cat.value && it.group && optList('category').some(x => norm(x) === norm(it.group))) cat.value = it.group;
}
function punchTotals() { const q = (PUNCH.lines || []).reduce((a, l) => a + lineQty(l), 0); if ($('#pTq')) $('#pTq').textContent = q ? qtyFmt(q) : ''; }
function punchCollect() {
  const P = PUNCH;
  P.order_date = $('#pDate').value; P.buyer_po = $('#pPo').value.trim();
  P.po_expiry_date = $('#pExp').value; P.tooling_no = $('#pTool').value.trim(); P.remarks = $('#pRem').value.trim();
  P.brand = $('#pBrand').value; P.category = $('#pCat').value; P.channel = $('#pChan').value;
  const pr = segVal($('[data-seg="priority"]')); if (!P.id || P.priority === '' || P.priority === 'Urgent') P.priority = pr;
  P.extra = P.extra || {};
  $$('[data-extra]').forEach(i => P.extra[i.dataset.extra] = i.value.trim());
  $$('[data-seg^="x_"]').forEach(sg => P.extra[sg.dataset.seg.slice(2)] = segVal(sg));
  $$('tr[data-i]').forEach(tr => {
    const l = P.lines[+tr.dataset.i]; if (!l) return;
    const g = f => { const el = $('[data-f="' + f + '"]', tr); return el ? el.value.trim() : ''; };
    l.article = g('article').toUpperCase(); l.style = g('style'); l.colour = g('colour'); l.gender = g('gender');
    l.size_run = g('size_run').toUpperCase(); l.pack = g('pack');
    l.sizes = (l.sizes || []).filter(x => String(x.size).trim() !== '');
    l.qty = lineQty(l);
  });
}
ACTIONS['punch-add'] = () => { punchCollect(); PUNCH.lines.forEach(l => { l._szo = false; }); PUNCH.lines.push(blankLine()); VIEWS.punch.render(PUNCH.id); $('tr[data-i="' + (PUNCH.lines.length - 1) + '"] input').focus(); };
ACTIONS['punch-sz-done'] = el => { punchCollect(); PUNCH.lines[+el.dataset.i]._szo = false; VIEWS.punch.render(PUNCH.id); };
ACTIONS['punch-sz-toggle'] = el => { punchCollect(); const l = PUNCH.lines[+el.dataset.i]; l._szo = !l._szo; VIEWS.punch.render(PUNCH.id); const f = $('tr[data-sz-for="' + el.dataset.i + '"] [data-szq]'); if (f) f.focus(); };
ACTIONS['punch-size-add'] = el => { punchCollect(); const l = PUNCH.lines[+el.dataset.i]; l.sizes = l.sizes || []; l.sizes.push({ size: '', qty: '' }); VIEWS.punch.render(PUNCH.id); const boxes = $$('[data-szl][data-i="' + el.dataset.i + '"]'); if (boxes.length) boxes[boxes.length - 1].focus(); };
ACTIONS['punch-del'] = el => { punchCollect(); PUNCH.lines.splice(+el.dataset.i, 1); if (!PUNCH.lines.length) PUNCH.lines.push(blankLine()); VIEWS.punch.render(PUNCH.id); };
ACTIONS['punch-clear'] = () => { newPunch(); VIEWS.punch.render(); };
ACTIONS['punch-cancel'] = el => { PUNCH = null; go('order', el.getAttribute('href').split('/').pop()); };
let PUNCH_BUSY = false;
ACTIONS['punch-save'] = async () => {
  if (!requirePerm('orders', 'edit')) return;
  if (PUNCH_BUSY) return;   // a second click while the first save is still talking to the cloud
  const saveBtn = $('[data-act="punch-save"]'); const saveTxt = saveBtn ? saveBtn.textContent : '';
  const busy = on => { PUNCH_BUSY = on; if (saveBtn) { saveBtn.disabled = on; saveBtn.textContent = on ? 'Saving…' : saveTxt; } };
  busy(true);
  try { await punchSaveNow(); } finally { busy(false); }
};
async function punchSaveNow() {
  punchCollect(); const P = PUNCH; const errs = [];
  const lines = P.lines.filter(l => l.article || lineQty(l) > 0);
  if (!P.brand) errs.push('brand');
  if (!P.buyer_po) errs.push('buyer PO no');
  if (!P.po_expiry_date) errs.push('PO expiry date');
  if (!P.category) errs.push('category');
  if (!P.channel) errs.push('channel');
  if (!lines.length) errs.push('at least one article row');
  lines.forEach((l, i) => {
    if (!l.article) errs.push('row ' + (i + 1) + ': article');
    if (!(l.sizes && l.sizes.some(x => num(x.qty) > 0))) errs.push('row ' + (i + 1) + ': enter size-wise qty (Size Run, e.g. 6-10)');
    const dupSz = (l.sizes || []).map(x => norm(x.size)).filter((c, k, a) => c && a.indexOf(c) !== k);
    if (dupSz.length) errs.push('row ' + (i + 1) + ': duplicate size "' + dupSz[0] + '"');
  });
  // Merge rows with the same article+colour+packing; size-wise qty is summed
  const key = l => norm(l.article + '|' + l.colour + '|' + l.pack);
  const merged = [];
  let mergedNote = false;
  lines.forEach(l => {
    const ex = merged.find(x => key(x) === key(l));
    if (!ex) { merged.push(Object.assign({}, l, { sizes: (l.sizes || []).map(x => ({ size: x.size, qty: num(x.qty) })) })); return; }
    mergedNote = true;
    (l.sizes || []).forEach(x => { const e2 = ex.sizes.find(y => norm(y.size) === norm(x.size)); if (e2) e2.qty += num(x.qty); else ex.sizes.push({ size: x.size, qty: num(x.qty) }); });
  });
  lines.length = 0; merged.forEach(l => { l.qty = lineQty(l); lines.push(l); });
  if (errs.length) { $('#pMsg').innerHTML = '<span class="late-txt">Missing / wrong: ' + esc(errs.join(', ')) + '</span>'; return; }
  const cu = Store.all('customers').find(c => norm(c.name) === norm(P.brand));
  if (!cu) { $('#pMsg').innerHTML = '<span class="late-txt">Brand is not in the list — add it in Merchant → Brands first.</span>'; return; }
  if (!P.id) {   // the same order saved twice within a minute (a double click, a stale form)
    const sig = norm(cu.name + '|' + P.buyer_po + '|' + lines.map(l => l.article + '/' + l.colour).sort().join(','));
    const twin = Store.all('orders').find(x => Date.now() - new Date(x.created_at || 0).getTime() < 60000 && norm((x.customer_name || '') + '|' + (x.buyer_po || '') + '|' + (x.lines || []).map(l => l.article + '/' + l.colour).sort().join(',')) === sig);
    if (twin) { $('#pMsg').innerHTML = '<span class="late-txt">This order was just saved as <b>' + esc(twin.no) + '</b> — not saving it again. <a href="#/order/' + esc(twin.id) + '">Open</a></span>'; return; }
  }
  lines.forEach(l => { if (l.article && !Store.all('items').some(x => norm(x.code) === norm(l.article))) Store.put('items', { id: uid(), code: l.article, name: l.style, group: P.category, gender: l.gender, brand: cu.name, created_at: nowIso(), created_by: ME.name }); });
  if (P.id) { const o0 = Store.get('orders', P.id); const jl = o0 ? Store.all('job_cards').filter(j => norm(j.order_no || '') === norm(o0.no) && j.status !== 'Cancelled') : []; if (jl.length) { flash('This order has job card ' + esc(jl.map(j => j.no).join(', ')) + ' — it cannot be edited.', 'err'); return; } }
  const o = P.id ? Store.get('orders', P.id) : { id: uid(), no: '', process_id: activeProcess().id, actuals: {}, done_by: {}, jc: {}, created_at: nowIso(), created_by: ME.name };
  const oldPri = o.priority || '';
  Object.assign(o, { order_date: P.order_date, customer_id: cu.id, customer_name: cu.name, brand: cu.name, buyer_po: P.buyer_po, po_expiry_date: P.po_expiry_date, tooling_no: P.tooling_no, channel: P.channel, category: P.category, priority: P.priority, remarks: P.remarks, extra: P.extra, lines: lines.map(l => ({ article: l.article, style: l.style, colour: l.colour, gender: l.gender, size_run: l.size_run, size: l.size_run, sizes: (l.sizes || []).filter(x => num(x.qty) > 0).map(x => ({ size: x.size, qty: num(x.qty) })), qty: lineQty(l), pack: l.pack, jc_no: l.jc_no || '' })) });
  // Auto-assign a Job Card No (ZF-xxxx) to each article line that lacks one.
  // Cloud: first pull what others saved, so two people never get the same number.
  let jcSeq = jcNoBase();
  if (o.lines.some(l => !l.jc_no)) { const m = $('#pMsg'); if (m) m.textContent = 'Saving… taking the next Job Card number.'; jcSeq = Math.max(jcSeq, await jcCloudMax()); }
  o.lines.forEach(l => { if (!l.jc_no) { jcSeq += 1; l.jc_no = 'ZF-' + String(jcSeq).padStart(4, '0'); } });
  o.no = o.lines[0].jc_no;   // the Job Card No is the order number
  if (P.id && holdMoves(oldPri, o.priority || '') && !holdOk()) { o.priority = oldPri; flash('Hold can be set or released only by the PC or a Super Admin — priority kept as ' + (oldPri || 'Normal') + '.', 'err'); }
  if (P.id) ordHoldLog(o, oldPri, o.priority || '', '');   // a hold set from the edit form is recorded too, so its tasks stop counting delay
  Store.put('orders', o);
  if (!P.id && typeof draftConsumed === 'function') draftConsumed(P);
  if (!P.id) jcUniqueCheck(o);   // in the background — the number was just read from the cloud, a clash is rare
  audit(P.id ? 'order.edit' : 'order.create', o.no, cu.name + ' · PO ' + P.buyer_po + ' · ' + qtyFmt(orderTotals(o).qty) + ' qty');
  if (P.id) { PUNCH = null; flash('Saved ' + esc(o.no) + '.'); go('order', o.id); return; }
  try { pptRaise(o); } catch (e) { console.error(e); }   // packaging PPT task on the brand merchant for every new article
  if (mergedNote) flash('Rows with the same article/colour/packing were merged.');
  newPunch(); VIEWS.punch.render();
  flash('Saved <b>' + esc(o.no) + '</b> — FMS started. <a href="#/order/' + esc(o.id) + '">Open</a> · punch the next order below.');
};

/* ---------------- Orders list ---------------- */
const ORD_UI = { f: 'open', q: '' };
// one word for where an order stands (the Status column; it replaces the Open / Late / On hold … tabs)
function ordStatus(x) { return x.o.priority === 'Cancelled' ? 'Cancelled' : x.o.priority === 'On Hold' ? 'On hold' : x.st.label === 'Dispatched' ? 'Dispatched' : x.st.open && x.st.late > 0 ? 'Late' : x.st.open ? 'Open' : (x.st.label || ''); }
VIEWS.orders = {
  mod: 'orders', render(param) {
    if (param === 'late') xfPreset('orders', { Status: ['Late'] }); else if (param) ORD_UI.q = param;
    const q = norm(ORD_UI.q);
    const bs = brandScope(); const rows = Store.all('orders').filter(o => brandOk(o.customer_name, bs)).sort((a, b) => b.created_at < a.created_at ? -1 : 1).map(o => ({ o, st: orderState(o), t: orderTotals(o), d: dispatchedQty(o) })).filter(x => {
      if (q && !norm(x.o.no + ' ' + x.o.customer_name + ' ' + x.o.buyer_po + ' ' + x.o.tooling_no + ' ' + (x.o.lines || []).map(l => l.article + ' ' + l.style + ' ' + l.colour).join(' ')).includes(q)) return false;
      switch (ORD_UI.f) {
        case 'open': return x.st.open; case 'late': return x.st.open && x.st.late > 0; case 'hold': return x.o.priority === 'On Hold';
        case 'done': return x.st.label === 'Dispatched'; case 'cancel': return x.o.priority === 'Cancelled'; default: return true;
      }
    });
    let h = '<div class="toolbar">' + seg('f', [{ v: 'open', l: 'Open' }, { v: 'late', l: 'Late' }, { v: 'hold', l: 'On hold' }, { v: 'done', l: 'Dispatched' }, { v: 'cancel', l: 'Cancelled' }, { v: 'all', l: 'All' }], ORD_UI.f) +
      '<input id="ordQ" placeholder="Order no / brand / PO / article / JC\u2026" value="' + esc(ORD_UI.q) + '"><span class="muted small">' + rows.length + ' order(s)</span><span class="grow"></span>' +
      '<button class="btn" data-act="orders-csv">Export CSV</button>' + (can('orders', 'edit') ? '<a class="btn primary" href="#/punch">+ Punch order</a>' : '') + '</div>';
    h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Time Stamp</th><th>Job Card No.</th><th>Order Date</th><th>Tooling/Mould No</th><th>Buyer PO NO</th><th>Po Expiry Date</th><th>Brand</th><th>Article</th><th>Style</th><th>Colour</th><th>Gender</th><th class="num">Qty</th><th>Channel</th><th>Size</th><th>Category</th><th>Packing Assortment/Solid</th><th>Assortment Qty /Solid Qty</th><th>Priority</th><th>Status</th></tr>' +
      (rows.length ? rows.flatMap(x => (x.o.lines || []).map((l, li) => '<tr class="click' + (li === 0 ? ' bomfirst' : '') + '" data-act="go" data-v="order" data-p="' + esc(x.o.id) + '">' +
        '<td>' + fmtDT(x.o.created_at) + '</td><td><b>' + esc(l.jc_no || '') + '</b></td><td>' + fmtD(x.o.order_date) + '</td><td>' + esc(x.o.tooling_no || '') + '</td><td>' + esc(x.o.buyer_po || '') + '</td><td>' + fmtD(x.o.po_expiry_date) + '</td><td>' + esc(x.o.customer_name) + '</td>' +
        '<td><b>' + esc(l.article) + '</b></td><td>' + esc(l.style || '') + '</td><td>' + esc(l.colour || '') + '</td><td>' + esc(l.gender || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td>' + esc(x.o.channel || '') + '</td><td>' + esc(l.size_run || l.size || '') + '</td><td>' + esc(x.o.category || '') + '</td>' +
        '<td>' + esc(l.pack || '') + '</td><td>' + esc(sizeSummary(l)) + '</td><td>' + esc(x.o.priority || '') + '</td><td>' + esc(ordStatus(x)) + '</td></tr>')).join('') :
        '<tr><td colspan="19" class="empty">No orders</td></tr>') + '</table></div>';
    setMain(h); VIEWS.orders.rows = rows;
    onSeg(e => { ORD_UI.f = e.detail; VIEWS.orders.render(); });
    $('#ordQ').addEventListener('input', e => { ORD_UI.q = e.target.value; clearTimeout(ORD_UI.t); ORD_UI.t = setTimeout(() => { VIEWS.orders.render(); const i = $('#ordQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
  }
};
function downloadCsv(name, rows) {
  const csv = rows.map(r => r.map(v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = name; a.click();
}
ACTIONS['orders-csv'] = () => downloadCsv('orders-' + todayYmd() + '.csv',
  [['Time Stamp', 'Job Card No.', 'Order Date', 'Tooling/Mould No', 'Buyer PO No', 'PO Expiry Date', 'Brand', 'Article', 'Style', 'Colour', 'Gender', 'Qty', 'Channel', 'Size', 'Category', 'Packing Assortment/Solid', 'Assortment Qty /Solid Qty', 'Dispatched', 'Current step']]
  .concat((VIEWS.orders.rows || []).flatMap(x => (x.o.lines || []).map(l => [fmtDT(x.o.created_at), l.jc_no || '', x.o.order_date, x.o.tooling_no, x.o.buyer_po, x.o.po_expiry_date, x.o.customer_name, l.article, l.style, l.colour, l.gender, l.qty, x.o.channel, l.size_run || l.size || '', x.o.category, l.pack, sizeSummary(l), x.d.total, x.st.label]))));

/* ---------------- Order page ---------------- */
VIEWS.order = {
  mod: 'orders', render(id) {
    id = String(id || '').split(JC_SEP)[0];
    const o = Store.get('orders', id); if (!o && Store.get('samples', id)) return go('sample', id); if (!o) { setMain('<div class="panel empty">Order not found.</div>'); return; }
    const r = resolveOrder(o); const t = orderTotals(o); const d = dispatchedQty(o); const st = orderState(o);
    const proc = Store.get('processes', o.process_id);
    let h = '<div class="toolbar"><h1 style="margin:0">' + esc(o.no) + ' · ' + esc(o.customer_name) + '</h1>' + stHtml(st.label).replace('st ' + stCls(st.label), 'st ' + st.cls) + '<span class="grow"></span>' +
      (can('orders', 'edit') && !d.total ? '<a class="btn" href="#/punch/' + esc(o.id) + '">Edit</a>' : '') + '<button class="btn" data-act="print">Print</button></div>';
    // where the order stands right now: every step that is open (several can run side by side), most late first
    const openSteps = r && st.open ? (r.insts || [{ inst: o, r }]).flatMap(x => x.r.order.map(sid => Object.assign({}, x.r.steps[sid], { jc: (o.lines || []).length > 1 ? x.inst.no : '' }))).filter(s => (s.status === 'Pending' || s.status === 'Late') && stepShown(s)).sort((a, b) => (b.status === 'Late') - (a.status === 'Late') || (b.delayMinutes || 0) - (a.delayMinutes || 0) || a.planned - b.planned) : [];
    if (openSteps.length) h += '<div class="panel ord-now"><b>Current status</b> · ' + openSteps.length + ' step(s) open<div class="ord-steps">' +
      openSteps.map(s => '<span class="ord-step ' + (s.status === 'Late' ? 'late' : '') + '"><b>' + esc((s.jc ? s.jc + ' · ' : '') + s.name) + '</b> · ' + esc(s.doer || '') + ' · ' + fmtDT(s.planned) + (s.status === 'Late' ? ' · <span class="late-txt">Late ' + fmtDelay(s.delayMinutes) + '</span>' : ' · <span class="pend-txt">Pending</span>') + '</span>').join('') + '</div></div>';
    if (o.priority === 'On Hold') { const hh = (typeof ordHolds === 'function' ? ordHolds(o) : []).find(x => !x.to) || {}; h += '<div class="panel" style="border-left:4px solid var(--warn,#d97706);margin-bottom:8px"><b>On hold</b>' + (hh.from ? ' since ' + fmtDT(hh.from) : '') + (hh.by ? ' by ' + esc(hh.by) : '') + (hh.reason ? ' — ' + esc(hh.reason) : '') + '<div class="small muted">Every task of this order is on hold; the hold time does not count as delay. Set Priority back to Normal to release.</div></div>'; }
    if ((can('orders', 'edit') || holdOk()) && st.label !== 'Dispatched') h += '<div class="toolbar noprint"><span class="muted small">' + ((o.lines || []).length > 1 ? 'Whole order (all ' + o.lines.length + ' job cards)' : 'Priority') + '</span>' + seg('opri', [{ v: '', l: 'Normal' }, { v: 'Urgent', l: 'Urgent' }, { v: 'On Hold', l: 'On Hold' }, { v: 'Cancelled', l: 'Cancel order' }], o.priority || '') + '</div>';
    h += '<div class="grid2"><div>';
    h += '<div class="panel"><table class="kv">' + [['Time stamp', fmtDT(o.created_at)], ['Order date', fmtD(o.order_date)], ['Buyer PO no', o.buyer_po], ['PO expiry date', fmtD(o.po_expiry_date)], ['Tooling / Mould no', o.tooling_no], ['Category', o.category], ['Channel', o.channel], ['Priority', o.priority || 'Normal'], ['Remarks', o.remarks], ['Punched by', o.created_by], ['FMS flow', proc ? proc.name + ' v' + proc.version : '—']]
      .concat(Object.entries(o.extra || {}).filter(e => e[1]).map(([k, v]) => { const f = proc && proc.spec.fields.find(x => x.key === k); return [f ? f.label : k, v]; }))
      .map(([k, v]) => '<tr><td class="muted" style="width:140px">' + esc(k) + '</td><td>' + esc(v) + '</td></tr>').join('') + '</table></div>';
    h += '<h2>Articles</h2><div class="tbl-wrap"><table class="bomflat"><tr><th>Article</th><th>Style</th><th>Colour</th><th>Gender</th><th>Size</th><th>Packing</th><th>Asst/Solid Qty</th><th>Job Card No.</th><th class="num">Ordered</th><th class="num">Dispatched</th><th class="num">Pending</th></tr>' +
      o.lines.map((l, i) => '<tr><td><b>' + esc(l.article) + '</b></td><td>' + esc(l.style) + '</td><td>' + esc(l.colour) + '</td><td>' + esc(l.gender) + '</td><td>' + esc(l.size_run || l.size || '') + '</td><td>' + esc(l.pack) + '</td><td class="small">' + esc(sizeSummary(l)) + '</td><td class="nowrap"><b>' + esc(l.jc_no || '') + '</b></td><td class="num">' + qtyFmt(l.qty) + '</td><td class="num">' + qtyFmt(d.per[i]) + '</td><td class="num">' + qtyFmt(Math.max(0, l.qty - d.per[i])) + '</td></tr>').join('') +
      '<tr><td><b>Total</b></td><td colspan="7"></td><td class="num"><b>' + qtyFmt(t.qty) + '</b></td><td class="num">' + qtyFmt(d.total) + '</td><td class="num">' + qtyFmt(d.pending) + '</td></tr></table></div>';
    const dsp = Store.all('dispatches').filter(x => x.order_id === o.id);
    if (dsp.length) h += '<h2>Dispatches</h2><div class="tbl-wrap"><table class="bomflat"><tr><th>No</th><th>Date</th><th class="num">Qty</th><th>Invoice</th><th>Vehicle</th><th>Transporter</th><th>LR</th><th>Status</th></tr>' +
      dsp.map(x => '<tr' + (x.cancelled ? ' class="muted"' : '') + '><td>' + esc(x.no) + '</td><td>' + fmtD(x.date) + '</td><td class="num">' + qtyFmt(x.lines.reduce((s, l) => s + num(l.qty), 0)) + '</td><td>' + esc(x.invoice_no) + '</td><td>' + esc(x.vehicle) + '</td><td>' + esc(x.transporter) + '</td><td>' + esc(x.lr_no) + '</td><td>' + (x.cancelled ? 'Cancelled' : 'Dispatched') + '</td></tr>').join('') + '</table></div>';
    h += '</div></div><h2>FMS timeline</h2>';
    if (!r) h += '<div class="panel">Flow not found for this order.</div>';
    else (r.insts || [{ inst: o, r }]).forEach(({ inst, r: ri }) => {
      const l = inst.line || {};
      if (inst.kind === 'jc') {
        // each job card can be held / cancelled on its own (the order's Hold / Cancel above covers all of them)
        const own = ((o.jc || {})[inst.jkey] || {}).priority || '';
        const badge = inst.priority === 'Cancelled' ? ' <span class="st Cancelled">Cancelled</span>' : inst.priority === 'On Hold' ? ' <span class="st Waiting">On hold</span>' + (inst.hold_reason ? ' <span class="muted small">' + esc(inst.hold_reason) + '</span>' : '') : inst.priority === 'Urgent' ? ' <span class="st Late">Urgent</span>' : '';
        const ctl = (can('orders', 'edit') || holdOk()) && st.label !== 'Dispatched' && o.priority !== 'Cancelled' && o.priority !== 'On Hold' && (o.lines || []).length > 1
          ? '<span class="grow"></span><span class="noprint">' + seg('jpri:' + inst.jkey, [{ v: '', l: 'Normal' }, { v: 'Urgent', l: 'Urgent' }, { v: 'On Hold', l: 'On Hold' }, { v: 'Cancelled', l: 'Cancel job card' }], own) + '</span>' : '';
        h += '<div class="dh3" style="padding:10px 0 4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b>' + esc(inst.no) + '</b> · ' + esc(l.article || '') + (l.colour ? ' · ' + esc(l.colour) : '') + ' · ' + qtyFmt(l.qty) + ' pairs' + badge + pdHtml(inst) + ctl + '</div>';
      }
      if (inst.kind !== 'jc' && pdHtml(inst)) h += '<div class="dh3" style="padding:6px 0">' + pdHtml(inst) + '</div>';
      const cur = orderState(inst).cur;
      h += '<div class="tbl-wrap"><table class="tl bomflat"><tr><th>Step</th><th>Doer</th><th>Done By</th><th>Note</th><th>Planned</th><th>Actual</th><th>Status</th><th class="num">Delay</th><th></th></tr>' +
        ri.order.map(sid => {
          const s = ri.steps[sid]; const def = ri.spec.steps.find(x => x.id === sid);
          if (s.status === 'N/A') return '<tr class="muted"><td>' + esc(s.name) + '</td><td></td><td></td><td></td><td></td><td></td><td>N/A</td><td></td><td></td></tr>';
          const act = s.status === 'Pending' || s.status === 'Late' ? stepDoneBtn(inst, s, def, ri.spec) :
            (s.status === 'Done' && !isDispatchStep(def, ri.spec) && (can('tracker', 'edit')) ? '<button class="btn sm ghost" data-act="undo-step" data-o="' + esc(inst.id) + '" data-s="' + esc(sid) + '" data-confirm="Undo?">Undo</button>' : '');
          const note = (inst.notes || {})[sid]; const by = (inst.done_by || {})[sid];
          const pf = (inst.proof || {})[sid] ? Store.get('task_proof', (inst.proof || {})[sid]) : null;
          const owner = s.per && s.per !== 'jc' && !s.primary ? ((r.insts || []).map(x => x.inst).find(x => s.per === 'order' ? x.ordFirst : (x.artFirst && norm(x.line.article || '') === norm(l.article || ''))) || {}).no || '' : '';
          return '<tr class="' + (cur && cur.id === sid ? 'cur' : '') + (owner ? ' muted' : '') + '"><td>' + esc(s.name) + (s.per && s.per !== 'jc' ? ' <span class="muted small">per ' + s.per + (owner ? ' · on ' + esc(owner) : '') + '</span>' : '') + '</td><td>' + esc(s.doer || '') + '</td><td>' + (by && by !== 'seed' ? esc(by) : '') + '</td><td>' + esc(note || '') + (pf ? '<div class="small">' + proofHtml(pf) + (pf.date ? ' · ' + esc((def && def.need && def.need.date_label) || 'Date') + ' ' + fmtD(pf.date) : '') + '</div>' : '') + '</td><td class="nowrap">' + fmtDT(s.planned) + '</td><td class="nowrap">' + fmtDT(s.actual) + '</td><td>' + stHtml(s.status) + '</td><td class="num late-txt">' + fmtDelay(s.delayMinutes) + '</td><td class="right">' + act + '</td></tr>';
        }).join('') + '</table></div>';
    });
    // every job card of this order, and the BOM behind it, in the same format they print in
    const jcl = (o.lines || []).map(l => ({ l, j: l.jc_no && jcBy(l.jc_no), b: jcBomFor(l.article, l.colour, o.customer_name || o.brand || '', l.style || '') }));
    h += '<h2>Job card &amp; BOM</h2>' + (jcl.length ? jcl.map(({ l, j, b }, i) => {
      const tag = esc(l.article) + (l.colour ? ' · ' + esc(l.colour) : '') + ' · ' + qtyFmt(l.qty) + ' pairs';
      let x = '<div class="ord-doc"><div class="ord-doc-h"><b>' + tag + '</b>' +
        (j ? '<span class="st Done">Job card ' + esc(j.no) + '</span> <span class="muted small">' + esc(j.status || '') + '</span>' : '<span class="st Pending">No job card yet</span>') +
        (b ? '<span class="st ' + (bomFinal(b) ? 'Done' : 'Pending') + '">BOM v' + b.version + (bomFinal(b) ? '' : ' ' + esc(b.status || '')) + '</span>' : '<span class="st Late">No approved BOM</span>') +
        '<span class="grow"></span>' +
        (j ? ' <button class="btn sm" data-act="print-jc" data-id="' + esc(j.id) + '">Print job card</button>' : '') +
        (b ? ' <button class="btn sm" data-act="print-bom" data-id="' + esc(b.id) + '">Print BOM</button>' : '') + '</div>';
      // both documents, one under the other: the job card first, the BOM behind it
      x += '<div class="ord-doc-b"><div class="ord-doc-t">Job card</div>' +
        (j ? jcDocHtml(j) : '<div class="panel empty">No job card for this line yet — make it in Merchant → Job Card.</div>') +
        '<div class="ord-doc-t">BOM</div>' +
        (b ? bomDocHtml(b) : '<div class="panel empty">No BOM for ' + esc(l.article) + ' yet — make it in Development → BOM.</div>') + '</div>';
      return x + '</div>';
    }).join('') : '<div class="panel empty">This order has no article lines.</div>');
    setMain(h);
    const sp = $('[data-seg="opri"]');
    if (sp) sp.addEventListener('segchange', e => {
      const old = o.priority || ''; const nv = e.detail || '';
      if (holdMoves(old, nv) && !holdOk()) { flash('Only the PC or a Super Admin can put an order on hold or release it.', 'err'); route(); return; }
      if (!holdMoves(old, nv) && !can('orders', 'edit')) { flash('You can only put the order on hold or release it.', 'err'); route(); return; }
      const apply = why => {
        ordHoldLog(o, old, nv, why);
        o.priority = nv; Store.put('orders', o); if (typeof AT_CACHE !== 'undefined') AT_CACHE.t = 0;
        audit('order.priority', o.no, (old || 'Normal') + ' → ' + (nv || 'Normal') + (why ? ' — ' + why : ''));
        flash(esc(o.no) + (nv === 'On Hold' ? ' is on hold — all its tasks are on hold too.' : old === 'On Hold' ? ' hold released — its tasks run again.' : ' priority: ' + esc(nv || 'Normal')));
        if (old === 'On Hold' && nv !== 'On Hold' && nv !== 'Cancelled') setTimeout(() => unholdFollow(o, (o.lines || []).map(l => l.jc_no)), 300);
        if (nv === 'Cancelled' && old !== 'Cancelled') { waSend('order_cancel', o.id); jcCancelPoLines(o, (o.lines || []).map(l => l.jc_no), why || 'order ' + o.no + ' cancelled').then(jcCancelReport); }
        route();
      };
      if (nv === 'On Hold' && old !== 'On Hold') { route(); return formDialog('Put ' + o.no + ' on hold', [{ k: 'r', l: 'Why on hold', type: 'textarea', req: true }], 'Hold order', v => { apply(v.r.trim()); return ''; }); }
      if (nv === 'Cancelled' && old !== 'Cancelled' && (o.lines || []).length > 1) { route(); return formDialog('Cancel the WHOLE order ' + o.no + ' (all ' + o.lines.length + ' job cards)?', [{ k: 'x', type: 'html', value: '<div class="small muted">To cancel only one job card, use "Cancel job card" on that job card in the FMS timeline below.</div>' }], 'Cancel whole order', () => { apply(''); return ''; }); }
      apply('');
    });
    // one job card's own Hold / Cancel
    $$('[data-seg^="jpri:"]').forEach(sp => sp.addEventListener('segchange', e => {
      const k = sp.dataset.seg.slice(5); const nv = e.detail || ''; const old = ((o.jc || {})[k] || {}).priority || '';
      if (nv === old) return;
      if (holdMoves(old, nv) && !holdOk()) { flash('Only the PC or a Super Admin can put a job card on hold or release it.', 'err'); route(); return; }
      if (!holdMoves(old, nv) && !can('orders', 'edit')) { flash('You can only put the job card on hold or release it.', 'err'); route(); return; }
      if (nv === 'On Hold' || nv === 'Cancelled') { route(); return formDialog((nv === 'On Hold' ? 'Put job card ' : 'Cancel job card ') + k + (nv === 'On Hold' ? ' on hold' : ''), [{ k: 'r', l: nv === 'On Hold' ? 'Why on hold' : 'Why cancelled', type: 'textarea', req: true }], nv === 'On Hold' ? 'Hold job card' : 'Cancel job card', v => { jcSetPriority(o, k, nv, v.r.trim()); return ''; }); }
      jcSetPriority(o, k, nv, '');
    }));
  }
};
ACTIONS['print'] = () => window.print();

/* ---------------- Dispatch ---------------- */
// the Dispatch step of one job card, when it is open and pairs are still pending
function jcReady(inst) {
  if (!inst || inst.priority === 'Cancelled' || inst.priority === 'On Hold') return null;
  const r = resolveOrder(inst); if (!r) return null; const s = r.steps[r.spec.process.endStep];
  return s && (s.status === 'Pending' || s.status === 'Late') && dispatchedQty(inst).pending > 0 ? s : null;
}
function readyForDispatch() { return Store.all('orders').filter(o => jcInsts(o).some(jcReady)); }
const DSP_UI = { tab: 'ready', open: null };
VIEWS.dispatch = {
  mod: 'dispatch', render(param) {
    if (['ready', 'upcoming', 'history'].includes(param)) { DSP_UI.tab = param; DSP_UI.open = null; }
    const edit = can('dispatch', 'edit');
    let h = '<div class="tabs">' + [['ready', 'Ready (' + readyForDispatch().length + ')'], ['upcoming', 'Upcoming'], ['history', 'History']].map(([k, l]) => '<a data-act="dsp-tab" data-t="' + k + '" class="' + (DSP_UI.tab === k ? 'on' : '') + '">' + l + '</a>').join('') + '</div>';
    if (DSP_UI.tab === 'ready') {
      const list = readyForDispatch().sort((a, b) => resolveOrder(a).steps[resolveOrder(a).spec.process.endStep].planned - resolveOrder(b).steps[resolveOrder(b).spec.process.endStep].planned);
      h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Order</th><th>JC No</th><th>Brand</th><th>Article</th><th>Colour</th><th>Size</th><th class="num">Order Qty</th><th class="num">Dispatched</th><th class="num">Pending</th><th>PO Expiry</th><th>Dispatch Due</th><th>Status</th><th class="num">Delay</th><th></th></tr>' +
        (list.length ? list.map(o => {
          const d = dispatchedQty(o);
          let row = o.lines.map((l, i) => { const si = jcReady(jcInst(o, i)); return '<tr' + (i === 0 ? ' class="bomfirst"' : '') + '><td><a href="#/order/' + esc(o.id) + '">' + esc(o.no) + '</a></td><td>' + esc(l.jc_no || '') + '</td><td>' + esc(o.customer_name) + '</td><td>' + esc(l.article) + '</td><td>' + esc(l.colour || '') + '</td><td>' + esc(l.size_run || l.size || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td class="num">' + qtyFmt(d.per[i] || 0) + '</td><td class="num">' + qtyFmt(Math.max(0, l.qty - (d.per[i] || 0))) + '</td><td>' + fmtD(o.po_expiry_date) + '</td>' + (si ? '<td>' + fmtDT(si.planned) + '</td><td>' + stHtml(si.status) + '</td><td class="num late-txt">' + fmtDelay(si.delayMinutes) + '</td>' : '<td></td><td><span class="st Waiting">Not ready</span></td><td></td>') + '<td class="right">' + (i === 0 && edit ? '<button class="btn sm ' + (DSP_UI.open === o.id ? '' : 'primary') + '" data-act="dsp-open" data-o="' + esc(o.id) + '">' + (DSP_UI.open === o.id ? 'Close' : 'Dispatch') + '</button>' : '') + '</td></tr>'; }).join('');
          if (DSP_UI.open === o.id) row += '<tr class="inline-form"><td colspan="14">' + dispatchForm(o, d) + '</td></tr>';
          return row;
        }).join('') : '<tr><td colspan="14" class="empty">No orders ready</td></tr>') + '</table></div>';
    } else if (DSP_UI.tab === 'upcoming') {
      const list = Store.all('orders').map(o => ({ o, st: orderState(o) })).filter(x => x.st.open && !readyForDispatch().includes(x.o) && x.o.priority !== 'Cancelled');
      h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Order</th><th>JC No</th><th>Brand</th><th>Article</th><th>Colour</th><th>Size</th><th class="num">Qty</th><th>PO Expiry</th><th>Current Step</th></tr>' +
        (list.length ? list.map(x => x.o.lines.map((l, i) => '<tr class="click' + (i === 0 ? ' bomfirst' : '') + '" data-act="go" data-v="order" data-p="' + esc(x.o.id) + '"><td>' + esc(x.o.no) + '</td><td>' + esc(l.jc_no || '') + '</td><td>' + esc(x.o.customer_name) + '</td><td>' + esc(l.article) + '</td><td>' + esc(l.colour || '') + '</td><td>' + esc(l.size_run || l.size || '') + '</td><td class="num">' + qtyFmt(l.qty) + '</td><td>' + fmtD(x.o.po_expiry_date) + '</td><td><span class="st ' + x.st.cls + '">' + esc(x.st.label) + '</span></td></tr>').join('')).join('') : '<tr><td colspan="9" class="empty">No upcoming orders</td></tr>') + '</table></div>';
    } else {
      const list = Store.all('dispatches').slice().sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
      h += '<div class="toolbar"><button class="btn" data-act="dsp-csv">Export CSV</button></div><div class="tbl-wrap"><table class="bomflat"><tr><th>Dispatch No</th><th>Date</th><th>Order</th><th>JC No</th><th>Brand</th><th>Article</th><th>Colour</th><th class="num">Qty</th><th>Invoice</th><th>Vehicle</th><th>Transporter</th><th>LR</th><th>By</th><th>Status</th><th></th></tr>' +
        (list.length ? list.map(x => { const o = Store.get('orders', x.order_id) || { lines: [] }; return x.lines.map((dl, i) => { const l = o.lines[dl.idx] || {}; return '<tr class="' + (i === 0 ? 'bomfirst' : '') + (x.cancelled ? ' muted' : '') + '"><td>' + esc(x.no) + '</td><td>' + fmtD(x.date) + '</td><td><a href="#/order/' + esc(x.order_id) + '">' + esc(o.no || '') + '</a></td><td>' + esc(l.jc_no || '') + '</td><td>' + esc(o.customer_name || '') + '</td><td>' + esc(l.article || '') + '</td><td>' + esc(l.colour || '') + '</td><td class="num">' + qtyFmt(dl.qty) + '</td><td>' + esc(x.invoice_no) + '</td><td>' + esc(x.vehicle) + '</td><td>' + esc(x.transporter) + '</td><td>' + esc(x.lr_no) + '</td><td>' + esc(x.by) + '</td><td>' + (x.cancelled ? '<span class="late-txt">Cancelled</span>' : 'Dispatched') + '</td><td>' + (i === 0 && edit && !x.cancelled ? '<button class="btn sm ghost danger" data-act="dsp-cancel" data-d="' + esc(x.id) + '" data-confirm="Confirm cancel">Cancel</button>' : '') + '</td></tr>'; }).join(''); }).join('') : '<tr><td colspan="15" class="empty">No dispatches yet</td></tr>') + '</table></div>';
      VIEWS.dispatch.hist = list;
    }
    setMain(h);
  }
};
function dispatchForm(o, d) {
  return '<div style="padding:6px 4px"><table class="bomflat" style="margin-bottom:8px"><tr><th>JC No</th><th>Article</th><th>Style</th><th>Colour</th><th>Size</th><th class="num">Pending</th><th class="num">Dispatch now</th></tr>' +
    o.lines.map((l, i) => { const ok = !!jcReady(jcInst(o, i)); const p = Math.max(0, l.qty - d.per[i]); return '<tr' + (ok ? '' : ' class="muted"') + '><td>' + esc(l.jc_no || '') + '</td><td>' + esc(l.article) + '</td><td>' + esc(l.style || '') + '</td><td>' + esc(l.colour || '') + '</td><td>' + esc(l.size_run || l.size || '') + '</td><td class="num">' + qtyFmt(p) + '</td><td class="num"><input class="qty" type="number" min="0" max="' + p + '" step="any" data-dq="' + i + '" value="' + (ok ? p : 0) + '"' + (p && ok ? '' : ' disabled') + '>' + (ok ? '' : '<div class="small">not at Dispatch yet</div>') + '</td></tr>'; }).join('') + '</table>' +
    '<div class="row"><label>Invoice no *<input id="dInv"></label><label>Vehicle no<input id="dVeh"></label><label>Transporter<input id="dTr" list="dlTr"></label><label>LR / Docket no<input id="dLr"></label><label>Date<input id="dDate" type="date" value="' + todayYmd() + '"></label>' +
    '<datalist id="dlTr">' + Array.from(new Set(Store.all('dispatches').map(x => x.transporter).filter(Boolean))).map(t => '<option value="' + esc(t) + '">').join('') + '</datalist>' +
    '<button class="btn primary" data-save data-act="dsp-save" data-o="' + esc(o.id) + '">Save dispatch</button><span id="dMsg" class="small"></span></div></div>';
}
ACTIONS['dsp-tab'] = el => { DSP_UI.tab = el.dataset.t; DSP_UI.open = null; VIEWS.dispatch.render(); };
ACTIONS['dsp-open'] = el => { DSP_UI.open = DSP_UI.open === el.dataset.o ? null : el.dataset.o; VIEWS.dispatch.render(); const i = $('#dInv'); if (i) i.focus(); };
ACTIONS['dsp-save'] = el => {
  if (!requirePerm('dispatch', 'edit')) return;
  const o = Store.get('orders', el.dataset.o); const d = dispatchedQty(o);
  const lines = $$('[data-dq]').map(i => ({ idx: +i.dataset.dq, qty: num(i.value) })).filter(l => l.qty > 0);
  const inv = $('#dInv').value.trim();
  const over = lines.find(l => l.qty > o.lines[l.idx].qty - d.per[l.idx] + 1e-9);
  const notReady = lines.find(l => !jcReady(jcInst(o, l.idx)));
  const err = !inv ? 'Invoice no is required.' : !lines.length ? 'Enter qty to dispatch.' : over ? 'Qty more than pending for ' + o.lines[over.idx].article + '.' : notReady ? (o.lines[notReady.idx].jc_no || o.lines[notReady.idx].article) + ' has not reached its Dispatch step.' : '';
  if (err) { $('#dMsg').innerHTML = '<span class="late-txt">' + esc(err) + '</span>'; return; }
  const rec = Store.put('dispatches', { id: uid(), no: nextNo('dispatches', 'DSP'), order_id: o.id, date: $('#dDate').value || todayYmd(), lines, invoice_no: inv, vehicle: $('#dVeh').value.trim(), transporter: $('#dTr').value.trim(), lr_no: $('#dLr').value.trim(), by: ME.name, at: nowIso() });
  const after = dispatchedQty(o);
  // a job card whose pairs are all out closes its own Dispatch step
  jcInsts(o).forEach(inst => { const r = resolveOrder(inst); if (!r) return; const end = r.spec.process.endStep; if (dispatchedQty(inst).pending <= 0 && !inst.actuals[end]) { inst.actuals[end] = nowIso(); inst.done_by[end] = ME.name; fmsPut(inst); } });
  audit('dispatch.create', o.no, rec.no + ' · ' + qtyFmt(lines.reduce((s, l) => s + l.qty, 0)) + ' qty · inv ' + inv);
  DSP_UI.open = null; flash(esc(rec.no) + ' saved for ' + esc(o.no) + (after.pending > 0 ? ' — ' + qtyFmt(after.pending) + ' still pending (part dispatch).' : ' — order fully dispatched, FMS closed.'));
  VIEWS.dispatch.render();
};
ACTIONS['dsp-cancel'] = el => {
  const x = Store.get('dispatches', el.dataset.d); const o = Store.get('orders', x.order_id);
  x.cancelled = true; x.cancelled_by = ME.name; Store.put('dispatches', x);
  jcInsts(o).forEach(inst => { const r = resolveOrder(inst); if (!r) return; const end = r.spec.process.endStep; if (inst.actuals[end] && dispatchedQty(inst).pending > 0) { delete inst.actuals[end]; fmsPut(inst); } });
  audit('dispatch.cancel', o.no, x.no); flash(esc(x.no) + ' cancelled.'); VIEWS.dispatch.render();
};
ACTIONS['dsp-csv'] = () => downloadCsv('dispatches-' + todayYmd() + '.csv', [['No', 'Date', 'Order', 'Customer', 'Qty', 'Invoice', 'Vehicle', 'Transporter', 'LR', 'By', 'Cancelled']]
  .concat((VIEWS.dispatch.hist || []).map(x => { const o = Store.get('orders', x.order_id) || {}; return [x.no, x.date, o.no, o.customer_name, x.lines.reduce((s, l) => s + num(l.qty), 0), x.invoice_no, x.vehicle, x.transporter, x.lr_no, x.by, x.cancelled ? 'Yes' : '']; })));

/* ---------------- Tracker (FMS grid) ---------------- */
const TRK_UI = { f: 'open', q: '', pid: null };
VIEWS.tracker = {
  mod: 'tracker', render(param) {
    if (param) { const pr = Store.all('processes').find(p => p.code === param && p.active); if (pr) TRK_UI.pid = pr.id; }
    const procs = Store.all('processes').filter(p => fmsDocs().some(o => o.process_id === p.id) || p.active).sort((a, b) => a.code === b.code ? b.version - a.version : a.code < b.code ? -1 : 1);
    if (!TRK_UI.pid || !procs.some(p => p.id === TRK_UI.pid)) TRK_UI.pid = (activeProcess() || procs[0] || {}).id;
    const proc = Store.get('processes', TRK_UI.pid); if (!proc) { setMain('<div class="panel empty">No flow yet.</div>'); return; }
    const q = norm(TRK_UI.q);
    const orders = fmsDocs().filter(o => o.process_id === proc.id).sort((a, b) => b.created_at < a.created_at ? -1 : 1)
      .filter(o => (!q || norm(o.no + ' ' + (o.order_no || '') + ' ' + (o.customer_name || o.brand || '') + ' ' + (o.line ? o.line.article + ' ' + (o.line.colour || '') : o.article || '')).includes(q)));
    let h = '<div class="toolbar">' + (procs.length > 1 ? seg('pid', procs.map(p => ({ v: p.id, l: p.name + ' v' + p.version + (p.active ? ' (active)' : '') })), TRK_UI.pid) : '<span class="muted small">' + esc(proc.name) + ' v' + proc.version + '</span>') +
      '<input id="trkQ" placeholder="Filter…" value="' + esc(TRK_UI.q) + '"><span class="muted small">' + orders.length + ' job card(s)</span></div>';
    const steps = FMSEngine.topoOrder(proc.spec).map(id => proc.spec.steps.find(s => s.id === id));
    h += '<div class="tbl-wrap" style="max-height:75vh"><table class="trk"><tr><th colspan="4"></th>' + steps.map(s => '<th colspan="3" class="c">' + esc(s.name) + '</th>').join('') + '</tr><tr><th>Job card</th><th>Brand</th><th>Article</th><th>Status</th>' + steps.map(() => '<th>Planned</th><th>Actual</th><th class="num">Delay</th>').join('') + '</tr>' +
      (orders.length ? orders.map(o => {
        const r = resolveOrder(o);
        return '<tr class="click" data-act="go" data-v="order" data-p="' + esc(o.id) + '"><td><b>' + esc(o.no) + '</b></td><td>' + esc(o.customer_name || o.brand || '') + '</td><td>' + esc(o.kind === 'jc' ? (o.line.article || '') + (o.line.colour ? ' · ' + o.line.colour : '') : (o.article || '')) + '</td><td>' + esc(ordStatus({ o, st: orderState(o) })) + '</td>' + steps.map(sd => {
          const s = r.steps[sd.id]; const c = 'cell c-' + stCls(s.status);
          if (s.status === 'N/A') return '<td class="' + c + '">N/A</td><td class="' + c + '"></td><td class="' + c + '"></td>';
          return '<td class="' + c + '">' + (s.planned ? fmtDT(s.planned) : '') + '</td><td class="' + c + '">' + (s.actual ? fmtDT(s.actual) : '') + '</td><td class="num ' + c + (s.delayMinutes ? ' late-txt' : '') + '">' + (s.delayMinutes ? fmtDelay(s.delayMinutes) : '') + '</td>';
        }).join('') + '</tr>';
      }).join('') : '<tr><td colspan="' + (steps.length * 3 + 4) + '" class="empty">No job cards</td></tr>') + '</table></div>';
    setMain(h);
    onSeg(e => { TRK_UI[e.target.dataset.seg] = e.detail; VIEWS.tracker.render(); });
    $('#trkQ').addEventListener('input', e => { TRK_UI.q = e.target.value; clearTimeout(TRK_UI.t); TRK_UI.t = setTimeout(() => { VIEWS.tracker.render(); const i = $('#trkQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
  }
};

/* ---------------- global search ---------------- */
document.addEventListener('keydown', e => {
  if (e.target.id !== 'gsearch' || e.key !== 'Enter') return;
  const q = e.target.value.trim(); if (!q) return;
  const hit = Store.all('orders').find(o => norm(o.no) === norm(q) || norm(o.no).endsWith('-' + norm(q).padStart(4, '0')) || (o.lines || []).some(l => norm(l.jc_no) === norm(q)));
  e.target.value = ''; e.target.blur();
  if (hit) go('order', hit.id); else { ORD_UI.q = q; ORD_UI.f = 'all'; go('orders', q); }
});

// record an order hold (from / to / who / why) whenever its priority goes to or from "On Hold", from any screen
/* A cancelled job card (or order): on every open PO, only the lines for that job card are cancelled — the qty still to come
   is closed like a short close (the rest of the PO stays) — and each vendor of an approved PO gets a mail listing the
   cancelled items, CC purchase and the brand's merchant. A PO with nothing received and nothing left becomes cancelled. */
async function jcCancelPoLines(o, jcNos, why) {
  const set = new Set((jcNos || []).filter(Boolean).map(norm)); if (!set.size) return [];
  const pos = Store.all('purchase_orders').filter(p => !p.cancelled && p.approval !== 'Rejected' && (p.lines || []).some(l => set.has(norm(l.jc_no || ''))));
  const out = [];
  for (const p of pos) {
    const hit = [];
    (p.lines || []).forEach((l, k) => {
      if (!set.has(norm(l.jc_no || '')) || l.closed) return;
      const pen = poLinePending(p, l, k); if (pen <= 1e-9) return;
      l.closed = true; l.cancelled = true; l.closed_qty = pen; l.closed_by = ME.name; l.closed_at = nowIso(); l.closed_why = 'Job card ' + l.jc_no + ' cancelled' + (why ? ' — ' + why : '');
      hit.push({ l, k, pen });
      // the job card no longer counts this qty as raised
      const j = jcBy(l.jc_no); const jl = j && (j.lines || []).find(x => norm(x.material) === norm(l.material));
      if (jl && p.approval === 'Approved') { jl.po_raised = Math.max(0, num(jl.po_raised) - pen); Store.put('job_cards', j); }
    });
    if (!hit.length) continue;
    const got = (p.lines || []).some((l, k) => recvOf(p, l, k) > 0);
    const left = (p.lines || []).some((l, k) => !l.closed && poLinePending(p, l, k) > 1e-9);
    if (!got && !left) { p.cancelled = true; p.cancelled_at = nowIso(); p.cancelled_by = ME.name; p.cancel_reason = 'All its lines cancelled with their job card(s)'; }
    Store.put('purchase_orders', p);
    if (typeof poInwSync === 'function') try { poInwSync(p); } catch (e) { console.error(e); }
    audit('po.line_cancel', p.no, hit.map(x => x.l.material + ' −' + qtyFmt(x.pen) + ' (' + x.l.jc_no + ')').join(', ') + (p.cancelled ? ' · whole PO cancelled' : '') + (why ? ' · ' + why : ''));
    let mail = 'not mailed (PO not approved yet)';
    if (p.approval === 'Approved' && typeof poLineCancelMail === 'function') { mail = await poLineCancelMail(p, hit, o); audit('po.line_cancel_mail', p.no, mail); }
    out.push(p.no + ' (' + hit.length + ' line' + (hit.length > 1 ? 's' : '') + (p.cancelled ? ', whole PO' : '') + '): ' + mail);
  }
  return out;
}
function jcCancelReport(res) { if (res && res.length) flash('PO lines cancelled — ' + res.map(esc).join(' · '), res.some(x => /not sent|no email/.test(x)) ? 'err' : ''); }
// one job card's own priority: Normal / Urgent / On Hold / Cancelled (its hold time is not delay; a cancelled job card's tasks stop)
// Hold / unhold of an order or job card: only the PC or a Super Admin (a hold cannot be used to dodge a deadline)
function holdOk() { return isSuperAdmin() || (typeof isPcUser === 'function' && isPcUser()); }
const holdMoves = (a, b) => (a === 'On Hold') !== (b === 'On Hold');
/* After an unhold: free stock is booked again for those job cards (earliest need first), and whoever raises their POs
   gets a to-do (phone alarm, not scored) listing what is still to order. Plan dates do not move; the hold time is not
   counted against anyone. */
function unholdFollow(o, jcNos) {
  try {
    const nos = (jcNos || []).filter(Boolean).map(norm); if (!nos.length) return;
    const codes = []; Store.all('job_cards').filter(j => nos.includes(norm(j.no))).forEach(j => (j.lines || []).forEach(l => codes.push(l.material)));
    if (typeof mtTopUp === 'function' && codes.length) mtTopUp(codes, 'unhold ' + o.no);
    if (typeof AT_CACHE !== 'undefined') AT_CACHE.t = 0; if (typeof RES_CACHE !== 'undefined') RES_CACHE.clear();
    const open = allTasks(true).filter(t => t.k === 'po_raise' && !t.done && nos.includes(norm(String(t.ref || '').split(' · ')[0])));
    const by = {}; open.forEach(t => { const d = t.doer || ''; if (d) (by[d] = by[d] || []).push(t); });
    const at = new Date(Date.now() + 5 * 60000); const hh = String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
    Object.entries(by).forEach(([d, ts]) => {
      const r = { id: uid(), title: 'Raise PO — ' + o.no + ' is back from hold (' + ts.length + ' item' + (ts.length > 1 ? 's' : '') + ')', category: 'Follow-up', priority: 'High', due_date: todayYmd(), due_time: hh, remind: '0',
        note: ts.map(t => t.ref).join('\n'), doer: d, active: true, status: 'Open', auto: 'unhold' };
      Store.put('todos', r); if (typeof alarmFor === 'function') alarmFor('todo', r);
    });
    audit('order.unhold_follow', o.no, 'stock booked again; PO to raise: ' + (open.length ? open.map(t => t.ref).join(', ') + ' → ' + Object.keys(by).join(', ') : 'nothing'));
    if (open.length) flash(open.length + ' item(s) of ' + esc(o.no) + ' still need a PO — ' + esc(Object.keys(by).join(', ')) + ' got a to-do.');
  } catch (e) { console.error(e); }
}
function jcSetPriority(o, k, nv, why) {
  o.jc = o.jc || {}; const b = Object.assign({}, o.jc[k] || {}); const old = b.priority || '';
  if ((old === 'On Hold') !== (nv === 'On Hold')) {
    b.holds = (b.holds || []).slice();
    if (nv === 'On Hold') { b.holds.push({ from: nowIso(), to: '', by: ME.name, reason: why || '' }); b.hold_since = nowIso(); b.hold_reason = why || ''; }
    else { const h = b.holds.find(x => !x.to); if (h) { h.to = nowIso(); h.released_by = ME.name; } delete b.hold_since; delete b.hold_reason; }
  }
  b.priority = nv;
  if (nv === 'Cancelled') { b.cancelled_at = nowIso(); b.cancelled_by = ME.name; b.cancel_reason = why || ''; } else { delete b.cancelled_at; delete b.cancelled_by; delete b.cancel_reason; }
  o.jc[k] = b; Store.put('orders', o); if (typeof AT_CACHE !== 'undefined') AT_CACHE.t = 0; if (typeof RES_CACHE !== 'undefined') RES_CACHE.clear();
  if (old === 'On Hold' && nv !== 'On Hold' && nv !== 'Cancelled') setTimeout(() => unholdFollow(o, [k]), 300);
  audit('jobcard.priority', k, o.no + ' · ' + (old || 'Normal') + ' → ' + (nv || 'Normal') + (why ? ' — ' + why : ''));
  let msg = 'Job card ' + esc(k) + (nv === 'On Hold' ? ' is on hold — its tasks are on hold too.' : old === 'On Hold' ? ' hold released — its tasks run again.' : nv === 'Cancelled' ? ' cancelled — its tasks stop and its reserved material is free again.' : ' priority: ' + esc(nv || 'Normal') + '.');
  flash(msg); route();
  if (nv === 'Cancelled' && old !== 'Cancelled') jcCancelPoLines(o, [k], why).then(jcCancelReport);   // its PO lines are cancelled and the vendors told
}
function ordHoldLog(o, old, nv, why) {
  if ((old === 'On Hold') === (nv === 'On Hold')) return;
  o.holds = (o.holds || []).slice();
  if (nv === 'On Hold') { o.holds.push({ from: nowIso(), to: '', by: ME ? ME.name : '', reason: why || '' }); o.hold_since = nowIso(); o.hold_reason = why || ''; }
  else { const h = o.holds.find(x => !x.to); if (h) { h.to = nowIso(); h.released_by = ME ? ME.name : ''; } else o.holds.push({ from: o.hold_since || o.updated_at || nowIso(), to: nowIso(), by: '', reason: o.hold_reason || '', released_by: ME ? ME.name : '' }); }
}

/* Open tickets on the Super Admin's own Home: every ticket not yet closed, oldest first, with who raised it and how long ago */
function tktHomeCard() {
  const open = Store.all('tickets').filter(t => !['Closed', 'Rejected'].includes(t.status)).sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
  if (!open.length) return '<div class="card tkt-home"><div class="empty">No open ticket</div></div>';
  const ago = at => { const m = Math.max(0, Math.round((Date.now() - new Date(at)) / 60000)); return m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
  const late = t => t.due && new Date(t.due) < new Date();
  return '<div class="card tkt-home" style="margin-bottom:12px"><div class="row" style="align-items:center;gap:8px"><h3 style="margin:0">Open tickets · ' + open.length + '</h3><span class="grow"></span><a class="btn sm" href="#/tickets">Open Raise Ticket ›</a></div>' +
    '<div class="tbl-wrap"><table class="bomflat"><tr><th>No</th><th>Raised by</th><th>Regarding</th><th>Subject</th><th>Ref</th><th>Priority</th><th>Status</th><th>With</th><th class="num">Age</th></tr>' +
    open.map(t => '<tr><td><a href="#/tickets"><b>' + esc(t.no || '') + '</b></a></td><td>' + esc(t.by || '') + (t.dept ? '<div class="muted small">' + esc(t.dept) + '</div>' : '') + '</td><td>' + esc(tktType(t)) + '</td>' +
      '<td>' + esc(t.subject || '') + (t.detail ? '<div class="muted small">' + esc(String(t.detail).slice(0, 120)) + '</div>' : '') + '</td><td>' + esc(t.ref || '') + '</td>' +
      '<td class="' + (/High|Critical|Urgent/.test(t.priority || '') ? 'late-txt' : '') + '">' + esc(t.priority || '') + '</td><td>' + esc(t.status || '') + (late(t) ? ' <span class="late-txt small">· overdue</span>' : '') + '</td>' +
      '<td>' + esc(t.assignee || '—') + '</td><td class="num">' + ago(t.at) + '</td></tr>').join('') + '</table></div></div>';
}

/* Find email: anyone in Nexus can look up a colleague's email by name, department, designation or employee code. */
ACTIONS['find-email'] = () => {
  document.querySelectorAll('#feDlg').forEach(x => x.remove());
  const d = document.createElement('div'); d.className = 'dlg-back'; d.id = 'feDlg';
  d.innerHTML = '<div class="dlg" style="max-width:760px;width:96vw"><div class="dlg-h" style="display:flex;align-items:center;gap:8px"><b>Find email</b><span class="grow"></span><button class="btn ghost sm" data-fe-x>✕</button></div>' +
    '<input id="feQ" autocomplete="off" placeholder="Type a name, department, designation or employee code" style="width:calc(100% - 40px);box-sizing:border-box">' +
    '<div id="feOut" style="max-height:60vh;overflow:auto"></div></div>';
  document.body.appendChild(d);
  const people = Store.all('users').filter(u => u.active !== false && String(u.email || '').includes('@') && !/@nexus\.local$/i.test(u.email || ''))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const draw = () => {
    const w = norm($('#feQ', d).value).split(/\s+/).filter(Boolean);
    const hit = people.filter(u => { const s = norm([u.name, u.doer, u.department, u.designation, u.emp_code, u.email].join(' ')); return w.every(x => s.includes(x)); });
    $('#feOut', d).innerHTML = hit.length ? '<table class="bomflat nofilter nopage"><tr><th>Name</th><th>Department</th><th>Email</th><th></th></tr>' + hit.slice(0, 60).map(u =>
      '<tr><td><b>' + esc(u.name || u.doer) + '</b><div class="small muted">' + esc([u.designation, u.emp_code].filter(Boolean).join(' · ')) + '</div></td><td>' + esc(u.department || '') + '</td>' +
      '<td><a href="mailto:' + esc(u.email) + '">' + esc(u.email) + '</a></td><td><button class="btn sm" data-fe-copy="' + esc(u.email) + '">Copy</button></td></tr>').join('') + '</table>'
      : '<div class="empty" style="padding:14px">Nobody found</div>';
  };
  d.addEventListener('input', e => { if (e.target.id === 'feQ') draw(); });
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-fe-x]')) { d.remove(); return; }
    const c = e.target.closest('[data-fe-copy]'); if (!c) return;
    const v = c.dataset.feCopy;
    (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => flash('Copied ' + esc(v)), () => { const t = document.createElement('textarea'); t.value = v; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); flash('Copied ' + esc(v)); });
  });
  draw(); setTimeout(() => { const q = $('#feQ', d); if (q) q.focus(); }, 30);
};
