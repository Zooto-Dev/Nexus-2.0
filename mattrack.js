/* Nexus 2.0 — Material tracking per job card.
   One common stock, nothing locked. For every open job card line this works out, every time the data changes:
   required · issued · reserved (booked at creation, trimmed to what is physically still there, earliest Plan date keeps it)
   · own PO and received (read live from the PO lines that name this job card) · transit (open PO quantity that will
   reach it: its own PO lines first, then whatever is left on other open lines, by Plan date) · to order · status.
   Purchase's Net Requirement is built from the same numbers, so there is one list and one truth. */
'use strict';

const MTK_UI = { f: 'all', q: '', open: null };
const MTK_TAT_H = 4;          // hours Purchase has to raise a PO before the line turns red

// the day a job card is first planned anywhere (Weekly Plan, department masters, Line Plan); '' when it is not planned yet
const mtWeekly = () => (typeof wpAll === 'function' ? wpAll() : []);
function mtPlanDate(j) {
  const ds = mtWeekly().filter(p => norm(p.jc_no) === norm(j.no) && p.date).map(p => p.date)
    .concat((typeof pmAll === 'function' ? pmAll() : []).filter(p => norm(p.jc_no) === norm(j.no) && p.date).map(p => p.date))
    .concat((typeof lpPlans === 'function' ? lpPlans() : []).filter(p => norm(p.jc_no) === norm(j.no) && p.date).map(p => p.date)).sort();
  return ds[0] || '';
}
const MT_LEAD_DAYS = 7;      // material must be in the store this many days before its process runs
const mtLeadDays = () => { const v = num(((typeof settings === 'function' ? settings() : null) || {}).material_lead_days); return v > 0 ? v : MT_LEAD_DAYS; };
const mtProcKey = l => String((l || {}).process || '').trim().toUpperCase() || 'GENERAL';
// the day this job card runs one department: the Weekly Plan decides; a department master (then the old Line Plan)
// only fills in for a department the Weekly Plan does not have yet
function mtLineDate(jc, line) {
  const wk = mtWeekly().filter(p => norm(p.jc_no) === norm(jc) && norm(p.dept || '') === norm(line) && p.date).map(p => p.date).sort();
  if (wk.length) return wk[0];
  const ds = (typeof pmAll === 'function' ? pmAll() : [])
    .filter(p => norm(p.jc_no) === norm(jc) && norm(p.dept || '') === norm(line) && p.date).map(p => p.date)
    .concat((typeof lpPlans === 'function' ? lpPlans() : [])
      .filter(p => norm(p.jc_no) === norm(jc) && norm(p.line || '') === norm(line) && p.date).map(p => p.date)).sort();
  return ds[0] || '';
}
// when a process is due: its own plan; else the nearest line planned BEFORE it; else whatever the job card has
function mtProcDate(j, proc) {
  const own = mtLineDate(j.no, proc); if (own) return own;
  const lines = typeof lpLines === 'function' ? lpLines() : [];
  const i = lines.findIndex(l => norm(l) === norm(proc));
  for (let k = i - 1; k >= 0; k--) { const d = mtLineDate(j.no, lines[k]); if (d) return d; }
  return mtPlanDate(j);
}
// the day the material has to be in the store for that process
function mtNeedDate(j, proc) {
  const d = mtProcDate(j, proc); if (!d) return '';
  const t = new Date(d + 'T00:00:00'); t.setDate(t.getDate() - mtLeadDays()); return ymdOf(t);
}
// who gets a given item first: the earliest day it is needed, then the job card made first
function mtNeedOrder(a, b) {
  const da = a.needDate || a.plan || '9999-99-99', db = b.needDate || b.plan || '9999-99-99';
  return da < db ? -1 : da > db ? 1 : String(a.j.at || '').localeCompare(String(b.j.at || '')) || String(a.jc).localeCompare(String(b.jc));
}
function mtOpenJcs() {
  const frozen = jcStopped(true);   // job cards cancelled or on hold (by the order or on their own)
  return Store.all('job_cards').filter(j => j.status !== 'Closed' && j.status !== 'Cancelled' && !frozen.has(norm(j.no)));
}
// who gets material first: the earliest Plan date; no Plan date yet = after those that have one; then the job card made first
function mtOrder(a, b) {
  const pa = a.plan || '9999-99-99', pb = b.plan || '9999-99-99';
  return pa < pb ? -1 : pa > pb ? 1 : String(a.j.at || '').localeCompare(String(b.j.at || '')) || String(a.j.no).localeCompare(String(b.j.no));
}

