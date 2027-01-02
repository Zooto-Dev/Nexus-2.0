/* Nexus 2.0 — one place for every task (FMS steps, Checklist / Delegation, Nexus activities),
   delay escalation tickets (Level 1 → new date → Level 2) and the employee scorecard (old MIS formula). */
'use strict';

/* ================= Nexus activity doers ================= */
// settings().act_doer[k] = [{ doer, field: '', value: '' }]: conditions + default (Task Tracker > Task Setup, tasksetup.js).
// Swatch Approval always goes to the merchant of the brand (CDB), never to a fixed person.
const ACT_LINK = { po_raise: 'po', po_approval: 'poapproval', inward: 'inward', invoice: 'invapproval', qc: 'swatchmatch', swatch: 'swatch', grn: 'grn', excess: 'excessapproval', issuance: 'issuance', issue_approval: 'issuance', rfd_receive: 'rfd', rgp_return: 'rgp', rtv: 'rtv' };
const ACT_FIELD = { po_raise: 'brand', po_approval: 'vendor', inward: 'vendor', invoice: 'vendor', qc: 'vendor', swatch: 'vendor', grn: 'vendor', excess: 'vendor', issuance: '', issue_approval: '', rfd_receive: '', rgp_return: 'vendor', rtv: 'vendor' };
function actRules(k) { return ((settings().act_doer || {})[k] || []).filter(r => r.doer); }
function actDoer(r) {
  if (r.amend && (r.owners || []).length && r.owners[0]) return String(r.owners[0]).toUpperCase();
  // Task Setup: a condition (vendor / brand) first, then the automatic doer unless a fixed person is set, then the default
  const c = actCond(r.k, r.party); if (c) return c;
  if (r.k === 'swatch' && !actFixed('swatch') && (r.owners || []).length) return doerOfName(r.owners[0]);
  // Material Inwarding follows the person who raised the PO (the follow-up task is theirs too); Task Setup person is the fallback
  if (r.k === 'inward' && !actFixed('inward') && (r.owners || []).length && r.owners[0]) return String(r.owners[0]).toUpperCase();
  const def = actRules(r.k).find(x => !x.field);
  if (def) return def.doer;
  if ((r.owners || []).length) return String(r.owners[0]).toUpperCase();
  return '';
}
// tasks made automatically after a GRN: their doer is set in Doer Setup too
// every kind asked for here shows up in Task Setup on its own (TASK_DEFS in tasksetup.js gives it a label)
function autoDoer(k, fallback) { if (typeof TASK_SEEN !== 'undefined') TASK_SEEN.add(k); const d = actRules(k).find(x => !x.field); return d ? d.doer : fallback; }
function userByName(n) { return Store.all('users').find(u => norm(u.name) === norm(n)) || null; }
function doerOfName(n) { const u = userByName(n); return u && u.doer ? u.doer.toUpperCase() : String(n || '').toUpperCase(); }
function userOfDoer(d) { return Store.all('users').find(u => u.doer && norm(u.doer) === norm(d)) || null; }
function deptOfDoer(d) { const u = userOfDoer(d); return u ? u.department || '' : ''; }
function allDoers() { return Array.from(new Set(Store.all('users').filter(u => u.active !== false && u.doer).map(u => u.doer.toUpperCase()))).sort(); }

/* ================= all tasks, one row each ================= */
// { key, src, task, ref, party, doer, dept, planned, actual, done, late, delay, status, link, demo }
let AT_CACHE = { t: 0, rows: null };
// the PROCESS a checklist task belongs to, for the Slow processes table: an auto task names its process, not its reference
const CL_PROC = { po_inw: 'Material Inwarding', ppt: 'Packaging PPT upload', mom: 'MOM action', decision: 'CEO decision', kit_plan: 'Kit planning', kit_build: 'Kit build', kit_approve: 'Kit approval', kit_return: 'Kit return', issue_balance: 'Issue balance', sample_approve: 'Sample approval', stock_adj: 'Stock adjustment approval', req: 'Requisition', debit_note: 'Debit note', sample: 'Sample approval' };
function clProcOf(t, title) { if (t.src && CL_PROC[t.src]) return CL_PROC[t.src]; if (t.kind && CL_PROC[t.kind]) return CL_PROC[t.kind]; if (/^material inwarding/i.test(String(title || t.title || ''))) return 'Material Inwarding'; if (t.auto || t.src) return String(title || t.title || '').split(/ — | for | · |: /)[0].trim() || String(title || ''); return String(title || t.title || ''); }
/* Payroll Admin / HR tickets: loaded through nx-hr every 5 minutes (Admin gets all, others their own), kept in memory only. */
const HRT = { at: 0, busy: false, list: null, err: '' };
const hrtCfg = () => Object.assign({ from: '2026-12-29T09:30:00+05:30', tat: {}, tat_all: { value: 3, unit: 'days' } }, settings().hr_tickets || {});
// 3 working days for every ticket (settings.hr_tickets.tat can still set one priority apart)
const hrtTat = p => (hrtCfg().tat || {})[String(p || '').toUpperCase()] || hrtCfg().tat_all || { value: 3, unit: 'days' };
const hrtKind = t => t.kind === 'grievance' ? 'Grievance' : t.kind === 'suggestion' ? 'Suggestion' : (t.cat === 'HR' ? 'HR ticket' : t.cat === 'ADMIN' ? 'Admin ticket' : 'Ticket');
function hrtRows() {
  if (!HRT.list && !HRT.busy && Date.now() - HRT.at > 60000) setTimeout(hrtLoad, 0);
  return HRT.list || [];
}
async function hrtLoad(force) {
  if (typeof CLOUD === 'undefined' || !CLOUD || DEMO || !SB || !ME || HRT.busy) return;
  if (!force && HRT.list && Date.now() - HRT.at < 5 * 60000) return;
  HRT.busy = true;
  try {
    const { data, error } = await SB.functions.invoke('nx-hr', { body: { action: 'tickets' } });
    let msg = data && data.error; if (error) { msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { } }
    if (msg) HRT.err = msg;
    else {
      const before = JSON.stringify(HRT.list || []); HRT.list = data.list || []; HRT.err = '';
      if (before !== JSON.stringify(HRT.list)) { AT_CACHE.t = 0; if (!document.querySelector('#fxDlg, .dlg-back') && typeof curView === 'function' && ['alltasks', 'tasks', 'mytasks', 'home', 'scorecard'].includes(curView().v)) route(); }
    }
  } catch (e) { HRT.err = e.message; }
  HRT.at = Date.now(); HRT.busy = false;
}
setInterval(() => { try { hrtLoad(); } catch (e) { } }, 5 * 60000);
function allTasks(force) {
  if (!force && AT_CACHE.rows && Date.now() - AT_CACHE.t < 15000) return AT_CACHE.rows;
  const now = new Date(); const cal = calInfo(); const out = [];
  const wm = (a, b) => { try { return cal.workMinutesBetween(a, b); } catch (e) { return Math.round((b - a) / 60000); } };
  const holds = holdMap();
  const push = x => {
    x.src0 = x.src; x.src = x.src === 'FMS' || x.src === 'Sample' ? 'FMS' : 'NEXUS'; x.proc = x.proc || x.task;
    x.done = !!x.actual; x.dept = deptOfDoer(x.doer);
    x.delay = x.planned ? (x.actual ? (x.actual > x.planned ? wm(x.planned, x.actual) : 0) : (now > x.planned ? wm(x.planned, now) : 0)) : 0;
    // time the PC kept the task on hold is not delay (MIS score, escalations)
    const hs = (holds.get(x.key) || []).concat(x.vholds || []);
    x.ordHold = (x.vholds || []).some(h => !h.to);
    // x.delay stays the full delay (shown everywhere); time on hold only comes off what counts: x.scoreDelay → late / score / tickets
    x.holdMin = 0;
    if (hs.length) { x.hold = hs.find(h => !h.to) || null;
      if (x.planned && x.delay) { const end = x.actual || now;
        // overlapping holds (the same task held twice) count once
        // hold time counts from when the doer's clock began (x.start), not only after the plan: the doer gets back the time
        // the hold took from them. The plan date itself never moves (the 60-day delivery stays visible).
        const from0 = x.start && +new Date(x.start) < +x.planned ? +new Date(x.start) : +x.planned;
        const iv = hs.map(h => [Math.max(+new Date(h.from), from0), Math.min(h.to ? +new Date(h.to) : +now, +end)]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
        const mg = []; iv.forEach(([a, b]) => { const l = mg[mg.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else mg.push([a, b]); });
        mg.forEach(([a, b]) => { x.holdMin += wm(new Date(a), new Date(b)); }); x.holdMin = Math.min(x.holdMin, x.delay); } }
    x.scoreDelay = Math.max(0, x.delay - x.holdMin);
    x.late = x.scoreDelay > 0;
    x.status = x.done ? (x.late ? 'Done late' : 'Done on time') : !x.planned ? 'Waiting' : x.hold ? 'On hold' : x.late ? 'Delayed' : (ymdOf(x.planned) === todayYmd() || x.planned <= now) ? 'Pending' : 'Upcoming';
    out.push(x);
  };
  // FMS steps (orders and samples)
  // an order on hold: its steps keep the dates they would have, show 'On hold', and the hold time is not delay
  const jcHolds = new Map();
  Store.all('orders').forEach(o => jcInsts(o).forEach(x => { const hs = ordHolds(x); if (hs.length && x.line && x.line.jc_no) jcHolds.set(norm(x.line.jc_no), hs); }));   // order or job card on hold
  fmsDocs().forEach(o => {
    if (o.priority === 'Cancelled') return;
    const oh = o.kind === 'sample' ? [] : ordHolds(o);
    const r = o.priority === 'On Hold' && o.kind !== 'sample' ? resolveOrder(Object.assign({}, o, { priority: '', updated_at: String(o.updated_at || '') + '|asif' })) : resolveOrder(o); if (!r) return;
    const label = o.kind === 'sample' ? 'Sample' : 'FMS';
    r.order.forEach(id => {
      const s = r.steps[id]; if (!s || !['Pending', 'Late', 'Done'].includes(s.status) || !stepShown(s)) return;
      push({ key: 'fms|' + o.id + '|' + id, src: label, proc: s.name, task: s.name, ref: s.per === 'order' ? (o.order_no || o.no) : o.no, party: o.customer_name || o.brand || '', doer: String(s.doer || (s.actual ? doerOfName((o.done_by || {})[id]) : '') || '').toUpperCase(), by: (o.done_by || {})[id] || '',
        owner: String(s.doer || '').toUpperCase(), planned: s.planned ? new Date(s.planned) : null, actual: s.actual ? new Date(s.actual) : null, start: s.start ? new Date(s.start) : null, link: '#/order/' + o.id, vholds: oh });
    });
  });
  // Checklist / Delegation (last 90 days up to next 7)
  clRows(ymdOf(new Date(Date.now() - 90 * 86400000)), ymdOf(new Date(Date.now() + 7 * 86400000))).forEach(r => {
    push({ key: 'cl|' + r.t.id + '|' + r.ymd, src: r.t.auto ? 'Auto' + (r.t.auto_from ? ' · ' + r.t.auto_from : '') : (r.t.src ? clSrcLabel(r.t) : r.type), task: r.task, ref: r.type === 'Delegation' ? '' : r.freq, party: r.t.party || '', doer: String(r.doer || '').toUpperCase(), owner: String(r.doer || '').toUpperCase(),
      planned: r.planned, actual: r.actual, link: '#/checklist', demo: !!r.t.demo, tid: r.t.id, vholds: jcHolds.get(norm(r.t.jc_no || r.t.party || '')) || [], proc: clProcOf(r.t, r.task), dup: r.t.src === 'po_inw' });   // dup: the Material Inward activity already tracks this PO
  });
  // Nexus activities
  paRows().forEach(r => {
    if (!r.planned || r.status === 'Waiting') return;
    const owner = actDoer(r);
    push({ key: 'pa|' + r.k + '|' + r.ref, src: 'Nexus', proc: r.act, task: r.act + (r.amend ? ' — correction' + (r.amend_with ? ' by ' + r.amend_with : '') : ''), ref: r.ref, party: r.party || '', doer: owner || (r.actual ? doerOfName(r.by) : ''), owner, by: r.by || '',
      planned: r.planned, actual: r.actual || null, start: r.start || null, link: '#/' + (ACT_LINK[r.k] || 'planactual'), grp: paDef(r.k).grp, k: r.k,
      vholds: r.k === 'po_raise' ? jcHolds.get(norm(String(r.ref || '').split(' · ')[0])) || [] : [] });   // a held order holds its job cards' PO Raise too
  });
  // tickets assigned to someone: a task of the assignee, due by the priority's TAT, done when closed
  Store.all('tickets').filter(t => t.assignee && t.due && !t.demo).forEach(t => {
    push({ key: 'tk|' + t.id, src: 'Ticket', proc: 'Ticket · ' + (typeof tktType === 'function' ? tktType(t) : (t.about || 'Other')), task: t.subject || t.no, ref: t.no, party: t.by || '', doer: String(t.assignee).toUpperCase(), owner: String(t.assignee).toUpperCase(),
      planned: new Date(t.due), actual: t.status === 'Closed' && t.closed_at ? new Date(t.closed_at) : null, link: '#/tickets' });
  });
  // Payroll Admin / HR tickets (via nx-hr): a task of its doer, due by the priority's TAT, done when resolved in Payroll.
  // Every ticket is a task of its doer: due 3 working days after it was raised (all tickets of the last 120 days)
  // Grievances go to HR; a suggestion is a task only once the Super Admin assigns it (its 3 days run from then).
  // A grievance / suggestion has no resolved time in Payroll: once it is closed there it simply leaves the list.
  hrtRows().forEach(t => {
    if (!t.doer) return;   // suggestion not assigned yet: shown under Tickets › Payroll
    if (t.kind && t.kind !== 'ticket' && !/OPEN|REVIEW|PROGRESS|PENDING/.test(t.status)) return;
    const made = new Date(t.created_at); if (isNaN(made)) return;
    const done = t.resolved_at && /RESOLVED|CLOSED|DONE/.test(t.status) ? new Date(t.resolved_at) : null;
    const start = t.kind === 'suggestion' && t.assigned_at ? new Date(t.assigned_at) : made; const tat = hrtTat(t.priority);
    let planned; try { planned = cal.addTat(start, tat); } catch (e) { planned = new Date(+start + (tat.unit === 'hours' ? tat.value * 3600000 : tat.value * 86400000)); }
    const what = (t.subject || t.no) + (t.details && t.details !== t.subject ? ' — ' + t.details.replace(/\s+/g, ' ').slice(0, 220) : '');
    push({ key: 'hrt|' + t.no, src: 'HR Ticket', proc: t.subject || hrtKind(t), task: what, ref: t.no + ' · ' + hrtKind(t), party: t.by || '', doer: t.doer, owner: t.doer,
      planned, actual: done && done >= start ? done : done ? start : null, link: '#/tickets', hrt: true });
  });
  // the PC's own work on each ticket (counts in her score), for tickets raised from settings.esc.pc_from:
  //  · "Resolve ticket"  — due N working days after the ticket; done when she resolves, escalates or holds it
  //    (not needed when the task got done by itself before that)
  //  · "Escalate ticket" — when the task is still not done at that point; due 1 working day later; done when she
  //    escalates it, puts it on hold, or the ticket closes
  const pcFrom = new Date(escCfg().pc_from || '2026-12-29T00:00:00+05:30'); const pcEscDays = num(escCfg().pc_esc_days) || 1;
  Store.all('escalations').forEach(e => {
    if (e.demo || !e.l1 || !e.raised_at || norm(e.l1) === norm(ESC_L2)) return;
    const closed = e.status !== 'Open' && e.resolved_at ? new Date(e.resolved_at) : null;
    // a ticket raised before the PC rules began counts only if it was still open (and not yet escalated) then; its deadline runs from that day
    const old = new Date(e.raised_at) < pcFrom;
    if (old && ((closed && closed < pcFrom) || (e.l2_at && new Date(e.l2_at) < pcFrom) || (e.pc_resolved_at && new Date(e.pc_resolved_at) < pcFrom))) return;
    const D = old ? (() => { try { return calInfo().addTat(pcFrom, { value: escDays(), unit: 'days' }); } catch (x) { return new Date(+pcFrom + escDays() * 86400000); } })() : escDue(e);
    const byHand = closed && /^Resolved by/.test(e.result || '');
    const hAt = (holds.get(e.key) || []).map(h => new Date(h.at || h.from)).filter(d => d >= new Date(e.raised_at)).sort((a, b) => a - b)[0] || null;
    const first = ds => ds.filter(Boolean).map(d => new Date(d)).sort((a, b) => a - b)[0] || null;
    const acted = first([e.pc_resolved_at, e.l2_at, hAt, byHand ? closed : null]);
    const who = String(e.l1).toUpperCase(), what = e.task + (e.ref ? ' · ' + e.ref : '');
    if (acted || !closed || closed > D) push({ key: 'escpc|res|' + e.id, src: 'Escalation', proc: 'Resolve ticket', task: 'Resolve ticket ' + e.no + ' — ' + what, ref: e.no, party: e.doer || '', doer: who, owner: who,
      planned: D, actual: acted || closed || null, link: '#/pcdesk' });
    if ((!closed || closed > D) && now >= D) push({ key: 'escpc|esc|' + e.id, src: 'Escalation', proc: 'Escalate ticket', task: 'Escalate ticket ' + e.no + ' — ' + what, ref: e.no, party: e.doer || '', doer: who, owner: who,
      planned: (() => { try { return cal.addTat(D, { value: pcEscDays, unit: 'days' }); } catch (x) { return new Date(+D + pcEscDays * 86400000); } })(), actual: first([e.l2_at, hAt, closed]), link: '#/pcdesk' });
  });
  AT_CACHE = { t: Date.now(), rows: out };
  return out;
}
// the hold periods of an order: its hold log, plus an open one for an order put on hold before the log existed
function ordHolds(o) {
  const hs = (o && o.holds || []).filter(h => h && h.from);
  if (o && o.priority === 'On Hold' && !hs.some(h => !h.to)) hs.push({ from: o.hold_since || o.updated_at || nowIso(), to: '', reason: o.hold_reason || '', by: '' });
  return hs;
}
function tasksOf(doer) { return allTasks().filter(t => norm(t.doer) === norm(doer)); }

/* ================= escalations ================= */
// after: working minutes of delay before Level 1 = 1 working day (09:00–17:30)
// after_commit_days: once a new date is given at Level 1, the ticket sits with the Level 1 owner for
// this many days past that date before it becomes a second escalation.
// NEW FLOW (Dec 2026): a task open 3 working hours past its plan gets a ticket (remark only); after 3 days the PC
// escalates it to Level 2 by hand — nothing moves up on its own. The PC can put a task on hold (not delay).
const ESC_DEF = { after: 180, esc_days: 3 };
function escCfg() { return Object.assign({}, ESC_DEF, settings().esc || {}); }
// Level 2 = every Super Admin; Level 1 = department override, else the common Level 1 owner (the PC), else the department head
const ESC_L2 = 'SUPER ADMIN';
function escL2() { return (escCfg().l2 || ESC_L2).toUpperCase(); }
function isSuperDoer(d) { const u = userOfDoer(d); const r = u && Store.get('roles', u.role_id); return !!(r && r.system); }
function escPc() { const u = Store.all('users').find(x => x.active !== false && x.doer && /^PC$/i.test(String(x.designation || '').trim())); return u ? u.doer.toUpperCase() : ''; }
// Level 1 = the PC (designation PC, e.g. ANAMIKA); her own delays go straight to Level 2 (Super Admin)
function escL1(doer) { const pc = escPc(); return pc && norm(pc) !== norm(doer) ? pc : escL2(); }
function escIsL2(t, doer) { return t.level === 2 && !!doer && (norm(t.l2 || '') === norm(doer) || isSuperDoer(doer)); }
function escHash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36).toUpperCase(); }
// involved = the doer, the Level 1 owner, and the Level 2 owner once the ticket reaches Level 2
function escInvolved(t, doer) { if (!doer) return false; const d = norm(doer); return norm(t.doer || '') === d || norm(t.l1 || '') === d || (norm(t.l1 || '') === norm(ESC_L2) && isSuperDoer(doer)) || escIsL2(t, doer); }
function escCanAct(t, level) { if (isSuperAdmin()) return true; const me = ME && ME.doer; return level === 1 ? escInvolved(t, me) : escIsL2(t, me || ''); }
// who may close a ticket: the Super Admin, the Level 2 owner once it is there, and the Level 1 owner (the PC) while it is still Level 1
const escIsL1 = t => !!(ME && ME.doer && norm(t.l1 || '') === norm(ME.doer));
function escCanResolve(t) { return isSuperAdmin() || escIsL2(t, (ME && ME.doer) || '') || (t.level === 1 && escIsL1(t)); }
function escLog(t, what) { t.history = (t.history || []).concat([{ at: nowIso(), by: ME ? ME.name : 'System', what }]); }
let ESC_T = 0;
function escRun(force) { return nxAuto(() => escRun0(force)); }
function escRun0(force) {
  if (!ME || typeof Store === 'undefined') return;
  if (!force && Date.now() - ESC_T < 60000) return; ESC_T = Date.now();
  const cfg = escCfg(); const cal = calInfo(); const now = new Date();
  const wm = (a, b) => { try { return cal.workMinutesBetween(a, b); } catch (e) { return Math.round((b - a) / 60000); } };
  const tasks = allTasks(true); const byKey = new Map(tasks.map(t => [t.key, t]));
  const have = new Map(Store.all('escalations').map(t => [t.key, t]));
  // new tickets: open task delayed by more than the threshold
  tasks.forEach(t => {
    if (t.done || !t.planned || t.demo || t.hold || (t.scoreDelay != null ? t.scoreDelay : t.delay) <= cfg.after || have.has(t.key) || String(t.key).startsWith('escpc|')) return;
    // old misses are not raised again (a Payroll ticket that is still open always gets its ticket)
    if (!String(t.key).startsWith('hrt|') && now - t.planned > (/Checklist/.test(t.src) ? 7 : 30) * 86400000) return;
    const id = 'esc_' + escHash(t.key); if (Store.get('escalations', id)) return;
    const e = { id, no: 'ESC-' + id.slice(4), key: t.key, src: t.src, task: t.task, ref: t.ref, party: t.party, doer: t.owner || t.doer || '', planned: t.planned.toISOString(), link: t.link,
      level: 1, l1: escL1(t.owner || t.doer), l2: escL2(), status: 'Open', raised_at: nowIso(), remarks: [], history: [{ at: nowIso(), by: 'System', what: 'Ticket — open ' + fmtDelay(t.delay) + ' past the plan' }] };
    Store.put('escalations', e); have.set(t.key, e);
  });
  // move open tickets on
  // Payroll tickets: only a full list (Admin, loaded without error) may close a ticket whose Payroll ticket is gone
  const hrtFull = !!(HRT.list && !HRT.err && isAdminRole());
  Store.all('escalations').filter(e => e.status === 'Open').forEach(e => {
    const t = byKey.get(e.key); let ch = false;
    if (!t && String(e.key || '').startsWith('hrt|') && !hrtFull) return;
    // the task was given to another doer: the open ticket goes with it (the delay is always the current doer's)
    if (t && !t.done && !t.ordHold) { const nd = String(t.owner || t.doer || '').toUpperCase(); if (nd && nd !== 'SYSTEM' && norm(nd) !== norm(e.doer || '')) {
      const od = e.doer; e.doer = nd; if (e.level === 1) e.l1 = escL1(nd);
      e.history = (e.history || []).concat([{ at: nowIso(), by: 'System', what: 'Doer changed on the task: ' + (od || '—') + ' → ' + nd + ' — ticket moved with it' }]); ch = true; } }
    if (t && !t.done && t.ordHold) {
      e.status = 'Resolved'; e.resolved_at = nowIso(); e.result = 'Order on hold';
      e.history = (e.history || []).concat([{ at: nowIso(), by: 'System', what: 'Resolved — the order is on hold' }]); ch = true;
    } else if (!t || t.done) {
      e.status = 'Resolved'; e.resolved_at = t && t.actual ? t.actual.toISOString() : nowIso();
      e.result = !t ? 'Task closed' : e.commit_at && t.actual <= new Date(e.commit_at) ? 'Done by new date' : e.pc_resolved_at ? 'Task done after the PC resolved it' : 'Task done';
      e.history = (e.history || []).concat([{ at: nowIso(), by: 'System', what: 'Resolved — ' + e.result }]); ch = true;
    }
    if (ch) Store.put('escalations', e);
  });
}
setInterval(() => { try { escRun(); } catch (e) { console.error(e); } }, 5 * 60000);

