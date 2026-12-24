// Nexus 2.0 WhatsApp webhook (Meta calls this; it is public, so every POST must carry Meta's signature).
// Secrets: WA_VERIFY_TOKEN (any text you choose, typed again in Meta), WA_APP_SECRET (Meta app secret).
// Optional WA_FORWARD_URL: the old Apps Script web-app URL, so its vendor-reply tracking keeps working.
// Order status for customers: a sender whose number is in a brand's CDB "WhatsApp numbers" who writes hi / status / order /
// menu gets a menu; replies show that brand's job cards from nx_order_status. Nobody else gets an answer, and every step
// checks the brand against the sender's number again. Sending uses WA_TOKEN / WA_PHONE_ID.
// Ask Nexus on WhatsApp: a text from the mobile of a user ticked in Settings → AI access (settings.ai_users) is answered
// by the AI from Nexus data (read only; contact fields stripped). Needs ANTHROPIC_API_KEY. Nobody else gets an AI answer.
import { createClient } from 'npm:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';

type Doc = Record<string, any>;
function adminKey(): string {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); const v = k.default || Object.values(k)[0]; if (v) return String(v); } catch (_e) { /* not set */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
async function signatureOk(raw: string, header: string, secret: string) {
  if (!secret || !header.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const got = header.slice(7);
  if (got.length !== mac.length) return false;
  let diff = 0; for (let i = 0; i < mac.length; i++) diff |= mac.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}
function bodyOf(m: Doc): { type: string; body: string; media_id?: string; media_mime?: string; filename?: string; reply_to?: string } {
  const t = String(m.type || '');
  if (t === 'text') return { type: t, body: String(m.text?.body || '') };
  if (t === 'button') return { type: t, body: String(m.button?.text || m.button?.payload || '') };
  if (t === 'interactive') return { type: t, body: String(m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '') };
  if (t === 'location') return { type: t, body: 'Location: ' + (m.location?.name || '') + ' ' + (m.location?.latitude ?? '') + ',' + (m.location?.longitude ?? '') };
  // a reaction points at the message it was put on; an empty emoji means the reaction was removed
  if (t === 'reaction') return { type: t, body: String(m.reaction?.emoji || ''), reply_to: String(m.reaction?.message_id || '') };
  const media = m[t];
  if (media && media.id) return { type: t, body: String(media.caption || ''), media_id: String(media.id), media_mime: String(media.mime_type || ''), filename: String(media.filename || '') };
  return { type: t || 'unknown', body: '' };
}

/* ---------------- customer order-status menu ---------------- */
const GRAPH = 'https://graph.facebook.com/v20.0/';
const HELLO = /^(hi+|hello+|hey+|hii+|helo|namaste|namaskar|status|order|orders|menu|start)\b/i;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ist = (iso: string | null) => { if (!iso) return ''; const d = new Date(new Date(iso).getTime() + 5.5 * 3600000); const h = d.getUTCHours(), m = d.getUTCMinutes();
  return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + ', ' + ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
const cut = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
const last10 = (x: string) => String(x || '').replace(/\D/g, '').slice(-10);
const enc = (x: string) => encodeURIComponent(x).slice(0, 120);
const dec = (x: string) => { try { return decodeURIComponent(x || ''); } catch (_e) { return ''; } };

async function waSend(db: any, to: string, payload: Doc, logText: string) {
  const token = Deno.env.get('WA_TOKEN') || '', phoneId = Deno.env.get('WA_PHONE_ID') || '';
  if (!token || !phoneId) return;
  const r = await fetch(GRAPH + phoneId + '/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...payload }) });
  const j = await r.json().catch(() => ({}));
  const id = j.messages && j.messages[0] && j.messages[0].id;
  await db.from('nx_wa_msgs').insert({ id: String(id || 'bot' + Date.now()), wa: to, dir: 'out', status: id ? 'sent' : 'failed', at: new Date().toISOString(), type: 'text', body: logText, error: id ? null : String(j.error?.message || r.status) }).then(() => {}, () => {});
}
const text = (body: string) => ({ type: 'text', text: { preview_url: false, body: body.slice(0, 4000) } });
const buttons = (body: string, btns: [string, string][]) => ({ type: 'interactive', interactive: { type: 'button', body: { text: body }, action: { buttons: btns.slice(0, 3).map(([id, t]) => ({ type: 'reply', reply: { id, title: cut(t, 20) } })) } } });
const list = (body: string, btn: string, rows: { id: string; title: string; description?: string }[]) => ({ type: 'interactive', interactive: { type: 'list', body: { text: body }, action: { button: cut(btn, 20), sections: [{ title: 'Choose one', rows: rows.slice(0, 10).map((r) => ({ id: r.id.slice(0, 200), title: cut(r.title, 24), ...(r.description ? { description: cut(r.description, 72) } : {}) })) }] } } });

const GUIDE = 'HOW-TO GUIDE (Nexus 2.0 menus; use only this for "how do I / kaise" questions, never invent a path): ' +
  'Make a BOM: Development > BOM, fill the article and items, Save (it goes to the Development Head for approval). ' +
  'Approve / reject a BOM: Development > Created BOM, pending rows have Approve / Reject (needs BOM approval access). Only an approved BOM can be used in a job card. ' +
  'New item / material: Development > Item Creation. Punch an order: Merchant > Punch Order; see orders: Merchant > Orders. ' +
  'Job card: Merchant > Job Card > New job card. Material status of job cards: Merchant > Material Tracking. Sample: Merchant > Sample Entry / Sample Tracker. ' +
  'Raise a PO: Purchase > Purchase Order; approve: Purchase > PO Approval; what to buy: Purchase > Net Requirement. Vendors: Purchase > Vendors. ' +
  'Gate entry of a bill: Store > Inwarding > + Gate Entry; invoice approval: Purchase > Invoice Approval; QC: Store > QC Check; GRN: Store > GRN; stock: Store > Stock View. ' +
  'Material issue: Production > Requisition Slip, then Store > Issuance. Kits: Production > Kits. Dispatch: Dispatch > Ready to Dispatch; RFD: Dispatch > RFD & Dispatch Tracker. ' +
  'My tasks: Task > My Tasks; checklist: Task > Checklist; ticket: Operations > Raise Ticket; all tasks: Operations > Task Tracker. ' +
  'If the guide does not cover it, say in one line to ask the admin.';
// Help guide: ai-kb.md in the app (written from the code: every screen, how to, status changes, problems and fixes).
// Fetched from the published app and kept for 10 minutes; the help tool returns the best matching sections only.
const KB_URL = 'https://zooto-dev.github.io/Nexus-2.0/ai-kb.md';
const KB = { t: 0, secs: [] as { title: string; text: string; low: string }[] };
async function kbLoad() {
  if (KB.secs.length && Date.now() - KB.t < 600000) return;
  try {
    const r = await fetch(KB_URL + '?t=' + Math.floor(Date.now() / 600000)); if (!r.ok) return;
    const md = await r.text();
    KB.secs = md.split(/\n(?=## )/).filter((s) => s.startsWith('## ')).map((s) => { const title = s.split('\n')[0].slice(3).trim(); return { title, text: s.trim(), low: s.toLowerCase() }; });
    KB.t = Date.now();
  } catch (_e) { /* keep the old copy */ }
}
async function kbHelp(query: string) {
  await kbLoad();
  if (!KB.secs.length) return { error: 'help guide not available' };
  const words = String(query || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !['kaise', 'kya', 'hai', 'the', 'how', 'and', 'nahi', 'kyon', 'kahan', 'karna', 'karu', 'kare', 'for', 'what', 'why', 'where', 'mai', 'mein', 'raha', 'rahi', 'ka', 'ki', 'ke', 'se', 'ho', 'is', 'to', 'me', 'pe', 'na', 'do', 'a'].includes(w));
  const scored = KB.secs.map((s) => { const t = s.title.toLowerCase(); const kw = (s.low.match(/keywords:([^\n]*)/) || ['', ''])[1];
    let sc = 0; for (const w of words) { const re = new RegExp(w.length <= 3 ? '\\b' + w + '\\b' : w, 'g'); if (re.test(t)) sc += 5; re.lastIndex = 0; if (re.test(kw)) sc += 3; re.lastIndex = 0; sc += Math.min((s.low.match(re) || []).length, 4); } return { s, sc }; })
    .filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 3);
  if (!scored.length) return { sections: 'No matching help section. Titles: ' + KB.secs.map((s) => s.title).join(' | ').slice(0, 4000) };
  let txt = scored.map((x) => x.s.text).join('\n\n'); if (txt.length > 12000) txt = txt.slice(0, 12000) + '…';
  return { sections: txt };
}
const AI_COLS = ['orders', 'job_cards', 'purchase_orders', 'grns', 'inwards', 'vendors', 'materials', 'items', 'boms', 'samples', 'dispatches', 'issues', 'requisitions', 'tickets', 'checklist', 'escalations', 'customers', 'kits', 'stock_adj', 'prod_reports', 'rfd_receipts', 'dispatch_entries', 'sourcing', 'price_requests', 'opening_stock', 'rtvs', 'rgps'];
const AI_DROP = new Set(['email', 'mobile', 'phone', 'real_email', 'real_mobile', 'wa_numbers', 'contacts', 'pan', 'bank', 'account_no', 'ifsc', 'password', 'pin', 'pin_seed', 'seed', 'otp', 'token', 'photos', 'files', 'image', 'images', 'attachments', 'proof']);
function aiClean(v: any, depth = 0): any {
  if (v == null || typeof v !== 'object') return typeof v === 'string' && v.length > 300 ? v.slice(0, 300) + '…' : v;
  if (depth > 4) return '…';
  if (Array.isArray(v)) return v.slice(0, 60).map((x) => aiClean(x, depth + 1));
  const o: Doc = {}; for (const k of Object.keys(v)) { if (AI_DROP.has(k) || /^data:|base64/.test(String(v[k]).slice(0, 20))) continue; o[k] = aiClean(v[k], depth + 1); } return o;
}
async function staffAi(db: any, m: Doc) {
  if (m.type !== 'text') return false;
  const me = last10(String(m.from || '')); if (me.length !== 10) return false;
  const key = Deno.env.get('ANTHROPIC_API_KEY') || ''; if (!key) return false;
  const [{ data: sRow }, { data: uRows }] = await Promise.all([db.from('nx_docs').select('data').eq('collection', 'settings').eq('id', 'main').maybeSingle(), db.from('nx_docs').select('data').eq('collection', 'users')]);
  const ids: string[] = ((sRow?.data || {}) as Doc).ai_users || [];
  const u = (uRows || []).map((r: Doc) => r.data).find((x: Doc) => x && x.active !== false && ids.includes(x.id) && last10(x.mobile) === me);
  if (!u) return false;
  const q = String(m.text?.body || '').trim().slice(0, 1500); if (!q) return true;
  // a plain greeting gets a fixed short intro (no AI call)
  if (/^(hi+|hello+|hey+|hii+|helo|namaste|namaskar|start|menu)[\s!.]*$/i.test(q)) {
    const { data: seen0 } = await db.from('nx_wa_msgs').select('id').eq('id', String(m.id)).maybeSingle(); if (seen0) return true;
    await waSend(db, String(m.from), text('Hello ' + String(u.name || '').split(' ')[0] + '! I am Ask Nexus, the Nexus 2.0 assistant of Zooto Fashion. Ask me about orders, job cards, POs, GRNs, stock or dispatch.'), 'AI: greeting');
    return true;
  }
  // Meta re-sends a webhook it thinks timed out: answer each message only once
  const { data: seen } = await db.from('nx_wa_msgs').select('id').eq('id', String(m.id)).maybeSingle(); if (seen) return true;
  await db.from('nx_wa_msgs').insert({ id: String(m.id), wa: String(m.from || '').replace(/\D/g, ''), dir: 'in', status: 'received', at: new Date().toISOString(), type: 'text', body: q }).then(() => {}, () => {});
  const ai = new Anthropic({ apiKey: key });
  const search = async (col: string, t: string, limit: number) => {
    if (!AI_COLS.includes(col)) return { error: 'collection not allowed' };
    const { data } = await db.from('nx_docs').select('data').eq('collection', col).order('updated_at', { ascending: false }).limit(4000);
    const words = String(t || '').toLowerCase().split(/\s+/).filter(Boolean); const all = (data || []).map((r: Doc) => r.data);
    const hit = words.length ? all.filter((d: Doc) => { const s = JSON.stringify(d).toLowerCase(); return words.every((w) => s.includes(w)); }) : all;
    let s = JSON.stringify(hit.slice(0, Math.min(40, Math.max(1, limit || 20))).map((d: Doc) => aiClean(d))); if (s.length > 60000) s = s.slice(0, 60000) + '…(cut)';
    return { collection: col, total: all.length, matched: hit.length, rows: s };
  };
  const system = 'You are Ask Nexus on WhatsApp, the Nexus 2.0 assistant for staff of Zooto Fashion (footwear maker). If you introduce yourself, say you are the Nexus 2.0 assistant. Use the search tool for data; never invent numbers. For how-to, where-is, why or problem questions call help first and answer from it: the menu path, at most 5 short numbered steps, and for a problem the likely cause and the fix. Never invent a menu or button that the guide or data does not show. Today is ' + new Date().toISOString().slice(0, 10) +
    '. Reply in the language the user writes in, plain text for WhatsApp (no markdown tables). Keep answers very short: 1-3 lines; a small table only when listing more than 3 rows; no extra advice or offers. Dates with the year. You can only read data. Task delays are not in this data: for those, say to use Ask Nexus in the app. Collections: ' + AI_COLS.join(', ') + '. ' + GUIDE;
  const tools: any[] = [{ name: 'help', description: 'Search the Nexus 2.0 help guide (every screen and menu path, how to do each job, what each status means and what changes it, common problems and their fixes). Use it for every how-to, where-is, why or problem question.', input_schema: { type: 'object', properties: { query: { type: 'string', description: 'the topic in English words, e.g. "approve BOM", "vendor not in gate entry dropdown"' } }, required: ['query'] } }, { name: 'search', description: 'Read Nexus records: newest records of a collection whose text contains every word of `text`.', input_schema: { type: 'object', properties: { collection: { type: 'string', enum: AI_COLS }, text: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 40 } }, required: ['collection'] } }];
  const msgs: any[] = [{ role: 'user', content: q }]; let ans = '', tin = 0, tout = 0;
  for (let i = 0; i < 6 && !ans; i++) {
    const r: any = await ai.messages.create({ model: 'claude-haiku-5-5', max_tokens: 2000, system, tools, messages: msgs, output_config: { effort: 'low' } } as any);
    tin += r.usage?.input_tokens || 0; tout += r.usage?.output_tokens || 0;
    if (r.stop_reason !== 'tool_use') { ans = (r.content || []).filter((c: Doc) => c.type === 'text').map((c: Doc) => c.text).join('\n').trim() || 'No answer.'; break; }
    msgs.push({ role: 'assistant', content: r.content });
    const res = []; for (const c of r.content) if (c.type === 'tool_use') res.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(c.name === 'help' ? await kbHelp(String(c.input?.query || '')) : await search(String(c.input?.collection || ''), String(c.input?.text || ''), Number(c.input?.limit || 20))) });
    msgs.push({ role: 'user', content: res });
  }
  await waSend(db, String(m.from), text(ans || 'Please ask a narrower question.'), 'AI: ' + (ans || '').slice(0, 500));
  await db.from('nx_docs').insert({ collection: 'audit', id: 'aiw' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), data: { at: new Date().toISOString(), user: u.name || '', user_id: u.id || '', action: 'ai.whatsapp', ref: q.slice(0, 120), detail: 'tokens in ' + tin + ' / out ' + tout } }).then(() => {}, () => {});
  return true;
}

async function orderBot(db: any, m: Doc) {
  const from = String(m.from || '').replace(/\D/g, ''); const me = last10(from); if (me.length !== 10) return;
  const { data: cr } = await db.from('nx_docs').select('id, data').eq('collection', 'customers');
  const brands = (cr || []).map((r: Doc) => r.data).filter((c: Doc) => c && Array.isArray(c.wa_numbers) && c.wa_numbers.some((n: string) => last10(n) === me));
  if (!brands.length) return;   // not a registered customer number: no answer, the message stays in the inbox for staff
  const brandOf = (id: string) => brands.find((c: Doc) => String(c.id) === id) || null;
  let pick = '';
  if (m.type === 'interactive') pick = String(m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || '');
  else if (m.type === 'text') { if (!HELLO.test(String(m.text?.body || '').trim())) return; }
  else return;
  const rowsOf = async (brand: string) => { const { data } = await db.from('nx_order_status').select('*').ilike('brand', brand.replace(/[%_]/g, (c) => '\\' + c)); return (data || []) as Doc[]; };
  const asOf = (rs: Doc[]) => { const t = rs.map((r) => r.updated_at).sort().pop(); return t ? '\n\nUpdated: ' + ist(t) : ''; };
  const line = (r: Doc) => '*' + r.jc_no + '* · ' + (r.colour || '-') + (r.qty ? ' · ' + Number(r.qty) + ' pairs' : '') + '\n' +
    (r.status === 'Dispatched' ? 'Status: Dispatched' : 'Now at: ' + (r.step || '-') + (r.step_planned ? ' (planned ' + ist(r.step_planned) + ')' : '') + (r.status === 'On hold' ? ' · On hold' : r.late ? ' · Delayed' : ''));
  const parts = pick.split('|'); const kind = parts[0];
  // 1) hello -> what can be done
  if (!pick || kind === 'menu') {
    await waSend(db, from, buttons('Hello! You can check your order status here.\nWhat would you like to see?', [['go|s', 'Article + colour'], ['go|a', 'All open of article']]), '[menu] order status options');
    return;
  }
  const mode = parts[1] === 'a' ? 'a' : 's';
  // 2) which brand (only when the number is linked to more than one)
  if (kind === 'go') {
    if (brands.length > 1) { await waSend(db, from, list('Choose your brand', 'Brands', brands.slice(0, 10).map((c: Doc) => ({ id: 'b|' + mode + '|' + c.id + '|0', title: String(c.name) })) ), '[menu] brand list'); return; }
    parts.splice(0, parts.length, 'b', mode, String(brands[0].id), '0');
  }
  const b = brandOf(parts[2] || ''); if (!b) return;   // a brand this number is not linked to: ignored
  const rs = await rowsOf(String(b.name));
  const open = rs.filter((r) => r.status !== 'Dispatched');
  // 3) which article (open orders first; 9 per page + More)
  if (parts[0] === 'b') {
    const arts = Array.from(new Set((mode === 'a' ? open : rs).map((r) => String(r.article || '')).filter(Boolean))).sort();
    if (!arts.length) { await waSend(db, from, text('There is no open order for ' + b.name + ' right now.' + asOf(rs)), '[reply] no open order · ' + b.name); return; }
    const page = Math.max(0, Number(parts[3]) || 0), per = 9, slice = arts.slice(page * per, page * per + per);
    const rows = slice.map((a) => ({ id: 'a|' + mode + '|' + b.id + '|' + enc(a), title: a, description: (mode === 'a' ? open : rs).filter((r) => r.article === a).length + ' job card(s)' }));
    if (arts.length > (page + 1) * per) rows.push({ id: 'b|' + mode + '|' + b.id + '|' + (page + 1), title: 'More articles…', description: 'Page ' + (page + 2) });
    await waSend(db, from, list(b.name + ': choose the article', 'Articles', rows), '[menu] article list · ' + b.name);
    return;
  }
  const art = dec(parts[3] || '');
  if (parts[0] === 'a' && mode === 'a') {
    const js = open.filter((r) => r.article === art);
    await waSend(db, from, text('*' + b.name + ' · ' + art + '*\nOpen orders: ' + js.length + '\n\n' + (js.map(line).join('\n\n') || 'No open order.') + asOf(rs)), '[reply] all open · ' + b.name + ' · ' + art);
    return;
  }
  if (parts[0] === 'a') {
    const cols = Array.from(new Set(rs.filter((r) => r.article === art).map((r) => String(r.colour || '-')))).sort();
    if (cols.length === 1) parts.splice(0, parts.length, 'c', 's', String(b.id), enc(art), enc(cols[0]));
    else { await waSend(db, from, list(b.name + ' · ' + art + ': choose the colour', 'Colours', cols.slice(0, 10).map((c) => ({ id: 'c|s|' + b.id + '|' + enc(art) + '|' + enc(c), title: c }))), '[menu] colour list · ' + art); return; }
  }
  if (parts[0] === 'c') {
    const col = dec(parts[4] || '');
    const js = rs.filter((r) => r.article === art && String(r.colour || '-') === col);
    await waSend(db, from, text('*' + b.name + ' · ' + art + ' · ' + col + '*\n\n' + (js.map(line).join('\n\n') || 'No order found.') + asOf(rs)), '[reply] status · ' + b.name + ' · ' + art + ' · ' + col);
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // Meta's one-time check when the callback URL is saved
  if (req.method === 'GET') {
    const token = Deno.env.get('WA_VERIFY_TOKEN') || '';
    if (token && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === token) return new Response(url.searchParams.get('hub.challenge') || '', { status: 200 });
    return new Response('Forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const raw = await req.text();
  if (!(await signatureOk(raw, req.headers.get('x-hub-signature-256') || '', Deno.env.get('WA_APP_SECRET') || ''))) return new Response('Bad signature', { status: 401 });

  const fwd = Deno.env.get('WA_FORWARD_URL') || '';
  if (fwd) fetch(fwd, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw }).catch(() => {});

  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, adminKey(), { auth: { persistSession: false } });
    const payload = JSON.parse(raw);
    const rows: Doc[] = [];
    for (const entry of payload.entry || []) for (const ch of entry.changes || []) {
      const v = ch.value || {};
      const names: Record<string, string> = {};
      for (const c of v.contacts || []) names[String(c.wa_id || '')] = String(c.profile?.name || '');
      for (const m of v.messages || []) {
        const from = String(m.from || '').replace(/\D/g, '');
        const at = m.timestamp ? new Date(Number(m.timestamp) * 1000).toISOString() : new Date().toISOString();
        const bo = bodyOf(m);
        if (bo.type === 'reaction') {   // one reaction per person per message: replace the earlier one, drop it when removed
          await db.from('nx_wa_msgs').delete().eq('type', 'reaction').eq('dir', 'in').eq('wa', from).eq('reply_to', bo.reply_to || '');
          if (!bo.body) continue;
        }
        rows.push({ id: String(m.id), wa: from, name: names[from] || null, dir: 'in', status: 'received', at, reply_to: m.context?.id ? String(m.context.id) : null, ...bo });
        let aiDone = false; try { aiDone = await staffAi(db, m); } catch (e) { console.error('staff ai', (e as Error).message); }
        if (!aiDone) { try { await orderBot(db, m); } catch (e) { console.error('order bot', (e as Error).message); } }
      }
      for (const s of v.statuses || []) {
        const err = (s.errors || []).map((e: Doc) => e.error_data?.details || e.title || e.message).filter(Boolean).join('; ');
        await db.from('nx_wa_msgs').update({ status: String(s.status || ''), ...(err ? { error: err } : {}) }).eq('id', String(s.id || ''));
      }
    }
    if (rows.length) await db.from('nx_wa_msgs').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
  } catch (e) {
    console.error('wa hook', (e as Error).message);
  }
  return new Response('EVENT_RECEIVED', { status: 200 });
});
