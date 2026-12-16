/* Nexus 2.0 — Borrow: material taken from one job card for another, with a guaranteed way back.
   Rules agreed with the Super Admin:
   · A borrow is only allowed when the BORROWER has its own Approved PO still to come for that item,
     and never for more than that PO's pending quantity. That incoming PO is the repayment.
   · Only job cards planned AFTER the borrower can lend, the one planned last gives first.
     A job card with no Line Plan date can lend. A job card planned earlier is never touched.
   · A job card lends for a process only while that process's kit is BELOW the Settings percentage (40% by default).
   · A job card lends only its OWN reserve. Material it is itself holding on loan never moves on.
   · When the borrower's PO is received, the loans are repaid FIRST, the earliest-planned lender first,
     and only what is left over stays with the borrower.
   · Planning Head and Super Admin only, with a reason. Every move is in the log and the audit trail. */
'use strict';

const BRW_PCT = 40;                       // default; Settings → Borrow can change it
const BRW_UI = { f: 'open' };
const brwPct = () => { const v = num((typeof settings === 'function' ? settings() : {} || {}).borrow_kit_pct); return v > 0 ? v : BRW_PCT; };
const brwAll = () => Store.all('borrows');
const brwOpenList = () => brwAll().filter(b => b.status === 'Open');
const brwLeft = b => r3(num(b.qty) - num(b.settled));
const brwPlanOf = jc => { const j = jcBy(jc); return j && typeof mtPlanDate === 'function' ? mtPlanDate(j) : ''; };
// the day a job card needs one item: the earliest of the processes that use it, minus the lead time
function brwNeedOf(jc, code) {
  const j = jcBy(jc); if (!j || typeof mtNeedDate !== 'function') return '';
  let d = '';
  (j.lines || []).forEach(l => {
    if (norm((matBy(l.material) || {}).code || l.material) !== norm(code)) return;
    const nd = mtNeedDate(j, mtProcKey(l)); if (nd && (!d || nd < d)) d = nd;
  });
  return d || brwPlanOf(jc);
}
const brwCanDo = () => (typeof kitCanBreak === 'function' ? kitCanBreak() : isAdminRole());

// what this job card is owed back by others · what it still owes, because it is holding someone else's material
function brwOwed(jc, code) { return r3(brwOpenList().filter(b => norm(b.from_jc) === norm(jc) && norm(b.material) === norm(code)).reduce((a, b) => a + brwLeft(b), 0)); }
function brwOwes(jc, code) { return r3(brwOpenList().filter(b => norm(b.to_jc) === norm(jc) && norm(b.material) === norm(code)).reduce((a, b) => a + brwLeft(b), 0)); }
function brwLentOf(jc, code, proc) { return brwOpenList().filter(b => norm(b.from_jc) === norm(jc) && norm(b.material) === norm(code) && (proc == null || norm(b.process || '') === norm(proc))); }

// the borrower's own approved PO still to come: this is the only thing that makes a borrow repayable
function brwPoLines(jc, code) {
  const out = [];
  Store.all('purchase_orders').filter(p => !p.cancelled && p.approval === 'Approved').forEach(p => (p.lines || []).forEach((l, k) => {
    if (norm(l.material) !== norm(code) || norm(l.jc_no || '') !== norm(jc)) return;
    const pen = poLinePending(p, l, k); if (pen <= 1e-9) return;
    out.push({ p, l, k, pen, rate: num(l.rate), exp: p.expected || '' });
  }));
  return out.sort((a, b) => String(a.exp || '9999-99-99').localeCompare(String(b.exp || '9999-99-99')));
}
function brwPoCap(jc, code) { return r3(Math.max(0, brwPoLines(jc, code).reduce((a, x) => a + x.pen, 0) - brwOwes(jc, code))); }

// what one process of a job card has already got: items fully covered out of every item of that process
function kitPctOf(j, proc) {
  const rows = kitProcRows(j).filter(r => norm(r.process) === norm(proc));
  if (!rows.length) return 0;
  return Math.round(rows.filter(r => r.short <= 1e-9).length * 100 / rows.length);
}
// the rate the lender's own material was bought at, for costing
function brwRateOf(jc, code) {
  let rate = 0, at = '';
  Store.all('purchase_orders').filter(p => !p.cancelled).forEach(p => (p.lines || []).forEach(l => {
    if (norm(l.material) !== norm(code) || norm(l.jc_no || '') !== norm(jc)) return;
    if (!at || String(p.at || '') > at) { at = String(p.at || ''); rate = num(l.rate); }
  }));
  return rate;
}

