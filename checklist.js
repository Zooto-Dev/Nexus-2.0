/* Nexus 2.0 — Checklist / Delegation (port of the old Apps Script CHECKLIST module).
   One record = one task rule (doer, task, frequency, schedule, start/end, skip Sunday/holidays, shift).
   Its dates are worked out from the rule, so nothing is copied row by row; each date's completion
   (actual time, remark, done by) lives in t.done[YYYY-MM-DD], photos in the checklist_log collection. */
'use strict';

const CL_FREQ = {
  'Daily': [['Daily', 'none'], ['Every X Days', 'numDays'], ['Weekdays Only (Mon-Fri)', 'none'], ['Weekends Only (Sat-Sun)', 'none'], ['Working Days Only', 'none'], ['Non-Working Days Only', 'none'], ['Alternate Days', 'none']],
  'Weekly': [['Weekly', 'weekday'], ['Bi-Weekly', 'weekday'], ['Every X Weeks', 'numWeeksDay'], ['Multiple Days', 'weekdays'], ['Specific Weekday', 'weekday'], ['Weekend Only', 'none'], ['Last Working Day of Week', 'none']],
  'Monthly': [['Monthly', 'monthday'], ['Every X Months', 'numMonthsDay'], ['First Day', 'none'], ['Last Day', 'none'], ['First Working Day', 'none'], ['Last Working Day', 'none'], ['Nth Weekday', 'nthWeekday'], ['Last Weekday', 'weekday']],
  'Quarterly': [['Quarterly', 'none'], ['Every Quarter Start', 'none'], ['Every Quarter End', 'none']],
  'Half-Yearly': [['Every 6 Months', 'none'], ['Financial Half Year', 'none']],
  'Yearly': [['Every Year', 'none'], ['Every X Years', 'numYears'], ['Specific Month', 'month'], ['Specific Date', 'dateMD'], ['Birthday', 'dateMD'], ['Anniversary', 'dateMD']],
  'Financial': [['Financial Year Start', 'none'], ['Financial Year End', 'none'], ['Month Closing', 'none'], ['Quarter Closing', 'none'], ['Year Closing', 'none']]
};
const CL_FREQ_MAP = {}; Object.keys(CL_FREQ).forEach(c => CL_FREQ[c].forEach(o => { CL_FREQ_MAP[o[0]] = { cat: c, detail: o[1] }; }));
const CL_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const CL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CL_SHIFTS = { G: '17:30' };
const CL_DAY = 86400000;
const CL_DAILY = ['Daily', 'Every X Days', 'Alternate Days', 'Weekdays Only (Mon-Fri)', 'Weekends Only (Sat-Sun)', 'Working Days Only', 'Non-Working Days Only'];