function mtAll(excludePo) {   // excludePo: leave one PO out, to judge that PO itself at approval
  if (RES_CACHE.has('mtAll|' + (excludePo || ''))) return RES_CACHE.get('mtAll|' + (excludePo || ''));
  const jcs = mtOpenJcs().map(j => ({ j, plan: mtPlanDate(j) })).sort(mtOrder);
  // a PO that is saved but not yet approved already covers the need: it shows as 'PO awaiting approval', never as To order
  // a test PO (p.test) never counts as material on its way to any job card
  const pos = Store.all('purchase_orders').filter(p => !p.cancelled && !p.test && ['Approved', 'Pending', 'Amend'].includes(p.approval) && p.id !== excludePo);
  const today = todayYmd(); const now = Date.now();
  // open PO lines per item, with how much is still to come on each
  const poByMat = {};
  pos.forEach(p => (p.lines || []).forEach((l, k) => {
    const pen = poLinePending(p, l, k); if (pen <= 1e-9) return;
    const key = norm(l.material); (poByMat[key] = poByMat[key] || []).push({ p, l, k, pen, left: pen, jc: norm(l.jc_no || ''), exp: p.expected || '', appr: p.approval === 'Approved' });
  }));
  // one row per job card + item (the same item on two sections of a job card is summed)
  const rows = []; const byMat = {};
  jcs.forEach(x => {
    const j = x.j; const g = {};
    (j.lines || []).filter(l => !matConsumable(l.material)).forEach(l => {   // consumables (Compound) are not tracked per job card
      const k = norm(l.material);
      const r = g[k] || (g[k] = { jc: j.no, j, plan: x.plan, material: (matBy(l.material) || {}).code || l.material, uom: l.uom || (matBy(l.material) || {}).uom || '', required: 0, reserved: 0, hasRes: false, needDate: '', procDate: '', procs: [] });
      r.required += num(l.required); if (l.reserved != null) { r.reserved += num(l.reserved); r.hasRes = true; }
      const pr = mtProcKey(l); if (!r.procs.includes(pr)) r.procs.push(pr);
      const nd = mtNeedDate(j, pr); if (nd && (!r.needDate || nd < r.needDate)) { r.needDate = nd; r.procDate = mtProcDate(j, pr); }
    });
    Object.values(g).forEach(r => {
      r.issued = issuedToJc(j.no, r.material);
      r.need = r3(Math.max(0, r.required - r.issued));
      r.kit = typeof kitHeldFor === 'function' ? r3(Math.min(kitHeldFor(j.no, r.material), r.need)) : 0;   // approved kit: physically set aside for this job card
      r.needRest = r3(Math.max(0, r.need - r.kit));
      r.resLeft = r3(Math.max(0, Math.min(r.reserved - r.issued - r.kit, r.needRest)));
      rows.push(r); (byMat[norm(r.material)] = byMat[norm(r.material)] || []).push(r);
    });
  });
  const free = {}, poLeft = {};
  Object.keys(byMat).forEach(k => {
    byMat[k].sort(mtNeedOrder);
    const L = poByMat[k] || [];
    // 1. stock: a reservation holds only while the material is physically there; the earliest Plan date keeps it
    let f = Math.max(0, stockOf(k) - (typeof reqHeld === 'function' ? reqHeld(k) : 0) - (typeof adjPending === 'function' ? adjPending(k) : 0) - (typeof kitHeld === 'function' ? kitHeld(k) : 0));
    byMat[k].forEach(r => { r.resEff = r3(Math.min(r.resLeft, f)); f = r3(f - r.resEff); r.borrowed = r3(r.resLeft - r.resEff); });
    free[k] = f;
    // a loan: the lender is owed that quantity back, and it is already paid for on the borrower's PO
    byMat[k].forEach(r => { r.owed = 0; r.owedDue = ''; r.owedTo = ''; r.owedPo = ''; r.lentIn = 0; });
    if (typeof brwOpenList === 'function') brwOpenList().filter(b => norm(b.material) === k).forEach(b => {
      const left = r3(num(b.qty) - num(b.settled)); if (left <= 1e-9) return;
      const d = byMat[k].find(r => norm(r.jc) === norm(b.from_jc));
      const t = byMat[k].find(r => norm(r.jc) === norm(b.to_jc)); if (t) t.lentIn = r3(t.lentIn + left);
      if (!d) return;
      d.owed = r3(d.owed + left); d.owedDue = [d.owedDue, b.po_expected].filter(Boolean).sort().pop() || '';
      d.owedTo = Array.from(new Set((d.owedTo ? d.owedTo.split(', ') : []).concat([b.to_jc]))).join(', ');
      d.owedPo = Array.from(new Set((d.owedPo ? d.owedPo.split(', ') : []).concat([b.po_no].filter(Boolean)))).join(', ');
      let need = left;   // that quantity on the borrower's PO line belongs to the lender, not to the next in line
      L.filter(x => x.jc === norm(b.to_jc) && (!b.po_no || x.p.no === b.po_no)).forEach(x => { if (need <= 1e-9) return; const q = r3(Math.min(x.left, need)); x.left = r3(x.left - q); need = r3(need - q); });
    });
    // 2. its own PO lines first, then what is left on any open line, in Plan-date order
    byMat[k].forEach(r => {
      r.poOrdered = 0; r.poReceived = 0; r.poNos = []; r.transit = 0; r.transitDue = ''; r.transitPend = 0; r.pendNos = [];
      pos.forEach(p => (p.lines || []).forEach((l, i) => {
        if (norm(l.material) !== k || norm(l.jc_no || '') !== norm(r.jc)) return;
        r.poOrdered += num(l.qty); r.poReceived += recvOf(p, l, i); if (!r.poNos.includes(p.no)) r.poNos.push(p.no);
      }));
      let gap = r3(Math.max(0, r.needRest - r.resEff - num(r.owed)));
      // a short-closed PO balance is written off: it is not ordered again for this job card
      r.closedQty = r3(pos.reduce((a, p) => a + (p.lines || []).reduce((b, l) => b + (l.closed && norm(l.material) === k && norm(l.jc_no || '') === norm(r.jc) ? num(l.closed_qty) : 0), 0), 0));
      gap = r3(Math.max(0, gap - r.closedQty));
      L.filter(x => x.jc === norm(r.jc)).forEach(x => { const t = Math.min(x.left, gap); if (t > 1e-9) { x.left = r3(x.left - t); gap = r3(gap - t); r.transit += t; if (!x.appr) { r.transitPend += t; if (!r.pendNos.includes(x.p.no)) r.pendNos.push(x.p.no); } else if (!r.transitDue || (x.exp && x.exp < r.transitDue)) r.transitDue = x.exp; } });
      r.gap = gap;
    });
    byMat[k].forEach(r => {
      let gap = r.gap;
      L.forEach(x => { if (gap <= 1e-9 || x.left <= 1e-9) return; const t = Math.min(x.left, gap); x.left = r3(x.left - t); gap = r3(gap - t); r.transit += t; if (!x.appr) { r.transitPend += t; if (!r.pendNos.includes(x.p.no)) r.pendNos.push(x.p.no); } else if (!r.transitDue || (x.exp && x.exp < r.transitDue)) r.transitDue = x.exp; });
      r.toOrder = r3(gap); r.transit = r3(r.transit); r.short = r3(Math.max(0, r.needRest - r.resEff - num(r.owed)));
      r.poOrdered = r3(r.poOrdered); r.poReceived = r3(r.poReceived);
    });
    poLeft[k] = r3(L.reduce((a, x) => a + x.left, 0));
  });
  // 3. one status per line, the worst thing wrong with it
  rows.forEach(r => {
    const ageH = (now - new Date(r.j.at || r.j.created_at || now).getTime()) / 36e5;
    if (r.need <= 1e-9) { r.st = 'Complete'; r.tone = 'ok'; }
    else if (r.needRest <= 1e-9) { r.st = 'In kit · locked'; r.tone = 'ok'; }
    else if (r.transit > 1e-9 && r.transitDue && r.transitDue < today) { r.st = 'Vendor late · due ' + fmtD(r.transitDue); r.tone = 'bad'; }
    else if (r.toOrder > 1e-9 && r.transit <= 1e-9) { r.st = ageH > MTK_TAT_H ? 'No PO yet · ' + Math.floor(ageH) + ' h past' : 'To order'; r.tone = ageH > MTK_TAT_H ? 'bad' : 'warn'; }
    else if (r.toOrder > 1e-9) { r.st = 'Transit ' + qtyFmt(r.transit) + ' · ' + qtyFmt(r.toOrder) + ' to order'; r.tone = ageH > MTK_TAT_H ? 'bad' : 'warn'; }
    else if (r.transit > 1e-9 && r.transitPend > 1e-9 && r.transit - r.transitPend <= 1e-9) { r.st = 'PO awaiting approval · ' + r.pendNos.join(', '); r.tone = 'warn'; }
    else if (r.transit > 1e-9) { r.st = 'Transit' + (r.transitDue ? ' · due ' + fmtD(r.transitDue) : '') + (r.transitPend > 1e-9 ? ' · ' + qtyFmt(r.transitPend) + ' awaiting PO approval' : ''); r.tone = 'warn'; }
    else { r.st = 'Reserved · in stock'; r.tone = 'ok'; }
    if (r.needDate && r.needRest > 1e-9 && r.resEff < r.needRest - 1e-9 && r.needDate < today && r.tone !== 'bad') r.tone = 'bad';
    if (num(r.owed) > 1e-9) { r.st += ' · lent to ' + r.owedTo + ' back' + (r.owedPo ? ' on ' + r.owedPo : '') + (r.owedDue ? ' by ' + fmtD(r.owedDue) : ''); if (r.tone === 'ok') r.tone = 'warn'; }
    else if (num(r.lentIn) > 1e-9) r.st += ' · ' + qtyFmt(r.lentIn) + ' borrowed';
  });
  // per job card
  const cards = jcs.map(x => {
    const L = rows.filter(r => r.jc === x.j.no);
    const bad = L.filter(r => r.tone === 'bad').length, warn = L.filter(r => r.tone === 'warn').length, done = L.filter(r => r.need <= 1e-9).length;
    const kits = typeof kitAll === 'function' ? kitAll().filter(k => norm(k.jc_no) === norm(x.j.no) && k.status !== 'Broken' && k.status !== 'Released') : [];
    return { j: x.j, plan: x.plan, rows: L, items: L.length, bad, warn, done, tone: bad ? 'bad' : warn ? 'warn' : 'ok', noRes: L.some(r => !r.hasRes), kits };
  });
  const out = { rows, cards, byMat, free, poLeft, poByMat };
  RES_CACHE.set('mtAll|' + (excludePo || ''), out);
  return out;
}

