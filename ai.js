/* Nexus 2.0 — AI: Ask Nexus (questions on live data) and Read Bill (bill / invoice photo or PDF → fields).
   Only users ticked by the Super Admin (settings.ai_users) see it; the AI key stays in the nx-ai Edge Function. */
'use strict';
function aiOk() { return typeof ME !== 'undefined' && !!ME && (isSuperAdmin() || ((settings() || {}).ai_users || []).includes(ME.id)); }
const AI_UI = { tab: 'ask', chat: [], busy: false, bill: null, file: null, err: '' };
function aiTasksText() {
  try {
    const since = Date.now() - 7 * 86400000;
    return allTasks().filter(t => !t.done || (t.actual && +t.actual >= since)).slice(0, 700).map(t => {
      const stt = t.done ? (t.late ? 'Done late' : 'Done') : (t.late ? 'Late' : 'Pending');
      return [t.src, t.task, t.ref, t.party, t.doer, t.planned ? fmtDT(t.planned) : '', t.actual ? fmtDT(t.actual) : '', stt, t.delay || ''].map(x => String(x == null ? '' : x).replace(/[\t\n]/g, ' ')).join('\t');
    }).join('\n');
  } catch (e) { return ''; }
}
async function aiCall(body) {
  const { data, error } = await SB.functions.invoke('nx-ai', { body });
  if (error) { let m = error.message; try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch (e) { /* no body */ } throw new Error(m); }
  if (data && data.error) throw new Error(data.error);
  return data;
}
function aiMd(s) {   // tiny markdown: tables, bold, line breaks (escaped first)
  const lines = esc(s || '').split('\n'); let h = '', tbl = [];
  const flush = () => { if (!tbl.length) return; const rows = tbl.filter(r => !/^\|?\s*:?-{2,}/.test(r)); h += '<div class="tbl-wrap"><table class="bomflat nopage nofilter">' + rows.map((r, i) => '<tr>' + r.replace(/^\||\|$/g, '').split('|').map(c => (i ? '<td>' : '<th>') + c.trim() + (i ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table></div>'; tbl = []; };
  lines.forEach(l => { if (/^\s*\|.*\|\s*$/.test(l)) { tbl.push(l.trim()); return; } flush(); h += (l.trim() ? l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#+\s*/, '') : '') + '<br>'; });
  flush(); return h;
}
VIEWS.asknexus = {
  mod: 'tasks', render() {
    if (!aiOk()) { setMain('<div class="panel empty">AI access is not given to you. Ask the Super Admin.</div>'); return; }
    const tabs = [{ v: 'ask', l: 'Ask Nexus' }, { v: 'bill', l: 'Read Bill' }].concat(isSuperAdmin() ? [{ v: 'access', l: 'AI Access' }] : []);
    let h = subTitle('Ask Nexus', 'AI on live Nexus data · read only') + '<div class="toolbar">' + seg('aitab', tabs, AI_UI.tab) + '</div>';
    if (AI_UI.tab === 'ask') {
      h += '<div class="panel" style="max-width:900px">' + (AI_UI.chat.length ? AI_UI.chat.map(m => '<div style="margin:8px 0;padding:8px 10px;border-radius:8px;background:' + (m.role === 'user' ? 'var(--bg2,#eef3ff)' : 'transparent') + '"><div class="small muted">' + (m.role === 'user' ? esc(ME.name) : 'Nexus AI') + '</div>' + (m.role === 'user' ? esc(m.text) : aiMd(m.text)) + '</div>').join('')
        : '<div class="muted">Ask anything about orders, POs, GRNs, job cards, BOMs, stock, tasks and delays. Examples: "Which POs of Chhaya are pending?" · "Snitch ke kitne orders late hain?" · "PO-0123 ka material aaya kya?"</div>') +
        (AI_UI.busy ? '<div class="muted">Thinking…</div>' : '') +
        '<div class="row" style="gap:6px;margin-top:10px"><textarea id="aiQ" rows="2" style="flex:1" placeholder="Type your question…"' + (AI_UI.busy ? ' disabled' : '') + '></textarea><button class="btn primary" data-act="ai-ask"' + (AI_UI.busy ? ' disabled' : '') + '>Ask</button>' + (AI_UI.chat.length ? '<button class="btn" data-act="ai-clear">Clear</button>' : '') + '</div></div>';
    } else if (AI_UI.tab === 'bill') {
      h += '<div class="panel" style="max-width:1100px"><div class="row" style="gap:8px;align-items:center"><input type="file" id="aiBill" accept="application/pdf,image/png,image/jpeg,image/webp"><button class="btn primary" data-act="ai-bill"' + (AI_UI.busy ? ' disabled' : '') + '>Read bill</button>' +
        (AI_UI.file ? '<button class="btn" data-act="ai-bill-better"' + (AI_UI.busy ? ' disabled' : '') + '>Read again (better)</button>' : '') + '</div>' +
        (AI_UI.busy ? '<div class="muted" style="margin-top:8px">Reading the bill…</div>' : '') + (AI_UI.err ? '<div class="late-txt" style="margin-top:8px">' + esc(AI_UI.err) + '</div>' : '') + aiBillView(AI_UI.bill) + '</div>';
    } else {
      const sel = new Set((settings().ai_users || []));
      const us = Store.all('users').filter(u => u.active !== false).sort((a, b) => (a.name || '') < (b.name || '') ? -1 : 1);
      h += '<div class="panel" style="max-width:700px"><div class="muted small">Ticked users get Ask Nexus and Read Bill. The Super Admin always has it. AI users can read all Nexus data through it, so give it only to trusted people.</div>' +
        '<div class="tbl-wrap"><table class="bomflat nopage"><tr><th></th><th>Name</th><th>Department</th><th>Designation</th></tr>' +
        us.map(u => '<tr><td><input type="checkbox" class="ai-u" value="' + esc(u.id) + '"' + (sel.has(u.id) ? ' checked' : '') + '></td><td>' + esc(u.name || '') + '</td><td>' + esc(u.department || '') + '</td><td>' + esc(u.designation || '') + '</td></tr>').join('') + '</table></div>' +
        '<button class="btn primary" data-act="ai-access-save">Save</button></div>';
    }
    setMain(h);
    onSeg(e => { if (e.target.dataset.seg === 'aitab') { AI_UI.tab = e.detail; VIEWS.asknexus.render(); } });
    const q = $('#aiQ'); if (q) { q.focus(); q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ACTIONS['ai-ask'](); } }); }
  }
};
function aiBillView(b) {
  if (!b) return '';
  const vs = Store.all('vendors'); const g = String(b.vendor_gstin || '').toUpperCase().replace(/\s/g, '');
  const ven = (g && vs.find(v => String(v.gstin || '').toUpperCase() === g)) || vs.find(v => norm(v.name) === norm(b.vendor_name || ''));
  const po = b.po_no ? Store.all('purchase_orders').find(p => norm(p.no) === norm(b.po_no) || norm(p.no).endsWith(norm(b.po_no))) : null;
  const n = x => x == null || x === '' ? '' : money(num(x));
  return '<div style="margin-top:12px"><table class="bomflat nopage nofilter"><tr><th>Vendor</th><td>' + esc(b.vendor_name || '') + (ven ? ' <span class="st Done">In Nexus: ' + esc(ven.name) + '</span>' : ' <span class="st Late">Not in vendor master</span>') + '</td></tr>' +
    '<tr><th>GSTIN</th><td>' + esc(b.vendor_gstin || '') + (ven && ven.gst_status && ven.gst_status !== 'Active' ? ' <span class="st Late">GST ' + esc(ven.gst_status) + '</span>' : '') + '</td></tr>' +
    '<tr><th>Bill no.</th><td>' + esc(b.bill_no || '') + '</td></tr><tr><th>Bill date</th><td>' + esc(b.bill_date ? fmtD(b.bill_date) : '') + '</td></tr>' +
    '<tr><th>PO no.</th><td>' + esc(b.po_no || '') + (b.po_no ? (po ? ' <span class="st Done">' + esc(po.no) + ' · ' + esc(po.vendor || '') + '</span>' : ' <span class="st Late">PO not found</span>') : '') + '</td></tr></table>' +
    '<div class="tbl-wrap" style="margin-top:8px"><table class="bomflat nopage"><tr><th>#</th><th>Description</th><th>HSN</th><th class="num">Qty</th><th>UOM</th><th class="num">Rate</th><th class="num">GST %</th><th class="num">Amount</th></tr>' +
    (b.lines || []).map((l, i) => '<tr><td class="num">' + (i + 1) + '</td><td>' + esc(l.description || '') + '</td><td>' + esc(l.hsn || '') + '</td><td class="num">' + esc(l.qty == null ? '' : l.qty) + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + n(l.rate) + '</td><td class="num">' + esc(l.gst_pct == null ? '' : l.gst_pct) + '</td><td class="num">' + n(l.amount) + '</td></tr>').join('') +
    '</table></div><table class="bomflat nopage nofilter" style="margin-top:8px"><tr><th>Taxable</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Freight</th><th>Total</th></tr><tr><td class="num">' + n(b.taxable) + '</td><td class="num">' + n(b.cgst) + '</td><td class="num">' + n(b.sgst) + '</td><td class="num">' + n(b.igst) + '</td><td class="num">' + n(b.freight) + '</td><td class="num"><b>' + n(b.total) + '</b></td></tr></table>' +
    ((b.unclear || []).length ? '<div class="late-txt small" style="margin-top:6px">Not clear on the bill: ' + esc(b.unclear.join(', ')) + '</div>' : '') +
    '<div class="small muted" style="margin-top:6px">Read by AI — check against the bill before entering it.</div><button class="btn" style="margin-top:6px" data-act="ai-bill-copy">Copy as text</button></div>';
}
ACTIONS['ai-ask'] = async () => {
  const q = ($('#aiQ') || {}).value || ''; if (!q.trim() || AI_UI.busy) return;
  const history = AI_UI.chat.slice(-6);
  AI_UI.chat.push({ role: 'user', text: q.trim() }); AI_UI.busy = true; VIEWS.asknexus.render();
  try { const r = await aiCall({ action: 'ask', question: q.trim(), history, tasks: aiTasksText() }); AI_UI.chat.push({ role: 'assistant', text: r.answer || '' }); }
  catch (e) { AI_UI.chat.push({ role: 'assistant', text: 'Error: ' + e.message }); }
  AI_UI.busy = false; if (curView().v === 'asknexus') VIEWS.asknexus.render();
};
ACTIONS['ai-clear'] = () => { AI_UI.chat = []; VIEWS.asknexus.render(); };
async function aiReadBill(better) {
  const inp = $('#aiBill'); const f = inp && inp.files && inp.files[0];
  if (f) {
    if (f.size > 10 * 1024 * 1024) { AI_UI.err = 'File is larger than 10 MB.'; VIEWS.asknexus.render(); return; }
    const b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(f); });
    AI_UI.file = { data: b64, media_type: f.type === 'image/jpg' ? 'image/jpeg' : f.type, name: f.name };
  }
  if (!AI_UI.file) { AI_UI.err = 'Choose a bill (PDF, JPG or PNG) first.'; VIEWS.asknexus.render(); return; }
  AI_UI.busy = true; AI_UI.err = ''; AI_UI.bill = null; VIEWS.asknexus.render();
  try { const r = await aiCall({ action: 'bill', data: AI_UI.file.data, media_type: AI_UI.file.media_type, better: !!better }); AI_UI.bill = r.bill; }
  catch (e) { AI_UI.err = e.message; }
  AI_UI.busy = false; if (curView().v === 'asknexus') VIEWS.asknexus.render();
}
ACTIONS['ai-bill'] = () => aiReadBill(false);
ACTIONS['ai-bill-better'] = () => aiReadBill(true);
ACTIONS['ai-bill-copy'] = () => {
  const b = AI_UI.bill; if (!b) return;
  const t = ['Vendor: ' + (b.vendor_name || ''), 'GSTIN: ' + (b.vendor_gstin || ''), 'Bill no.: ' + (b.bill_no || ''), 'Bill date: ' + (b.bill_date || ''), 'PO no.: ' + (b.po_no || ''), '', 'Description\tHSN\tQty\tUOM\tRate\tGST %\tAmount']
    .concat((b.lines || []).map(l => [l.description, l.hsn, l.qty, l.uom, l.rate, l.gst_pct, l.amount].map(x => x == null ? '' : x).join('\t'))).concat(['', 'Total: ' + (b.total == null ? '' : b.total)]).join('\n');
  navigator.clipboard.writeText(t).then(() => flash('Copied.'), () => flash('Copy failed.', 'err'));
};
ACTIONS['ai-access-save'] = () => {
  if (!isSuperAdmin()) return;
  const ids = $$('.ai-u').filter(x => x.checked).map(x => x.value);
  const s = Object.assign({}, settings(), { ai_users: ids }); Store.setSettings(s);
  audit('settings.ai_access', 'AI access', ids.map(id => (Store.get('users', id) || {}).name || id).join(', ') || '(none)');
  flash('AI access saved.'); VIEWS.asknexus.render();
};