// a new date on a ticket is no longer given (Dec 2026): the PC resolves or escalates
ACTIONS['esc-date'] = () => flash('New date is no longer used — the PC resolves or escalates the ticket.', 'err');
ACTIONS['esc-resolve'] = el => {
  const e = Store.get('escalations', el.dataset.id); if (!e || e.status !== 'Open') return;
  if (!escCanResolve(e)) { flash(e.level === 1 ? esc(e.l1 || 'The Level 1 owner') + ' or the Super Admin resolves a first escalation.' : 'Level 2 (Super Admin) resolves this.', 'err'); return; }
  if (e.level === 1) {
    if (e.pc_resolved_at) { flash('Already resolved on ' + fmtDT(e.pc_resolved_at) + ' — the ticket closes by itself when the task is done.', 'err'); return; }
    return formDialog(e.no + ' · Resolve', [{ k: 'x', type: 'html', value: '<div class="small muted">Write what was sorted out with the doer. The ticket closes by itself when the task is marked done; if it is still not done ' + escDays() + ' working days after the ticket (' + esc(escUpFrom(e)) + '), escalate it.</div>' }, { k: 'why', l: 'Resolution', type: 'textarea', req: true }], 'Resolve', v => {
      e.pc_resolved_at = nowIso(); e.pc_resolved_by = ME.name; e.resolution = v.why; escLog(e, 'Resolved by ' + ME.name + ' — ' + v.why + ' (waiting for the task to be done)');
      Store.put('escalations', e); audit('escalation.resolve', e.no, v.why); AT_CACHE.t = 0; route(); return '';
    });
  }
  formDialog(e.no + ' · Resolve', [{ k: 'why', l: 'Resolution', type: 'textarea', req: true }], 'Resolve', v => {
    e.status = 'Resolved'; e.resolved_at = nowIso(); e.result = 'Resolved by ' + ME.name; e.resolution = v.why; escLog(e, 'Resolved — ' + v.why);
    Store.put('escalations', e); audit('escalation.resolve', e.no, v.why); AT_CACHE.t = 0; route();
  });
};

// ticket helpers
const escDays = () => num(escCfg().esc_days) || 3;
const escAgeDays = e => (Date.now() - new Date(e.raised_at)) / 86400000;
// the PC's deadline on a ticket: N working days (office hours, Sundays / holidays skipped) after it was raised
function escDue(e) { try { return calInfo().addTat(new Date(e.raised_at), { value: escDays(), unit: 'days' }); } catch (x) { return new Date(new Date(e.raised_at).getTime() + escDays() * 86400000); } }
// the PC may escalate a Level 1 ticket any time (it cannot be solved); the N working days are her deadline to have done it
const escCanUp = e => e.status === 'Open' && e.level === 1 && Date.now() >= +escDue(e);   // deadline reached: must be escalated now
const escUpOk = e => e.status === 'Open' && e.level === 1;
const escMayUp = () => isSuperAdmin() || isPcUser();
const escLastRemark = e => { const r = (e.remarks || []).slice(-1)[0]; return r ? r.text : ''; };
// the delay of a ticket's task, without the time it spent on hold
function escDelayOf(e, byKey) {
  const t = byKey && byKey.get(e.key); if (t && !t.done) return t.delay || 0;
  const cal = calInfo(); const end = e.resolved_at ? new Date(e.resolved_at) : new Date(); try { return cal.workMinutesBetween(new Date(e.planned), end); } catch (x) { return 0; }
}
function escActs(e, t) {
  if (e.status !== 'Open') return '';
  let a = '';
  if (isSuperAdmin() || isPcUser() || escInvolved(e, ME && ME.doer)) a += '<button class="btn sm" data-act="esc-remark" data-id="' + esc(e.id) + '">Remark</button> ';
  if (escMayUp() && t && !t.done) a += t.hold ? '<button class="btn sm" data-act="task-unhold" data-key="' + esc(e.key) + '">Release hold</button> ' : '<button class="btn sm" data-act="task-hold" data-key="' + esc(e.key) + '">Hold</button> ';
  if (escMayUp() && e.level === 1) a += '<button class="btn sm' + (escCanUp(e) ? ' danger' : '') + '" data-act="esc-up" data-id="' + esc(e.id) + '" title="' + (escCanUp(e) ? 'Deadline passed — escalate now' : 'Deadline to escalate: ' + esc(escUpFrom(e))) + '">Escalate</button> ';
  if (e.level === 1 && e.pc_resolved_at) a += '<span class="pcx-b pcx-c-green" title="' + esc((e.pc_resolved_by || '') + ' · ' + fmtDT(e.pc_resolved_at) + ' · ' + (e.resolution || '')) + '">Resolved · waiting for done</span>';
  else if (escCanResolve(e)) a += '<button class="btn sm primary" data-act="esc-resolve" data-id="' + esc(e.id) + '">Resolve</button>';
  return a;
}
// one flat table of tickets (Escalations screen, PC Desk, PC Home)
function escTable(rows, full, bulk) {
  const byKey = new Map(allTasks().map(t => [t.key, t]));
  bulk = bulk && escMayUp();
  if (bulk) { const ids = new Set(rows.filter(e => e.status === 'Open').map(e => e.id)); Array.from(ESC_SEL).forEach(id => { if (!ids.has(id)) ESC_SEL.delete(id); }); }
  const head = (bulk ? ['<input type="checkbox" class="escsel-all" title="Select all">'] : []).concat(['Ticket', 'Raised', 'Source', 'Task', 'Reference', 'Party', 'Doer', 'Planned', 'Delay', 'Days open', 'Level', 'Task status', 'Last remark', 'Escalated by']).concat(full ? ['Status', 'Result'] : []).concat(['']);
  return (bulk ? bulkBar('esc', ESC_SEL.size, [['remark', 'Remark'], ['hold', 'Hold'], ['unhold', 'Release hold'], ['up', 'Escalate']]) : '') +
    '<div class="tbl-wrap"><table class="bomflat"><tr>' + head.map(x => '<th' + (/Delay|Days/.test(x) ? ' class="num"' : '') + '>' + x + '</th>').join('') + '</tr>' +
    (rows.length ? rows.map(e => { const t = byKey.get(e.key); const dl = escDelayOf(e, byKey); const days = Math.floor(escAgeDays(e));
      return '<tr>' + (bulk ? '<td>' + (e.status === 'Open' ? '<input type="checkbox" class="escsel" data-id="' + esc(e.id) + '"' + (ESC_SEL.has(e.id) ? ' checked' : '') + '>' : '') + '</td>' : '') + '<td><b>' + esc(e.no) + '</b></td><td class="nowrap">' + fmtDT(e.raised_at) + '</td><td>' + pcxSrc(e.src) + '</td><td><b>' + esc(e.task) + '</b></td><td>' + (e.link ? '<a href="' + esc(e.link) + '">' + esc(e.ref) + '</a>' : esc(e.ref)) + '</td><td>' + esc(e.party) + '</td><td>' + esc(e.doer) + '</td>' +
        '<td class="nowrap">' + fmtDT(e.planned) + '</td><td class="num late-txt">' + (dl ? fmtDelay(dl) : '') + '</td><td class="num">' + (e.status === 'Open' ? '<span class="pcx-b pcx-c-' + (e.level === 1 && escCanUp(e) ? 'red' : 'grey') + '">' + days + 'd</span>' : '') + '</td>' +
        '<td><span class="pcx-b pcx-c-' + (e.status !== 'Open' ? 'green' : e.level === 2 ? 'purple' : 'orange') + '">' + (e.level === 2 ? 'L2' : 'L1') + '</span></td><td>' + pcxSt(t ? t.status : 'Closed') + '</td><td>' + esc(escLastRemark(e)) + '</td><td>' + esc(e.l2_by || '') + '</td>' +
        (full ? '<td>' + esc(e.status) + '</td><td>' + esc(e.result || '') + (e.resolution ? ' — ' + esc(e.resolution) : '') + '</td>' : '') +
        '<td class="nowrap">' + escActs(e, t) + ' <a class="small" data-act="esc-hist" data-id="' + esc(e.id) + '">Log</a></td></tr>'; }).join('')
      : '<tr><td colspan="' + head.length + '" class="empty">No tickets</td></tr>') + '</table></div>';
}
ACTIONS['esc-remark'] = el => {
  const e = Store.get('escalations', el.dataset.id); if (!e || e.status !== 'Open') return;
  if (!(isSuperAdmin() || isPcUser() || escInvolved(e, ME && ME.doer))) { flash('Only the doer, the PC or the Super Admin can add a remark.', 'err'); return; }
  formDialog(e.no + ' · Remark', [{ k: 'r', l: 'Remark', type: 'textarea', req: true }], 'Save', v => {
    e.remarks = (e.remarks || []).concat([{ at: nowIso(), by: ME.name, text: v.r.trim() }]); escLog(e, 'Remark — ' + v.r.trim());
    Store.put('escalations', e); audit('escalation.remark', e.no, v.r.trim()); route(); return '';
  });
};
ACTIONS['esc-up'] = el => {
  const e = Store.get('escalations', el.dataset.id); if (!e || e.status !== 'Open' || e.level !== 1) return;
  if (!escMayUp()) { flash('Only the PC escalates a ticket.', 'err'); return; }
  if (!escUpOk(e)) { flash('Only an open Level 1 ticket can be escalated.', 'err'); return; }
  formDialog(e.no + ' · Escalate to Level 2', [{ k: 'r', l: 'Why', type: 'textarea', req: true }], 'Escalate', v => {
    e.level = 2; e.l2_at = nowIso(); e.l2_by = ME.name; e.l2_why = v.r.trim(); escLog(e, 'Level 2 — escalated by ' + ME.name + ': ' + v.r.trim());
    Store.put('escalations', e); audit('escalation.level2', e.no, v.r.trim()); route(); return '';
  });
};
/* ---------- task hold (PC / Super Admin): hold time is not delay ---------- */
// every hold in one list: task holds (PC Desk) plus order and job card holds; active ones older than 7 days are flagged
const HOLD_ALERT_DAYS = 7;
function allHolds() {
  const out = Store.all('task_holds').slice();
  Store.all('orders').forEach(o => {
    (o.holds || []).forEach(h => out.push({ id: 'oh|' + o.id + '|' + h.from, kind: 'order', task: 'Whole order on hold', ref: o.no, party: o.customer_name || o.brand || '', doer: '', planned: '', from: h.from, to: h.to || '', by: h.by || '', at: h.from, reason: h.reason || '', released_by: h.released_by || '', oid: o.id }));
    Object.entries(o.jc || {}).forEach(([k, b]) => (b && b.holds || []).forEach(h => out.push({ id: 'jh|' + o.id + '|' + k + '|' + h.from, kind: 'jc', task: 'Job card on hold', ref: k, party: o.customer_name || o.brand || '', doer: '', planned: '', from: h.from, to: h.to || '', by: h.by || '', at: h.from, reason: h.reason || '', released_by: h.released_by || '', oid: o.id })));
  });
  return out;
}
const holdDays = h => Math.floor((Date.now() - new Date(h.from || h.at).getTime()) / 86400000);
const holdLong = h => !h.to && holdDays(h) >= HOLD_ALERT_DAYS;
// Home card (Super Admin / PC): holds running for 7 days or more, so none is forgotten
function longHoldCard() {
  const L = allHolds().filter(holdLong).sort((a, b) => holdDays(b) - holdDays(a)); if (!L.length) return '';
  return '<div class="dcard" style="border-left:4px solid var(--danger,#dc2626)"><div class="dh3">On hold for ' + HOLD_ALERT_DAYS + '+ days<span class="n">' + L.length + '</span><span class="grow"></span><a class="small" data-act="go" data-v="pcdesk">Open holds</a></div>' +
    '<div class="tbl-wrap"><table class="nopage nofilter"><tr><th>What</th><th>Reference</th><th>Held by</th><th>Reason</th><th class="num">Days</th></tr>' +
    L.slice(0, 8).map(h => '<tr><td>' + esc(h.task) + '</td><td>' + (h.oid ? '<a href="#/order/' + esc(h.oid) + '">' + esc(h.ref) + '</a>' : esc(h.ref || '')) + '</td><td>' + esc(h.by || '') + '</td><td class="small">' + esc(h.reason || '') + '</td><td class="num late-txt"><b>' + holdDays(h) + '</b></td></tr>').join('') +
    '</table></div></div>';
}
// delay as shown: the full delay, plus how much of it was on hold (that part does not count in the score)
const fmtDelayH = t => fmtDelay(t.delay) + (t.holdMin > 0 ? ' <span class="small muted" title="Time on hold is shown but not counted in the score">(' + fmtDelay(t.holdMin) + ' on hold · not counted)</span>' : '');
function holdMap() { const m = new Map(); Store.all('task_holds').forEach(h => { if (!h.key) return; if (!m.has(h.key)) m.set(h.key, []); m.get(h.key).push(h); }); return m; }
const holdOf = key => Store.all('task_holds').find(h => h.key === key && !h.to) || null;
ACTIONS['task-hold'] = el => {
  if (!escMayUp()) { flash('Only the PC can put a task on hold.', 'err'); return; }
  const t = allTasks().find(x => x.key === el.dataset.key); if (!t || t.done) { flash('This task is already done.', 'err'); return; }
  if (holdOf(t.key)) { flash('Already on hold.', 'err'); return; }
  formDialog('Hold · ' + t.task + (t.ref ? ' · ' + t.ref : ''), [{ k: 'r', l: 'Why on hold', type: 'textarea', req: true }], 'Hold', v => {
    // held after the plan: the hold counts from the planned time, so the task shows no delay for it
    holdPut(t, v.r.trim()); AT_CACHE.t = 0; route(); return '';
  });
};
// put one task on hold (held after the plan: the hold counts from the planned time, so the task shows no delay for it)
function holdPut(t, why) {
  const from = t.planned && new Date() > t.planned ? t.planned : new Date();
  Store.put('task_holds', { id: uid(), key: t.key, task: t.task, ref: t.ref || '', party: t.party || '', doer: t.doer || '', planned: t.planned ? t.planned.toISOString() : '', from: from.toISOString(), to: '', by: ME.name, at: nowIso(), reason: why });
  const e = Store.all('escalations').find(x => x.key === t.key && x.status === 'Open'); if (e) { escLog(e, 'Task on hold — ' + why); Store.put('escalations', e); }
  audit('task.hold', t.task + (t.ref ? ' · ' + t.ref : ''), (t.doer || '') + ' — ' + why);
}
function holdRelease(h) {
  h.to = nowIso(); h.released_by = ME.name; Store.put('task_holds', h);
  const e = Store.all('escalations').find(x => x.key === h.key && x.status === 'Open'); if (e) { escLog(e, 'Hold released'); Store.put('escalations', e); }
  audit('task.unhold', h.task + (h.ref ? ' · ' + h.ref : ''), h.doer || '');
}
ACTIONS['task-unhold'] = el => {
  if (!escMayUp()) return; const h = holdOf(el.dataset.key); if (!h) return;
  holdRelease(h); AT_CACHE.t = 0; route();
};