// every job card that may lend this item to this borrower, the one planned last first
function brwDonorRows(code, borrowerJc) {
  const A = mtAll(); const k = norm(code); const pct = brwPct(); const out = [];
  const me = (A.byMat[k] || []).find(r => norm(r.jc) === norm(borrowerJc));
  (A.byMat[k] || []).forEach(r => {
    if (norm(r.jc) === norm(borrowerJc)) return;
    const dMe = me ? (me.needDate || me.plan || '') : '', dIt = r.needDate || r.plan || '';
    // a job card that needs this item before the borrower does is never robbed
    if (me && !((dIt || '9999-99-99') > (dMe || '9999-99-99') || (dIt === dMe && mtOrder(r, me) > 0))) return;
    let left = r3(Math.max(0, num(r.resEff) - brwOwes(r.jc, code)));     // its own reserve only, not what it owes
    if (left <= 1e-9) return;
    kitProcRows(r.j).filter(x => norm(x.code) === k && num(x.reserved) > 1e-9)
      .forEach(x => {
        if (left <= 1e-9) return;
        if (kitPctOf(r.j, x.process) >= pct) return;                     // that process's kit is already at the limit or above: it is not robbed
        const t = r3(Math.min(num(x.reserved), left)); if (t <= 1e-9) return;
        left = r3(left - t); out.push({ jc: r.jc, j: r.j, plan: r.plan, need: r.needDate || r.plan || '', process: x.process, qty: t });
      });
  });
  // the one that needs it last gives first
  return out.sort((a, b) => String(b.need || '0').localeCompare(String(a.need || '0')) || mtOrder({ j: b.j, plan: b.plan }, { j: a.j, plan: a.plan }));
}

// every other job card that holds this item but cannot lend it (or not all of it), with the rule that stops it —
// the same checks brwDonorRows makes, in the same order, so the screen says exactly why
function brwWhyNot(code, borrowerJc) {
  const A = mtAll(); const k = norm(code); const pct = brwPct(); const out = [];
  const me = (A.byMat[k] || []).find(r => norm(r.jc) === norm(borrowerJc));
  const dMe = me ? (me.needDate || me.plan || '') : '';
  const given = {}; brwDonorRows(code, borrowerJc).forEach(d => { given[norm(d.jc)] = (given[norm(d.jc)] || 0) + d.qty; });
  (A.byMat[k] || []).forEach(r => {
    if (norm(r.jc) === norm(borrowerJc)) return;
    const locked = num(r.kit), free = num(r.resEff), owes = brwOwes(r.jc, code);
    const held = r3(locked + free); if (held <= 1e-9) return;
    const can = r3(given[norm(r.jc)] || 0); const left = r3(held - can); if (left <= 1e-9) return;
    const when = (r.procDate || r.plan) ? (r.procs && r.procs[0] ? r.procs[0] + ' · ' : '') + fmtD(r.procDate || r.plan) : 'not planned';
    const dIt = r.needDate || r.plan || '';
    let why;
    if (me && !((dIt || '9999-99-99') > (dMe || '9999-99-99') || (dIt === dMe && mtOrder(r, me) > 0)))
      why = 'needs it first — planned ' + ((r.procDate || r.plan) ? 'on ' + fmtD(r.procDate || r.plan) : '') + ', before ' + borrowerJc + ((me.procDate || me.plan) ? ' (' + fmtD(me.procDate || me.plan) + ')' : '');
    else if (free - owes <= 1e-9 && locked > 1e-9) why = 'locked with the Reserve button';
    else if (free - owes <= 1e-9) why = 'what it holds is itself borrowed';
    else {
      const procs = kitProcRows(r.j).filter(x => norm(x.code) === k && num(x.reserved) > 1e-9);
      const hi = procs.map(x => ({ p: x.process, pct: kitPctOf(r.j, x.process) })).filter(x => x.pct >= pct);
      why = hi.length ? 'its ' + hi.map(x => x.p + ' kit is ' + Math.round(x.pct) + '%').join(', ') + ' — borrowing only below ' + pct + '%'
        : (locked > 1e-9 ? 'the rest is locked with the Reserve button' : 'not needed — enough came from others');
    }
    out.push({ jc: r.jc, j: r.j, held: left, when, why });
  });
  return out;
}