const clMid = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const clYmd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const clDate = s => { if (!s) return null; const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const clLastDom = d => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
function clHolidays() { return new Set(calendar().holidays || []); }
function clWeekStart(d) { const x = clMid(d); return new Date(x.getTime() - ((x.getDay() + 6) % 7) * CL_DAY); }
function clFirstWorking(d, hol) { let x = new Date(d.getFullYear(), d.getMonth(), 1); while (x.getDay() === 0 || hol.has(clYmd(x))) x = new Date(x.getTime() + CL_DAY); return clYmd(x) === clYmd(d); }
function clLastWorking(d, hol) { let x = new Date(d.getFullYear(), d.getMonth() + 1, 0); while (x.getDay() === 0 || hol.has(clYmd(x))) x = new Date(x.getTime() - CL_DAY); return clYmd(x) === clYmd(d); }
function clLastWorkingOfWeek(d, hol) { let x = new Date(d.getTime() + ((6 - d.getDay() + 7) % 7) * CL_DAY); while (x.getDay() === 0 || hol.has(clYmd(x))) x = new Date(x.getTime() - CL_DAY); return clYmd(x) === clYmd(d); }

// old records (Once / Daily / Weekly with wday) -> same shape as new ones
function clRule(t) {
  if (t.freq === 'Once' || t.type === 'Delegation') return Object.assign({}, t, { type: 'Delegation', frequency: '', start: t.start || t.due || '' });
  if (!t.start && t.created_at) t = Object.assign({}, t, { start: String(t.created_at).slice(0, 10) });
  if (t.frequency) return t;
  if (t.freq === 'Weekly') return Object.assign({}, t, { type: 'Checklist', frequency: 'Weekly', schedule: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][num(t.wday)] || 'Monday' });
  return Object.assign({}, t, { type: 'Checklist', frequency: 'Daily', skip_sun: false });
}
// is the rule due on this date (before the Sunday / holiday adjustment)?
function clDueOn(t, d, hol) {
  const day = clMid(d); const start = clDate(t.start), end = clDate(t.end);
  if (start && day < start) return false; if (end && day > end) return false;
  const sched = t.schedule || ''; const wd = day.getDay();
  const name = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][wd];
  const n = s => { const m = String(s).match(/\d+/); return m ? +m[0] : 0; };
  const months = () => (day.getFullYear() - start.getFullYear()) * 12 + (day.getMonth() - start.getMonth());
  switch (t.frequency) {
    case 'Daily': return true;
    case 'Every X Days': return !!start && Math.round((day - start) / CL_DAY) % (n(sched) || 1) === 0;
    case 'Alternate Days': return !!start && Math.round((day - start) / CL_DAY) % 2 === 0;
    case 'Weekdays Only (Mon-Fri)': return wd >= 1 && wd <= 5;
    case 'Weekends Only (Sat-Sun)': case 'Weekend Only': return wd === 0 || wd === 6;
    case 'Working Days Only': return wd !== 0 && !hol.has(clYmd(day));
    case 'Non-Working Days Only': return wd === 0 || hol.has(clYmd(day));
    case 'Weekly': case 'Specific Weekday': return name === sched;
    case 'Bi-Weekly': return name === sched && !!start && Math.floor((clWeekStart(day) - clWeekStart(start)) / (7 * CL_DAY)) % 2 === 0;
    case 'Every X Weeks': { const p = sched.split(' on '); return name === (p[1] || '').trim() && !!start && Math.floor((clWeekStart(day) - clWeekStart(start)) / (7 * CL_DAY)) % (n(p[0]) || 1) === 0; }
    case 'Multiple Days': return sched.split(',').map(s => s.trim()).includes(name);
    case 'Last Working Day of Week': return clLastWorkingOfWeek(day, hol);
    case 'Monthly': return day.getDate() === n(sched);
    case 'Every X Months': { if (!start) return false; const x = +((sched.match(/Every (\d+)/) || [])[1] || 1); const dm = (sched.match(/Day (\d+)/) || [])[1]; const md = months(); return md >= 0 && md % x === 0 && day.getDate() === (dm ? +dm : start.getDate()); }
    case 'First Day': return day.getDate() === 1;
    case 'Last Day': case 'Month Closing': return day.getDate() === clLastDom(day);
    case 'First Working Day': return clFirstWorking(day, hol);
    case 'Last Working Day': return clLastWorking(day, hol);
    case 'Nth Weekday': { const p = sched.split(' '); if (name !== p[1]) return false; if (p[0] === 'Last') return day.getDate() + 7 > clLastDom(day); return Math.floor((day.getDate() - 1) / 7) + 1 === ({ First: 1, Second: 2, Third: 3, Fourth: 4 })[p[0]]; }
    case 'Last Weekday': return name === sched && day.getDate() + 7 > clLastDom(day);
    case 'Specific Date': case 'Birthday': case 'Anniversary': { const p = sched.split(' '); return day.getDate() === +p[0] && CL_MONTHS[day.getMonth()] === p.slice(1).join(' '); }
    case 'Specific Month': return CL_MONTHS[day.getMonth()] === sched && day.getDate() === 1;
    case 'Every Year': return !!start && day.getDate() === start.getDate() && day.getMonth() === start.getMonth();
    case 'Every X Years': return !!start && day.getDate() === start.getDate() && day.getMonth() === start.getMonth() && (day.getFullYear() - start.getFullYear()) % (n(sched) || 1) === 0;
    case 'Quarterly': { if (!start) return false; const md = months(); return md >= 0 && md % 3 === 0 && day.getDate() === start.getDate(); }
    case 'Every Quarter Start': return [0, 3, 6, 9].includes(day.getMonth()) && day.getDate() === 1;
    case 'Every Quarter End': case 'Quarter Closing': return [2, 5, 8, 11].includes(day.getMonth()) && day.getDate() === clLastDom(day);
    case 'Every 6 Months': { if (!start) return false; const md = months(); return md >= 0 && md % 6 === 0 && day.getDate() === start.getDate(); }
    case 'Financial Half Year': return (day.getMonth() === 2 || day.getMonth() === 8) && day.getDate() === clLastDom(day);
    case 'Financial Year Start': return day.getMonth() === 3 && day.getDate() === 1;
    case 'Financial Year End': case 'Year Closing': return day.getMonth() === 2 && day.getDate() === clLastDom(day);
    default: return false;
  }
}
// task dates between from and to (YYYY-MM-DD). Daily types drop skipped days and days the doer was absent; others move back
// to the previous working day, and forward to the next working day the doer is present when the doer was absent on it.
function clDates(t, from, to) {
  const r = clRule(t);
  if (r.type === 'Delegation') { const d = r.start; return d && d >= from && d <= to ? [d] : []; }
  const hol = clHolidays(); const skip = d => (r.skip_sun !== false && d.getDay() === 0) || (r.skip_hol && hol.has(clYmd(d)));
  const daily = CL_DAILY.includes(r.frequency); const out = new Set();
  // weekly / monthly etc. can move forward past an absent day, so start a little earlier to catch those
  let d = clDate(daily ? from : ymdOf(new Date(clDate(from).getTime() - 15 * CL_DAY))); const end = clDate(to); if (!d || !end) return [];
  if (r.start && clDate(r.start) > d) d = clDate(r.start);
  const today = todayYmd();
  for (let g = 0; d <= end && g < 820; d = new Date(d.getTime() + CL_DAY), g++) {
    if (!clDueOn(r, d, hol)) continue;
    if (daily) { if (!skip(d)) out.add(clYmd(d)); continue; }
    let a = new Date(d); for (let k = 0; skip(a) && k < 15; k++) a = new Date(a.getTime() - CL_DAY);
    let y = clYmd(a);
    // the doer was absent (no punch in Payroll attendance) on that day and it was not done: the task moves to the
    // next working day the doer is there (Sunday / holiday skipped; a day still to come counts as present)
    if (!clDoneOf(t, y) && clAbsent(t.doer, y)) {
      let b = new Date(a);
      for (let k = 0; k < 20; k++) { b = new Date(b.getTime() + CL_DAY); const by = clYmd(b); if (skip(b)) continue; if (clDoneOf(t, by) || by > today || !clAbsent(t.doer, by)) break; }
      y = clYmd(b);
    }
    if (y >= from && y <= to) out.add(y);
  }
  // a daily task is not due on a day its doer was absent (no punch in Payroll attendance), unless it was done anyway
  const list = Array.from(out).sort();
  return daily ? list.filter(y => clDoneOf(t, y) || !clAbsent(t.doer, y)) : list;
}
/* Payroll attendance (via nx-hr 'presence'): on which dates each Nexus user punched in. Only yes/no per date, kept in memory,
   never saved. A date with no attendance loaded yet, a user without an employee code, and today before the shift ends never hide a task. */
