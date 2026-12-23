/* Nexus 2.0 — order status for customers on WhatsApp.
   An admin's session writes a snapshot of every open job card (and those dispatched in the last 30 days) into table
   nx_order_status: brand, article, colour, qty, current FMS step and its planned time. The WhatsApp webhook (nx-wa-hook)
   reads only that table to answer a customer, and only for the brands whose CDB "WhatsApp numbers" list the sender.
   Written only when something changed; rows of job cards that left the list are removed. */
'use strict';

const WAS_KEY = 'nx_ordstatus_sig';
let WAS_BUSY = false;
function wasRows() {
  const since = Date.now() - 30 * 86400000; const out = [];
  Store.all('orders').forEach(o => {
    if (o.demo) return;
    jcInsts(o).forEach(j => {
      if (!j) return; const st = orderState(j);
      const lastDsp = (Store.all('dispatches') || []).filter(d => d.order_id === o.id && !d.cancelled).map(d => d.date || '').sort().pop() || '';
      if (!st.open && !(st.label === 'Dispatched' && lastDsp && new Date(lastDsp).getTime() >= since)) return;
      const l = j.line || {};
      out.push({ jc_no: String(l.jc_no || j.no || ''), order_no: String(o.no || ''), brand: String(o.customer_name || o.brand || ''), article: String(l.article || ''), colour: String(l.colour || ''),
        qty: num(l.qty) || null, step: st.cur ? st.cur.name : st.label, step_planned: st.cur && st.cur.planned ? new Date(st.cur.planned).toISOString() : null,
        status: st.label === 'Dispatched' ? 'Dispatched' : o.priority === 'On Hold' ? 'On hold' : st.late ? 'Late' : 'Open', late: !!st.late });
    });
  });
  return out.filter(r => r.jc_no && r.brand);
}
async function wasSync(force) {
  if (typeof CLOUD === 'undefined' || !CLOUD || typeof SB === 'undefined' || !SB || !ME || WAS_BUSY || !isAdminRole()) return;
  WAS_BUSY = true;
  try {
    const rows = wasRows(); const sig = JSON.stringify(rows.map(r => [r.jc_no, r.step, r.step_planned, r.status, r.qty, r.colour, r.article]));
    let old = ''; try { old = localStorage.getItem(WAS_KEY) || ''; } catch (e) { }
    if (force || sig !== old) {
      const now = new Date().toISOString(); const keep = new Set(rows.map(r => r.jc_no));
      for (let i = 0; i < rows.length; i += 300) { const { error } = await SB.from('nx_order_status').upsert(rows.slice(i, i + 300).map(r => Object.assign({}, r, { updated_at: now })), { onConflict: 'jc_no' }); if (error) throw error; }
      const { data: have } = await SB.from('nx_order_status').select('jc_no');
      const gone = (have || []).map(x => x.jc_no).filter(k => !keep.has(k));
      for (let i = 0; i < gone.length; i += 200) await SB.from('nx_order_status').delete().in('jc_no', gone.slice(i, i + 200));
      try { localStorage.setItem(WAS_KEY, sig); } catch (e) { }
    }
  } catch (e) { console.warn('order status sync', e.message || e); }
  WAS_BUSY = false;
}
setTimeout(() => wasSync(), 45000);
setInterval(() => wasSync(), 10 * 60000);