// how much of `want` can be borrowed for this job card, and from where
function brwPlanFor(j, code, want) {
  const cap = brwPoCap(j.no, code); const po = brwPoLines(j.no, code)[0] || null;
  const out = { cap, po, from: [], add: 0, why: '' };
  if (want <= 1e-9) return out;
  if (cap <= 1e-9) { out.why = po ? 'already borrowed against this PO' : 'no approved PO pending for ' + j.no; return out; }
  let left = r3(Math.min(want, cap));
  brwDonorRows(code, j.no).forEach(d => {
    if (left <= 1e-9) return; const t = r3(Math.min(d.qty, left)); if (t <= 1e-9) return;
    left = r3(left - t); out.from.push({ jc: d.jc, process: d.process, plan: d.plan, qty: t });
  });
  out.add = r3(out.from.reduce((a, x) => a + x.qty, 0));
  if (!out.add) out.why = 'no job card planned later can spare it';
  return out;
}

// write the loan: the lender's reserve goes down, the borrower's goes up, and the entry says how it comes back
function brwMake(j, code, uom, from, reason) {
  const po = brwPoLines(j.no, code)[0] || null; const made = [];
  from.forEach(f => {
    const d = jcBy(f.jc); if (!d) return; let need = f.qty;
    for (let i = (d.lines || []).length - 1; i >= 0 && need > 1e-9; i--) {
      const dl = d.lines[i];
      if (norm((matBy(dl.material) || {}).code || dl.material) !== norm(code)) continue;
      if (f.process && norm(kitProcKey(dl)) !== norm(f.process)) continue;
      const cut = r3(Math.min(num(dl.reserved), need)); if (cut <= 1e-9) continue;
      dl.reserved = r3(num(dl.reserved) - cut); need = r3(need - cut);
    }
    Store.put('job_cards', d);
    const b = Store.put('borrows', {
      id: uid(), no: nextNo('borrows', 'BRW'), at: nowIso(), by: ME.name, reason: reason || '',
      from_jc: f.jc, from_article: d.article || '', to_jc: j.no, to_article: j.article || '',
      material: code, uom: uom || '', process: f.process || '', qty: r3(f.qty - need), settled: 0,
      from_rate: brwRateOf(f.jc, code), settle_rate: 0,
      po_no: po ? po.p.no : '', po_id: po ? po.p.id : '', po_rate: po ? po.rate : 0, po_expected: po ? po.exp : '',
      from_plan: brwNeedOf(f.jc, code) || brwPlanOf(f.jc), to_plan: brwNeedOf(j.no, code) || brwPlanOf(j.no), status: 'Open', settles: []
    });
    made.push(b);
    audit('borrow.make', b.no, f.jc + ' → ' + j.no + ' · ' + code + ' ' + qtyFmt(b.qty) + (po ? ' · back on ' + po.p.no : '') + ' · ' + (reason || ''));
  });
  return made;
}

/* ---- settlement: the borrower's own GRN pays the loans back first ---- */
function brwSettleFromGrn(g) {
  const used = {}; const touched = new Map(); const done = [];
  const p = g.po_id ? Store.get('purchase_orders', g.po_id) : null;
  (g.lines || []).forEach((l, i) => {
    if (!l.jc_no || num(l.accepted) <= 1e-9) return;
    let left = num(l.accepted);
    const rate = p && p.lines && p.lines[l.po_line] ? num(p.lines[l.po_line].rate) : 0;
    brwOpenList().filter(b => norm(b.to_jc) === norm(l.jc_no) && norm(b.material) === norm(l.material))
      .sort((a, b) => String(a.from_plan || brwPlanOf(a.from_jc) || '9999-99-99').localeCompare(String(b.from_plan || brwPlanOf(b.from_jc) || '9999-99-99')))
      .forEach(b => {
        if (left <= 1e-9) return;
        const t = r3(Math.min(brwLeft(b), left)); if (t <= 1e-9) return;
        const d = touched.get(norm(b.from_jc)) || jcBy(b.from_jc);
        if (d && d.status !== 'Closed' && d.status !== 'Cancelled') {
          let add = t;
          (d.lines || []).forEach(dl => {
            if (add <= 1e-9 || norm((matBy(dl.material) || {}).code || dl.material) !== norm(b.material)) return;
            const q = r3(Math.min(Math.max(0, num(dl.required) - num(dl.reserved)), add));
            if (q <= 1e-9) return; dl.reserved = r3(num(dl.reserved) + q); add = r3(add - q);
          });
          touched.set(norm(d.no), d);
        }
        b.settled = r3(num(b.settled) + t); b.settle_rate = rate || num(b.settle_rate);
        (b.settles = b.settles || []).push({ at: nowIso(), by: ME.name, qty: t, grn_no: g.no, rate });
        if (brwLeft(b) <= 1e-9) { b.status = 'Settled'; b.settled_at = nowIso(); }
        Store.put('borrows', b); done.push(b.no + ' · ' + b.from_jc + ' +' + qtyFmt(t));
        left = r3(left - t); used[i] = r3((used[i] || 0) + t);
      });
  });
  touched.forEach(d => Store.put('job_cards', d));
  if (done.length) { audit('borrow.settle', g.no, done.join(' · ')); RES_CACHE.clear(); }
  return used;
}