const CL_PRES = { at: 0, busy: false, queued: false, days: null, valid: null, err: '' };
async function clPresLoad(force) {
  if (typeof CLOUD === 'undefined' || !CLOUD || typeof SB === 'undefined' || !SB || !ME || CL_PRES.busy) return;
  if (!force && Date.now() - CL_PRES.at < (CL_PRES.err ? 5 : 30) * 60000) return;
  CL_PRES.busy = true;
  try {
    const to = todayYmd(), from = ymdOf(new Date(Date.now() - 61 * CL_DAY));
    const { data, error } = await SB.functions.invoke('nx-hr', { body: { action: 'presence', from, to } });
    let msg = data && data.error; if (error) { msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { } }
    if (msg) CL_PRES.err = msg;
    else {
      CL_PRES.days = new Map(Object.keys(data.days || {}).map(d => [d, new Set((data.days[d] || []).map(norm))]));
      CL_PRES.valid = new Set(data.valid || []); CL_PRES.err = '';
      if (typeof AT_CACHE !== 'undefined') AT_CACHE.t = 0;
      if (!document.querySelector('#fxDlg') && typeof curView === 'function' && ['checklist', 'alltasks', 'tasks', 'home', 'pcdesk', 'scorecard'].includes(curView().v)) route();
    }
  } catch (e) { CL_PRES.err = e.message; }
  CL_PRES.at = Date.now(); CL_PRES.busy = false;
}
function clAbsent(doer, ymd) {
  if (!CL_PRES.valid) { if (!CL_PRES.queued) { CL_PRES.queued = true; setTimeout(clPresLoad, 0); } return false; }
  if (!CL_PRES.valid.has(ymd)) return false;
  // today: no punch by 12:00 counts as absent (a later punch brings the tasks back on the next attendance refresh)
  if (ymd === todayYmd() && new Date() < new Date(ymd + 'T12:00:00')) return false;
  const code = norm(clUserOf(doer).emp_code || ''); if (!code) return false;
  return !CL_PRES.days.get(ymd).has(code);
}
setInterval(() => { try { clPresLoad(); } catch (e) { } }, 5 * 60000);
function clPlanned(t, ymd) {
  if (t.planned && (t.freq === 'Once' || t.type === 'Delegation')) return new Date(t.planned);
  // a task with a TAT in working hours (e.g. "give the plan date" within 3 hours): due that long after it was given
  if (t.tat_hours && t.created_at) { try { return calInfo().addTat(new Date(t.created_at), { value: num(t.tat_hours), unit: 'hours' }); } catch (e) { return new Date(new Date(t.created_at).getTime() + num(t.tat_hours) * 3600000); } }
  const hm = t.time || CL_SHIFTS[t.shift || 'G'] || '17:30';
  return new Date(ymd + 'T' + hm + ':00');
}
// old records have no start date: pin one before the first save so their dates never move
function clPin(t) { if (!t.start && t.freq !== 'Once' && t.type !== 'Delegation') { const d = new Date(); t.start = t.created_at ? String(t.created_at).slice(0, 10) : ymdOf(new Date(d.getFullYear(), d.getMonth(), 1)); } return t; }
function clDoneKey(t, ymd) { return (t.freq === 'Once' || t.type === 'Delegation') ? 'once' : ymd; }
function clDoneOf(t, ymd) {
  const v = (t.done || {})[clDoneKey(t, ymd)]; if (!v) return null;
  if (typeof v === 'object') return v;
  if (clDoneKey(t, ymd) === 'once') { const p = String(v).split(' · '); return { by: p[0], at: t.done_at || (p[1] ? p[1] + 'T12:00:00' : '') }; }
  return { by: v, at: t.done_at && t.done_at.slice(0, 10) === ymd ? t.done_at : ymd + 'T12:00:00' };
}
function clDelayMin(p, a) { if (!p || !a || a <= p) return 0; try { return calInfo().workMinutesBetween(p, a); } catch (e) { return Math.round((a - p) / 60000); } }
function clUserOf(doer) { return Store.all('users').find(u => norm(u.doer) === norm(doer)) || {}; }
// flat rows: one per task date
function clRows(from, to, filter) {
  const now = new Date(); const today = todayYmd(); const out = [];
  Store.all('checklist').filter(t => t.active !== false && (!filter || filter(t))).forEach(t => {
    const r = clRule(t); const u = clUserOf(t.doer);
    clDates(t, from, to).forEach(ymd => {
      const p = clPlanned(t, ymd); const dn = clDoneOf(t, ymd); const a = dn && dn.at ? new Date(dn.at) : null;
      const bl = !!(dn && dn.kind === 'blocked');
      const status = a ? (bl ? (dn.ok ? 'Excused' : 'Not done') : 'Done') : p < now ? 'Overdue' : ymd === today ? 'Pending' : 'Upcoming';
      out.push({ t, ymd, type: r.type, doer: t.doer, dept: t.dept || u.department || '', freq: r.type === 'Delegation' ? '' : r.frequency, sched: r.schedule || '', task: t.title, planned: p, actual: a, status,
        delay: bl && dn.ok ? 0 : a ? clDelayMin(p, a) : status === 'Overdue' ? clDelayMin(p, now) : 0, by: dn ? dn.by : '', kind: bl ? 'blocked' : '', ok: !!(dn && dn.ok === true), ok_by: (dn && dn.ok_by) || '', remark: dn ? dn.remark || '' : '', photos: dn ? dn.photos || 0 : 0, files: dn ? dn.files || 0 : 0, date: dn ? dn.date || '' : '', log: dn ? dn.log || '' : '', need: t.need || null });
    });
  });
  return out.sort((a, b) => a.planned - b.planned);
}
// kept for Home / nav counts
function checklistDueToday(t) { const today = todayYmd(); return clDates(t, ymdOf(new Date(Date.now() - 60 * CL_DAY)), today).some(y => !clDoneOf(t, y)); }
function myChecklistDue() { const today = todayYmd(); return clRows(ymdOf(new Date(Date.now() - 60 * CL_DAY)), today, t => isMyDoer(t.doer)).filter(r => !r.actual); }
// who may add / change checklist tasks: Super Admin, Admin, MIS, and the people named in settings.cl_editors (e.g. the PC)
function clCanAdd() { return isSuperAdmin() || (typeof accessFor === 'function' && accessFor(ME, 'checklist', 'checklist').lv === 'edit') || (can('checklist', 'edit') && (isAdminRole() || norm(ME.department || '') === 'mis' || (settings().cl_editors || []).includes(ME.id))); }   // Access › Checklist = Edit also lets one add / change tasks
function clCanMark(t) { return isMyDoer(t.doer) || can('tracker', 'edit'); }
// a one-off task (delegation, auto task, 'Once') may be finished before its date; a recurring item waits for its day
const clEarlyOk = t => !!t && (t.type === 'Delegation' || /^once$/i.test(t.freq || '') || !!t.auto || !!t.src);
function clDoneBtn(t, ymd) { return clCanMark(t) ? '<button class="btn sm primary" data-act="cl-done" data-id="' + esc(t.id) + '" data-d="' + esc(ymd) + '">Done</button>' : ''; }