/* ---------- bulk (PC / Super Admin): tick tickets or tasks, then Remark / Hold / Release hold / Escalate in one go ---------- */
const ESC_SEL = new Set(), PCT_SEL = new Set();
function bulkBar(kind, n, ops) {
  return '<div class="toolbar bulkbar"><span class="small">Selected: <b data-bulkn="' + kind + '">' + n + '</b></span>' +
    ops.map(([op, l]) => '<button class="btn sm' + (op === 'up' ? ' danger' : '') + '" data-act="' + kind + '-bulk" data-op="' + op + '">' + l + '</button>').join(' ') +
    ' <button class="btn sm" data-act="' + kind + '-bulk" data-op="clear">Clear</button><span class="muted small">Tick rows in the table, then pick an action.</span></div>';
}
const escUpFrom = e => fmtDT(escDue(e));
document.addEventListener('change', ev => {
  const t = ev.target; if (!t || !t.classList) return;
  const kinds = { escsel: ['esc', ESC_SEL, 'id'], pctsel: ['pct', PCT_SEL, 'key'] };
  for (const cls in kinds) {
    const [kind, set, attr] = kinds[cls];
    if (t.classList.contains(cls)) { const v = t.dataset[attr]; if (t.checked) set.add(v); else set.delete(v); }
    else if (t.classList.contains(cls + '-all')) { const tb = t.closest('table'); tb && tb.querySelectorAll('.' + cls).forEach(c => { c.checked = t.checked; const v = c.dataset[attr]; if (t.checked) set.add(v); else set.delete(v); }); }
    else continue;
    document.querySelectorAll('[data-bulkn="' + kind + '"]').forEach(b => { b.textContent = set.size; });
  }
});
// hold / release a list of tasks; returns [done, skipped]
function bulkHold(tasks, why) { let n = 0, sk = 0; tasks.forEach(t => { if (!t || t.done || holdOf(t.key)) { sk++; return; } holdPut(t, why); n++; }); AT_CACHE.t = 0; return [n, sk]; }
function bulkUnhold(keys) { let n = 0, sk = 0; keys.forEach(k => { const h = holdOf(k); if (!h) { sk++; return; } holdRelease(h); n++; }); AT_CACHE.t = 0; return [n, sk]; }
const bulkMsg = (n, sk, what, why) => flash(n + ' ' + what + (sk ? ' · ' + sk + ' skipped' + (why ? ' (' + why + ')' : '') : ''), n ? 'ok' : 'err');
ACTIONS['esc-bulk'] = el => {
  const op = el.dataset.op;
  if (op === 'clear') { ESC_SEL.clear(); route(); return; }
  if (!escMayUp()) { flash('Only the PC or the Super Admin can do this.', 'err'); return; }
  const sel = Array.from(ESC_SEL).map(id => Store.get('escalations', id)).filter(e => e && e.status === 'Open');
  if (!sel.length) { flash('Tick one or more tickets first.', 'err'); return; }
  const byKey = new Map(allTasks().map(t => [t.key, t]));
  if (op === 'remark') return formDialog('Remark on ' + sel.length + ' ticket(s)', [{ k: 'r', l: 'Remark', type: 'textarea', req: true }], 'Save', v => {
    const r = v.r.trim(); sel.forEach(e => { e.remarks = (e.remarks || []).concat([{ at: nowIso(), by: ME.name, text: r }]); escLog(e, 'Remark — ' + r); Store.put('escalations', e); });
    audit('escalation.remark', sel.length + ' ticket(s): ' + sel.map(e => e.no).join(', '), r); ESC_SEL.clear(); route(); bulkMsg(sel.length, 0, 'ticket(s) got the remark'); return '';
  });
  if (op === 'hold') return formDialog('Hold ' + sel.length + ' task(s)', [{ k: 'r', l: 'Why on hold', type: 'textarea', req: true }], 'Hold', v => {
    const [n, sk] = bulkHold(sel.map(e => byKey.get(e.key)), v.r.trim()); ESC_SEL.clear(); route(); bulkMsg(n, sk, 'task(s) put on hold', 'already on hold or done'); return '';
  });
  if (op === 'unhold') { const [n, sk] = bulkUnhold(sel.map(e => e.key)); ESC_SEL.clear(); route(); bulkMsg(n, sk, 'hold(s) released', 'not on hold'); return; }
  if (op === 'up') {
    const ok = sel.filter(escUpOk), no = sel.filter(e => !escUpOk(e));
    if (!ok.length) { flash('None of the ticked tickets can be escalated: ' + no.map(e => e.no + (e.level === 2 ? ' (already Level 2)' : ' (closed)')).slice(0, 5).join(', '), 'err'); return; }
    return formDialog('Escalate ' + ok.length + ' ticket(s) to Level 2' + (no.length ? ' · ' + no.length + ' already Level 2 or closed, left as they are' : ''), [{ k: 'r', l: 'Why', type: 'textarea', req: true }], 'Escalate', v => {
      const r = v.r.trim(); ok.forEach(e => { e.level = 2; e.l2_at = nowIso(); e.l2_by = ME.name; e.l2_why = r; escLog(e, 'Level 2 — escalated by ' + ME.name + ': ' + r); Store.put('escalations', e); });
      audit('escalation.level2', ok.length + ' ticket(s): ' + ok.map(e => e.no).join(', '), r); ESC_SEL.clear(); route(); bulkMsg(ok.length, no.length, 'ticket(s) escalated', 'already Level 2 or closed'); return '';
    });
  }
};
ACTIONS['pct-bulk'] = el => {
  const op = el.dataset.op;
  if (op === 'clear') { PCT_SEL.clear(); route(); return; }
  if (!escMayUp()) { flash('Only the PC or the Super Admin can do this.', 'err'); return; }
  const keys = Array.from(PCT_SEL); if (!keys.length) { flash('Tick one or more tasks first.', 'err'); return; }
  if (op === 'unhold') { const [n, sk] = bulkUnhold(keys); PCT_SEL.clear(); route(); bulkMsg(n, sk, 'hold(s) released', 'not on hold'); return; }
  if (op === 'hold') { const byKey = new Map(allTasks().map(t => [t.key, t]));
    return formDialog('Hold ' + keys.length + ' task(s)', [{ k: 'r', l: 'Why on hold', type: 'textarea', req: true }], 'Hold', v => {
      const [n, sk] = bulkHold(keys.map(k => byKey.get(k)), v.r.trim()); PCT_SEL.clear(); route(); bulkMsg(n, sk, 'task(s) put on hold', 'already on hold or done'); return '';
    }); }
};

/* ================= scorecard (old MIS formula) ================= */
// score = -(100 - quality); quality = weighted Completion%, On-time%, Volume%, Consistency%. 0 is best.
const SCORE_W = { completion: 0.35, onTime: 0.35, volume: 0.15, consistency: 0.15 };
// Score breakdown is set in Settings › Score breakdown (Super Admin): each part can be switched off (weight 0) and weighted;
// whole task types can be left out of the score (settings.score_skip_src)
const SCORE_PARTS = [['completion', 'Completion', 'tasks done out of total'], ['onTime', 'On time', 'done tasks finished on time'], ['volume', 'Volume', 'tasks vs the highest in the group'], ['consistency', 'Consistency', 'on-time % steady month to month']];
function scoreW() { const s = settings(); const w = Object.assign({}, SCORE_W, s.score_w || {}); (s.score_off || []).forEach(k => { if (k in w) w[k] = 0; }); return w; }
function scoreSkip() { return (settings().score_skip_src || []).map(norm); }
function scoreRows(from, to, rowsIn, withDemo) {
  const f = from ? new Date(from + 'T00:00:00') : null, tt = to ? new Date(to + 'T23:59:59') : null; const now = new Date();
  // a DONE task counts on the day it was done (also when done before its plan date); an open one on its plan date, once that has come
  const when = t => t.done ? t.actual : t.planned; const SKIP = scoreSkip();
  // tickets are not scored (they show in the task lists, but do not count for or against anyone)
  const rows = (rowsIn || allTasks()).filter(t => t.planned && t.doer && t.doer !== 'SYSTEM' && t.src0 !== 'Ticket' && !String(t.key || '').startsWith('tk|') && !SKIP.includes(norm(t.src0 || t.src || '')) && (withDemo || !t.demo) && (t.done || t.planned <= now) && (!f || when(t) >= f) && (!tt || when(t) <= tt));
  const m = {};
  rows.forEach(t => {
    const k = t.doer; const s = m[k] || (m[k] = { doer: k, dept: t.dept, total: 0, completed: 0, pending: 0, overdue: 0, onTime: 0, late: 0, monthly: {}, tasks: [] });
    s.total++; s.tasks.push(t);
    if (t.done) { s.completed++; t.late ? s.late++ : s.onTime++; const mk = ymdOf(when(t)).slice(0, 7); const x = s.monthly[mk] || (s.monthly[mk] = { ok: 0, n: 0 }); x.n++; if (!t.late) x.ok++; }
    else t.late ? s.overdue++ : s.pending++;
  });
  const list = Object.values(m); const W = scoreW();
  // Volume compares a person only with their own group (settings.score_vol_by: 'dept' default, 'desig' = department + designation, 'all' = whole company)
  const vby = settings().score_vol_by || 'dept'; const uOf = d => userOfDoer(d) || {};
  const grp = r => vby === 'all' ? '*' : vby === 'desig' ? norm((uOf(r.doer).department || r.dept || '') + '|' + (uOf(r.doer).designation || '')) : norm(uOf(r.doer).department || r.dept || '');
  const maxBy = {}; list.forEach(r => { const g = grp(r); maxBy[g] = Math.max(maxBy[g] || 0, r.total); }); const ws = (W.completion + W.onTime + W.volume + W.consistency) || 1;
  const esc = Store.all('escalations');
  list.forEach(r => {
    r.completionPct = r.total ? r.completed * 100 / r.total : 0;
    r.onTimePct = r.completed ? r.onTime * 100 / r.completed : 0;
    const maxT = maxBy[grp(r)] || 0; r.volTop = maxT; r.volumePct = maxT ? Math.min(100, r.total * 100 / maxT) : 0;
    const mon = Object.values(r.monthly).filter(x => x.n).map(x => x.ok * 100 / x.n);
    if (mon.length >= 2) { const avg = mon.reduce((a, b) => a + b, 0) / mon.length; r.consistencyPct = Math.max(0, 100 - Math.sqrt(mon.reduce((a, b) => a + (b - avg) * (b - avg), 0) / mon.length)); }
    else r.consistencyPct = r.onTimePct;
    r.quality = (W.completion * r.completionPct + W.onTime * r.onTimePct + W.volume * r.volumePct + W.consistency * r.consistencyPct) / ws;
    r.score = -Math.round((100 - r.quality) * 100) / 100;
    r.esc1 = esc.filter(e => norm(e.doer) === norm(r.doer)).length; r.esc2 = esc.filter(e => norm(e.doer) === norm(r.doer) && e.level === 2).length;
  });
  return list.sort((a, b) => b.score - a.score);
}
function scoreOf(doer, days, withDemo) { const r = scoreRows(ymdOf(new Date(Date.now() - (days || 30) * 86400000)), todayYmd(), null, withDemo).find(x => norm(x.doer) === norm(doer)); return r || null; }
const scoreCls = s => s == null ? '' : s >= -10 ? 'done-txt' : s >= -30 ? 'pend-txt' : 'late-txt';

