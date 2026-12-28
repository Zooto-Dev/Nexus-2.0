/* Nexus 2.0 — "Select all" on approval lists: a tick box on every row that can be approved, a box in the header
   to tick them all, and "Approve selected (N)". Each ticked row is approved with the screen's own Approve, one after
   another, so every rule of that approval still applies (a row that fails a rule stays pending and says why).
   Rows whose approval needs something typed (a form or a reason) are not ticked — those are done one by one.
   Price Approval and Opening Stock have their own tick boxes. */
'use strict';
const BULK_ACTS = { 'bom-approve': 'BOM', 'iss-approve': 'issue', 'sadj-ok': 'stock adjustment', 'tkt-approve': 'ticket', 'vr-approve': 'vendor request' };
// the PO Approval list has View on each row; its Approve runs on the PO id
const BULK_VIRTUAL = { poapproval: { view: 'pa-view', act: 'pa-approve', label: 'PO', done: id => { const p = Store.get('purchase_orders', id); return !!p && p.approval !== 'Pending'; } } };
function bulkInject(root) {
  if (!root) return;
  const v = typeof curView === 'function' ? curView().v : '';
  const virt = BULK_VIRTUAL[v];
  root.querySelectorAll('table').forEach(t => {
    if (t.dataset.bulk || /\b(jckv|kv|sh|no-bulk)\b/.test(t.className) || t.querySelector('[data-prck], [data-osck]')) return;
    const rows = Array.from(t.rows);
    const pick = r => { const b = r.querySelector(Object.keys(BULK_ACTS).map(a => 'button[data-act="' + a + '"]').join(',')); if (b) return { btn: b, act: b.dataset.act };
      if (virt) { const vb = r.querySelector('[data-act="' + virt.view + '"]'); if (vb && vb.dataset.id) return { id: vb.dataset.id, act: virt.act, virt }; } return null; };
    const able = rows.filter(r => r.querySelector('td') && pick(r));
    if (able.length < 2) return;
    const hr = rows.find(r => r.querySelector('th') && !r.querySelector('td'));
    t.dataset.bulk = '1';
    rows.forEach(r => {
      const cell = document.createElement(r === hr || (r.querySelector('th') && !r.querySelector('td')) ? 'th' : 'td'); cell.className = 'bulk-c nofilter'; cell.style.width = '28px';
      if (r === hr) cell.innerHTML = '<input type="checkbox" class="bulk-all" title="Select all">';
      else if (r.querySelector('td') && pick(r)) { const ck = document.createElement('input'); ck.type = 'checkbox'; ck.className = 'bulk-ck'; r._bulk = pick(r); cell.appendChild(ck); }
      r.insertBefore(cell, r.firstChild);
    });
    const kind = (able[0]._bulk && (able[0]._bulk.virt ? able[0]._bulk.virt.label : BULK_ACTS[able[0]._bulk.act])) || 'item';
    const bar = document.createElement('div'); bar.className = 'toolbar bulk-bar';
    bar.innerHTML = '<label class="chip"><input type="checkbox" class="bulk-all"> Select all (' + able.length + ')</label><button class="btn primary bulk-go" disabled>Approve selected (0)</button><span class="small muted bulk-msg"></span>';
    const host = t.closest('.tbl-wrap') || t; host.parentNode.insertBefore(bar, host);
    const sync = () => { const n = t.querySelectorAll('.bulk-ck:checked').length; const g = bar.querySelector('.bulk-go'); g.disabled = !n; g.textContent = 'Approve selected (' + n + ')'; const all = n && n === t.querySelectorAll('.bulk-ck').length; bar.querySelectorAll('.bulk-all').forEach(x => { x.checked = all; }); t.querySelectorAll('.bulk-all').forEach(x => { x.checked = all; }); };
    const setAll = on => { t.querySelectorAll('.bulk-ck').forEach(c => { if (c.closest('tr').style.display !== 'none') c.checked = on; }); sync(); };
    t.addEventListener('change', e => { if (e.target.classList.contains('bulk-all')) setAll(e.target.checked); else if (e.target.classList.contains('bulk-ck')) sync(); });
    bar.addEventListener('change', e => { if (e.target.classList.contains('bulk-all')) setAll(e.target.checked); });
    bar.querySelector('.bulk-go').addEventListener('click', async ev => {
      const go = ev.currentTarget; const sel = Array.from(t.querySelectorAll('.bulk-ck:checked')).map(c => c.closest('tr')._bulk).filter(Boolean);
      if (!sel.length || !confirm('Approve ' + sel.length + ' ' + kind + (sel.length > 1 ? 's' : '') + ' together?')) return;
      go.disabled = true; window.NX_BULK = true; let ok = 0; const left = []; const dlgBefore = document.querySelectorAll('.dlg-back').length;
      for (let i = 0; i < sel.length; i++) {
        const s = sel[i]; go.textContent = 'Approving ' + (i + 1) + ' of ' + sel.length + '…';
        const fn = ACTIONS[s.act]; if (!fn) continue;
        try { await fn(s.btn || { dataset: { id: s.id }, disabled: false, classList: { add() { }, remove() { } } }); } catch (e) { console.error(e); }
        if (document.querySelectorAll('.dlg-back').length > dlgBefore) { left.push('the rest — this approval asks for details, finish the open box, then approve the others one by one'); break; }
        if (s.virt ? s.virt.done(s.id) : true) ok++; else left.push(s.id ? (Store.get('purchase_orders', s.id) || {}).no || s.id : '');
        await new Promise(r => setTimeout(r, 60));
      }
      window.NX_BULK = false;
      audit('approve.bulk', kind, ok + ' approved together' + (left.length ? ' · not approved: ' + left.filter(Boolean).join(', ') : ''));
      if (typeof route === 'function') route();
      flash(ok + ' ' + kind + (ok === 1 ? '' : 's') + ' approved.' + (left.filter(Boolean).length ? ' Not approved: ' + esc(left.filter(Boolean).join(', ')) + ' (see the message on each).' : ''), left.length ? 'err' : '');
    });
  });
}