/* ---------- mark done: remark + photo proof (photo needed for everyone except Accounts) ---------- */
ACTIONS['cl-done'] = el => {
  const t = Store.get('checklist', el.dataset.id); if (!t) return;
  if (!clCanMark(t)) { flash('Only ' + esc(t.doer) + ' can mark this done.', 'err'); return; }
  // a packaging-PPT task is finished by uploading the PPT itself, not by attaching a file to the task
  if (t.src === 'ppt' && t.brand && t.article && typeof VIEWS.packaging !== 'undefined') {
    PPT_UI.form = { brand: t.brand, article: t.article }; go('packaging'); setTimeout(() => VIEWS.packaging.render(), 50);
    flash('Upload the PPT for <b>' + esc(t.article) + '</b> here — the task closes itself. If another article\'s PPT is the same, use <b>Map</b> on that PPT instead.'); return;
  }
  const ymd = el.dataset.d || todayYmd();
  // a task with a form: submitting the form is what finishes it
  if (t.form_id && typeof fbForTask === 'function') { fbForTask(t, ymd); return; }
  // a dispatch 'fill the pending details' task is finished by filling them: the form opens, and saving it closes the task
  if (t.kind === 'dsp_details' && typeof dspDetailsFromTask === 'function') { dspDetailsFromTask(t, ymd); return; }
  const isDN = t.kind === 'debit_note' || /^Debit Note/i.test(t.title || '');   // the debit note PDF printed from Tally is attached here and mailed to the vendor let dnPdf = '';
  // a task asks for exactly what was set on it and nothing else. Attachment and remark boxes are
  // always there to use, but only what the task actually requires is insisted on.
  const need = t.need && needAny(t.need) ? t.need : null;
  const attachReq = !!(need && need.attach), remarkReq = !!(need && need.remark);
  const bag = { photos: [], files: [], remark: '', date: '' };
  const old = $('#clDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'clDlg'; d.className = 'dlg-back';
  d.innerHTML = '<div class="dlg"><div class="dlg-h">' + esc(t.title) + ' · ' + fmtD(ymd) + '</div><table class="jckv">' +
    (isDN ? '<tr><td class="k">Debit Note PDF *</td><td class="v"><input id="clDn" type="file" accept="application/pdf"></td></tr>' : '') +
    needRows(need, attachReq, remarkReq) + '</table>' +
    '<div class="small muted" style="margin-top:6px">If the work could not be done at all (machine down, shop closed, no material), use <b>Could not do</b> and write why. It is not counted as done until Admin / MIS accept the reason.</div>' +
    '<div class="dlg-f"><span id="clMsg" class="small late-txt"></span><span class="grow"></span><button class="btn" data-x>Cancel</button><button class="btn" data-no>Could not do</button><button class="btn primary" data-ok>Done</button></div></div>';
  document.body.appendChild(d);
  if (isDN) $('#clDn', d).addEventListener('change', e => { const f = e.target.files[0]; if (!f) { dnPdf = ''; return; } if (f.size > 5 * 1024 * 1024) { $('#clMsg', d).textContent = 'PDF must be under 5 MB.'; e.target.value = ''; return; } const fr = new FileReader(); fr.onload = () => { dnPdf = String(fr.result).split('base64,')[1] || ''; }; fr.readAsDataURL(f); });
  needWire(d, bag);
  d.addEventListener('click', ev => {
    if (ev.target.closest('[data-x]')) { d.remove(); return; }
    // could not be done at all: the reason is the record, and it waits for Admin / MIS to accept it
    if (ev.target.closest('[data-no]')) {
      const why = (($('#ndRem', d) || {}).value || '').trim();
      if (!why) { $('#clMsg', d).textContent = 'Write why it could not be done.'; return; }
      const at = nowIso(); let log = '';
      if (bag.photos.length || bag.files.length) { log = uid(); Store.put('checklist_log', { id: log, task_id: t.id, ymd, doer: t.doer, task: t.title, photos: bag.photos, files: bag.files, remark: why, at, by: ME.name }); }
      t.done = t.done || {}; t.done[clDoneKey(t, ymd)] = { at, by: ME.name, remark: why, photos: bag.photos.length, files: bag.files.length, log, kind: 'blocked', ok: null };
      t.done_at = at; clPin(t); Store.put('checklist', t);
      audit('checklist.not_done', t.title, t.doer + ' · ' + ymd + ' — ' + why);
      d.remove(); flash('Recorded as not done — waiting for Admin / MIS to accept the reason.'); renderNav(); route(); return;
    }
    if (!ev.target.closest('[data-ok]')) return;
    const bad = needCheck(d, need, bag, attachReq, remarkReq); if (bad) { $('#clMsg', d).textContent = bad; return; }
    if (isDN && !dnPdf) { $('#clMsg', d).textContent = 'Attach the debit note PDF.'; return; }
    const rem = bag.remark; const at = nowIso();
    let log = '';
    if (bag.photos.length || bag.files.length) { log = uid(); Store.put('checklist_log', { id: log, task_id: t.id, ymd, doer: t.doer, task: t.title, photos: bag.photos, files: bag.files, remark: rem, at, by: ME.name }); }
    t.done = t.done || {}; t.done[clDoneKey(t, ymd)] = { at, by: ME.name, remark: rem, photos: bag.photos.length, files: bag.files.length, date: bag.date, log };
    t.done_at = at; clPin(t); Store.put('checklist', t);
    audit('checklist.done', t.title, t.doer + ' · ' + ymd + (bag.date ? ' · ' + ((need && need.date_label) || 'date') + ' ' + fmtD(bag.date) : '') + (rem ? ' — ' + rem : '')); d.remove(); renderNav(); route();
    if (isDN) { waSend('debit_note', t.id + '|' + ymd, false, { pdf: dnPdf }); clDnMail(t, dnPdf); const dn = t.dn_id && Store.get('debit_notes', t.dn_id); if (dn) { dn.mailed_at = nowIso(); dn.tally_pdf = true; Store.put('debit_notes', dn); } }
    if (t.kind === 'wa_getdate' && bag.date) clGotDate(t, bag.date);   // the date taken from the doer becomes the delegation's plan date
    if (t.kind === 'dsp_invoice' && typeof dspInvoiceDone === 'function') dspInvoiceDone(t);   // invoice made: the dispatch person is asked for the details   // the debit note goes to the vendor on WhatsApp and email
  });
};
// a WhatsApp delegation sent with "Get the date": the person who asked the doer enters the date at Done, and the
// delegation then gets that plan date and goes to the doer
function clGotDate(t, ymd) {
  const d = t.del_id && Store.get('checklist', t.del_id); if (!d) return;
  d.start = ymd; d.due = ymd; delete d.date_pending; d.date_by = ME.name; d.date_at = nowIso();
  Store.put('checklist', d);
  audit('delegation.date', d.title, d.doer + ' · plan date ' + fmtD(ymd) + ' (taken by ' + ME.name + ')');
  if (typeof pushTask === 'function') pushTask(d.id);
  if (typeof alarmFor === 'function') alarmFor('task', d);
  if (norm(d.doer) !== norm(ME.doer || '') && typeof delMail === 'function') delMail(d);   // the task now reaches the doer: mail them
  flash('Plan date ' + fmtD(ymd) + ' set on the delegation for ' + esc(d.doer) + '.');
}
// debit note mail to the vendor (as in the old code): PDF attached, Purchase + Store team in CC, no-reply sender
function clDnMail(t, pdf) {
  let vendor = t.vendor || '', invoice = t.invoice || '';
  if (!vendor) { const m = /Debit Note\s*[—-]\s*(.*?)\s*\((.*)\)\s*:/.exec(String(t.title || '')); if (m) { invoice = m[1]; vendor = m[2]; } }
  const v = vendorBy(vendor) || {}; const to = String(v.email || '').trim();
  const real = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && !/@nexus\.local$/i.test(e);
  const cc = Array.from(new Set(Store.all('users').filter(u => u.active !== false && /PURCHASE|STORE/i.test(u.department || '')).map(u => String(u.email || '').trim().toLowerCase()).filter(e => real(e) && e !== to.toLowerCase()))).join(',');
  const noreply = String(settings().noreply_email || '').trim();
  const item = t.items || '';
  const body = 'Dear ' + (vendor || 'Vendor') + ',\n\n' +
    'Please find attached the Debit Note issued against your Invoice No. ' + (invoice || '-') + (item ? ' for the item "' + item + '"' : '') + '.\n\n' +
    'This Debit Note has been raised on account of shortage / rejected material observed at the time of receipt. ' +
    'Kindly adjust the said amount in your ledger and acknowledge receipt of this Debit Note by replying to this email.\n\n' +
    'In case of any query, please contact our Accounts team.\n\n' +
    'Thanks & Regards,\nAccounts Team\nZooto Fashion Pvt Ltd\nIMT Manesar, Gurugram';
  const mq = Store.put('mail_queue', { id: uid(), to, cc, subject: 'Debit Note against Invoice ' + (invoice || '-') + ' — Zooto Fashion Pvt Ltd', body, ref: invoice || t.title, name: 'Zooto Fashion Pvt Ltd (no-reply)', no_reply: true, reply_to: noreply, from: noreply, attach_pdf: true,
    status: real(to) ? 'queued' : 'no_recipient', error: real(to) ? '' : 'Vendor email is not in the vendor master', at: nowIso(), by: ME.name });
  if (real(to)) mailSend(mq.id, false, { pdf, pdf_name: 'Debit_Note_' + String(invoice || 'DN').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 30) + '.pdf' });
  else flash('Debit note mail not sent — add the email of ' + esc(vendor || 'the vendor') + ' in the vendor master.', 'err');
}
ACTIONS['cl-excuse'] = el => {
  if (!clCanAdd()) { flash('Only Admin or MIS can accept a reason.', 'err'); return; }
  const t = Store.get('checklist', el.dataset.id); if (!t) return; const k = clDoneKey(t, el.dataset.d); const dn = (t.done || {})[k];
  if (!dn || dn.kind !== 'blocked' || dn.ok) return;
  dn.ok = true; dn.ok_by = ME.name; dn.ok_at = nowIso(); Store.put('checklist', t);
  audit('checklist.excused', t.title, t.doer + ' · ' + el.dataset.d + ' — ' + (dn.remark || '')); flash('Reason accepted.'); route();
};
ACTIONS['cl-reopen'] = el => {
  if (!clCanAdd()) { flash('Only Admin or MIS can reject a reason.', 'err'); return; }
  const t = Store.get('checklist', el.dataset.id); if (!t) return; const k = clDoneKey(t, el.dataset.d); const dn = (t.done || {})[k];
  if (!dn || dn.kind !== 'blocked') return;
  reasonDialog('Reject the reason · ' + t.title, 'Reject and reopen', why => {
    delete t.done[k]; t.reopen_log = (t.reopen_log || []).concat([{ at: nowIso(), by: ME.name, ymd: el.dataset.d, was: dn.remark || '', why }]);
    clPin(t); Store.put('checklist', t);
    audit('checklist.reopen', t.title, t.doer + ' · ' + el.dataset.d + ' — ' + why); flash('Task is open again for ' + esc(t.doer) + '.'); renderNav(); route();
  }, true);
};
ACTIONS['cl-photo'] = async el => { const ph = await phGet('checklist_log', el.dataset.log); if (ph && ph.length) nxView(ph); else flash('No photo.', 'err'); };   // fetched on the tap
ACTIONS['cl-undo'] = el => {
  const t = Store.get('checklist', el.dataset.id); if (!t) return; const k = clDoneKey(t, el.dataset.d); const dn = clDoneOf(t, el.dataset.d);
  if (!can('tracker', 'edit') && !(dn && dn.by === ME.name)) { flash('Undo needs tracker edit access.', 'err'); return; }
  delete t.done[k]; clPin(t); Store.put('checklist', t); audit('checklist.undo', t.title, t.doer + ' · ' + el.dataset.d); route();
};