/* ---- a loan is never forgotten: the PO cannot be dropped, and a late one is chased ---- */
function brwOnPo(poNo) { return brwOpenList().filter(b => norm(b.po_no || '') === norm(poNo)); }
function brwPoBlock(p) {
  const open = brwOnPo(p.no); if (!open.length) return '';
  return open.map(b => b.no + ' · ' + b.material + ' ' + qtyFmt(brwLeft(b)) + ' back to ' + b.from_jc).join(', ');
}
// the PO was dropped anyway: the lender has to buy it again, and Purchase is told at once
function brwBreakOnPo(p, why) {
  brwOnPo(p.no).forEach(b => {
    b.status = 'Broken'; b.closed_at = nowIso(); b.closed_by = ME.name; b.closed_why = why || (p.no + ' dropped');
    Store.put('borrows', b);
    audit('borrow.broken', b.no, p.no + ' · ' + b.material + ' ' + qtyFmt(brwLeft(b)) + ' will not come back to ' + b.from_jc + ' · ' + (why || ''));
    autoTask('Buy again for ' + b.from_jc + ' — ' + b.material + ' ' + qtyFmt(brwLeft(b)) + ' (lent to ' + b.to_jc + ', ' + p.no + ' dropped)',
      autoDoer('borrow_lost', 'PURCHASE'), 0, { kind: 'borrow_lost', brw_id: b.id, party: b.from_jc, ref: b.no }, 'Borrow');
  });
  RES_CACHE.clear();
}
function brwRun() {
  if (typeof autoTask !== 'function') return;
  const today = todayYmd(); const soon = ymdOf(new Date(Date.now() + (typeof KIT_LEAD_DAYS === 'number' ? KIT_LEAD_DAYS : 7) * 86400000));
  const tasks = Store.all('checklist');
  const has = (kind, id) => tasks.some(t => t.kind === kind && t.brw_id === id && !(t.done && t.done.once));
  brwOpenList().forEach(b => {
    if (b.po_expected && b.po_expected < today && !has('borrow_late', b.id))
      autoTask('Vendor late and ' + b.from_jc + ' is waiting — ' + b.material + ' ' + qtyFmt(brwLeft(b)) + ' on ' + b.po_no + ' (due ' + fmtD(b.po_expected) + ')',
        autoDoer('borrow_late', 'PURCHASE'), 0, { kind: 'borrow_late', brw_id: b.id, party: b.from_jc, ref: b.no }, 'Borrow');
    const pl = b.from_plan || brwPlanOf(b.from_jc);
    if (pl && pl <= soon && !has('borrow_due', b.id))
      autoTask(b.from_jc + ' runs on ' + fmtD(pl) + ' and its ' + b.material + ' ' + qtyFmt(brwLeft(b)) + ' is still with ' + b.to_jc,
        autoDoer('borrow_due', 'PURCHASE'), 0, { kind: 'borrow_due', brw_id: b.id, party: b.from_jc, ref: b.no }, 'Borrow');
  });
  // the lender closed and the borrower does not need the material any more: it goes back to common stock
  brwOpenList().forEach(b => {
    const d = jcBy(b.from_jc); if (d && d.status !== 'Closed' && d.status !== 'Cancelled') return;
    const t = jcBy(b.to_jc); const stillNeeded = t && t.status !== 'Closed' && t.status !== 'Cancelled' &&
      (t.lines || []).some(l => norm((matBy(l.material) || {}).code || l.material) === norm(b.material) && num(l.required) > issuedToJc(t.no, b.material));
    b.status = 'Closed'; b.closed_at = nowIso(); b.closed_by = 'System';
    b.closed_why = stillNeeded ? b.from_jc + ' closed — the material stays with ' + b.to_jc : b.from_jc + ' closed and ' + b.to_jc + ' no longer needs it — free stock';
    Store.put('borrows', b); audit('borrow.close', b.no, b.closed_why);
    if (!stillNeeded && t) {
      let drop = brwLeft(b);
      (t.lines || []).forEach(l => {
        if (drop <= 1e-9 || norm((matBy(l.material) || {}).code || l.material) !== norm(b.material)) return;
        const q = r3(Math.min(num(l.reserved), drop)); if (q <= 1e-9) return; l.reserved = r3(num(l.reserved) - q); drop = r3(drop - q);
      });
      Store.put('job_cards', t);
    }
    RES_CACHE.clear();
  });
}