// Booking at job card creation: whatever is free now, after every earlier job card's reservation, up to Required.
// `lines` are the new job card's lines (not yet saved); the same item twice on the card books in order.
// what is free for a new job card right now: stock − open requisitions − what other job cards hold
function mtFreeNow(code) {
  const k = norm(code); const A = mtAll();
  const held = (A.byMat[k] || []).reduce((a, r) => a + r.resEff, 0);
  return Math.max(0, r3(stockOf(k) - (typeof reqHeld === 'function' ? reqHeld(k) : 0) - (typeof kitHeld === 'function' ? kitHeld(k) : 0) - held));
}
/* GRN against a PO line that names a job card: the accepted quantity is reserved for THAT job card at once,
   up to what the line still needs. So material bought for ZF-0001 never becomes free stock for a later job card. */
function mtReserveFromGrn(g, used) {
  const out = []; const touched = new Map();
  (g.lines || []).forEach((l, i) => {
    const paid = used ? num(used[i]) : 0;
    if (!l.jc_no || num(l.accepted) - paid <= 1e-9) return;
    const j = touched.get(norm(l.jc_no)) || jcBy(l.jc_no); if (!j || j.status === 'Closed') return;
    const jl = (j.lines || []).find(x => norm(x.material) === norm(l.material)); if (!jl) return;
    const add = r3(Math.max(0, Math.min(num(l.accepted) - paid, num(jl.required) - num(jl.reserved))));
    if (add <= 1e-9) return;
    jl.reserved = r3(num(jl.reserved) + add); touched.set(norm(j.no), j); out.push({ jc: j.no, material: l.material, add });
  });
  touched.forEach(j => { Store.put('job_cards', j); audit('jc.reserve', j.no, 'from GRN ' + g.no + ': ' + out.filter(x => x.jc === j.no).map(x => x.material + ' +' + qtyFmt(x.add)).join(', ')); });
  return out;
}
function mtBookLines(lines) {
  const A = mtAll(); const used = {};
  lines.forEach(l => {
    if (matConsumable(l.material)) { l.reserved = 0; return; }   // a consumable is never reserved
    const k = norm(l.material);
    const held = (A.byMat[k] || []).reduce((a, r) => a + r.resEff, 0);
    const freeNow = Math.max(0, stockOf(k) - (typeof reqHeld === 'function' ? reqHeld(k) : 0) - (typeof kitHeld === 'function' ? kitHeld(k) : 0) - held - (used[k] || 0));
    l.reserved = r3(Math.min(num(l.required), freeNow));
    used[k] = (used[k] || 0) + l.reserved;
  });
  return lines;
}
// Job card correction: each line keeps what it had (up to the new Required); any increase books from what is free now
function mtRebookLines(j, lines) {
  const A = mtAll(); const used = {};
  lines.forEach(l => {
    if (matConsumable(l.material)) { l.reserved = 0; return; }   // a consumable is never reserved
    const k = norm(l.material);
    const keep = Math.min(num(l.required), l.reserved != null ? num(l.reserved) : 0);
    const held = (A.byMat[k] || []).filter(r => r.jc !== j.no).reduce((a, r) => a + r.resEff, 0);
    const freeNow = Math.max(0, stockOf(k) - (typeof reqHeld === 'function' ? reqHeld(k) : 0) - (typeof adjPending === 'function' ? adjPending(k) : 0) - (typeof kitHeld === 'function' ? kitHeld(k) : 0) - held - (used[k] || 0));
    const extra = Math.min(Math.max(0, num(l.required) - keep), freeNow);
    l.reserved = r3(keep + extra); used[k] = (used[k] || 0) + keep + extra;
  });
  return lines;
}
/* Stock goes to the job card that needs it first. Every open job card's Reserved is shared out again, item by item,
   in Needed By order (no plan yet = last; same day = the job card made first). What a job card's own PO brought in
   (GRN against a PO line naming it) stays with that job card. An item with an open borrow is left as it is, so the
   loan and its pay-back stay right. Only job cards whose numbers change are written, each with an audit line. */