/* ---------- Checklist screen: All Tasks | New Task | Task List ---------- */
const CHK_UI = { tab: 'tasks', st: 'open', who: '', from: '', to: '', type: 'Checklist', freq: 'Daily' };
VIEWS.checklist = {
  mod: 'checklist', render() {
    const all = can('tracker', 'edit') || isAdminRole();
    if (!all) CHK_UI.who = ME.doer || '';
    const tabs = [{ v: 'tasks', l: 'All Tasks' }].concat(clCanAdd() ? [{ v: 'new', l: 'New Task' }] : []).concat([{ v: 'list', l: 'Task List' }]);
    if (!tabs.some(x => x.v === CHK_UI.tab)) CHK_UI.tab = 'tasks';
    let h = '<div class="toolbar">' + seg('clTab', tabs, CHK_UI.tab) + '</div>';
    h += CHK_UI.tab === 'new' ? clNewHtml() : CHK_UI.tab === 'list' ? clListHtml(all) : clTasksHtml(all);
    setMain(h);
    onSeg(e => {
      const s = e.target.dataset.seg;
      if (s === 'clTab') CHK_UI.tab = e.detail; 
      if (s === 'clType') CHK_UI.type = e.detail;
      VIEWS.checklist.render();
    });
    const m = $('#main');
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'clFreq') { clKeepForm(); CHK_UI.freq = t.value; VIEWS.checklist.render(); }
      if (t.id === 'clDoer') { const u = clUserOf(t.value); $('#clDept').value = u.department || ''; $('#clEmail').value = u.email || ''; }
    });
  }
};
function clDoerList() { return Array.from(new Set(Store.all('users').filter(u => u.active !== false && u.doer).map(u => u.doer.toUpperCase()))).sort(); }
// no date range box: the last 90 days and the coming 7 are listed; the Planned column's filter narrows it
const clSpan = () => [ymdOf(new Date(Date.now() - 90 * CL_DAY)), ymdOf(new Date(Date.now() + 7 * CL_DAY))];
function clTasksHtml(all) {
  const [cf, ct] = clSpan();
  // no status / doer boxes: the Status and Name columns filter; open ones first
  const rows = clRows(cf, ct, t => !CHK_UI.who || norm(t.doer) === norm(CHK_UI.who)).sort((a, b) => ((a.actual ? 1 : 0) - (b.actual ? 1 : 0)) || (a.actual ? b.planned - a.planned : a.planned - b.planned));
  VIEWS.checklist.rows = rows;
  let h = '<div class="toolbar">' +
    '<span class="muted small">' + rows.length + ' task(s)</span><span class="grow"></span><button class="btn" data-act="cl-csv">Export CSV</button></div>';
  h += '<div class="tbl-wrap"><table class="bomflat"><tr><th>Type</th><th>Name</th><th>Department</th><th>Frequency</th><th>Task</th><th>Planned</th><th>Actual</th><th class="num">Time Delay</th><th>Status</th><th>Done By</th><th>Remark</th><th>Photo</th><th></th></tr>' +
    (rows.length ? rows.map(r => '<tr><td>' + esc(r.type) + '</td><td>' + esc(r.doer) + '</td><td>' + esc(r.dept) + '</td><td>' + esc(r.freq) + '</td><td>' + esc(r.task) + taskExtraHtml(r.t.id) + '</td><td class="nowrap">' + fmtDT(r.planned) + '</td><td class="nowrap">' + (r.actual ? fmtDT(r.actual) : '') + '</td>' +
      '<td class="num' + (r.delay ? ' late-txt' : '') + '">' + (r.delay ? fmtDelay(r.delay) : r.actual ? 'No Delay' : '') + '</td><td><span class="st ' + (r.status === 'Done' ? 'Done' : r.status === 'Overdue' || r.status === 'Not done' ? 'Late' : r.status === 'Excused' ? 'Cancelled' : r.status === 'Pending' ? 'Pending' : 'Waiting') + '">' + r.status + '</span>' + (r.kind === 'blocked' && r.ok ? '<div class="small muted">accepted by ' + esc(r.ok_by) + '</div>' : '') + '</td><td>' + esc(r.by) + '</td><td>' + esc(r.remark) + '</td>' +
      '<td>' + (r.log ? proofHtml(Object.assign({ id: r.log }, Store.get('checklist_log', r.log) || {})) : '') + (r.date ? '<div class="small">' + esc((r.need && r.need.date_label) || 'Date') + ': ' + fmtD(r.date) + '</div>' : '') + '</td><td class="nowrap">' + (r.kind === 'blocked' && !r.ok && clCanAdd() ? '<button class="btn sm primary" data-act="cl-excuse" data-id="' + esc(r.t.id) + '" data-d="' + esc(r.ymd) + '">Accept reason</button> <button class="btn sm danger" data-act="cl-reopen" data-id="' + esc(r.t.id) + '" data-d="' + esc(r.ymd) + '">Reject</button> ' : '') + (r.actual ? (can('tracker', 'edit') || r.by === ME.name ? '<a class="small" data-act="cl-undo" data-id="' + esc(r.t.id) + '" data-d="' + esc(r.ymd) + '">Undo</a>' : '') : r.status === 'Upcoming' && !clEarlyOk(r.t) ? '' : clDoneBtn(r.t, r.ymd)) + '</td></tr>').join('')
      : '<tr><td colspan="13" class="empty">No tasks</td></tr>') + '</table></div>';
  return h;
}
ACTIONS['cl-csv'] = () => downloadCsv('checklist-' + todayYmd() + '.csv', [['Type', 'Name', 'Department', 'Frequency', 'Task', 'Planned', 'Actual', 'Time Delay (min)', 'Status', 'Done By', 'Remark']]
  .concat((VIEWS.checklist.rows || []).map(r => [r.type, r.doer, r.dept, r.freq, r.task, fmtDT(r.planned), r.actual ? fmtDT(r.actual) : '', r.delay || 0, r.status, r.by, r.remark])));