/* ---- actions ---- */
ACTIONS['brw-undo'] = el => {
  if (!brwCanDo()) { flash('Only the Planning Head or a Super Admin can undo a borrow.', 'err'); return; }
  const b = Store.get('borrows', el.dataset.id); if (!b || b.status !== 'Open') return;
  const t = jcBy(b.to_jc); const left = brwLeft(b);
  const held = t ? r3((t.lines || []).filter(l => norm((matBy(l.material) || {}).code || l.material) === norm(b.material)).reduce((a, l) => a + num(l.reserved), 0)) : 0;
  if (held < left - 1e-9) { flash(b.to_jc + ' has already used this material — it cannot be undone.', 'err'); return; }
  reasonDialog('Undo ' + b.no + ' · ' + b.material + ' ' + qtyFmt(left) + ' back to ' + b.from_jc, 'Undo borrow', why => {
    let move = left;
    (t.lines || []).forEach(l => { if (move <= 1e-9 || norm((matBy(l.material) || {}).code || l.material) !== norm(b.material)) return; const q = r3(Math.min(num(l.reserved), move)); if (q <= 1e-9) return; l.reserved = r3(num(l.reserved) - q); move = r3(move - q); });
    Store.put('job_cards', t);
    const d = jcBy(b.from_jc);
    if (d) { let add = left; (d.lines || []).forEach(l => { if (add <= 1e-9 || norm((matBy(l.material) || {}).code || l.material) !== norm(b.material)) return; const q = r3(Math.min(Math.max(0, num(l.required) - num(l.reserved)), add)); if (q <= 1e-9) return; l.reserved = r3(num(l.reserved) + q); add = r3(add - q); }); Store.put('job_cards', d); }
    b.status = 'Cancelled'; b.closed_at = nowIso(); b.closed_by = ME.name; b.closed_why = why; Store.put('borrows', b);
    audit('borrow.undo', b.no, b.to_jc + ' → ' + b.from_jc + ' · ' + b.material + ' ' + qtyFmt(left) + ' · ' + why);
    RES_CACHE.clear(); flash(esc(b.no) + ' undone — ' + esc(b.material) + ' is back with ' + esc(b.from_jc) + '.'); VIEWS.kits.render();
  }, true);
};
ACTIONS['brw-settle'] = el => {
  if (!isAdminRole()) { flash('Only a Super Admin can settle a borrow by hand.', 'err'); return; }
  const b = Store.get('borrows', el.dataset.id); if (!b || b.status !== 'Open') return;
  formDialog('Settle ' + b.no + ' by hand', [
    { k: 'a', l: 'Loan', type: 'static', value: b.from_jc + ' → ' + b.to_jc + ' · ' + b.material + ' ' + qtyFmt(brwLeft(b)) + ' ' + (b.uom || '') },
    { k: 'b', l: 'Note', type: 'static', value: 'This only closes the entry. No material is moved, so use it when ' + b.from_jc + ' has already got the material another way.' },
    { k: 'why', l: 'Reason', type: 'textarea', req: true }
  ], 'Settle', v => {
    b.status = 'Settled'; b.settled_at = nowIso(); b.settled_by = ME.name; b.manual = true; b.closed_why = v.why;
    (b.settles = b.settles || []).push({ at: nowIso(), by: ME.name, qty: brwLeft(b), grn_no: 'MANUAL', rate: 0 });
    b.settled = num(b.qty); Store.put('borrows', b);
    audit('borrow.manual_settle', b.no, b.from_jc + ' ← ' + b.to_jc + ' · ' + v.why);
    RES_CACHE.clear(); flash(esc(b.no) + ' settled by hand.'); VIEWS.kits.render(); return '';
  });
};
ACTIONS['brwf'] = () => {};