function mtRebookByNeed(why) {
  RES_CACHE.clear();
  const A = mtAll(); const want = {}; const skip = new Set();
  if (typeof brwOpenList === 'function') brwOpenList().forEach(b => { if (num(b.qty) - num(b.settled) > 1e-9) skip.add(norm(b.material)); });
  Object.keys(A.byMat).forEach(k => {
    if (skip.has(k)) return;
    const L = A.byMat[k].slice().sort(mtNeedOrder);
    let pool = Math.max(0, stockOf(k) - (typeof reqHeld === 'function' ? reqHeld(k) : 0) - (typeof adjPending === 'function' ? adjPending(k) : 0) - (typeof kitHeld === 'function' ? kitHeld(k) : 0));
    L.forEach(r => { r._own = r3(Math.max(0, Math.min(r.needRest, r.poReceived - r.issued, pool))); pool = r3(pool - r._own); });
    L.forEach(r => { const t = r3(Math.max(0, Math.min(r.needRest - r._own, pool))); pool = r3(pool - t); (want[r.jc] = want[r.jc] || {})[k] = r3(r.issued + r.kit + r._own + t); });
  });
  let n = 0;
  mtOpenJcs().forEach(j => {
    const w = want[j.no]; if (!w) return;
    const left = Object.assign({}, w); const moved = [];
    const lines = (j.lines || []).map(l => {
      const k = norm((matBy(l.material) || {}).code || l.material); if (left[k] == null) return l;
      const q = r3(Math.min(num(l.required), Math.max(0, left[k]))); left[k] = r3(left[k] - q);
      if (Math.abs(q - num(l.reserved)) <= 1e-9 && l.reserved != null) return l;
      moved.push(((matBy(l.material) || {}).code || l.material) + ' ' + qtyFmt(num(l.reserved)) + ' → ' + qtyFmt(q));
      return Object.assign({}, l, { reserved: q });
    });
    if (!moved.length) return;
    Store.put('job_cards', Object.assign({}, j, { lines })); n++;
    audit('jc.rebook', j.no, 'Reserved shared again by Needed By date' + (why ? ' (' + why + ')' : '') + ': ' + moved.join(', '));
  });
  if (n) RES_CACHE.clear();
  return n;
}
/* New free stock (opening stock / stock adjustment approved) goes to open job cards that still have something "To order"
   for that item, the earliest Needed By first. It only fills the To order part, never takes from another job card. */