/* ---------- New Task form ---------- */
let CL_FORM = {};
function clKeepForm() { $$('#clForm [id]').forEach(e => { CL_FORM[e.id] = e.type === 'checkbox' ? e.checked : e.value; }); CL_FORM.wdays = $$('.cl-wday:checked').map(x => x.value); }
function clSchedHtml(detail) {
  const v = k => esc(CL_FORM[k] || ''); const wsel = id => '<select id="' + id + '">' + CL_WEEKDAYS.map(d => '<option' + (CL_FORM[id] === d ? ' selected' : '') + '>' + d + '</option>').join('') + '</select>';
  const msel = '<select id="clMonth">' + CL_MONTHS.map(d => '<option' + (CL_FORM.clMonth === d ? ' selected' : '') + '>' + d + '</option>').join('') + '</select>';
  const numIn = (id, max) => '<input id="' + id + '" type="number" min="1"' + (max ? ' max="' + max + '"' : '') + ' value="' + v(id) + '" style="width:90px">';
  switch (detail) {
    case 'numDays': return '<tr><td class="k">Every how many days *</td><td class="v">' + numIn('clNum') + '</td></tr>';
    case 'numYears': return '<tr><td class="k">Every how many years *</td><td class="v">' + numIn('clNum') + '</td></tr>';
    case 'weekday': return '<tr><td class="k">Day *</td><td class="v">' + wsel('clWeekday') + '</td></tr>';
    case 'weekdays': return '<tr><td class="k">Days *</td><td class="v">' + CL_WEEKDAYS.map(d => '<label class="chip"><input type="checkbox" class="cl-wday" value="' + d + '"' + ((CL_FORM.wdays || []).includes(d) ? ' checked' : '') + '>' + d.slice(0, 3) + '</label>').join('') + '</td></tr>';
    case 'numWeeksDay': return '<tr><td class="k">Every how many weeks *</td><td class="v">' + numIn('clNum') + ' ' + wsel('clWeekday') + '</td></tr>';
    case 'monthday': return '<tr><td class="k">Date of month *</td><td class="v">' + numIn('clMonthDay', 31) + '</td></tr>';
    case 'numMonthsDay': return '<tr><td class="k">Every how many months *</td><td class="v">' + numIn('clNum') + ' Date ' + numIn('clMonthDay', 31) + '</td></tr>';
    case 'nthWeekday': return '<tr><td class="k">Which *</td><td class="v"><select id="clNth">' + ['First', 'Second', 'Third', 'Fourth', 'Last'].map(x => '<option' + (CL_FORM.clNth === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select> ' + wsel('clWeekday') + '</td></tr>';
    case 'month': return '<tr><td class="k">Month *</td><td class="v">' + msel + '</td></tr>';
    case 'dateMD': return '<tr><td class="k">Date *</td><td class="v">' + numIn('clMonthDay', 31) + ' ' + msel + '</td></tr>';
    default: return '';
  }
}
function clNewHtml() {
  const del = CHK_UI.type === 'Delegation'; const F = CL_FORM; const info = CL_FREQ_MAP[CHK_UI.freq] || { detail: 'none' };
  const u = clUserOf(F.clDoer || '');
  const freqSel = '<select id="clFreq">' + Object.keys(CL_FREQ).map(c => '<optgroup label="' + c + '">' + CL_FREQ[c].map(o => '<option' + (o[0] === CHK_UI.freq ? ' selected' : '') + '>' + esc(o[0]) + '</option>').join('') + '</optgroup>').join('') + '</select>';
  return '<div class="panel" id="clForm" style="max-width:760px"><table class="jckv">' +
    '<tr><td class="k">Type *</td><td class="v">Checklist <span class="muted small">(one-time delegation: Operations → EA)</span></td></tr>' +
    '<tr><td class="k">Doer *</td><td class="v"><select id="clDoer">' + doerOpts(clDoerList(), F.clDoer) + '</select></td></tr>' +
    '<tr><td class="k">Department</td><td class="v"><input id="clDept" value="' + esc(u.department || '') + '" disabled></td></tr>' +
    '<tr><td class="k">Email</td><td class="v"><input id="clEmail" value="' + esc(u.email || '') + '" disabled></td></tr>' +
    '<tr><td class="k">Task *</td><td class="v"><input id="clTask" value="' + esc(F.clTask || '') + '"></td></tr>' +
    (del ? '' : '<tr><td class="k">Frequency *</td><td class="v">' + freqSel + '</td></tr>' + clSchedHtml(info.detail)) +
    '<tr><td class="k">Shift *</td><td class="v"><select id="clShift">' + Object.keys(CL_SHIFTS).map(k => '<option value="' + k + '">' + k + ' (' + CL_SHIFTS[k] + ')</option>').join('') + '</select></td></tr>' +
    '<tr><td class="k">To mark it done, ask for</td><td class="v">' + needChips('cl', CL_FORM.need) + '</td></tr>' +
    (typeof fbForms === 'function' && fbForms().length ? '<tr><td class="k">Form to fill</td><td class="v"><select id="clFormId"><option value="">— none —</option>' + fbForms().map(f => '<option value="' + esc(f.id) + '"' + (F.clFormId === f.id ? ' selected' : '') + '>' + esc(f.title) + '</option>').join('') + '</select> <span class="muted small">the doer finishes the task by submitting this form</span></td></tr>' : '') +
    '<tr><td class="k">' + (del ? 'Date *' : 'Start Date *') + '</td><td class="v"><input id="clStart" type="date" value="' + esc(F.clStart || todayYmd()) + '"></td></tr>' +
    (del ? '' : '<tr><td class="k">End Date</td><td class="v"><input id="clEnd" type="date" value="' + esc(F.clEnd || '') + '"></td></tr>' +
      '<tr><td class="k">Skip</td><td class="v"><label class="chip"><input type="checkbox" id="clSkipSun"' + (F.clSkipSun === false ? '' : ' checked') + '>Sunday</label><label class="chip"><input type="checkbox" id="clSkipHol"' + (F.clSkipHol ? ' checked' : '') + '>Holidays</label></td></tr>') +
    '</table><div class="toolbar"><button class="btn primary" data-act="cl-save">Assign Task</button><span id="clMsg2" class="small"></span></div></div>';
}
ACTIONS['cl-save'] = () => {
  if (!clCanAdd()) { flash('Only Admin or MIS can add tasks.', 'err'); return; }
  clKeepForm(); const F = CL_FORM; const del = CHK_UI.type === 'Delegation'; const msg = t => { $('#clMsg2').innerHTML = '<span class="late-txt">' + esc(t) + '</span>'; };
  if (!F.clDoer) return msg('Select the doer.'); if (!F.clTask || !F.clTask.trim()) return msg('Enter the task.'); if (!F.clStart) return msg('Select the date.');
  const u = clUserOf(F.clDoer);
  const r = { id: uid(), type: CHK_UI.type, title: F.clTask.trim(), doer: F.clDoer, dept: u.department || '', email: u.email || '', shift: F.clShift || 'G', start: F.clStart, active: true, by: ME.name, done: {} };
  const need = needRead('cl'); if (need) r.need = need;
  if (F.clFormId) r.form_id = F.clFormId;
  if (del) Object.assign(r, { freq: 'Once', due: F.clStart, frequency: '' });
  else {
    const d = (CL_FREQ_MAP[CHK_UI.freq] || {}).detail; let s = '';
    const need = k => { if (!F[k]) throw new Error('Fill the schedule.'); return F[k]; };
    try {
      if (d === 'numDays') s = 'Every ' + need('clNum') + ' days'; else if (d === 'numYears') s = 'Every ' + need('clNum') + ' years';
      else if (d === 'weekday') s = F.clWeekday || 'Monday'; else if (d === 'weekdays') { if (!F.wdays.length) throw new Error('Tick at least one day.'); s = F.wdays.join(', '); }
      else if (d === 'numWeeksDay') s = 'Every ' + need('clNum') + ' weeks on ' + (F.clWeekday || 'Monday'); else if (d === 'monthday') s = 'Day ' + need('clMonthDay');
      else if (d === 'numMonthsDay') s = 'Every ' + need('clNum') + ' months' + (F.clMonthDay ? ', Day ' + F.clMonthDay : ''); else if (d === 'nthWeekday') s = (F.clNth || 'First') + ' ' + (F.clWeekday || 'Monday');
      else if (d === 'month') s = F.clMonth || 'January'; else if (d === 'dateMD') s = need('clMonthDay') + ' ' + (F.clMonth || 'January');
    } catch (e) { return msg(e.message); }
    Object.assign(r, { frequency: CHK_UI.freq, schedule: s, end: F.clEnd || '', skip_sun: F.clSkipSun !== false, skip_hol: !!F.clSkipHol });
    const n = clDates(r, r.start, r.end || ymdOf(new Date(new Date().getFullYear() + 1, 11, 31))).length;
    if (!n) return msg('No date comes out of this frequency / start / end.');
  }
  Store.put('checklist', r);
  audit('checklist.create', r.title, r.doer + ' · ' + (del ? 'Delegation ' + r.start : r.frequency + (r.schedule ? ' ' + r.schedule : '')) + (r.need ? ' · needs ' + needText(r.need) : '') + (r.form_id ? ' · form ' + ((Store.get('forms', r.form_id) || {}).title || '') : ''));
  if (del && typeof pushTask === 'function') pushTask(r.id);
  if (typeof alarmFor === 'function') alarmFor('task', r);
  CL_FORM = { clDoer: F.clDoer }; CHK_UI.tab = 'list'; flash('Task assigned to ' + esc(r.doer) + '.'); renderNav(); VIEWS.checklist.render();
};

/* ---------- Task List: the rules themselves ---------- */
const CL_SRC = { po_inw: 'PO inwarding', ppt: 'Packaging PPT', mom: 'MOM action', decision: 'CEO decision', ea: 'EA delegation', wa: 'WhatsApp delegation', wa_date: 'Get the date' };
const clSrcLabel = t => CL_SRC[t.src] || (t.src ? t.src : 'Checklist');
ACTIONS['cl-edit'] = el => {
  if (!clCanAdd()) { flash('Only Admin or MIS can change a task.', 'err'); return; }
  const t = Store.get('checklist', el.dataset.id); if (!t) return;
  const del = clRule(t).type === 'Delegation';
  formDialog('Edit task', [{ k: 'title', l: 'Task', value: t.title, req: true }, { k: 'doer', l: 'Doer', type: 'select', options: clDoerList(), value: t.doer, req: true },
    { k: 'start', l: del ? 'Date' : 'Start date', type: 'date', value: t.start || '', req: true }].concat(typeof fbForms === 'function' && (fbForms().length || t.form_id) ? [{ k: 'form', l: 'Form to fill', type: 'select', options: ['— none —'].concat(fbForms().map(f => f.title)), value: t.form_id ? ((Store.get('forms', t.form_id) || {}).title || '— none —') : '— none —' }] : []), 'Save', v => {
    const was = t.doer + ' · ' + fmtD(t.start) + ' · ' + t.title;
    const u = clUserOf(v.doer);
    Object.assign(t, { title: String(v.title).trim(), doer: v.doer, dept: u.department || t.dept || '', email: u.email || t.email || '', start: v.start });
    if (v.form !== undefined) { const ff = fbForms().find(f => f.title === v.form); if (ff) t.form_id = ff.id; else delete t.form_id; }
    if (del) t.due = v.start;
    t.date_fixed = true;   // set by hand: an automatic task stops following its record's date
    clPin(t); Store.put('checklist', t);
    audit('checklist.edit', t.title, was + ' → ' + t.doer + ' · ' + fmtD(t.start) + ' · ' + t.title);
    flash('Saved.'); renderNav(); VIEWS.checklist.render();
  });
};
function clListHtml(all) {
  const rows = Store.all('checklist').filter(t => !t.demo && (all || isMyDoer(t.doer))).map(t => ({ t, r: clRule(t) })).filter(x => x.r.type !== 'Delegation').sort((a, b) => a.t.doer < b.t.doer ? -1 : 1);
  const edit = clCanAdd();
  return '<div class="tbl-wrap"><table class="bomflat"><tr><th>Type</th><th>Source</th><th>Name</th><th>Department</th><th>Task</th><th>Frequency</th><th>Schedule</th><th>Shift</th><th>Start Date</th><th>End Date</th><th>Skip Sunday</th><th>Skip Holidays</th><th>Needs to close</th><th>Created By</th><th>Status</th><th></th></tr>' +
    (rows.length ? rows.map(({ t, r }) => '<tr' + (t.active === false ? ' class="muted"' : '') + '><td>' + esc(r.type) + '</td><td>' + esc(clSrcLabel(t)) + (t.ref ? '<div class="small muted">' + esc(t.po_no || t.article || t.ref) + '</div>' : '') + '</td><td>' + esc(t.doer) + '</td><td>' + esc(t.dept || clUserOf(t.doer).department || '') + '</td><td>' + esc(t.title) + '</td><td>' + esc(r.frequency || '') + '</td><td>' + esc(r.schedule || '') + '</td><td>' + esc(t.shift || 'G') + '</td>' +
      '<td class="nowrap">' + (r.start ? fmtD(r.start) : '') + '</td><td class="nowrap">' + (r.end ? fmtD(r.end) : '') + '</td><td>' + (r.type === 'Delegation' ? '' : r.skip_sun === false ? 'No' : 'Yes') + '</td><td>' + (r.type === 'Delegation' ? '' : r.skip_hol ? 'Yes' : 'No') + '</td><td>' + esc(t.by || '') + '</td><td>' + (t.active === false ? 'Paused' : 'Active') + '</td>' +
      '<td>' + (needAny(t.need) ? esc(needText(t.need)) : '<span class="muted">Picture</span>') + (edit ? ' <a class="small" data-act="cl-need" data-id="' + esc(t.id) + '">Change</a>' : '') + '</td>' +
      '<td class="nowrap">' + (edit ? '<button class="btn sm" data-act="cl-edit" data-id="' + esc(t.id) + '">Edit</button> <button class="btn sm" data-act="cl-pause" data-id="' + esc(t.id) + '">' + (t.active === false ? 'Resume' : 'Pause') + '</button> <button class="btn ghost sm danger" data-act="cl-del" data-id="' + esc(t.id) + '" data-confirm="Delete this task and its history?">×</button>' : '') + '</td></tr>').join('')
      : '<tr><td colspan="16" class="empty">No tasks</td></tr>') + '</table></div>';
}
ACTIONS['cl-need'] = el => {
  if (!clCanAdd()) { flash('Only Admin or MIS can change this.', 'err'); return; }
  const t = Store.get('checklist', el.dataset.id); if (!t) return;
  needEditDialog('What is needed to close · ' + t.title, t.need, need => {
    const was = needAny(t.need) ? needText(t.need) : 'picture';
    if (need) t.need = need; else delete t.need;
    Store.put('checklist', t); audit('checklist.need', t.title, was + ' → ' + (need ? needText(need) : 'picture'));
    flash('Saved.'); VIEWS.checklist.render();
  });
};
ACTIONS['cl-pause'] = el => { if (!clCanAdd()) return; const t = Store.get('checklist', el.dataset.id); t.active = t.active === false; clPin(t); Store.put('checklist', t); audit(t.active ? 'checklist.resume' : 'checklist.pause', t.title, t.doer); VIEWS.checklist.render(); };
ACTIONS['cl-del'] = el => {
  if (!clCanAdd()) return; const t = Store.get('checklist', el.dataset.id); if (!t) return;
  Store.all('checklist_log').filter(l => l.task_id === t.id).forEach(l => Store.del('checklist_log', l.id));
  Store.del('checklist', t.id); audit('checklist.delete', t.title, t.doer); renderNav(); VIEWS.checklist.render();
};

