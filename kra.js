/* Nexus 2.0 → Payroll ESS "My KRA": each employee's work in Nexus, pushed through nx-hr (action kra_push)
   into the Payroll table nexus_work. The employee portal shows only the employee's own row (ess_get_nexus_work).
   What goes across, per employee code: the kinds of work in their name, each once — FMS steps, Nexus activities,
   auto tasks, recurring checklists (with condition and TAT) and any other kind of task they get. No counts or dates.
   Nothing is read from Payroll. An Admin session pushes everyone; any other session only its own row. */
'use strict';

const KRA_EVERY = 30 * 60000;
let KRA_T = 0, KRA_BUSY = false;
const kraTat = t => !t ? '' : t.unit === 'by' ? paTatLabel(t) : (t.value || 0) + (t.unit === 'hours' ? ' working hour(s)' : ' working day(s)');
const kraBrandsOf = (doer, junior) => Store.all('customers').filter(c => norm(junior ? c.junior_merchandiser : c.merchandiser) === norm(doer)).map(c => c.name).sort();

// what is set in this person's name: one row per task and condition
function kraResp(doer) {
  const out = []; const add = (area, task, when, tat) => out.push({ area, task, when: when || 'Always', tat: tat || '' });
  // FMS steps of every live flow
  Store.all('processes').filter(p => p.active).forEach(p => {
    const spec = p.spec || {}; const area = 'FMS · ' + (p.name || p.code);
    tsWithSpec(spec, () => (spec.steps || []).forEach(st => {
      const r = typeof st.doer === 'string' ? { type: 'fixed', name: st.doer } : (st.doer || {}); const tat = kraTat(st.tat);
      if (r.type === 'fixed' && norm(r.name) === norm(doer)) add(area, st.name, 'Always', tat);
      else if (r.type === 'byCondition') {
        (r.rules || []).forEach(x => { if (norm(x.name) === norm(doer)) add(area, st.name, condText(x.when), tat); });
        if (norm(r.default) === norm(doer)) add(area, st.name, (r.rules || []).length ? 'Otherwise' : 'Always', tat);
      } else if (r.type === 'field' && /brand_(junior_)?merchant/.test(r.field || '')) {
        const bs = kraBrandsOf(doer, /junior/.test(r.field)); if (bs.length) add(area, st.name, 'Brand: ' + bs.join(', '), tat);
      } else if (r.type === 'lookup') {
        const tb = (spec.doerTables || {})[r.table] || {}; const ks = Object.keys(tb).filter(k => norm(tb[k]) === norm(doer));
        if (ks.length) add(area, st.name, fieldLabel(r.by) + ': ' + ks.join(', '), tat);
      }
    }));
  });
  // Nexus activities (Task Setup)
  PA_DEFS.forEach(d => {
    const tat = kraTat(paTat(d.k));
    actRules(d.k).filter(r => r.field && norm(r.doer) === norm(doer)).forEach(r => add('Nexus', d.l, tsHuman(r.field) + ': ' + r.value, tat));
    const def = actDef(d.k);
    if (ACT_AUTO[d.k] && !actFixed(d.k)) {
      if ((d.k === 'swatch') && kraBrandsOf(doer).length) add('Nexus', d.l, 'Brand: ' + kraBrandsOf(doer).join(', '), tat);
      if (norm(def) === norm(doer)) add('Nexus', d.l, 'When nobody else is found', tat);
    } else if (norm(def) === norm(doer)) add('Nexus', d.l, 'Always', tat);
  });
  // tasks Nexus raises by itself
  TASK_DEFS.forEach(d => {
    const tat = taskDue(d.k, d.due) + ' day(s)';
    if (d.k === 'ppt' && !actFixed('ppt')) { const bs = kraBrandsOf(doer, true); if (bs.length) add('Auto task', d.l, 'Brand: ' + bs.join(', '), tat); return; }
    if (norm(actDef(d.k)) === norm(doer)) add('Auto task', d.l, 'Always', tat);
  });
  // recurring checklists
  Store.all('checklist').filter(t => t.active !== false && !t.auto && norm(t.doer) === norm(doer) && t.freq && t.freq !== 'Once').forEach(t => add('Checklist', t.title, t.freq + (t.freq === 'Weekly' && t.wday != null ? ' · ' + (['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][num(t.wday)] || '') : ''), ''));
  return out;
}
// the snapshot of one person: every kind of work in their name, each ONCE (no counts, dates or scores).
// Set work (flows, setup, checklists) plus any other kind of task they actually get (e.g. Material Inwarding for the POs they raise).
function kraSnap(u) {
  const doer = String(u.doer).toUpperCase(); const by = new Map();
  const put = (task, area, when, tat) => { const k = norm(task); if (!k) return; const r = by.get(k) || { task, areas: [], when: [], tat: tat || '' };
    // a set flow name wins over the plain source label of a live task
    if (!r.areas.some(a => a === area || a.startsWith(area + ' · '))) r.areas.push(area);
    if (when && when !== 'Always' && !r.when.includes(when)) r.when.push(when); if (!r.tat && tat) r.tat = tat; by.set(k, r); };
  kraResp(doer).forEach(r => put(r.task, r.area, r.when, r.tat));
  allTasks().filter(t => norm(t.doer || t.owner) === norm(doer) && !t.demo && !t.dup).forEach(t => {
    const once = t.key.startsWith('cl|') && (t.proc || '') === (t.task || '') && !t.ref;   // a one-off delegated task: not a standing kind of work
    if (once) return;
    if (by.has(norm(t.proc || t.task))) return;   // already listed from what is set in their name
    put(t.proc || t.task, t.key.startsWith('fms|') ? 'FMS' : t.key.startsWith('pa|') ? 'Nexus' : 'Task', '', t.k && paDef(t.k) ? kraTat(paTat(t.k)) : '');
  });
  const work = Array.from(by.values()).map(r => ({ task: r.task, area: r.areas.join(', '), when: r.when.join(' / '), tat: r.tat })).sort((a, b) => a.area.localeCompare(b.area) || a.task.localeCompare(b.task));
  return { name: u.name || doer, doer, at: nowIso(), work };
}
async function kraSync(force) {
  if (KRA_BUSY || typeof DEMO === 'undefined' || DEMO || !CLOUD || !SB || !ME || !Store.all('users').length) return;
  if (!force && Date.now() - KRA_T < KRA_EVERY) return;
  KRA_BUSY = true; KRA_T = Date.now();
  try {
    const admin = isAdminRole();
    const us = Store.all('users').filter(u => u.active !== false && u.doer && u.emp_code && (admin || u.id === ME.id));
    if (!us.length) return;
    let last = {}; try { last = JSON.parse(localStorage.getItem('nx_kra_sent') || '{}'); } catch (e) { last = {}; }
    const rows = [];
    us.forEach(u => { const data = kraSnap(u); const sig = escHash(JSON.stringify(Object.assign({}, data, { at: '' }))); const code = String(u.emp_code).trim().toUpperCase();
      if (force || last[code] !== sig || Date.now() - (last[code + '@'] || 0) > 6 * 3600000) rows.push({ code, data, sig }); });
    for (let i = 0; i < rows.length; i += 100) {
      const part = rows.slice(i, i + 100);
      const { data, error } = await SB.functions.invoke('nx-hr', { body: { action: 'kra_push', rows: part.map(r => ({ code: r.code, data: r.data })) } });
      if (error || (data && data.error)) { console.warn('KRA push', error || data.error); KRA_T = Date.now() - KRA_EVERY + 5 * 60000; return; }   // try again in 5 minutes
      part.forEach(r => { last[r.code] = r.sig; last[r.code + '@'] = Date.now(); });
    }
    try { localStorage.setItem('nx_kra_sent', JSON.stringify(last)); } catch (e) { }
  } catch (e) { console.warn('KRA sync', e); }
  finally { KRA_BUSY = false; }
}
setTimeout(() => kraSync(), 30000);
setInterval(() => kraSync(), 5 * 60000);