function mtTopUp(codes, why) {
  if (typeof mtAll !== 'function') return 0;
  RES_CACHE.clear(); const A = mtAll(); const add = {};
  Array.from(new Set((codes || Object.keys(A.byMat)).map(norm))).forEach(k => {
    if (matConsumable(k)) return; let f = num(A.free[k]); if (f <= 1e-9) return;
    (A.byMat[k] || []).forEach(r => { if (f <= 1e-9) return; const t = r3(Math.min(num(r.toOrder), f)); if (t <= 1e-9) return; f = r3(f - t); (add[r.jc] = add[r.jc] || {})[k] = t; });
  });
  let n = 0;
  mtOpenJcs().forEach(j => {
    const w = add[j.no]; if (!w) return; const moved = [];
    const lines = (j.lines || []).map(l => {
      const k = norm((matBy(l.material) || {}).code || l.material); if (!(w[k] > 1e-9)) return l;
      const room = r3(Math.max(0, num(l.required) - num(l.reserved))); const q = r3(Math.min(room, w[k])); if (q <= 1e-9) return l;
      w[k] = r3(w[k] - q); moved.push(((matBy(l.material) || {}).code || l.material) + ' +' + qtyFmt(q));
      return Object.assign({}, l, { reserved: r3(num(l.reserved) + q) });
    });
    if (!moved.length) return;
    Store.put('job_cards', Object.assign({}, j, { lines })); n++;
    audit('jc.reserve', j.no, 'from free stock' + (why ? ' (' + why + ')' : '') + ': ' + moved.join(', '));
  });
  if (n) RES_CACHE.clear();
  return n;
}
// One-time booking for job cards made before this existed: in the order they were made, from what is free now.
function mtBookAll() {
  const A = mtAll(); const todo = A.cards.filter(c => c.noRes).sort((a, b) => String(a.j.at || '').localeCompare(String(b.j.at || '')));
  const used = {}; let n = 0;
  todo.forEach(c => {
    (c.j.lines || []).forEach(l => {
      if (l.reserved != null) return;
      const k = norm(l.material); const issued = issuedToJc(c.j.no, l.material);
      const held = (A.byMat[k] || []).reduce((a, r) => a + r.resEff, 0);
      const freeNow = Math.max(0, stockOf(k) - (typeof reqHeld === 'function' ? reqHeld(k) : 0) - (typeof kitHeld === 'function' ? kitHeld(k) : 0) - held - (used[k] || 0));
      const take = r3(Math.min(Math.max(0, num(l.required) - issued), freeNow));
      l.reserved = r3(Math.min(num(l.required), issued + take)); used[k] = (used[k] || 0) + take;
    });
    Store.put('job_cards', c.j); n++;
  });
  if (n) audit('jc.book_reserved', String(n) + ' job cards', 'reservations booked from free stock, in the order the job cards were made');
  return n;
}