/* ================= Task Tracker screen ================= */
const AT_UI = { src: '', st: 'open', who: '', dept: '', from: '', to: '', q: '', tab: 'tasks' };
// the PC (designation PC) follows up everyone's work: she sees every task of every doer — upcoming, pending, done
function isPcUser() { return !!(ME && ME.doer && escPc() && norm(ME.doer) === norm(escPc())); }
function atAll() { return isAdminRole() || can('tracker', 'edit') || isPcUser(); }
// a HOD (Head / Manager / Incharge) sees every task and score of their own department
// a person's team = everyone below them in Team Hierarchy (Users › Reports to, all levels).
// Anyone with at least one person under them gets the team views; nobody else does.
function teamOf(doer) {
  const us = Store.all('users').filter(u => u.active !== false && u.doer); const out = []; const seen = new Set([norm(doer || '')]);
  const walk = d => us.filter(u => norm(u.reports_to || '') === norm(d)).forEach(u => { if (seen.has(norm(u.doer))) return; seen.add(norm(u.doer)); out.push(String(u.doer).toUpperCase()); walk(u.doer); });
  walk(doer);
  return out.sort();
}
function myTeam() { return atAll() ? [] : teamOf(ME && ME.doer); }
function hodDept() { return myTeam().length ? 'my team' : ''; }
function deptDoers(dept) { return Array.from(new Set(Store.all('users').filter(u => u.active !== false && u.doer && norm(u.department) === norm(dept)).map(u => u.doer.toUpperCase()))).sort(); }
VIEWS.alltasks = {
  mod: 'tasks', render(param) {
    // no doer / source / department / status boxes above the table: its column filters do that. A link that opens one person's
    // tasks sets the Doer column filter instead (xfPreset).
    if (param) xfPreset('alltasks', { Doer: [String(param).toUpperCase()] });
    const all = atAll(); const hd = hodDept();
    const tm = hd ? [String(ME.doer || '').toUpperCase()].concat(myTeam()) : null;
    const mine = !all && !tm ? (ME.doer || '') : '';
    const tabs = [{ v: 'tasks', l: 'All Tasks' }].concat(isAdminRole() ? [{ v: 'setup', l: 'Task Setup' }] : []);
    let h = '<div class="toolbar">' + seg('atTab', tabs, AT_UI.tab) + '</div>';
    if (AT_UI.tab === 'setup' && isAdminRole()) h += atSetupHtml();
    else {
      const q = norm(AT_UI.q);   // no date range here: every task is listed; the Planned column's filter narrows it
      const escBy = new Map(Store.all('escalations').map(e => [e.key, e]));
      const rows = allTasks().filter(x => (!mine || norm(x.doer) === norm(mine) || norm(x.owner) === norm(mine)) && (!tm || tm.some(d => norm(d) === norm(x.doer) || norm(d) === norm(x.owner))) &&
        (!q || norm([x.proc, x.task, x.ref, x.party, x.doer].join(' ')).includes(q))).sort((a, b) => ((a.done ? 1 : 0) - (b.done ? 1 : 0)) || (b.delay - a.delay) || ((a.planned || 0) - (b.planned || 0)));
      VIEWS.alltasks.rows = rows;
      const srcs = Array.from(new Set(allTasks().map(x => x.src))).sort(); const depts = Array.from(new Set(allTasks().map(x => x.dept).filter(Boolean))).sort();
      h += '<div class="toolbar">' +
        '<input id="atQ" placeholder="Search…" value="' + esc(AT_UI.q) + '"><span class="muted small">' + rows.length + ' task(s)</span><span class="grow"></span><button class="btn" data-act="at-csv">Export CSV</button></div>';
      // the same tasks summed up by process: how many, done, not done, late — for whatever doer / period is chosen above
      const byP = {}; rows.forEach(x => { const k = x.src + '|' + (x.proc || x.task); const p = byP[k] || (byP[k] = { src: x.src, proc: x.proc || x.task, total: 0, done: 0, pend: 0, late: 0, open: 0 }); p.total++; if (x.done) { p.done++; if (x.late) p.late++; } else { p.pend++; if (x.late) p.open++; } });
      const pRows = Object.values(byP).sort((a, b) => (b.open + b.late) - (a.open + a.late) || b.total - a.total);
      if (pRows.length) h += '<div class="dcard" style="margin-bottom:12px"><div class="dh3">By process' + (AT_UI.who ? ' · ' + esc(AT_UI.who) : '') + '<span class="n">' + pRows.length + '</span></div><div class="tbl-wrap"><table class="nopage"><tr><th>Process</th><th>Source</th><th class="num">Total</th><th class="num">Done</th><th class="num">Not done</th><th class="num">Done late</th><th class="num">Open late</th></tr>' +
        pRows.map(p => '<tr><td><b>' + esc(p.proc) + '</b></td><td>' + esc(p.src) + '</td><td class="num">' + p.total + '</td><td class="num">' + p.done + '</td><td class="num' + (p.pend ? ' late-txt' : '') + '">' + p.pend + '</td><td class="num">' + p.late + '</td><td class="num' + (p.open ? ' late-txt' : '') + '">' + p.open + '</td></tr>').join('') + '</table></div></div>';
      h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Source</th><th>Process</th><th>Task</th><th>Reference</th><th>Party</th><th>Doer</th><th>Department</th><th>Planned</th><th>Actual</th><th>Status</th><th class="num">Delay</th><th>Escalation</th><th></th></tr>' +
        (rows.length ? rows.map(x => { const e = escBy.get(x.key);
          return '<tr><td>' + esc(x.src) + '</td><td>' + esc(x.proc || '') + '</td><td>' + esc(x.task) + taskExtraHtml(x.tid) + '</td><td><b>' + esc(x.ref) + '</b></td><td>' + esc(x.party) + '</td><td>' + (x.doer ? esc(x.doer) : '<span class="late-txt">Not set</span>') + '</td><td>' + esc(x.dept) + '</td>' +
            '<td class="nowrap">' + (x.planned ? fmtDT(x.planned) : '') + '</td><td class="nowrap">' + (x.actual ? fmtDT(x.actual) : '') + '</td><td><span class="st ' + (x.status === 'Done on time' ? 'Done' : x.status === 'Done late' ? 'Pending' : x.status === 'Delayed' ? 'Late' : x.status === 'Pending' ? 'Pending' : 'Waiting') + '">' + x.status + '</span></td>' +
            '<td class="num' + (x.late ? ' late-txt' : '') + '">' + (x.delay ? fmtDelayH(x) : '') + '</td><td>' + (e ? '<a href="#/escalations">' + esc(e.no) + ' · L' + e.level + (e.status === 'Open' ? '' : ' ✓') + '</a>' : '') + '</td><td>' + (x.link ? '<a href="' + esc(x.link) + '">Open</a>' : '<span class="small muted">In Payroll</span>') + '</td></tr>'; }).join('')
          : '<tr><td colspan="13" class="empty">No tasks</td></tr>') + '</table></div>';
    }
    setMain(h);
    onSeg(e => { const s = e.target.dataset.seg; if (s === 'atTab') AT_UI.tab = e.detail; if (s === 'tsArea') TS_UI.area = e.detail; VIEWS.alltasks.render(); });
    const m = $('#main');
    m.addEventListener('change', e => {
      if (e.target.dataset.ts != null) tsChange(e.target);
    });
    const qi = $('#atQ'); if (qi) qi.addEventListener('input', e => { AT_UI.q = e.target.value; clearTimeout(AT_UI.t); AT_UI.t = setTimeout(() => { VIEWS.alltasks.render(); const i = $('#atQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); });
  }
};
ACTIONS['at-csv'] = () => downloadCsv('all-tasks-' + todayYmd() + '.csv', [['Source', 'Process', 'Task', 'Reference', 'Party', 'Doer', 'Department', 'Planned', 'Actual', 'Status', 'Delay (min)']]
  .concat((VIEWS.alltasks.rows || []).map(x => [x.src, x.proc || '', x.task, x.ref, x.party, x.doer, x.dept, x.planned ? fmtDT(x.planned) : '', x.actual ? fmtDT(x.actual) : '', x.status, x.delay || 0])));

/* ---------- PC Home: every doer's tasks — upcoming, pending, delayed, done (30 days) ---------- */
function pcTeamCard() {
  const since = new Date(Date.now() - 30 * 86400000); const by = {};
  allTasks().forEach(x => { if (!x.doer) return; const d = String(x.doer).toUpperCase(); const r = by[d] || (by[d] = { doer: d, dept: x.dept || deptOfDoer(d), up: 0, pend: 0, late: 0, done: 0, dl: 0 });
    if (x.done) { if (x.actual && new Date(x.actual) >= since) { r.done++; if (x.late) r.dl++; } } else if (x.status === 'Upcoming') r.up++; else if (x.status === 'Delayed') r.late++; else r.pend++; });
  const rows = Object.values(by).filter(r => r.up + r.pend + r.late + r.done).sort((a, b) => b.late - a.late || b.pend - a.pend || a.doer.localeCompare(b.doer));
  const tot = k => rows.reduce((a, r) => a + r[k], 0);
  const c = (r, k, st, col) => { const n = r ? r[k] : tot(k); return '<td class="c">' + (n ? '<a class="pcx-n pcx-c-' + col + '" data-act="pc-open" data-d="' + esc(r ? r.doer : '') + '" data-st="' + st + '">' + n + '</a>' : '<span class="pcx-mute">0</span>') + '</td>'; };
  const cols = r => c(r, 'up', 'upcoming', 'grey') + c(r, 'pend', 'open', 'blue') + c(r, 'late', 'delayed', 'red') + c(r, 'done', 'done', 'green') + c(r, 'dl', 'late', 'amber');
  return '<div class="pcx-card"><div class="pcx-ch"><b>Team tasks</b><span class="pcx-mute small">Click a number for those tasks, a name for all their tasks</span><span class="grow"></span><a class="small" href="#/alltasks">Task Tracker</a></div>' +
    '<div class="tbl-wrap"><table class="pcx-t nopage nofilter"><tr><th class="pcx-sticky">Doer</th><th>Department</th><th class="c pcx-h-grey">Upcoming</th><th class="c pcx-h-blue">Pending</th><th class="c pcx-h-red">Delayed</th><th class="c pcx-h-green">Done (30 days)</th><th class="c pcx-h-amber">Done late (30 days)</th></tr>' +
    rows.map(r => '<tr><td class="pcx-sticky"><a class="pcx-who" data-act="pc-open" data-d="' + esc(r.doer) + '" data-st="all">' + pcxAv(r.doer) + '<b>' + esc(r.doer) + '</b></a></td><td>' + esc(r.dept) + '</td>' + cols(r) + '</tr>').join('') +
    '<tr class="pcx-tot"><td class="pcx-sticky">Total</td><td></td>' + cols(null) + '</tr></table></div></div>';
}
// the exact tasks behind one number of the Team tasks card (same rules as its counts)
function pcTeamList(d, st) {
  const since = new Date(Date.now() - 30 * 86400000);
  return allTasks().filter(x => x.doer && (!d || String(x.doer).toUpperCase() === d) && (
    st === 'done' ? x.done && x.actual && new Date(x.actual) >= since :
    st === 'late' ? x.done && x.late && x.actual && new Date(x.actual) >= since :
    st === 'upcoming' ? !x.done && x.status === 'Upcoming' :
    st === 'delayed' ? !x.done && x.status === 'Delayed' :
    st === 'open' ? !x.done && x.status !== 'Upcoming' && x.status !== 'Delayed' : true))
    .sort((a, b) => (b.delay || 0) - (a.delay || 0) || (a.planned || 0) - (b.planned || 0));
}
// a number opens its tasks right here; the doer's name opens the Task Tracker
ACTIONS['pc-open'] = el => {
  const d = String(el.dataset.d || '').toUpperCase(), st = el.dataset.st || 'all';
  if (st === 'all') { AT_UI.tab = 'tasks'; xfPreset('alltasks', d ? { Doer: [d] } : {}); go('alltasks'); return; }
  const L = pcTeamList(d, st);
  const lbl = { upcoming: 'Upcoming', open: 'Pending', delayed: 'Delayed', done: 'Done (30 days)', late: 'Done late (30 days)' }[st] || st;
  const tbl = '<div class="tbl-wrap" style="max-height:60vh;overflow:auto"><table class="bomflat"><tr><th>Doer</th><th>Source</th><th>Process</th><th>Task</th><th>Reference</th><th>Party</th><th>Planned</th><th>Actual</th><th>Status</th><th class="num">Delay</th><th></th></tr>' +
    (L.length ? L.map(x => '<tr><td>' + esc(x.doer) + '</td><td>' + esc(x.src) + '</td><td>' + esc(x.proc || '') + '</td><td>' + esc(x.task) + '</td><td><b>' + esc(x.ref || '') + '</b></td><td>' + esc(x.party || '') + '</td><td class="nowrap">' + (x.planned ? fmtDT(x.planned) : '') + '</td><td class="nowrap">' + (x.actual ? fmtDT(x.actual) : '') + '</td>' +
      '<td><span class="st ' + (x.status === 'Delayed' || x.status === 'Done late' ? 'Late' : x.done ? 'Done' : x.status === 'Pending' ? 'Pending' : 'Waiting') + '">' + esc(x.status) + '</span></td><td class="num' + (x.delay ? ' late-txt' : '') + '">' + (x.delay ? fmtDelay(x.delay) : '') + '</td><td>' + (x.link ? '<a href="' + esc(x.link) + '" data-fx-cancel>Open</a>' : '') + '</td></tr>').join('')
      : '<tr><td colspan="11" class="empty">No tasks</td></tr>') + '</table></div>';
  formDialog((d || 'Everyone') + ' · ' + lbl + ' · ' + L.length + ' task(s)', [{ k: 'x', type: 'html', value: tbl }], 'Close', () => '');
};


/* ================= PC Desk: dashboard, tickets, all tasks, holds, team ================= */
const PCD_UI = { tab: 'dash', f: 'open', b: '', d: '', hf: 'active', q: {} };
const PCD_BUCKETS = [
  { k: 'ready', l: 'Ready to escalate', c: 'red', d: () => 'Ticket open ' + escDays() + '+ working days' },
  { k: 'ticket', l: 'Ticket open', c: 'orange', d: () => 'Ticket open < ' + escDays() + ' working days' },
  { k: 'l2', l: 'Escalated (L2)', c: 'purple', d: () => 'With the Super Admin' },
  { k: 'late', l: 'Delayed, no ticket', c: 'amber', d: () => '< ' + fmtDelay(escCfg().after) + ' late, or an old miss' },
  { k: 'today', l: 'Due today', c: 'blue', d: () => 'On time today' },
  { k: 'up', l: 'Upcoming', c: 'grey', d: () => 'Next 7 days' },
  { k: 'hold', l: 'On hold', c: 'dark', d: () => 'Paused by the PC' }];
const pcbOf = k => PCD_BUCKETS.find(b => b.k === k) || {};
// small building blocks
const pcxIco = n => '<svg class="pcx-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ({
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  ticket: '<path d="M3 9a3 3 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a3 3 0 0 0 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
  list: '<path d="M11 6h10M11 12h10M11 18h10"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
  pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>' }[n] || '') + '</svg>';
const PCX_AV = ['#e0e7ff:#4338ca', '#ffe4e6:#be123c', '#d1fae5:#047857', '#fef3c7:#b45309', '#ede9fe:#6d28d9', '#e0f2fe:#0369a1', '#fce7f3:#be185d'];
function pcxAv(name) { const n = String(name || '—'); let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0; const [bg, fg] = PCX_AV[h % PCX_AV.length].split(':');
  const ini = n.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '—'; return '<span class="pcx-av" style="background:' + bg + ';color:' + fg + '">' + esc(ini) + '</span>'; }
const pcxSrc = s => '<span class="pcx-b ' + (s === 'FMS' ? 'pcx-b-fms' : 'pcx-b-nx') + '">' + esc(s || '') + '</span>';
const PCX_ST = { Delayed: 'red', Pending: 'blue', Upcoming: 'grey', 'On hold': 'dark', Waiting: 'grey', Closed: 'green', 'Done on time': 'green', 'Done late': 'amber' };
const pcxSt = s => '<span class="pcx-b pcx-c-' + (PCX_ST[s] || 'grey') + '">' + esc(s || '') + '</span>';
const pcxDl = m => !m ? '<span class="pcx-mute">—</span>' : '<span class="pcx-dl ' + (m >= 480 ? 'pcx-dl-r' : 'pcx-dl-a') + '">' + fmtDelay(m) + '</span>';
const pcxBk = k => { const b = pcbOf(k); return b.k ? '<span class="pcx-b pcx-c-' + b.c + '">' + esc(b.l) + '</span>' : ''; };
function pcxSearch(tab, ph) { return '<label class="pcx-search">' + pcxIco('search') + '<input data-pcxq="' + tab + '" value="' + esc(PCD_UI.q[tab] || '') + '" placeholder="' + esc(ph) + '"></label>'; }
const pcxHit = (tab, parts) => { const q = String(PCD_UI.q[tab] || '').trim().toLowerCase(); return !q || parts.join(' ').toLowerCase().includes(q); };

function pcBuckets(open) {
  const escBy = new Map(open.map(e => [e.key, e])); const now = Date.now(), wk = now + 7 * 86400000;
  const tasks = allTasks().filter(t => !t.done && t.planned && !t.demo && t.doer !== 'SYSTEM' && !String(t.key).startsWith('escpc|') && !String(t.key).startsWith('hrt|'));
  const out = {}; PCD_BUCKETS.forEach(b => { out[b.k] = []; });
  tasks.forEach(t => {
    const e = escBy.get(t.key); t._esc = e || null;
    const k = t.hold ? 'hold' : e ? (e.level === 2 ? 'l2' : escCanUp(e) ? 'ready' : 'ticket') : t.late ? 'late' : t.status === 'Pending' ? 'today' : +t.planned <= wk ? 'up' : '';
    t._b = k; if (k) out[k].push(t);
  });
  const keys = new Set(tasks.map(t => t.key));   // a ticket whose task left the list still counts where it stands
  open.filter(e => !keys.has(e.key)).forEach(e => { const k = e.level === 2 ? 'l2' : escCanUp(e) ? 'ready' : 'ticket'; out[k].push({ key: e.key, doer: e.doer, dept: deptOfDoer(e.doer), src: e.src, task: e.task, ref: e.ref, party: e.party, planned: e.planned ? new Date(e.planned) : null, delay: 0, link: e.link, status: 'Closed', _esc: e, _b: k }); });
  out.up.sort((a, b) => a.planned - b.planned); out.today.sort((a, b) => a.planned - b.planned);
  ['ready', 'ticket', 'l2', 'late', 'hold'].forEach(k => out[k].sort((a, b) => (b.delay || 0) - (a.delay || 0)));
  return out;
}
let PCX_ROWS = new Map();   // key -> task row, for the drawer
function pcxActs(t, withOpen) {
  const e = t._esc; let a = '';
  if (t._b === 'ready' && e && escMayUp()) a += '<button class="btn sm danger" data-act="esc-up" data-id="' + esc(e.id) + '">Escalate</button>';
  if (t.status !== 'Closed') a += t.hold ? '<button class="btn sm pcx-ok" data-act="task-unhold" data-key="' + esc(t.key) + '">Release</button>' : '<button class="btn sm" data-act="task-hold" data-key="' + esc(t.key) + '">Hold</button>';
  if (withOpen !== false) a += '<button class="btn sm" data-act="pcx-open" data-key="' + esc(t.key) + '">Open</button>';
  return '<span class="pcx-acts">' + a + '</span>';
}
function pcDash(open) {
  const B = pcBuckets(open); const sel = PCD_UI.b, who = PCD_UI.d;
  const step = (c, t) => '<span class="pcx-step pcx-c-' + c + '"><i></i>' + esc(t) + '</span>';
  let h = '<div class="pcx-card pcx-flow"><div class="pcx-steps">' + step('amber', 'Task late') + pcxIco('arrow') + step('orange', fmtDelay(escCfg().after) + ' later: ticket') + pcxIco('arrow') + step('red', escDays() + ' working days: resolve or escalate') + pcxIco('arrow') + step('purple', 'Level 2 (Super Admin)') + '</div>' +
    '<button class="btn sm" data-act="pcx-rules">' + pcxIco('book') + ' Rules</button></div>';
  h += '<div class="pcx-kpis">' + PCD_BUCKETS.map(b => '<a class="pcx-kpi pcx-k-' + b.c + (sel === b.k && !who ? ' on' : '') + '" data-act="pcd-b" data-b="' + b.k + '"><span class="pcx-kl">' + esc(b.l) + '</span><b>' + B[b.k].length + '</b><span class="pcx-kd">' + esc(b.d()) + '</span></a>').join('') + '</div>';
  // by person matrix
  const doers = Array.from(new Set(PCD_BUCKETS.flatMap(b => B[b.k].map(t => t.doer || '—'))));
  const cnt = (d, k) => B[k].filter(t => (t.doer || '—') === d).length;
  const rank = d => -(cnt(d, 'ready') * 1e8 + cnt(d, 'l2') * 1e6 + cnt(d, 'ticket') * 1e4 + cnt(d, 'late') * 100 + cnt(d, 'today'));
  doers.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const cell = (d, k) => { const n = cnt(d, k); const on = sel === k && who === d; return '<td class="c">' + (n ? '<a class="pcx-n pcx-c-' + pcbOf(k).c + (on ? ' on' : '') + '" data-act="pcd-b" data-b="' + k + '" data-d="' + esc(d) + '">' + n + '</a>' : '<span class="pcx-mute">0</span>') + '</td>'; };
  h += '<div class="pcx-card"><div class="pcx-ch"><b>By person</b><span class="pcx-mute small">Click a count to see those tasks below</span><span class="grow"></span>' + (sel || who ? '<button class="btn sm" data-act="pcd-b" data-b="">Clear filter</button>' : '') + '</div>' +
    '<div class="tbl-wrap"><table class="pcx-t nopage nofilter"><tr><th class="pcx-sticky">Doer</th><th>Department</th>' + PCD_BUCKETS.map(b => '<th class="c pcx-h-' + b.c + '">' + esc(b.l) + '</th>').join('') + '</tr>' +
    (doers.length ? doers.map(d => '<tr><td class="pcx-sticky"><span class="pcx-who">' + pcxAv(d) + '<b>' + esc(d) + '</b></span></td><td>' + esc(deptOfDoer(d) || '') + '</td>' + PCD_BUCKETS.map(b => cell(d, b.k)).join('') + '</tr>').join('') +
      '<tr class="pcx-tot"><td class="pcx-sticky">Total</td><td></td>' + PCD_BUCKETS.map(b => '<td class="c">' + (B[b.k].length || '<span class="pcx-mute">0</span>') + '</td>').join('') + '</tr>'
      : '<tr><td colspan="9" class="empty">No open tasks</td></tr>') + '</table></div></div>';
  // drilldown: the picked bucket / person, else every open task
  let rows = (sel ? B[sel] : PCD_BUCKETS.flatMap(b => B[b.k])).filter(t => !who || (t.doer || '—') === who)
    .filter(t => pcxHit('dash', [t.doer, t.dept, t.src, t.task, t.ref, t.party, t._esc ? t._esc.no : '']));
  const isT = ['ready', 'ticket', 'l2'].includes(sel);
  rows.forEach(t => PCX_ROWS.set(t.key, t));
  h += '<div class="pcx-card" id="pcdList"><div class="pcx-ch"><b>Tasks</b><span class="pcx-pill">' + esc(sel ? (who ? who + ' · ' : '') + pcbOf(sel).l : who ? who + ' · all' : 'All open tasks') + '</span><span class="pcx-mute small">' + rows.length + '</span><span class="grow"></span>' + pcxSearch('dash', 'Search task, ref, party, doer…') + '</div>' +
    '<div class="tbl-wrap"><table class="pcx-t"><tr><th>Stage</th><th>Doer</th><th>Department</th><th>Source</th><th>Task</th><th>Reference</th><th>Party</th><th>Planned</th><th class="num">Delay</th>' + (isT ? '<th>Ticket</th><th>Raised</th><th>Can escalate from</th>' : '') + '<th></th></tr>' +
    (rows.length ? rows.slice(0, 500).map(t => { const e = t._esc;
      return '<tr><td>' + pcxBk(t._b) + '</td><td><span class="pcx-who">' + pcxAv(t.doer) + '<b>' + esc(t.doer || '') + '</b></span></td><td>' + esc(t.dept || '') + '</td><td>' + pcxSrc(t.src) + '</td><td><b>' + esc(t.task || '') + '</b></td><td><span class="pcx-ref">' + esc(t.ref || '') + '</span></td><td>' + esc(t.party || '') + '</td><td class="nowrap pcx-mono">' + (t.planned ? fmtDT(t.planned) : '') + '</td><td class="num">' + pcxDl(t.delay) + '</td>' +
        (isT ? '<td class="pcx-mono"><b>' + esc(e ? e.no : '') + '</b></td><td class="nowrap pcx-mono">' + (e ? fmtDT(e.raised_at) : '') + '</td><td class="nowrap pcx-mono">' + (e && e.level === 1 ? escUpFrom(e) : '') + '</td>' : '') +
        '<td class="right">' + pcxActs(t) + '</td></tr>'; }).join('') : '<tr><td colspan="13" class="empty">Nothing here</td></tr>') + '</table></div></div>';
  return h;
}
ACTIONS['pcd-b'] = el => { const b = el.dataset.b || '', d = el.dataset.d || ''; const same = PCD_UI.b === b && PCD_UI.d === d; PCD_UI.b = same ? '' : b; PCD_UI.d = same ? '' : d; if (!b) { PCD_UI.b = ''; PCD_UI.d = ''; } VIEWS.pcdesk.render(); const l = $('#pcdList'); if (l && (PCD_UI.b || PCD_UI.d)) l.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
ACTIONS['pcx-rules'] = () => {
  const box = (c, t, x) => '<div class="pcx-rule pcx-c-' + c + '"><b>' + t + '</b><div>' + x + '</div></div>';
  formDialog('PC Desk rules', [{ k: 'r', type: 'html', value: box('blue', '1. Planned', 'When the task should be done. It comes by itself from the FMS, Checklist or Task Setup TAT.') +
    box('amber', '2. Delay', 'Working time after Planned. Holidays, Sundays and after-office hours do not count. Time the task was on hold is taken off the delay.') +
    box('orange', '3. Ticket', 'An open task more than ' + fmtDelay(escCfg().after) + ' late (not on hold) gets a ticket (ESC-…) by itself. Very old misses get none (checklist older than 7 days, others older than 30 days). The ticket closes by itself when the task is done.') +
    box('red', '4. Resolve / Escalate', 'The PC resolves a ticket within ' + escDays() + ' working days (Resolve = sorted out with the doer; the ticket still closes only when the task is done). If the task is still not done after ' + escDays() + ' working days, the PC escalates it to Level 2 (Super Admin) within 1 more working day. Both are the PC\'s own tasks and count in her score.') +
    box('dark', '5. Hold', 'Hold a task that is stopped for a real reason; the hold time is not delay. Holding an order holds all its tasks.') }], 'Close', () => '');
};
// task drawer
ACTIONS['pcx-open'] = el => {
  const t = PCX_ROWS.get(el.dataset.key) || allTasks().find(x => x.key === el.dataset.key); if (!t) return;
  const e = t._esc || Store.all('escalations').find(x => x.key === t.key && x.status === 'Open') || null;
  const old = $('#pcxDrawer'); if (old) old.remove();
  const kv = (k, v) => '<div class="pcx-kv"><span>' + k + '</span><div>' + v + '</div></div>';
  const d = document.createElement('div'); d.id = 'pcxDrawer'; d.className = 'pcx-dback';
  d.innerHTML = '<div class="pcx-drawer"><div class="pcx-dh"><div><span class="pcx-mute small">Task</span><div class="pcx-dt">' + esc(t.ref || t.task || '') + ' · ' + esc(t.src || '') + '</div></div><button class="pcx-x" data-pcx-x>' + pcxIco('x') + '</button></div>' +
    '<div class="pcx-db"><div class="pcx-dtask"><b>' + esc(t.task || '') + '</b><div class="pcx-mute small">' + esc(t.proc && t.proc !== t.task ? t.proc : '') + '</div></div>' +
    '<div class="pcx-kvg">' + kv('Doer', '<span class="pcx-who">' + pcxAv(t.doer) + '<b>' + esc(t.doer || '') + '</b></span>') + kv('Department', esc(t.dept || '')) + kv('Party', esc(t.party || '')) + kv('Stage', pcxBk(t._b) || pcxSt(t.status)) +
      kv('Planned', '<span class="pcx-mono">' + (t.planned ? fmtDT(t.planned) : '') + '</span>') + kv('Delay', pcxDl(t.delay)) + kv('Status', pcxSt(t.status)) + kv('Hold', t.hold ? 'Since ' + fmtDT(t.hold.from) + (t.hold.reason ? ' — ' + esc(t.hold.reason) : '') : '—') + '</div>' +
    (e ? '<div class="pcx-dtk"><div class="pcx-ch"><b class="pcx-mono">' + esc(e.no) + '</b><span class="pcx-b pcx-c-' + (e.level === 2 ? 'purple' : 'orange') + '">' + (e.level === 2 ? 'Level 2' : 'Ticket') + ' · ' + Math.floor(escAgeDays(e)) + ' days open</span></div>' +
      kv('Raised', fmtDT(e.raised_at)) + (e.level === 1 ? kv('Escalate by (deadline)', escUpFrom(e)) : '') + (e.commit_at ? kv('New date', fmtDT(e.commit_at) + ' — ' + esc(e.commit_why || '')) : '') + kv('Last remark', esc(escLastRemark(e) || '—')) +
      '<div class="pcx-tl">' + (e.history || []).slice(-6).map(x => '<div><i></i><span class="pcx-mono pcx-mute">' + fmtDT(x.at) + ' · ' + esc(x.by) + '</span><div>' + esc(x.what) + '</div></div>').join('') + '</div></div>' : '') + '</div>' +
    '<div class="pcx-df">' + (e ? escActs(e, t) + ' ' : pcxActs(t, false)) + (t.link ? ' <a class="btn sm primary" href="' + esc(t.link) + '">Go to screen</a>' : '') + '</div></div>';
  document.body.appendChild(d);
  d.addEventListener('click', ev => { if (ev.target === d || ev.target.closest('[data-pcx-x]') || ev.target.closest('a[href]')) d.remove(); else if (ev.target.closest('[data-act]')) setTimeout(() => d.remove(), 50); });
};
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { const d = $('#pcxDrawer'); if (d) d.remove(); } });
// search boxes: keep the typed text and the cursor while the list re-draws
document.addEventListener('input', ev => {
  const i = ev.target.closest && ev.target.closest('[data-pcxq]'); if (!i) return;
  PCD_UI.q[i.dataset.pcxq] = i.value; clearTimeout(PCD_UI._qt);
  PCD_UI._qt = setTimeout(() => { const pos = i.selectionStart; (curView().v === 'pcdesk' ? VIEWS.pcdesk.render() : route()); const n = $('[data-pcxq="' + i.dataset.pcxq + '"]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { /* */ } } }, 250);
});

VIEWS.pcdesk = {
  mod: 'tasks', render() {
    if (!(isSuperAdmin() || isPcUser())) { setMain('<div class="panel empty">The PC Desk is for the PC (designation PC) and the Super Admin.</div>'); return; }
    escRun(true); PCX_ROWS = new Map();
    const open = Store.all('escalations').filter(e => e.status === 'Open');
    const nReady = open.filter(escCanUp).length, nL2 = open.filter(e => e.level === 2).length;
    const holds = allHolds().sort((a, b) => (!a.to && b.to ? -1 : a.to && !b.to ? 1 : (b.at || '') < (a.at || '') ? -1 : 1));
    const allOpen = allTasks().filter(t => !t.done && t.planned && !t.demo && t.doer !== 'SYSTEM');
    const tab = (v, ico, l, n, c) => '<a class="pcx-tab' + (PCD_UI.tab === v ? ' on' : '') + '" data-act="pcx-tab" data-t="' + v + '">' + pcxIco(ico) + '<span>' + l + '</span>' + (n != null ? '<span class="pcx-tn pcx-c-' + c + '">' + n + '</span>' : '') + '</a>';
    let h = '<div class="pcx"><div class="pcx-tabs">' + tab('dash', 'grid', 'Dashboard') + tab('tickets', 'ticket', 'Tickets', open.length, 'red') + tab('tasks', 'list', 'All tasks', allOpen.length, 'grey') + tab('holds', 'pause', 'On hold', holds.filter(x => !x.to).length, 'dark') + tab('team', 'users', 'Team') + '</div>';
    if (PCD_UI.tab === 'dash') h += pcDash(open);
    else if (PCD_UI.tab === 'tickets') {
      const rows = open.filter(e => PCD_UI.f === 'all' || (PCD_UI.f === 'ready' ? escCanUp(e) : PCD_UI.f === 'l2' ? e.level === 2 : true))
        .filter(e => pcxHit('tickets', [e.no, e.task, e.ref, e.party, e.doer, e.src])).sort((a, b) => escAgeDays(b) - escAgeDays(a));
      const pill = (v, l, n) => '<a class="pcx-fp' + (PCD_UI.f === v ? ' on' : '') + '" data-act="pcx-f" data-f="' + v + '">' + l + ' <span>' + n + '</span></a>';
      h += '<div class="pcx-card pcx-bar"><div class="pcx-fps">' + pill('open', 'All open', open.length) + pill('ready', 'Deadline passed', nReady) + pill('l2', 'Level 2', nL2) + '</div>' + pcxSearch('tickets', 'Search ESC-, task, doer, party…') + '</div>' +
        '<div class="pcx-card pcx-flat">' + escTable(rows, false, true) + '</div>';
    } else if (PCD_UI.tab === 'tasks') {
      const escBy = new Map(open.map(e => [e.key, e]));
      const rows = allOpen.filter(t => pcxHit('tasks', [t.doer, t.dept, t.src, t.proc, t.task, t.ref, t.party, t.status])).sort((a, b) => (b.delay - a.delay) || (a.planned - b.planned));
      rows.forEach(t => { t._esc = escBy.get(t.key) || null; PCX_ROWS.set(t.key, t); });
      h += '<div class="pcx-card pcx-bar"><span class="pcx-mute small">' + rows.length + ' of ' + allOpen.length + ' open tasks · most delayed first</span>' + pcxSearch('tasks', 'Search doer, process, task, ref…') + '</div>' +
        bulkBar('pct', PCT_SEL.size, [['hold', 'Hold'], ['unhold', 'Release hold']]) +
        '<div class="pcx-card pcx-flat"><div class="tbl-wrap"><table class="pcx-t"><tr><th><input type="checkbox" class="pctsel-all" title="Select all"></th><th>Doer</th><th>Department</th><th>Source</th><th>Process</th><th>Task</th><th>Reference</th><th>Party</th><th>Planned</th><th>Status</th><th class="num">Delay</th><th>Ticket</th><th></th></tr>' +
        (rows.length ? rows.slice(0, 500).map(t => { const e = t._esc;
          return '<tr><td><input type="checkbox" class="pctsel" data-key="' + esc(t.key) + '"' + (PCT_SEL.has(t.key) ? ' checked' : '') + '></td><td><span class="pcx-who">' + pcxAv(t.doer) + '<b>' + esc(t.doer) + '</b></span></td><td>' + esc(t.dept) + '</td><td>' + pcxSrc(t.src) + '</td><td>' + esc(t.proc || '') + '</td><td><b>' + esc(t.task) + '</b></td><td><span class="pcx-ref">' + esc(t.ref) + '</span></td><td>' + esc(t.party) + '</td><td class="nowrap pcx-mono">' + fmtDT(t.planned) + '</td>' +
            '<td>' + pcxSt(t.status) + '</td><td class="num">' + pcxDl(t.delay) + '</td><td class="pcx-mono">' + (e ? '<b>' + esc(e.no) + '</b>' + (e.level === 2 ? ' <span class="pcx-b pcx-c-purple">L2</span>' : '') : '<span class="pcx-mute">—</span>') + '</td><td class="right">' + pcxActs(t) + '</td></tr>'; }).join('')
          : '<tr><td colspan="13" class="empty">No tasks</td></tr>') + '</table></div></div>';
    } else if (PCD_UI.tab === 'holds') {
      const cal = calInfo(); const wm = (a, b) => { try { return cal.workMinutesBetween(a, b); } catch (x) { return 0; } };
      const list = holds.filter(x => PCD_UI.hf === 'all' || (PCD_UI.hf === 'active' ? !x.to : !!x.to));
      const pill = (v, l, n) => '<a class="pcx-fp' + (PCD_UI.hf === v ? ' on' : '') + '" data-act="pcx-hf" data-f="' + v + '">' + l + ' <span>' + n + '</span></a>';
      h += '<div class="pcx-card pcx-bar"><div class="pcx-fps">' + pill('active', 'On hold now', holds.filter(x => !x.to).length) + pill('released', 'Released', holds.filter(x => x.to).length) + pill('all', 'All', holds.length) + '</div><span class="pcx-mute small">Hold time is not delay. Holding an order holds all its tasks.</span></div>' +
        '<div class="pcx-card pcx-flat"><div class="tbl-wrap"><table class="pcx-t"><tr><th>Task</th><th>Reference</th><th>Party</th><th>Doer</th><th>Planned</th><th>Held from</th><th>Held by</th><th>Reason</th><th>Released</th><th>Released by</th><th class="num">Hold time</th><th></th></tr>' +
        (list.length ? list.map(x => '<tr><td><b>' + esc(x.task) + '</b>' + (holdLong(x) ? ' <span class="st Late">' + holdDays(x) + ' days on hold</span>' : '') + '</td><td><span class="pcx-ref">' + esc(x.ref) + '</span></td><td>' + esc(x.party) + '</td><td><span class="pcx-who">' + pcxAv(x.doer) + esc(x.doer) + '</span></td><td class="nowrap pcx-mono">' + (x.planned ? fmtDT(x.planned) : '') + '</td><td class="nowrap pcx-mono">' + fmtDT(x.from) + '</td><td>' + esc(x.by) + '</td><td>' + esc(x.reason) + '</td>' +
          '<td class="nowrap">' + (x.to ? '<span class="pcx-mono">' + fmtDT(x.to) + '</span>' : pcxSt('On hold')) + '</td><td>' + esc(x.released_by || '') + '</td><td class="num pcx-mono"><b>' + fmtDelay(wm(new Date(x.from), x.to ? new Date(x.to) : new Date())) + '</b></td><td class="right">' + (x.to ? '' : x.oid ? '<a class="btn sm" href="#/order/' + esc(x.oid) + '">Open order</a>' : '<button class="btn sm pcx-ok" data-act="task-unhold" data-key="' + esc(x.key) + '">Release hold</button>') + '</td></tr>').join('')
          : '<tr><td colspan="12" class="empty">Nothing here</td></tr>') + '</table></div></div>';
    } else h += pcTeamCard();
    setMain(h + '</div>');
  }
};
ACTIONS['pcx-tab'] = el => { PCD_UI.tab = el.dataset.t; VIEWS.pcdesk.render(); };
ACTIONS['pcx-f'] = el => { PCD_UI.f = el.dataset.f; VIEWS.pcdesk.render(); };
ACTIONS['pcx-hf'] = el => { PCD_UI.hf = el.dataset.f; VIEWS.pcdesk.render(); };

/* ================= Escalations screen ================= */
const ESC_UI = { f: 'open', tab: 'list' };
VIEWS.escalations = {
  mod: 'tasks', render() {
    escRun(true);
    const all = isSuperAdmin() || isAdminRole(); const me = ME.doer || '';
    const tabs = [{ v: 'list', l: 'Escalations' }].concat(isSuperAdmin() ? [{ v: 'setup', l: 'Setup' }] : []);
    let h = '<div class="toolbar">' + seg('escTab', tabs, ESC_UI.tab) + '</div>';
    if (ESC_UI.tab === 'setup' && isSuperAdmin()) h += escSetupHtml();
    else {
      const list = Store.all('escalations').filter(e => all || escInvolved(e, me)).sort((a, b) => (b.raised_at || '') < (a.raised_at || '') ? -1 : 1);
      const rows = list.filter(e => ESC_UI.f === 'all' || (ESC_UI.f === 'open' ? e.status === 'Open' : ESC_UI.f === 'l1' ? e.status === 'Open' && e.level === 1 : ESC_UI.f === 'l2' ? e.status === 'Open' && e.level === 2 : e.status === 'Resolved'));
      const n = f => list.filter(e => f === 'l1' ? e.status === 'Open' && e.level === 1 : e.status === 'Open' && e.level === 2).length;
      h += '<div class="toolbar">' + seg('escF', [{ v: 'open', l: 'Open' }, { v: 'l1', l: 'Tickets · ' + n('l1') }, { v: 'l2', l: 'Level 2 · ' + n('l2') }, { v: 'done', l: 'Resolved' }, { v: 'all', l: 'All' }], ESC_UI.f) + '<span class="muted small">' + rows.length + ' ticket(s)</span></div>';
      h += escTable(rows, true, true);
    }
    setMain(h);
    onSeg(e => { const s = e.target.dataset.seg; if (s === 'escTab') ESC_UI.tab = e.detail; if (s === 'escF') ESC_UI.f = e.detail; VIEWS.escalations.render(); });
    $('#main').addEventListener('change', e => {
      const t = e.target; if (!isSuperAdmin()) return;
      const st = settings(); st.esc = Object.assign({}, st.esc || {});
      if (t.id === 'escL1all') { st.esc.l1_all = t.value; audit('settings.escalation', 'Level 1', t.value || 'PC'); }
      else if (t.dataset.l1d) { st.esc.l1 = Object.assign({}, st.esc.l1 || {}); if (t.value) st.esc.l1[t.dataset.l1d] = t.value; else delete st.esc.l1[t.dataset.l1d]; audit('settings.escalation', 'Level 1 · ' + t.dataset.l1d, t.value || 'auto'); }
      else if (t.id === 'escAfter') { st.esc.after = Math.round(num(t.value) * 60); audit('settings.escalation', 'Ticket after', t.value + ' working hour(s)'); }
      else if (t.id === 'escDays') { st.esc.esc_days = num(t.value); audit('settings.escalation', 'PC escalates after', t.value + ' day(s)'); }
      else return;
      Store.setSettings(st); flash('Saved.');
    });
  }
};
ACTIONS['esc-hist'] = el => {
  const e = Store.get('escalations', el.dataset.id); if (!e) return;
  formDialog(e.no + ' · ' + e.task, [{ k: 'log', l: 'Log', type: 'static', value: '' }], 'Close', () => {});
  const d = $('#fxDlg'); if (d) $('.jckv', d).innerHTML = '<tr class="hd"><th>When</th><th>By</th><th>What</th></tr>' + (e.history || []).map(x => '<tr><td class="nowrap">' + fmtDT(x.at) + '</td><td>' + esc(x.by) + '</td><td>' + esc(x.what) + '</td></tr>').join('');
};
function escSetupHtml() {
  const c = escCfg();
  return '<div class="panel" style="max-width:760px"><table class="jckv">' +
    '<tr><td class="k">Ticket when a task is open past its plan by</td><td class="v"><select id="escAfter">' + [1, 2, 3, 4, 6, 8].map(x => '<option value="' + x + '"' + (Math.abs(c.after / 60 - x) < 0.01 ? ' selected' : '') + '>' + x + ' working hour' + (x > 1 ? 's' : '') + '</option>').join('') + '</select></td></tr>' +
    '<tr><td class="k">PC can escalate to Level 2 after</td><td class="v"><select id="escDays">' + [1, 2, 3, 5, 7].map(x => '<option value="' + x + '"' + (escDays() === x ? ' selected' : '') + '>' + x + ' working day' + (x > 1 ? 's' : '') + '</option>').join('') + '</select></td></tr>' +
    '<tr><td class="k">PC</td><td class="v">' + esc(escPc() || 'no user with designation PC') + '</td></tr>' +
    '<tr><td class="k">Level 2 owner</td><td class="v">Super Admin (' + esc(Store.all('users').filter(u => u.active !== false && u.doer && isSuperDoer(u.doer)).map(u => u.doer.toUpperCase()).join(', ')) + ')</td></tr></table></div>';
}

/* ================= Scorecard screen ================= */
const SC_UI = { from: '', to: '', dept: '', who: '' };
VIEWS.scorecard = {
  mod: 'tasks', render() {
    if (!SC_UI.from) { SC_UI.from = sxRange('all')[0]; SC_UI.to = todayYmd(); }   // all time by default
    const all = atAll();
    const hd = hodDept(); const mineD = hd ? [norm(ME.doer || '')].concat(myTeam().map(norm)) : [];
    let rows = scoreRows(SC_UI.from, SC_UI.to); if (hd) rows = rows.filter(r => mineD.includes(norm(r.doer))); else if (!all) rows = rows.filter(r => norm(r.doer) === norm(ME.doer || ''));
    const depts = Array.from(new Set(rows.map(r => r.dept).filter(Boolean))).sort();
    if (SC_UI.dept) rows = rows.filter(r => r.dept === SC_UI.dept);
    const f1 = x => (Math.round(x * 10) / 10).toFixed(1);
    let h = '<div class="toolbar"><input id="scFrom" type="date" value="' + esc(SC_UI.from) + '"><input id="scTo" type="date" value="' + esc(SC_UI.to) + '">' + (all ? '<select id="scDept">' + selOpts(depts, SC_UI.dept, 'All departments') + '</select>' : '') + '<span class="muted small">' + rows.length + ' employee(s)</span><span class="grow"></span><button class="btn" data-act="sc-csv">Export CSV</button></div>';
    h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>#</th><th>Doer</th><th>Department</th><th class="num">Total</th><th class="num">Done</th><th class="num">On Time</th><th class="num">Late</th><th class="num">Pending</th><th class="num">Overdue</th><th class="num">Compl %</th><th class="num">On-time %</th><th class="num">Volume</th><th class="num">Consistency</th><th class="num">Score</th><th class="num">Escalations</th><th class="num">Level 2</th></tr>' +
      (rows.length ? rows.map((r, i) => '<tr class="click" data-act="sc-open" data-d="' + esc(r.doer) + '"><td class="muted">' + (i + 1) + '</td><td><b>' + esc(r.doer) + '</b></td><td>' + esc(r.dept) + '</td><td class="num">' + r.total + '</td><td class="num">' + r.completed + '</td><td class="num">' + r.onTime + '</td><td class="num">' + r.late + '</td><td class="num">' + r.pending + '</td><td class="num' + (r.overdue ? ' late-txt' : '') + '">' + r.overdue + '</td>' +
        '<td class="num">' + f1(r.completionPct) + '</td><td class="num">' + f1(r.onTimePct) + '</td><td class="num">' + f1(r.volumePct) + '</td><td class="num">' + f1(r.consistencyPct) + '</td><td class="num"><b class="' + scoreCls(r.score) + '">' + r.score.toFixed(2) + '</b></td><td class="num">' + r.esc1 + '</td><td class="num' + (r.esc2 ? ' late-txt' : '') + '">' + r.esc2 + '</td></tr>').join('')
        : '<tr><td colspan="16" class="empty">No tasks in this period</td></tr>') + '</table></div>';
    VIEWS.scorecard.rows = rows;
    setMain(h);
    $('#main').addEventListener('change', e => { const k = { scFrom: 'from', scTo: 'to', scDept: 'dept' }[e.target.id]; if (k) { SC_UI[k] = e.target.value; VIEWS.scorecard.render(); } });
  }
};
ACTIONS['sc-open'] = el => { AT_UI.tab = 'tasks'; xfPreset('alltasks', el.dataset.d ? { Doer: [String(el.dataset.d).toUpperCase()] } : {}); go('alltasks'); };
ACTIONS['sc-csv'] = () => downloadCsv('scorecard-' + todayYmd() + '.csv', [['Doer', 'Department', 'Total', 'Done', 'On Time', 'Late', 'Pending', 'Overdue', 'Completion %', 'On-time %', 'Volume', 'Consistency', 'Score', 'Escalations', 'Level 2']]
  .concat((VIEWS.scorecard.rows || []).map(r => [r.doer, r.dept, r.total, r.completed, r.onTime, r.late, r.pending, r.overdue, r.completionPct.toFixed(1), r.onTimePct.toFixed(1), r.volumePct.toFixed(1), r.consistencyPct.toFixed(1), r.score.toFixed(2), r.esc1, r.esc2])));

/* ================= Super Admin Home ================= */
const SA_UI = { from: '', to: '' };
/* The Super Admin's Home is read top to bottom: what needs you now, what the money looks like,
   where the delays are. A card with nothing in it collapses to one green line instead of an empty
   table, so the page is as long as the work actually is. */
const SA_ICO = {
  check: '<path d="M20 6 9 17l-5-5"/>', file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
  tag: '<path d="M3 12 12 3h8v8l-9 9z"/><circle cx="16.4" cy="7.6" r="1.3"/>',
  alert: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  trend: '<path d="M3 17l6-6 4 4 7-7"/><path d="M16 8h5v5"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-5.5 7-5.5s7 1.9 7 5.5"/>',
  flow: '<rect x="3" y="4" width="7" height="5" rx="1.5"/><rect x="14" y="15" width="7" height="5" rx="1.5"/><path d="M6.5 9v5.5a3 3 0 0 0 3 3H14"/>',
  box: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>'
};
const saIco = k => '<svg class="sa-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (SA_ICO[k] || '') + '</svg>';
/* one card for the whole dashboard: nothing pending -> a single green line */
function saCard(o) {
  const n = num(o.n), tone = n ? (o.tone || 'warn') : 'ok';
  const head = '<div class="dh3 sa-h"><span class="sa-hi ' + tone + '">' + saIco(o.ico || 'check') + '</span><b>' + esc(o.title) + '</b>' +
    (n ? '<span class="n' + (o.tone === 'bad' ? ' red' : '') + '">' + qtyFmt(n) + '</span>' : '') +
    (o.sub ? '<span class="muted small">' + o.sub + '</span>' : '') + '<span class="grow"></span>' +
    (o.link ? '<a class="sa-open" href="' + o.link + '">' + (o.linkText || 'Open') + ' ›</a>' : '') + '</div>';
  if (!n && !o.always) return '<div class="dcard sa-ok">' + head + '<div class="sa-clear">' + esc(o.empty || 'Nothing pending') + '</div></div>';
  return '<div class="dcard">' + head + (o.note ? '<div class="sa-note">' + esc(o.note) + '</div>' : '') + (o.body || '') + '</div>';
}
/* The first escalation belongs to the Level 1 owner (the PC): it opens her Home with both actions on
   the row. Only when she lets a working day pass does it become a second escalation for the Super Admin. */
function escL1Card(who) {
  const mine = Store.all('escalations').filter(e => e.status === 'Open' && e.level === 1 && norm(e.l1 || '') === norm(who || '')).sort((a, b) => (a.planned || '') < (b.planned || '') ? -1 : 1);
  const ready = mine.filter(escCanUp).length;
  return '<div class="sa-lbl">Tickets — yours to follow up</div>' + saCard({ title: 'Tickets', n: mine.length, tone: 'bad', ico: 'alert', link: '#/pcdesk', linkText: 'PC Desk', empty: 'No open ticket', sub: ready ? ready + ' can be escalated now' : '', body: escTable(mine.slice(0, 15), false) });
}
/* Super Admin home → Delegation: what I gave, to whom, and how far it is. Mine = delegated by my name; the toggle
   shows everyone's delegations. Waiting for a date = sent with "Get the date", not yet dated. */
const SD_UI = { who: 'sa', f: 'open' };
// the names of every Super Admin (role = the system role): their delegations show together by default
const saNames = () => new Set(Store.all('users').filter(u => u.active !== false && (Store.get('roles', u.role_id) || {}).system).map(u => norm(u.name || '')));
function saDelHtml() {
  const sas = saNames();
  const mine = t => SD_UI.who === 'all' || (SD_UI.who === 'sa' ? sas.has(norm(t.by || '')) : norm(t.by || '') === norm(ME.name || ''));
  const rows = (typeof eaDelegations === 'function' ? eaDelegations() : []).filter(r => mine(r.t));
  const wait = Store.all('checklist').filter(t => t.date_pending && t.active !== false && !t.demo && mine(t));
  const done = rows.filter(r => r.status === 'Done'), late = done.filter(r => r.delay > 0), over = rows.filter(r => r.status === 'Overdue');
  const open = rows.filter(r => r.status !== 'Done' && r.status !== 'Excused' && r.status !== 'Not done');
  const pct = rows.length ? Math.round(done.length * 100 / rows.length) : 0;
  const k = (l, v, cls, sub) => '<div class="dk-c"><span class="l">' + l + '</span><span class="v ' + (cls || '') + '">' + v + '</span><span class="s">' + (sub || '') + '</span></div>';
  let h = '<div class="toolbar">' + seg('sdWho', [{ v: 'sa', l: 'Super Admins' }, { v: 'me', l: 'Given by me' }, { v: 'all', l: 'All delegations' }], SD_UI.who) + '<span class="grow"></span>' +
    seg('sdF', [{ v: 'open', l: 'Open' }, { v: 'over', l: 'Overdue' }, { v: 'done', l: 'Done' }, { v: 'all', l: 'All' }], SD_UI.f) + '<a class="btn sm" href="#/ea">EA › Delegation</a></div>';
  h += '<div class="dk">' + k('Given', rows.length + wait.length, '', 'all delegations') + k('Done', done.length, 'done-txt', pct + '% of given') +
    k('Done late', late.length, late.length ? 'late-txt' : '', 'after the plan date') + k('Open', open.length, 'pend-txt', 'not done yet') +
    k('Overdue', over.length, over.length ? 'late-txt' : '', 'past the plan date') + k('Waiting for date', wait.length, '', '"Get the date"') + '</div>';
  // by doer: how each person is doing with what was given
  const by = new Map(); rows.forEach(r => { const d = r.doer || '-'; const x = by.get(d) || { d, n: 0, done: 0, late: 0, over: 0, open: 0 }; x.n++; if (r.status === 'Done') { x.done++; if (r.delay > 0) x.late++; } else if (r.status === 'Overdue') x.over++; else x.open++; by.set(d, x); });
  const doers = Array.from(by.values()).sort((a, b) => b.over - a.over || b.n - a.n);
  h += '<div class="sa-lbl">By person</div><div class="tbl-wrap"><table class="nofilter nopage sa-tb"><tr><th>Doer</th><th class="num">Given</th><th class="num">Done</th><th class="num">On time</th><th class="num">Done late</th><th class="num">Overdue</th><th class="num">Open</th></tr>' +
    (doers.length ? doers.map(x => '<tr><td><b>' + esc(x.d) + '</b></td><td class="num">' + x.n + '</td><td class="num">' + x.done + '</td><td class="num">' + (x.done ? Math.round((x.done - x.late) * 100 / x.done) + '%' : '—') + '</td><td class="num' + (x.late ? ' late-txt' : '') + '">' + x.late + '</td><td class="num' + (x.over ? ' late-txt' : '') + '">' + x.over + '</td><td class="num">' + x.open + '</td></tr>').join('') : '<tr><td colspan="7" class="empty">No delegations yet</td></tr>') + '</table></div>';
  // the tasks themselves
  const list = (SD_UI.f === 'open' ? open : SD_UI.f === 'over' ? over : SD_UI.f === 'done' ? done : rows).slice().sort((a, b) => (a.status === 'Done') - (b.status === 'Done') || (b.delay || 0) - (a.delay || 0) || a.planned - b.planned);
  const st = r => r.status === 'Done' ? (r.delay > 0 ? '<span class="st Late">Done late</span>' : '<span class="st Done">Done on time</span>') : r.status === 'Overdue' ? '<span class="st Late">Overdue</span>' : '<span class="st Pending">' + esc(r.status) + '</span>';
  h += '<div class="sa-lbl">Tasks</div><div class="tbl-wrap"><table class="nofilter sa-tb" data-pg="sa_del"><tr><th>Task</th><th>Doer</th><th>From</th>' + (SD_UI.who !== 'me' ? '<th>Given by</th>' : '') + '<th>Plan</th><th>Status</th><th>Done on</th><th class="num">Delay</th><th>Remark</th></tr>' +
    (wait.length && SD_UI.f !== 'done' ? wait.map(t => '<tr><td>' + esc(t.title) + '</td><td>' + esc(t.doer) + '</td><td>' + esc(CL_SRC[t.src] || 'Delegation') + '</td>' + (SD_UI.who !== 'me' ? '<td>' + esc(t.by || '') + '</td>' : '') + '<td class="muted">date being taken</td><td><span class="st Waiting">Waiting for date</span></td><td></td><td></td><td></td></tr>').join('') : '') +
    (list.length ? list.map(r => '<tr><td>' + esc(r.task) + '</td><td>' + esc(r.doer) + '</td><td>' + esc(CL_SRC[r.t.src] || 'EA delegation') + '</td>' + (SD_UI.who !== 'me' ? '<td>' + esc(r.t.by || '') + '</td>' : '') +
      '<td class="nowrap">' + fmtDT(r.planned) + '</td><td>' + st(r) + '</td><td class="nowrap">' + (r.actual ? fmtDT(r.actual) : '') + '</td><td class="num' + (r.delay ? ' late-txt' : '') + '">' + (r.delay ? fmtDelay(r.delay) : '') + '</td><td>' + esc(r.remark || '') + '</td></tr>').join('')
      : (wait.length && SD_UI.f !== 'done' ? '' : '<tr><td colspan="9" class="empty">Nothing here</td></tr>')) + '</table></div>';
  return h;
}
/* ================= The Super Admin home: one tab bar, one section per tab =================
   Every section lives in exactly one tab, so nothing mixes. SX_UI.tab says which tab is open;
   a doer row elsewhere can deep-link into the Score tab by setting it to 'score'. */
const SA_TABS = [{ v: 'apr', l: 'Approvals' }, { v: 'esc', l: 'Escalations' }, { v: 'mny', l: 'COGS' },
  { v: 'exc', l: 'Excess' }, { v: 'dly', l: 'Delay' }, { v: 'score', l: 'Score' }, { v: 'del', l: 'Delegation' }, { v: 'tkt', l: 'Tickets' }, { v: 'req', l: 'My requests' }];
function saTabBar(tab, n) {
  return '<div class="sa-lbl">Section</div><div class="sa-tabbar">' + SA_TABS.map(t => '<button type="button" class="sa-tb-b' + (t.v === tab ? ' on' : '') +
    '" data-act="sx-tab" data-v="' + t.v + '">' + esc(t.l) + (n[t.v] ? '<span class="sa-tb-n">' + qtyFmt(n[t.v]) + '</span>' : '') + '</button>').join('') + '</div>';
}
function saHomeHtml(names) {
  if (!SA_UI.from) { const d = new Date(); SA_UI.from = ymdOf(new Date(d.getFullYear(), d.getMonth(), 1)); SA_UI.to = todayYmd(); }
  try { escRun(); } catch (e) { console.error(e); }
  try { if (typeof poInwSyncAll === 'function') poInwSyncAll(); } catch (e) { console.error(e); }
  try { if (typeof kitRun === 'function') kitRun(); } catch (e) { console.error(e); }
  const pa = paRows(); const tasks = allTasks(); const now = new Date();
  const excAll = pa.filter(r => r.k === 'excess' && !r.actual);
  const exc = excAll.filter(r => !r.amend).sort((a, b) => b.delay - a.delay);
  const excAmend = excAll.filter(r => r.amend).sort((a, b) => b.delay - a.delay);
  const poAll = pa.filter(r => r.k === 'po_approval' && !r.actual);
  const poa = poAll.filter(r => !r.amend).sort((a, b) => b.delay - a.delay);
  const poAmend = poAll.filter(r => r.amend).sort((a, b) => b.delay - a.delay);
  const invAmend = pa.filter(r => r.k === 'invoice' && !r.actual && r.amend).sort((a, b) => b.delay - a.delay);
  const prq = Store.all('price_requests').filter(x => x.status === 'Pending').sort((a, b) => a.at < b.at ? -1 : 1);
  const smpN = typeof mySampleInwards === 'function' ? Store.all('inwards').filter(x => inwWaiting(x) && inwIsSample(x)).length : 0;
  const adjN = typeof sadjPendingList === 'function' ? sadjPendingList().length : 0;
  const escs = Store.all('escalations').filter(e => e.status === 'Open');
  // the Super Admin sees only what the PC escalated by hand (Level 2); nothing reaches Level 2 by itself
  const l2 = escs.filter(e => e.level === 2 && e.l2_by).sort((a, b) => (b.l2_at || '') < (a.l2_at || '') ? -1 : 1); const l1n = escs.length - l2.length;
  const me = (ME && ME.doer) || '';
  const l1mine = escs.filter(e => e.level === 1 && norm(e.l1 || '') === norm(me)).length;
  const delayed = tasks.filter(t => !t.done && !t.demo && !t.dup && t.status === 'Delayed' && t.doer !== 'SYSTEM');
  const tab = SA_TABS.some(t => t.v === SX_UI.tab) ? SX_UI.tab : 'apr';
  let exN = 0; try { exN = excessPurchaseRows().length + excessIssueRows().length; } catch (e) { }
  const h0 = saTabBar(tab, { apr: exc.length + poa.length + prq.length + smpN + adjN + Store.all('tickets').filter(t => t.status === 'Pending approval' && t.access).length, esc: l2.length, exc: exN, dly: delayed.length, tkt: Store.all('tickets').filter(t => !['Closed', 'Rejected'].includes(t.status)).length });
  let h = h0 + longHoldCard();   // holds running 7+ days stay in front of the Super Admin

  const tbl = (pg, head, rows, cols) => '<div class="tbl-wrap"><table class="' + (pg === 'sa_proc' ? '' : 'nofilter ') + 'nopage sa-tb" data-pg="' + pg + '"><tr>' + head.map(x => '<th' + (/^#|Delay|Total|Done|Late|Open|Avg|Score|On|Overdue|Level|%/.test(x) ? ' class="num"' : '') + '>' + x + '</th>').join('') + '</tr>' + (rows.length ? rows.join('') : '<tr><td colspan="' + cols + '" class="empty">Nothing pending</td></tr>') + '</table></div>';
  const dl = m => m ? '<span class="late-txt">' + fmtDelay(m) + '</span>' : '';

  // ---- Delegation: the tasks this Super Admin gave (EA, MOM, CEO decision, WhatsApp) and how far each one is ----
  if (tab === 'del') return h + saDelHtml();
  // ---- Tickets: every ticket not yet closed ----
  if (tab === 'tkt') return h + '<div class="sa-lbl">Open tickets</div>' + tktHomeCard();

  // ---- Approvals: only the ones the Super Admin gives ----
  if (tab === 'apr') {
    h += '<div class="sa-lbl">Approvals waiting with you</div><div class="sa-stack">';
    if (smpN && typeof sampleApprCard === 'function') h += sampleApprCard(true);
    if (adjN && typeof sadjHomeCard === 'function') h += sadjHomeCard();
    h += saCard({ title: 'Excess approvals', n: exc.length, tone: 'bad', ico: 'box', link: '#/excessapproval', empty: 'No excess material waiting', note: 'Material taken in above the purchase order.', body:
      tbl('sa_excess', ['GRN · Material', 'Vendor', 'Since', 'Planned', 'Delay'], exc.map(r => '<tr class="click" data-act="go" data-v="excessapproval"><td><b>' + esc(r.ref) + '</b></td><td>' + esc(r.party) + '</td><td class="nowrap">' + fmtDT(r.start) + '</td><td class="nowrap">' + fmtDT(r.planned) + '</td><td class="num">' + dl(r.delay) + '</td></tr>'), 5) });
    h += saCard({ title: 'PO approvals', n: poa.length, ico: 'file', link: '#/poapproval', empty: 'No purchase order waiting', note: 'Purchase orders waiting for your approval.', body:
      tbl('sa_po', ['PO', 'Vendor', 'Since', 'Planned', 'Delay'], poa.map(r => '<tr class="click" data-act="go" data-v="poapproval"><td><b>' + esc(r.ref) + '</b></td><td>' + esc(r.party) + '</td><td class="nowrap">' + fmtDT(r.start) + '</td><td class="nowrap">' + fmtDT(r.planned) + '</td><td class="num">' + dl(r.delay) + '</td></tr>'), 5) });
    h += '</div>';
    const back = poAmend.map(r => ({ r, what: 'PO', to: '#/po' })).concat(invAmend.map(r => ({ r, what: 'Invoice', to: '#/inward' })), excAmend.map(r => ({ r, what: 'Excess', to: '#/grn' })));
    if (back.length) h += saCard({ title: 'Sent back for correction', n: back.length, ico: 'file', link: '#/alltasks', linkText: 'Tasks',
      note: 'These are not with you — the person who raised them has to correct and send them again, so the approval screens do not show them.', body:
      tbl('sa_amend', ['What', 'Reference', 'Party', 'With', 'Since', 'Waiting'], back.map(({ r, what, to }) => '<tr class="click" data-act="go" data-v="' + to.slice(2) + '"><td>' + what + '</td><td><b>' + esc(r.ref) + '</b></td><td>' + esc(r.party || '') + '</td><td>' + esc(r.amend_with || '') + '</td><td class="nowrap">' + fmtDT(r.start) + '</td><td class="num">' + dl(r.delay) + '</td></tr>'), 6) });
    h += saCard({ title: 'Price approvals', n: prq.length, ico: 'tag', link: '#/priceapproval', empty: 'No price waiting for approval', note: 'An approved price goes straight into every BOM that uses the item.',
      sub: prq.length ? '<button class="btn sm primary" data-act="pr-sel" disabled>Approve selected (0)</button> <button class="btn sm" data-act="pr-sel-no" disabled>Reject selected</button> <button class="btn sm" data-act="pr-all" data-confirm="Approve all ' + prq.length + '?">Approve all (' + prq.length + ')</button>' : '', body:
      tbl('sa_price', ['<input type="checkbox" id="prAllCk" title="Select all">', 'Photo', 'Item', 'Current ₹', 'New ₹', 'Type', 'Asked by', 'Since', ''], prq.map(x => '<tr><td><input type="checkbox" data-prck="' + esc(x.id) + '"></td><td>' + photoThumb((matBy(x.material) || {}).photo) + '</td><td><b>' + esc(x.material) + '</b> <span class="muted">' + esc((matBy(x.material) || {}).name || '') + '</span></td><td class="num">' + (num(x.old_price) ? money(x.old_price) : '—') + '</td><td class="num"><b>' + money(x.new_price) + '</b></td><td>' + prType(x) + '</td><td>' + esc(x.by) + '</td><td class="nowrap">' + fmtDT(x.at) + '</td><td class="nowrap"><button class="btn sm primary" data-act="pr-ok" data-id="' + esc(x.id) + '">Approve</button><button class="btn sm" data-act="pr-no" data-id="' + esc(x.id) + '" data-confirm="Reject?">Reject</button></td></tr>'), 9) });
    const accT = Store.all('tickets').filter(t => t.status === 'Pending approval' && t.access).sort((a, b) => (a.at || '') < (b.at || '') ? -1 : 1);
    h += saCard({ title: 'Access requests', n: accT.length, ico: 'check', link: '#/tickets', linkText: 'Tickets', empty: 'No access request waiting', note: 'Approve and the person gets that access at once; reject and nothing changes.', body:
      tbl('sa_access', ['Ticket', 'Person', 'Screen', 'Access', 'Why', 'Since', ''], accT.map(t => '<tr><td><b>' + esc(t.no) + '</b></td><td>' + esc(t.by) + '</td><td>' + esc(t.access.l) + '</td><td>' + (t.access.level === 'edit' ? 'View and edit' : 'View only') + '</td><td>' + esc(t.detail || '') + '</td><td class="nowrap">' + fmtDT(t.at) + '</td><td class="nowrap"><button class="btn sm primary" data-act="tkt-approve" data-id="' + esc(t.id) + '">Approve</button> <button class="btn sm danger" data-act="tkt-reject" data-id="' + esc(t.id) + '">Reject</button></td></tr>'), 7) });
    return h;
  }

  // ---- Escalations: the first ones that are mine to clear, then the second ones ----
  if (tab === 'esc') {
    const byKey = new Map(tasks.map(t => [t.key, t]));
    const today = todayYmd(); const nToday = l2.filter(e => String(e.l2_at || '').slice(0, 10) === today).length;
    const oldest = l2.reduce((m, e) => Math.max(m, (Date.now() - new Date(e.l2_at || e.raised_at)) / 86400000), 0);
    const kpi = (c, l, n, d) => '<div class="pcx-kpi pcx-k-' + c + '" style="cursor:default"><span class="pcx-kl">' + l + '</span><b>' + n + '</b><span class="pcx-kd">' + d + '</span></div>';
    h += '<div class="pcx">' +
      '<div class="pcx-card pcx-flow"><div class="pcx-steps"><span class="pcx-step pcx-c-orange"><i></i>Ticket with the PC</span>' + pcxIco('arrow') + '<span class="pcx-step pcx-c-red"><i></i>' + escDays() + ' working days: PC resolves or escalates</span>' + pcxIco('arrow') + '<span class="pcx-step pcx-c-purple"><i></i>Level 2: only you close it</span></div>' +
      '<span class="pcx-mute small">Only tickets the PC escalated by hand come here.</span></div>' +
      '<div class="pcx-kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">' + kpi('purple', 'Escalated to you', l2.length, 'Open Level 2 tickets') + kpi('red', 'Escalated today', nToday, fmtD(today)) + kpi('amber', 'Oldest waiting', l2.length ? Math.floor(oldest) + 'd' : '—', 'Since the PC escalated') + '</div>';
    const rows = l2.filter(e => pcxHit('sa_esc', [e.no, e.task, e.ref, e.party, e.doer, e.l2_by, e.l2_why]));
    rows.forEach(e => { const t = byKey.get(e.key); if (t) { t._esc = e; t._b = 'l2'; PCX_ROWS.set(t.key, t); } });
    h += '<div class="pcx-card"><div class="pcx-ch"><b>Level 2 tickets</b><span class="pcx-mute small">' + rows.length + '</span><span class="grow"></span>' + pcxSearch('sa_esc', 'Search ESC-, task, doer…') + '<a class="small" href="#/escalations">All escalations</a></div>' +
      '<div class="tbl-wrap"><table class="pcx-t"><tr><th>Ticket</th><th>Escalated</th><th>Escalated by</th><th>Why</th><th>Source</th><th>Task</th><th>Reference</th><th>Party</th><th>Doer</th><th>Planned</th><th class="num">Delay</th><th>Task status</th><th></th></tr>' +
      (rows.length ? rows.map(e => { const t = byKey.get(e.key); const dl = typeof escDelayOf === 'function' ? escDelayOf(e, byKey) : 0;
        return '<tr><td class="pcx-mono"><b>' + esc(e.no) + '</b></td><td class="nowrap pcx-mono">' + (e.l2_at ? fmtDT(e.l2_at) : '') + '</td><td>' + esc(e.l2_by || '') + '</td><td>' + esc(e.l2_why || '') + '</td><td>' + pcxSrc(e.src) + '</td><td><b>' + esc(e.task) + '</b></td><td><span class="pcx-ref">' + esc(e.ref || '') + '</span></td><td>' + esc(e.party || '') + '</td>' +
          '<td><span class="pcx-who">' + pcxAv(e.doer) + '<b>' + esc(e.doer || '') + '</b></span></td><td class="nowrap pcx-mono">' + fmtDT(e.planned) + '</td><td class="num">' + pcxDl(dl) + '</td><td>' + pcxSt(t ? t.status : 'Closed') + '</td>' +
          '<td class="right"><span class="pcx-acts">' + escActs(e, t) + (t ? '<button class="btn sm" data-act="pcx-open" data-key="' + esc(e.key) + '">Open</button>' : '') + '<button class="btn sm" data-act="esc-hist" data-id="' + esc(e.id) + '">Log</button></span></td></tr>'; }).join('')
        : '<tr><td colspan="13" class="empty">Nothing escalated to you</td></tr>') + '</table></div></div></div>';
    return h;
  }

  // ---- Money, Excess, Score, My requests: each is a whole tab of its own ----
  if (tab === 'mny') return h + (typeof pfHtml === 'function' ? pfHtml() : '');
  if (tab === 'exc') return h + (typeof saExcessHtml === 'function' ? saExcessHtml() : '');
  if (tab === 'score') return h + sxHtml();
  if (tab === 'req') return h + myRequestsCard(names || new Set());

  // ---- Delay: who is holding work up, which process is slow ----
  const byDoer = {};
  delayed.forEach(t => { const k = t.doer || 'NOT SET'; const x = byDoer[k] || (byDoer[k] = { doer: k, dept: t.dept, n: 0, sum: 0, max: 0, top: '' }); x.n++; x.sum += t.delay; if (t.delay > x.max) { x.max = t.delay; x.top = t.task + (t.ref ? ' · ' + t.ref : ''); } });
  const dRows = Object.values(byDoer).sort((a, b) => b.n - a.n || b.max - a.max);
  const f = new Date(SA_UI.from + 'T00:00:00'), tt = new Date(SA_UI.to + 'T23:59:59'); const byProc = {};
  tasks.filter(t => !t.demo && !t.dup && t.doer !== 'SYSTEM' && t.planned && ((t.planned >= f && t.planned <= tt && (t.done || t.planned <= now)) || (!t.done && t.planned > tt))).forEach(t => {   // due in the period, or still open for later
    const name = t.proc || t.task; const k = t.src + '|' + name; const x = byProc[k] || (byProc[k] = { src: t.src, task: name, total: 0, done: 0, late: 0, dsum: 0, open: 0, osum: 0, pend: 0 });
    x.total++; if (t.done) { x.done++; if (t.late) { x.late++; x.dsum += t.delay; } } else { x.pend++; if (t.late) { x.open++; x.osum += t.delay; } }
  });
  const pRows = Object.values(byProc).sort((a, b) => (b.open + b.late) - (a.open + a.late) || b.pend - a.pend || b.total - a.total);
  h += '<div class="sa-lbl">Where the delay is</div><div class="sa-stack"><div>' + saCard({ title: 'Held up by person', n: dRows.length, tone: 'bad', ico: 'person', link: '#/alltasks', linkText: 'Tasks', empty: 'Nobody is holding work up', note: 'People with open delayed tasks, most delayed tasks first. Click a row for that person\'s full summary.', body:
    tbl('sa_doer', ['Doer', 'Department', 'Delayed tasks', 'Longest delay', 'Longest task'], dRows.map(x => '<tr class="click" data-act="sc-open" data-d="' + esc(x.doer === 'NOT SET' ? '' : x.doer) + '"><td><b>' + (x.doer === 'NOT SET' ? '<span class="late-txt">Not set</span>' : esc(x.doer)) + '</b></td><td>' + esc(x.dept || '') + '</td><td class="num">' + x.n + '</td><td class="num late-txt">' + fmtDelay(x.max) + '</td><td>' + esc(x.top) + '</td></tr>'), 5) }) + '</div>' +
    '<div>' + saCard({ title: 'By process', n: pRows.filter(x => x.open || x.late).length, ico: 'flow', sub: fmtD(SA_UI.from) + ' – ' + fmtD(SA_UI.to), always: true, empty: 'No task in this period', note: 'Every process: how many tasks it had, how many got done, how many did not. Source FMS = flow steps, NEXUS = tasks the system raises.', body:
    tbl('sa_proc', ['Process', 'Source', 'Total', 'Done', 'Not done', 'Late %', 'Avg delay (done late)', 'Open late', 'Avg delay (open)'], pRows.map(x => '<tr><td><b>' + esc(x.task) + '</b></td><td>' + esc(x.src) + '</td><td class="num">' + x.total + '</td><td class="num">' + x.done + '</td><td class="num' + (x.pend ? ' late-txt' : '') + '">' + x.pend + '</td><td class="num">' + Math.round((x.late + x.open) * 100 / x.total) + '%</td><td class="num">' + (x.late ? fmtDelay(Math.round(x.dsum / x.late)) : '') + '</td><td class="num' + (x.open ? ' late-txt' : '') + '">' + x.open + '</td><td class="num">' + (x.open ? fmtDelay(Math.round(x.osum / x.open)) : '') + '</td></tr>'), 9) }) + '</div></div>';
  return h;
}

/* ================= My requests: what I sent for approval and what happened ================= */
// one row per request: { kind, ref, party, detail, at, status, by, when, remark, hist:[{at, by, what}] }
function myRequests(names) {
  const mine = n => n && names.has(n); const out = [];
  const st = s => s === 'Approved' || s === 'Accepted' ? 'Approved' : s === 'Rejected' ? 'Rejected' : s === 'Amend' ? 'Amend' : s === 'Hold' ? 'Hold' : 'Pending';
  const push = (x, hist) => { x.hist = hist.filter(h => h.at).sort((a, b) => a.at < b.at ? -1 : 1); x.status = st(x.status); out.push(x); };
  Store.all('purchase_orders').filter(p => mine(p.created_by) && !p.cancelled).forEach(p => {
    const done = p.approval === 'Approved' || p.approval === 'Rejected'; const last = (p.amend_log || []).slice(-1)[0];
    push({ kind: 'PO Approval', ref: p.no, party: p.vendor, detail: (p.lines || []).length + ' item(s)', at: p.at || p.created_at || p.date, status: p.approval, by: done ? p.approved_by : p.approval === 'Amend' && last ? last.by : '', when: done ? p.approved_at : p.approval === 'Amend' && last ? last.at : '', remark: p.approval === 'Rejected' ? p.reject_remark : p.approval === 'Amend' && last ? last.remark : '', link: '#/poapproval' },
      [{ at: p.at || p.created_at, by: p.created_by, what: 'Sent for approval' }].concat((p.amend_log || []).map(a => ({ at: a.at, by: a.by, what: 'Amend — ' + (a.remark || '') })))
        .concat(done ? [{ at: p.approved_at, by: p.approved_by, what: p.approval + (p.reject_remark ? ' — ' + p.reject_remark : '') }] : []));
  });
  Store.all('inwards').forEach(i => {
    if (mine(i.by)) {
      const done = i.inv_status === 'Approved' || i.inv_status === 'Rejected';
      push({ kind: 'Invoice Approval', ref: i.no, party: i.vendor, detail: 'Invoice ' + (i.bill_no || ''), at: i.at, status: i.inv_status, by: done ? i.inv_by : i.inv_status === 'Hold' ? i.inv_hold_by : '', when: done ? i.inv_at : i.inv_hold_at || '', remark: i.inv_status === 'Rejected' ? i.inv_reject_reason : i.inv_status === 'Hold' ? i.inv_hold_reason : '', link: '#/invapproval' },
        [{ at: i.at, by: i.by, what: 'Gate entry sent for invoice approval' }].concat(i.inv_hold_at ? [{ at: i.inv_hold_at, by: i.inv_hold_by, what: 'Hold — ' + (i.inv_hold_reason || '') }] : [])
          .concat((i.amend_log || []).map(a => ({ at: a.at, by: a.by, what: 'Amend — ' + (a.remark || '') }))).concat(done ? [{ at: i.inv_at, by: i.inv_by, what: i.inv_status + (i.inv_reject_reason ? ' — ' + i.inv_reject_reason : '') }] : []));
    }
    (i.qc || []).filter(q => q.result === 'Mismatch' && mine(q.by)).forEach(q => {
      push({ kind: 'Swatch Approval', ref: i.no, party: i.vendor, detail: q.material, at: q.at, status: q.m_status === 'Approved' || q.m_status === 'Match' ? 'Approved' : q.m_status === 'Amend' ? 'Amend' : q.m_status ? 'Rejected' : '', by: q.m_by || '', when: q.m_at || '', remark: q.m_note || '', link: '#/swatch' },
        [{ at: q.at, by: q.by, what: 'QC mismatch sent for swatch approval' }].concat(q.m_status ? [{ at: q.m_at, by: q.m_by, what: q.m_status + (q.m_note ? ' — ' + q.m_note : '') }] : []));
    });
  });
  Store.all('grns').filter(g => mine(g.by)).forEach(g => (g.lines || []).filter(l => num(l.excess) > 0 && l.excess_status).forEach(l => {
    const done = l.excess_status === 'Approved' || l.excess_status === 'Rejected';
    push({ kind: 'Excess Approval', ref: g.no, party: g.vendor, detail: l.material + ' × ' + qtyFmt(l.excess), at: g.at || g.date, status: l.excess_status, by: done ? l.excess_by : '', when: done ? l.excess_at : '', remark: ((l.amend_log || []).slice(-1)[0] || {}).remark || '', link: '#/excessapproval' },
      [{ at: g.at, by: g.by, what: 'Excess ' + qtyFmt(l.excess) + ' sent for approval' }].concat((l.amend_log || []).map(a => ({ at: a.at, by: a.by, what: (a.stage || 'Amend') + ' — ' + (a.remark || '') })))
        .concat(done ? [{ at: l.excess_at, by: l.excess_by, what: l.excess_status }] : []));
  }));
  Store.all('issues').filter(i => i.req_no && !i.type && mine(i.by)).forEach(i => {
    const by = i.approved_by || i.decided_by || '', when = i.approved_at || i.decided_at || '';
    push({ kind: 'Issuance Approval', ref: i.no, party: i.req_no, detail: (i.material || '') + ' × ' + qtyFmt(i.qty), at: i.at || i.date, status: i.status, by, when, remark: i.decision_note || '', link: '#/issuance' },
      [{ at: i.at, by: i.by, what: 'Issue sent for approval' }].concat(when ? [{ at: when, by, what: i.status + (i.decision_note ? ' — ' + i.decision_note : '') }] : []));
  });
  Store.all('tickets').filter(t => mine(t.by)).forEach(t => {
    push({ kind: 'Ticket', ref: t.no, party: t.dept, detail: t.subject, at: t.at, status: t.status === 'Closed' ? 'Approved' : '', by: t.closed_by || '', when: t.closed_at || '', remark: ((t.comments || []).slice(-1)[0] || {}).note || '', link: '#/tickets', closed: t.status === 'Closed' },
      [{ at: t.at, by: t.by, what: 'Raised' }].concat((t.comments || []).map(c => ({ at: c.at, by: c.by, what: c.note }))).concat(t.closed_at ? [{ at: t.closed_at, by: t.closed_by, what: 'Closed' }] : []));
  });
  // every other thing a person sends for someone's decision
  const mname = c => ((matBy(c) || {}).name || c);
  Store.all('price_requests').filter(x => mine(x.by)).forEach(x => {
    const done = x.status === 'Approved' || x.status === 'Rejected';
    push({ kind: 'Price Approval', ref: x.no, party: x.source + (x.ref ? ' ' + x.ref : ''), detail: mname(x.material) + ' ₹' + money(x.old_price) + ' → ₹' + money(x.new_price), at: x.at, status: x.status, by: done ? x.approved_by : '', when: done ? x.approved_at : '', remark: '', link: '#/priceapproval' },
      [{ at: x.at, by: x.by, what: 'Price sent for approval' }].concat(done ? [{ at: x.approved_at, by: x.approved_by, what: x.status }] : []));
  });
  Store.all('boms').filter(b => mine(b.by) && b.status !== 'Superseded').forEach(b => {
    const done = b.status === 'Final' || b.status === 'Rejected';
    push({ kind: 'BOM Approval', ref: b.article + ' v' + b.version, party: b.brand || '', detail: (b.colour ? b.colour + ' · ' : '') + (b.lines || []).length + ' items', at: b.at, status: b.status === 'Final' ? 'Approved' : b.status, by: done ? (b.approved_by || b.rejected_by || '') : '', when: done ? (b.approved_at || b.rejected_at || '') : '', remark: b.reject_why || '', link: '#/boms' },
      [{ at: b.at, by: b.by, what: 'BOM sent for the Development Head\'s approval' }].concat(done ? [{ at: b.approved_at || b.rejected_at, by: b.approved_by || b.rejected_by, what: (b.status === 'Final' ? 'Approved' : 'Rejected') + (b.reject_why ? ' — ' + b.reject_why : '') }] : []));
  });
  Store.all('stock_adj').filter(a => mine(a.by)).forEach(a => {
    const done = a.status === 'Approved' || a.status === 'Rejected';
    push({ kind: 'Stock Adjustment', ref: a.no, party: a.src || '', detail: mname(a.material) + ' ' + (a.qty > 0 ? '+' : '') + qtyFmt(a.qty) + ' ' + (a.uom || '') + (a.reason ? ' · ' + a.reason : ''), at: a.at, status: a.status, by: done ? a.decided_by : '', when: done ? a.decided_at : '', remark: a.reject_reason || '', link: '#/stockadj' },
      [{ at: a.at, by: a.by, what: 'Adjustment sent for approval' }].concat(done ? [{ at: a.decided_at, by: a.decided_by, what: a.status + (a.reject_reason ? ' — ' + a.reject_reason : '') }] : []));
  });
  Store.all('opening_stock').filter(x => mine(x.by)).forEach(x => {
    const done = x.status === 'Approved' || x.status === 'Rejected';
    push({ kind: 'Opening Stock', ref: x.no, party: x.rack || '', detail: mname(x.material) + ' × ' + qtyFmt(x.qty) + ' ' + (x.uom || ''), at: x.at, status: x.status, by: done ? x.approved_by : '', when: done ? x.approved_at : '', remark: '', link: '#/openstock' },
      [{ at: x.at, by: x.by, what: 'Opening stock sent for approval' }].concat(done ? [{ at: x.approved_at, by: x.approved_by, what: x.status }] : []));
  });
  Store.all('kits').filter(k => mine(k.built_by) && ['Built', 'Approved', 'Issued', 'Planned'].includes(k.status) && k.built_at).forEach(k => {
    const ok = k.status === 'Approved' || k.status === 'Issued'; const back = k.status === 'Planned' && k.sent_back;
    push({ kind: 'Kit Approval', ref: k.no, party: k.jc_no, detail: k.process + ' · ' + (k.lines || []).length + ' items', at: k.built_at, status: ok ? 'Approved' : back ? 'Amend' : 'Pending', by: ok ? k.approved_by : '', when: ok ? k.approved_at : '', remark: back ? k.sent_back : '', link: '#/kits' },
      [{ at: k.built_at, by: k.built_by, what: 'Kit built — sent to PPC for approval' }].concat(ok ? [{ at: k.approved_at, by: k.approved_by, what: 'Approved — kit locked' }] : []).concat(back ? [{ at: k.updated_at || k.built_at, by: '', what: 'Sent back — ' + k.sent_back }] : []));
  });
  Store.all('feedback').filter(f => mine(f.by)).forEach(f => {
    const done = f.status && f.status !== 'Open';
    push({ kind: 'Feedback', ref: f.no, party: f.screen_name || '', detail: f.kind + ' · ' + String(f.what || '').slice(0, 80), at: f.at, status: done ? (f.status === 'Done' ? 'Approved' : f.status === 'Not now' ? 'Rejected' : 'Hold') : 'Pending', by: done ? f.decided_by : '', when: done ? f.decided_at : '', remark: done ? f.status : '', link: '#/feedback' },
      [{ at: f.at, by: f.by, what: 'Feedback sent' }].concat(done ? [{ at: f.decided_at, by: f.decided_by, what: f.status }] : []));
  });
  out.forEach(x => { if (x.kind === 'Ticket' && x.closed) x.status = 'Closed'; });
  return out.sort((a, b) => (b.at || '') < (a.at || '') ? -1 : 1);
}
const MR_UI = { f: 'Pending' };
let MR_ROWS = [];
function myRequestsCard(names) {
  const all = myRequests(names); MR_ROWS = all;
  const n = k => k === 'all' ? all.length : all.filter(x => x.status === k || (k === 'Approved' && x.status === 'Closed')).length;
  const rows = all.filter(x => MR_UI.f === 'all' || x.status === MR_UI.f || (MR_UI.f === 'Approved' && x.status === 'Closed') || (MR_UI.f === 'Pending' && (x.status === 'Hold' || x.status === 'Amend')));
  const cls = { Pending: 'Pending', Hold: 'Pending', Amend: 'Late', Approved: 'Done', Closed: 'Done', Rejected: 'Cancelled' };
  if (!all.length) return '<div class="sa-lbl">My requests</div><div class="dcard sa-ok"><div class="dh3 sa-h"><span class="sa-hi ok">' + saIco('check') + '</span><b>My requests</b><span class="grow"></span></div><div class="sa-clear">You have nothing waiting with anyone</div></div>';
  return '<div class="sa-lbl">My requests</div><div class="dcard"><div class="dh3 sa-h"><span class="sa-hi warn">' + saIco('file') + '</span><b>My requests</b><span class="grow"></span>' + seg('mrf', [{ v: 'Pending', l: 'Pending ' + (n('Pending') + n('Hold') + n('Amend')) }, { v: 'Approved', l: 'Approved ' + n('Approved') }, { v: 'Rejected', l: 'Rejected ' + n('Rejected') }, { v: 'all', l: 'All ' + n('all') }], MR_UI.f) + '</div>' +
    '<div class="tbl-wrap"><table data-pg="home_requests"><tr><th>Request</th><th>Reference</th><th>Party</th><th>Detail</th><th>Sent on</th><th>Status</th><th>By</th><th>On</th><th>Remark</th><th></th></tr>' +
    (rows.length ? rows.map(x => '<tr><td>' + esc(x.kind) + '</td><td><a href="' + esc(x.link) + '"><b>' + esc(x.ref) + '</b></a></td><td>' + esc(x.party || '') + '</td><td>' + esc(x.detail || '') + '</td><td class="nowrap">' + fmtDT(x.at) + '</td>' +
      '<td><span class="st ' + (cls[x.status] || 'Waiting') + '">' + esc(x.status) + '</span></td><td>' + esc(x.by || '') + '</td><td class="nowrap">' + (x.when ? fmtDT(x.when) : '') + '</td><td>' + esc(x.remark || '') + '</td><td><a class="small" data-act="mr-hist" data-i="' + all.indexOf(x) + '">History</a></td></tr>').join('')
      : '<tr><td colspan="10" class="empty">No requests</td></tr>') + '</table></div></div>';
}
ACTIONS['mr-hist'] = el => {
  const x = MR_ROWS[+el.dataset.i]; if (!x) return;
  if (CLOUD && !LOGS_LOADED) { flash('Loading the history…'); cloudLoadLogs().then(() => ACTIONS['mr-hist'](el)); return; }
  const aud = Store.all('audit').filter(a => a.ref === x.ref).map(a => ({ at: a.at, by: a.user, what: a.action + (a.detail ? ' — ' + a.detail : '') }));
  const seen = new Set(); const list = x.hist.concat(aud).sort((a, b) => a.at < b.at ? -1 : 1).filter(h => { const k = String(h.at).slice(0, 16) + '|' + h.by; if (seen.has(k + h.what)) return false; seen.add(k + h.what); return true; });
  formDialog(x.kind + ' · ' + x.ref, [{ k: 'log', l: 'Log', type: 'static', value: '' }], 'Close', () => {});
  const d = $('#fxDlg'); if (d) $('.jckv', d).innerHTML = '<tr class="hd"><th>When</th><th>By</th><th>What</th></tr>' + list.map(h => '<tr><td class="nowrap">' + fmtDT(h.at) + '</td><td>' + esc(h.by || '') + '</td><td>' + esc(h.what) + '</td></tr>').join('');
};