/* ---- the log ---- */
const brwChip = b => '<span class="st ' + ({ Open: 'Pending', Settled: 'Done', Cancelled: 'Waiting', Broken: 'Late', Closed: 'Waiting' })[b.status] + '">' + esc(b.status) + '</span>';
function brwHtml() {
  try { brwRun(); } catch (e) { console.error(e); }
  const today = todayYmd();
  let list = brwAll().slice().sort((a, b) => a.at < b.at ? 1 : -1);
  if (BRW_UI.f === 'open') list = list.filter(b => b.status === 'Open');
  else if (BRW_UI.f === 'late') list = list.filter(b => b.status === 'Open' && ((b.po_expected && b.po_expected < today) || (b.from_plan && b.from_plan <= today)) || b.status === 'Broken');
  const can = brwCanDo(), adm = isAdminRole();
  let h = '<div class="toolbar">' + kitTabs() + seg('brwf', [{ v: 'open', l: 'Open' }, { v: 'late', l: 'Needs attention' }, { v: 'all', l: 'All' }], BRW_UI.f) +
    '<span class="grow"></span><span class="small muted">Borrow blocked when the lender\'s process kit is over ' + brwPct() + '%</span></div>';
  h += '<div class="tbl-wrap"><table><tr><th>Borrow No</th><th>Date</th><th>From Job Card</th><th>Process</th><th>Item Code</th><th>Item Name</th><th>UOM</th><th class="num">Qty</th><th class="num">Rate</th><th>To Job Card</th><th>Lender needs it by</th><th>Back on PO</th><th>PO Expected</th><th class="num">PO Rate</th><th class="num">Settled</th><th class="num">Left</th><th>Status</th><th>Reason</th><th>By</th><th></th></tr>' +
    (list.length ? list.map(b => {
      const late = b.status === 'Open' && b.po_expected && b.po_expected < today;
      const due = b.status === 'Open' && b.from_plan && b.from_plan <= today;
      return '<tr><td><b>' + esc(b.no) + '</b></td><td>' + fmtD((b.at || '').slice(0, 10)) + '</td><td><b>' + esc(b.from_jc) + '</b></td><td>' + esc(b.process || '') + '</td><td><b>' + esc(b.material) + '</b></td><td>' + esc((matBy(b.material) || {}).name || '') + '</td><td>' + esc(b.uom || '') + '</td>' +
        '<td class="num">' + qtyFmt(b.qty) + '</td><td class="num">' + (num(b.from_rate) ? money(b.from_rate) : '') + '</td><td><b>' + esc(b.to_jc) + '</b></td>' +
        '<td class="' + (due ? 'late-txt' : '') + '">' + (b.from_plan ? fmtD(b.from_plan) : '—') + '</td><td>' + esc(b.po_no || '—') + '</td><td class="' + (late ? 'late-txt' : '') + '">' + (b.po_expected ? fmtD(b.po_expected) : '—') + '</td><td class="num">' + (num(b.po_rate) ? money(b.po_rate) : '') + '</td>' +
        '<td class="num">' + qtyFmt(b.settled) + '</td><td class="num"><b>' + qtyFmt(brwLeft(b)) + '</b></td><td>' + brwChip(b) + (late ? ' <span class="st Late">PO late</span>' : due ? ' <span class="st Late">lender running</span>' : '') + '</td>' +
        '<td>' + esc(b.reason || b.closed_why || '') + '</td><td>' + esc(b.by || '') + '</td>' +
        '<td class="nowrap">' + (b.status === 'Open' && can ? '<button class="btn sm ghost" data-act="brw-undo" data-id="' + esc(b.id) + '">Undo</button> ' : '') +
        (b.status === 'Open' && adm ? '<button class="btn sm ghost" data-act="brw-settle" data-id="' + esc(b.id) + '">Settle</button>' : '') + '</td></tr>';
    }).join('') : '<tr><td colspan="20" class="empty">No borrow yet</td></tr>') + '</table></div>';
  return h;
}