/* ---------------- screen: Merchant › Material Tracking ---------------- */
const mtChip = r => '<span class="st ' + (r.tone === 'bad' ? 'Late' : r.tone === 'warn' ? 'Pending' : 'Done') + '">' + esc(r.st) + '</span>';
function mtJcTable(c) {
  const rows = c.rows.slice().sort((a, b) => ({ bad: 0, warn: 1, ok: 2 })[a.tone] - ({ bad: 0, warn: 1, ok: 2 })[b.tone] || String(a.material).localeCompare(String(b.material)));
  return '<div class="tbl-wrap"><table class="nofilter"><tr><th>Item</th><th>Name</th><th>UOM</th><th class="num">Required</th><th class="num">Reserved</th><th class="num">In kit</th><th>PO Raised</th><th class="num">Received</th><th class="num">Issued</th><th class="num">Short</th><th class="num">Transit</th><th class="num">To order</th><th>Status</th></tr>' +
    (rows.length ? rows.map(r => { const m = matBy(r.material) || {};
      return '<tr><td><b>' + esc(r.material) + '</b></td><td>' + esc(m.name || '') + '</td><td>' + esc(r.uom) + '</td><td class="num">' + qtyFmt(r.required) + '</td>' +
        '<td class="num">' + qtyFmt(r.resEff) + (r.borrowed > 1e-9 ? '<div class="small late-txt">' + qtyFmt(r.borrowed) + ' went to another job card</div>' : '') + '</td><td class="num">' + (r.kit > 1e-9 ? qtyFmt(r.kit) : '') + '</td>' +
        '<td>' + (r.poOrdered > 0 ? qtyFmt(r.poOrdered) + ' <span class="muted small">' + poLinks(r.poNos) + '</span>' : '<span class="muted">—</span>') + '</td>' +
        '<td class="num">' + (r.poOrdered > 0 ? qtyFmt(r.poReceived) : '') + '</td><td class="num">' + qtyFmt(r.issued) + '</td>' +
        '<td class="num' + (r.short > 1e-9 ? ' late-txt' : '') + '">' + (r.short > 1e-9 ? qtyFmt(r.short) : '') + '</td><td class="num">' + (r.transit > 1e-9 ? qtyFmt(r.transit) : '') + '</td><td class="num' + (r.toOrder > 1e-9 ? ' late-txt' : '') + '">' + (r.toOrder > 1e-9 ? qtyFmt(r.toOrder) : '') + '</td>' +
        '<td>' + mtChip(r) + '</td></tr>'; }).join('') : '<tr><td colspan="13" class="empty">No material lines</td></tr>') + '</table></div>';
}
VIEWS.mattrack = {
  mod: 'merchant', render() {
    // opening this screen no longer moves reserves between job cards
    const A = mtAll(); const bs = brandScope();
    const q = norm(MTK_UI.q);
    let cards = A.cards.filter(c => brandOk(c.j.brand, bs));
    if (MTK_UI.f === 'stuck') cards = cards.filter(c => c.bad); else if (MTK_UI.f === 'wait') cards = cards.filter(c => c.bad || c.warn);
    if (q) cards = cards.filter(c => [c.j.no, c.j.order_no, c.j.brand, c.j.article, c.j.colour].some(v => norm(v || '').includes(q)));
    cards.sort((a, b) => b.bad - a.bad || b.warn - a.warn || (a.plan || '9999') < (b.plan || '9999') ? -1 : 1);
    const noRes = A.cards.filter(c => c.noRes).length;
    let h = '<div class="toolbar">' + seg('mtf', [{ v: 'stuck', l: 'Stuck' }, { v: 'wait', l: 'Stuck + waiting' }, { v: 'all', l: 'All open' }], MTK_UI.f) +
      '<input id="mtQ" placeholder="Search job card, order, article" value="' + esc(MTK_UI.q) + '" style="max-width:260px"><span class="grow"></span>' +
      (noRes && isSuperAdmin() ? '<button class="btn sm primary" data-act="mt-book" data-confirm="Book reservations for ' + noRes + ' job card(s) made before this screen existed? Each takes what is free now, in the order the job cards were made.">Book reservations · ' + noRes + '</button>' : '') +
      '<span class="muted small">' + A.cards.filter(c => c.bad).length + ' stuck · ' + A.cards.filter(c => !c.bad && c.warn).length + ' waiting · ' + A.cards.length + ' open</span></div>';
    // the register, in the Job Card sheet's own columns and formulas:
    // TBO = Required − Reserve (to be ordered), POR = PO raised, POB = TBO − POR (PO balance), IB = Required − Issued (issue balance)
    const tone = { bad: 0, warn: 1, ok: 2 };
    const jcLineOf = (j, mat) => (j.lines || []).find(l => norm(l.material) === norm(mat)) || {};
    const th = (l, full, num) => '<th' + (num ? ' class="num"' : '') + (full ? ' title="' + esc(full) + '"' : '') + '>' + l + '</th>';
    h += '<div class="tbl-wrap"><table class="bomflat"><tr>' + th('CREATED AT', 'When the job card was made') + th('JOB CARD / BRAND', 'Job card number, brand, article and colour') + th('ITEM / UOM', 'Item code, name, category and unit') + th('NORMS', 'Consumption per pair', 1) +
      th('REQUIRED QTY', 'Norms × (pairs + 2% extra), rounded up', 1) + th('RESERVE QTY', 'Stock booked for this job card', 1) + th('NEEDED BY', 'The day this item must be in the store: its process runs later, and the lead days in Settings are taken off') + th('VENDOR / PO', 'Supplier on the job card, and the purchase orders raised for this line') +
      th('TBO', 'To Be Ordered = Required − Reserve', 1) + th('POR', 'Purchase Order Raised for this job card', 1) + th('POB', 'Purchase Order Balance = TBO − POR', 1) + th('ISSUED QTY', 'Issued from the store to this job card', 1) + th('IB', 'Issuance Balance = Required − Issued', 1) + th('STATUS', 'Where this line stands right now') + '</tr>' +
      (cards.length ? cards.map(c => {
        const rows = c.rows.slice().sort((a, b) => tone[a.tone] - tone[b.tone] || String(a.material).localeCompare(String(b.material)));
        const head = '<td class="nowrap">' + fmtDT(c.j.at) + '</td><td><b>' + esc(c.j.no) + '</b> ' + esc(c.j.brand || '') + '<div class="small muted">' + esc(c.j.article || '') + (c.j.colour ? ' · ' + esc(c.j.colour) : '') + '</div></td>';
        if (!rows.length) return '<tr class="bomfirst">' + head + '<td colspan="11" class="muted">No material lines on this job card</td></tr>';
        return rows.map((r, k) => { const m = matBy(r.material) || {}; const jl = jcLineOf(c.j, r.material);
          return '<tr' + (k === 0 ? ' class="bomfirst"' : '') + '>' + head +
            '<td><b>' + esc(r.material) + '</b> ' + esc(m.name || '') + '<div class="small muted">' + esc(jl.category || m.group || '') + ' · ' + esc(r.uom) + '</div></td><td class="num">' + (jl.norms != null ? esc(jl.norms) : '') + '</td>' +
            '<td class="num">' + qtyFmt(r.required) + '</td><td class="num">' + qtyFmt(r.resEff) + (r.kit > 1e-9 ? '<div class="small muted">kit ' + qtyFmt(r.kit) + '</div>' : '') + '</td>' +
            '<td class="nowrap' + (r.needDate && r.needDate < todayYmd() && r.resEff < r.needRest - 1e-9 ? ' late-txt' : '') + '">' + (r.needDate ? fmtD(r.needDate) : '<span class="muted">—</span>') + '<div class="small muted">' + esc((r.procs || []).join(', ')) + (r.procDate ? ' · runs ' + fmtD(r.procDate) : '') + '</div></td>' +
            '<td>' + esc(jl.supplier || '') + (mtCanVendor() && Math.max(0, r3(Math.max(0, r3(r.required - r.resEff)) - r.poOrdered)) > 1e-9 ? ' <a class="small" data-act="mt-vendor" data-jc="' + esc(c.j.no) + '" data-mat="' + esc(r.material) + '" title="Change the vendor (only the qty still to order)">✎ Change</a>' : '') + ((r.poNos || []).length ? '<div class="small muted">' + poLinks(r.poNos) + (r.poReceived > 0 ? ' · recd ' + qtyFmt(r.poReceived) : '') + '</div>' : '') + '</td>' +
            (() => { const tbo = Math.max(0, r3(r.required - r.resEff)); const pob = Math.max(0, r3(tbo - r.poOrdered)); const ib = Math.max(0, r3(r.required - r.issued));
              return '<td class="num">' + qtyFmt(tbo) + '</td>' +
                '<td class="num">' + qtyFmt(r.poOrdered) + '</td>' +
                '<td class="num' + (pob > 1e-9 ? ' late-txt' : '') + '"><b>' + qtyFmt(pob) + '</b></td>' +
                '<td class="num">' + qtyFmt(r.issued) + '</td><td class="num">' + qtyFmt(ib) + '</td>'; })() +
            '<td>' + mtChip(r) + '</td></tr>'; }).join('');
      }).join('') : '<tr><td colspan="13" class="empty">' + (MTK_UI.f === 'stuck' ? 'Nothing is stuck' : 'No open job cards') + '</td></tr>') + '</table></div>';
    const m = setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'mtf') { MTK_UI.f = e.detail; VIEWS.mattrack.render(); } });
    const qi = $('#mtQ'); if (qi) qi.addEventListener('input', () => { MTK_UI.q = qi.value; const pos = qi.selectionStart; VIEWS.mattrack.render(); const q2 = $('#mtQ'); if (q2) { q2.focus(); q2.setSelectionRange(pos, pos); } });
  }
};
/* Change the vendor of a job card item that still has to be ordered (POB > 0). Only for whom Access gives the right
   "Material Tracking: change the vendor…" (Approvals group). The job card line's supplier changes, so Net Requirement
   and the next PO go to the new vendor; POs already raised stay as they are. */
