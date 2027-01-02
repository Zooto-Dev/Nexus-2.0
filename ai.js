/* Nexus 2.0 — AI: Ask Nexus chat (a small popup at the bottom right, on every screen) and bill reading in Gate Entry.
   Only users ticked by the Super Admin (settings.ai_users) see them; the AI key stays in the nx-ai Edge Function. */
'use strict';
function aiOk() { return typeof ME !== 'undefined' && !!ME && (isSuperAdmin() || ((settings() || {}).ai_users || []).includes(ME.id)); }
const AIX = { open: false, chat: [], busy: false };
try { const s = JSON.parse(sessionStorage.getItem('nx_ai_chat') || '[]'); if (Array.isArray(s)) AIX.chat = s.slice(-30); } catch (e) { /* no storage */ }
const aiSave = () => { try { sessionStorage.setItem('nx_ai_chat', JSON.stringify(AIX.chat.slice(-30))); } catch (e) { /* no storage */ } };
function aiTasksText() {
  try {
    const since = Date.now() - 14 * 86400000;
    return allTasks().filter(t => !t.done || (t.actual && +t.actual >= since)).slice(0, 3000).map(t => {
      const stt = t.done ? (t.late ? 'Done late' : 'Done') : (t.late ? 'Late' : 'Pending');
      return [t.src, t.task, t.ref, t.party, t.doer, t.planned ? fmtDT(t.planned) : '', t.actual ? fmtDT(t.actual) : '', stt, t.delay || ''].map(x => String(x == null ? '' : x).replace(/[\t\n]/g, ' ')).join('\t');
    }).join('\n');
  } catch (e) { return ''; }
}
async function aiCall(body, fn) {   // fn: the Edge Function; nx-ai by default, nx-bill for the gate's own bill reading
  const { data, error } = await SB.functions.invoke(fn || 'nx-ai', { body });
  if (error) { let m = error.message; try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch (e) { /* no body */ } throw new Error(m); }
  if (data && data.error) throw new Error(data.error);
  return data;
}
function aiMd(s) {   // small markdown: tables, bold, bullets, line breaks (escaped first)
  const lines = esc(s || '').split('\n'); let h = '', tbl = [];
  const inl = t => t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const flush = () => { if (!tbl.length) return; const rows = tbl.filter(r => !/^\|?\s*:?-{2,}/.test(r)); h += '<div class="anx-tbl"><table>' + rows.map((r, i) => '<tr>' + r.replace(/^\||\|$/g, '').split('|').map(c => (i ? '<td>' : '<th>') + inl(c.trim()) + (i ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table></div>'; tbl = []; };
  lines.forEach(l => {
    if (/^\s*\|.*\|\s*$/.test(l)) { tbl.push(l.trim()); return; } flush();
    if (/^\s*[-*•]\s+/.test(l)) h += '<div class="anx-li">' + inl(l.replace(/^\s*[-*•]\s+/, '')) + '</div>';
    else if (/^#+\s/.test(l)) h += '<div class="anx-h">' + inl(l.replace(/^#+\s*/, '')) + '</div>';
    else h += l.trim() ? '<p>' + inl(l) + '</p>' : '';
  });
  flush(); return h;
}
const AI_SPARK = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.3 6.2 6.2 2.3-6.2 2.3L12 19l-2.3-6.2-6.2-2.3 6.2-2.3z"/><path d="M19 16l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" opacity=".85"/></svg>';
const AI_LOGO = '<img src="nexus-mark.png" alt="Nexus">';
const AI_STARTERS = [['Pending POs', 'Which POs are pending for receipt? Show vendor wise count.'], ['Late tasks', 'Kis kis ke task late hain? Doer wise count do.'], ['Open orders', 'How many orders are open, brand wise?'], ['BOM approval', 'Kitne BOM approval ke liye pending hain?']];
function aiRender() {
  let root = $('#anxRoot');
  if (!aiOk()) { if (root) root.remove(); return; }
  if (!root) { root = document.createElement('div'); root.id = 'anxRoot'; document.body.appendChild(root); root.addEventListener('click', aiClick); root.addEventListener('keydown', aiKey); root.addEventListener('pointerdown', aiDragStart); }
  if (!AIX.open) { root.innerHTML = '<button class="anx-fab" data-anx="open" title="Ask Nexus (AI)"><span class="anx-fl">' + AI_LOGO + '</span>' + '<span>Ask Nexus</span></button>'; aiPlace(root); return; }
  const msgs = AIX.chat.map((m, i) => m.role === 'user'
    ? '<div class="anx-row me"><div class="anx-bub">' + esc(m.text) + '</div></div>'
    : '<div class="anx-row ai"><div class="anx-av">' + AI_LOGO + '</div><div class="anx-card">' + aiMd(m.text) + '<div class="anx-act"><button data-anx="copy" data-i="' + i + '" title="Copy">Copy</button></div></div></div>').join('');
  const welcome = '<div class="anx-wel"><div class="anx-em">' + AI_LOGO + '</div><div class="anx-wt">How can I help you today?</div><div class="anx-ws">Ask about orders, POs, GRNs, job cards, BOMs, stock, tasks and delays. Answers come from live Nexus data.</div>' +
    '<div class="anx-starts">' + AI_STARTERS.map(([t, q]) => '<button data-anx="ask" data-q="' + esc(q) + '"><b>' + esc(t) + '</b><span>' + esc(q) + '</span></button>').join('') + '</div></div>';
  root.innerHTML = '<div class="anx-pop" role="dialog" aria-label="Ask Nexus"><div class="anx-hd"><div class="anx-logo">' + AI_LOGO + '</div><div class="anx-tt">Ask Nexus<small>AI · reads live data</small></div><span class="grow"></span>' +
    (isSuperAdmin() ? '<button class="anx-ib" data-anx="access" title="Who can use AI">👥</button>' : '') +
    '<button class="anx-ib" data-anx="new" title="New chat">＋</button><button class="anx-ib" data-anx="close" title="Close">✕</button></div>' +
    '<div class="anx-body" id="anxBody">' + (AIX.chat.length ? msgs : welcome) + (AIX.busy ? '<div class="anx-row ai"><div class="anx-av">' + AI_LOGO + '</div><div class="anx-card anx-dots"><i></i><i></i><i></i></div></div>' : '') + '</div>' +
    '<div class="anx-cmp"><textarea id="anxQ" rows="1" placeholder="Message Ask Nexus…"' + (AIX.busy ? ' disabled' : '') + '></textarea><button class="anx-send" data-anx="send"' + (AIX.busy ? ' disabled' : '') + ' title="Send">➤</button></div>' +
    '<div class="anx-foot">AI can make mistakes. Check important numbers.</div></div>';
  aiPlace(root);
  const b = $('#anxBody'); if (b) b.scrollTop = b.scrollHeight;
  const q = $('#anxQ'); if (q && !AIX.busy) { q.focus(); q.addEventListener('input', () => { q.style.height = 'auto'; q.style.height = Math.min(q.scrollHeight, 120) + 'px'; }); }
}
async function aiAsk(q) {
  q = String(q || '').trim(); if (!q || AIX.busy) return;
  const history = AIX.chat.slice(-6);
  AIX.chat.push({ role: 'user', text: q }); AIX.busy = true; aiSave(); aiRender();
  try { const r = await aiCall({ action: 'ask', question: q, history, tasks: aiTasksText() }); AIX.chat.push({ role: 'assistant', text: r.answer || '' }); }
  catch (e) { AIX.chat.push({ role: 'assistant', text: 'Error: ' + e.message }); }
  AIX.busy = false; aiSave(); aiRender();
}
function aiKey(e) { if (e.target.id === 'anxQ' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); aiAsk(e.target.value); } if (e.key === 'Escape') { AIX.open = false; aiRender(); } }
function aiClick(e) {
  const b = e.target.closest('[data-anx]'); if (!b) return; const a = b.dataset.anx;
  if (a === 'open') { AIX.open = true; aiRender(); }
  else if (a === 'close') { AIX.open = false; aiRender(); }
  else if (a === 'new') { AIX.chat = []; aiSave(); aiRender(); }
  else if (a === 'send') aiAsk(($('#anxQ') || {}).value);
  else if (a === 'ask') aiAsk(b.dataset.q);
  else if (a === 'copy') { const m = AIX.chat[+b.dataset.i]; if (m) navigator.clipboard.writeText(m.text).then(() => flash('Copied.'), () => flash('Copy failed.', 'err')); }
  else if (a === 'access') aiAccessDlg();
}
function aiAccessDlg() {
  if (!isSuperAdmin()) return;
  const sel = new Set(settings().ai_users || []);
  const us = Store.all('users').filter(u => u.active !== false).sort((a, b) => (a.name || '') < (b.name || '') ? -1 : 1);
  formDialog('AI access', [{ type: 'html', value: '<div class="small muted" style="margin-bottom:6px">Ticked users get Ask Nexus (here and on WhatsApp from their mobile in Users) and bill reading in Gate Entry. The Super Admin always has it. AI users can read all Nexus data through it, so give it only to trusted people.</div>' +
    '<div class="tbl-wrap" style="max-height:50vh;overflow:auto"><table class="bomflat nopage nofilter"><tr><th></th><th>Name</th><th>Department</th><th>Mobile</th></tr>' +
    us.map(u => '<tr><td><input type="checkbox" class="ai-u" value="' + esc(u.id) + '"' + (sel.has(u.id) ? ' checked' : '') + '></td><td>' + esc(u.name || '') + '</td><td>' + esc(u.department || '') + '</td><td>' + esc(u.mobile || '') + '</td></tr>').join('') + '</table></div>' }],
  'Save', () => {
    const ids = $$('.ai-u').filter(x => x.checked).map(x => x.value);
    Store.setSettings(Object.assign({}, settings(), { ai_users: ids }));
    audit('settings.ai_access', 'AI access', ids.map(id => (Store.get('users', id) || {}).name || id).join(', ') || '(none)');
    flash('AI access saved.'); return '';
  });
}
/* ---- Gate Entry: read the attached bill and fill the form ---- */
async function aiFillBill(U) {
  const src = U.photo || ''; const m = /^data:([^;]+);base64,(.*)$/.exec(src);
  if (!m) { flash('Attach the bill photo or PDF first.', 'err'); return; }
  const mt = m[1] === 'image/jpg' ? 'image/jpeg' : m[1];
  U.aiBusy = true; U.aiRead = null; VIEWS.inward.render();
  try {
    const r = await aiCall({ action: 'bill', data: m[2], media_type: mt, better: !!U.aiBetter });
    const b = r.bill || {}; U.aiRead = b;
    const F = U.f;
    if (b.bill_no) F.bill_no = String(b.bill_no);
    if (/^\d{4}-\d{2}-\d{2}$/.test(b.bill_date || '')) F.bill_date = b.bill_date;
    const q = (b.lines || []).reduce((s, l) => s + num(l.qty), 0); if (q > 0) F.qty = String(+q.toFixed(3));
    // vendor: by GSTIN, then name, among vendors with an open PO
    const g = String(b.vendor_gstin || '').toUpperCase().replace(/\s/g, '');
    const ven = (g && Store.all('vendors').find(v => String(v.gstin || '').toUpperCase() === g)) || Store.all('vendors').find(v => norm(v.name) === norm(b.vendor_name || ''));
    if (ven && inwardPOs(ven.name).length) {
      U.ven = ven.name;
      const pos = inwardPOs(ven.name);
      const po = b.po_no && pos.find(p => norm(p.no) === norm(b.po_no) || norm(p.no).endsWith(norm(b.po_no)));
      U.po = po ? po.no : (pos.length === 1 ? pos[0].no : '');
    }
    flash('Bill read. Check every field before saving.');
  } catch (e) { flash(e.message, 'err'); }
  U.aiBusy = false; if (curView().v === 'inward') VIEWS.inward.render();
}
function aiBillBox(U) {
  if (!aiOk() || U.bt !== 'Invoice') return '';
  const b = U.aiRead;
  let h = '<div class="anx-bill"><button class="btn sm" data-act="ai-fill"' + (U.aiBusy || !U.photo ? ' disabled' : '') + '>' + AI_SPARK.replace('<svg', '<svg width="14" height="14"') + ' ' + (U.aiBusy ? 'Reading the bill…' : 'Fill from bill (AI)') + '</button>' +
    (b ? '<button class="btn sm" data-act="ai-fill-better"' + (U.aiBusy ? ' disabled' : '') + '>Read again (better)</button>' : '') + (U.photo ? '' : ' <span class="small muted">Attach the invoice photo first.</span>');
  if (b) {
    const n = x => x == null || x === '' ? '' : money(num(x));
    h += '<div class="small" style="margin-top:6px">Read: <b>' + esc(b.vendor_name || '') + '</b>' + (b.vendor_gstin ? ' · ' + esc(b.vendor_gstin) : '') + ' · Bill ' + esc(b.bill_no || '') + (b.po_no ? ' · PO on bill ' + esc(b.po_no) : '') + ' · Total ' + n(b.total) + '</div>' +
      '<div class="tbl-wrap" style="margin-top:4px"><table class="bomflat nopage nofilter"><tr><th>Item on bill</th><th>HSN</th><th class="num">Qty</th><th>UOM</th><th class="num">Rate</th><th class="num">Amount</th></tr>' +
      (b.lines || []).map(l => '<tr><td>' + esc(l.description || '') + '</td><td>' + esc(l.hsn || '') + '</td><td class="num">' + esc(l.qty == null ? '' : l.qty) + '</td><td>' + esc(l.uom || '') + '</td><td class="num">' + n(l.rate) + '</td><td class="num">' + n(l.amount) + '</td></tr>').join('') + '</table></div>' +
      ((b.unclear || []).length ? '<div class="small late-txt">Not clear on the bill: ' + esc(b.unclear.join(', ')) + '</div>' : '');
  }
  return h + '</div>';
}
ACTIONS['ai-fill'] = () => { INW_UI.aiBetter = false; aiFillBill(INW_UI); };
ACTIONS['ai-fill-better'] = () => { INW_UI.aiBetter = true; aiFillBill(INW_UI); };
// keep the launcher in step with login / access changes
setInterval(() => { const has = !!$('#anxRoot'); if (has !== aiOk()) aiRender(); }, 2000);

/* ---- the button and the chat window can be dragged anywhere (by the button, or by the window's header); the place is remembered ---- */
const AI_POS_KEY = 'nx_ai_pos';
function aiPos() { try { const p = JSON.parse(localStorage.getItem(AI_POS_KEY) || 'null'); if (p && isFinite(p.r) && isFinite(p.b)) return p; } catch (e) { /* none */ } return { r: 18, b: 18 }; }
function aiPlace(root, p) {
  p = p || aiPos(); const el = root.firstElementChild; if (!el) return;
  if (window.innerWidth <= 600 && AIX.open) { root.style.right = ''; root.style.bottom = ''; return; }   // full screen on a phone
  const w = el.offsetWidth || 160, h = el.offsetHeight || 48;
  const r = Math.max(4, Math.min(p.r, window.innerWidth - w - 4)), b = Math.max(4, Math.min(p.b, window.innerHeight - h - 4));
  root.style.right = r + 'px'; root.style.bottom = b + 'px';
}
function aiDragStart(e) {
  const root = $('#anxRoot'); if (!root || e.button > 0) return;
  const handle = e.target.closest('.anx-fab, .anx-hd'); if (!handle || (e.target.closest('.anx-ib'))) return;
  if (window.innerWidth <= 600 && AIX.open) return;
  const p0 = { r: parseFloat(root.style.right) || 18, b: parseFloat(root.style.bottom) || 18 }, x0 = e.clientX, y0 = e.clientY; let moved = false, cur = p0;
  const mv = ev => { const dx = ev.clientX - x0, dy = ev.clientY - y0; if (!moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    moved = true; root.classList.add('anx-drag'); cur = { r: p0.r - dx, b: p0.b - dy }; aiPlace(root, cur); ev.preventDefault(); };
  const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); root.classList.remove('anx-drag');
    if (moved) { const s = { r: parseFloat(root.style.right), b: parseFloat(root.style.bottom) }; try { localStorage.setItem(AI_POS_KEY, JSON.stringify(s)); } catch (er) { /* no storage */ } AIX.dragged = true; setTimeout(() => { AIX.dragged = false; }, 0); } };
  document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
}
// a drag must not count as a click on the button
document.addEventListener('click', e => { if (AIX.dragged && e.target.closest('#anxRoot')) { e.stopPropagation(); e.preventDefault(); AIX.dragged = false; } }, true);
window.addEventListener('resize', () => { const r = $('#anxRoot'); if (r) aiPlace(r); });