const mtCanVendor = () => isSuperAdmin() || can('mt_vendor', 'edit');
ACTIONS['mt-vendor'] = el => {
  if (!mtCanVendor()) { flash('You do not have the right to change the vendor here (Access › Approvals).', 'err'); return; }
  const j = jcBy(el.dataset.jc); if (!j) return; const mat = el.dataset.mat; const m = matBy(mat) || {};
  const lines = (j.lines || []).filter(l => norm((matBy(l.material) || {}).code || l.material) === norm(mat)); if (!lines.length) return;
  const cur = lines[0].supplier || '';
  const vendors = Array.from(new Set(Store.all('vendors').filter(v => v.active !== false).map(v => String(v.name || '').trim()).filter(Boolean))).sort();
  formDialog('Change vendor · ' + j.no + ' · ' + (m.code || mat), [
    { k: 'x', type: 'html', value: '<div class="small muted">' + esc(m.name || '') + ' — now: <b>' + esc(cur || 'no vendor') + '</b>. Only what is still to be ordered moves; POs already raised stay with their vendor.</div>' },
    { k: 'v', l: 'New vendor', type: 'select', options: [''].concat(vendors), value: cur, req: true },
    { k: 'why', l: 'Why', type: 'textarea', req: true }], 'Change vendor', v => {
    if (!v.v) return 'Pick the vendor.'; if (norm(v.v) === norm(cur)) return 'That is the vendor already.';
    const nl = (j.lines || []).map(l => norm((matBy(l.material) || {}).code || l.material) === norm(mat) ? Object.assign({}, l, { supplier: v.v, supplier_was: l.supplier || '', supplier_by: ME.name, supplier_at: nowIso() }) : l);
    Store.put('job_cards', Object.assign({}, j, { lines: nl })); RES_CACHE.clear();
    audit('jc.vendor', j.no, (m.code || mat) + ': ' + (cur || '—') + ' → ' + v.v + ' · ' + v.why.trim());
    flash((m.code || mat) + ' on ' + esc(j.no) + ' now goes to ' + esc(v.v) + '.'); VIEWS.mattrack.render(); return '';
  });
};
ACTIONS['mt-open'] = el => { MTK_UI.open = MTK_UI.open === el.dataset.jc ? null : el.dataset.jc; VIEWS.mattrack.render(); };
ACTIONS['mt-close'] = () => { MTK_UI.open = null; VIEWS.mattrack.render(); };
ACTIONS['mt-book'] = () => { if (!isSuperAdmin()) return; const n = mtBookAll(); flash(n ? 'Reservations booked for ' + n + ' job card(s).' : 'Nothing to book.'); VIEWS.mattrack.render(); };
