// Nexus AI: "Ask Nexus" (questions answered from live Nexus data) and bill / invoice reading.
// Only users the Super Admin ticks in Settings → AI access (settings.main.ai_users) may call it; Super Admin always can.
// Secret (Supabase → Edge Functions → Secrets): ANTHROPIC_API_KEY. It never leaves this function.
// The model only READS: count / search / get over a fixed list of collections, plus the tasks list the app sends; contact fields are stripped.
import { createClient } from 'npm:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Doc = Record<string, any>;
function adminKey(): string {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); const v = k.default || Object.values(k)[0]; if (v) return String(v); } catch (_e) { /* not set */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
function jwtUser(jwt: string): string {
  try { const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); const p = JSON.parse(atob(part + '='.repeat((4 - part.length % 4) % 4))); return p.role === 'authenticated' ? String(p.sub || '') : ''; } catch (_e) { return ''; }
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, adminKey(), { auth: { persistSession: false } });
const FAST = 'claude-haiku-5-5', BETTER = 'claude-sonnet-5-6';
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
// collections the AI may read
const COLS = ['orders', 'job_cards', 'purchase_orders', 'grns', 'inwards', 'vendors', 'materials', 'items', 'boms', 'samples', 'dispatches', 'issues', 'requisitions', 'tickets', 'checklist', 'escalations', 'customers', 'kits', 'stock_adj', 'prod_reports', 'rfd_receipts', 'dispatch_entries', 'sourcing', 'price_requests', 'opening_stock', 'rtvs', 'rgps'];
const DROP = new Set(['email', 'mobile', 'phone', 'real_email', 'real_mobile', 'wa_numbers', 'contacts', 'pan', 'bank', 'account_no', 'ifsc', 'password', 'pin', 'pin_seed', 'seed', 'otp', 'token', 'photos', 'files', 'image', 'images', 'attachments', 'proof']);
function clean(v: any, depth = 0): any {
  if (v == null || typeof v !== 'object') return typeof v === 'string' && v.length > 300 ? v.slice(0, 300) + '…' : v;
  if (depth > 4) return '…';
  if (Array.isArray(v)) return v.slice(0, 60).map((x) => clean(x, depth + 1));
  const o: Doc = {}; for (const k of Object.keys(v)) { if (DROP.has(k) || /^data:|base64/.test(String(v[k]).slice(0, 20))) continue; o[k] = clean(v[k], depth + 1); } return o;
}
const tok = (t: string) => String(t || '').toLowerCase().split(/\s+/).filter(Boolean);
const hasAll = (d: Doc, words: string[]) => { if (!words.length) return true; const s = JSON.stringify(d).toLowerCase(); return words.every((w) => s.includes(w)); };
const getPath = (d: Doc, f: string) => String(f || '').split('.').reduce((o: any, k) => (o == null ? undefined : o[k]), d);
const matchWhere = (d: Doc, where: Doc | undefined) => !where || Object.keys(where).every((k) => String(getPath(d, k) ?? '').toLowerCase() === String(where[k] ?? '').toLowerCase());
const COL_CACHE = new Map<string, Doc[]>();
async function rowsOf(col: string): Promise<Doc[]> {
  if (COL_CACHE.has(col)) return COL_CACHE.get(col)!;
  const { data } = await db.from('nx_docs').select('data').eq('collection', col).order('updated_at', { ascending: false }).limit(5000);
  const all = (data || []).map((r: { data: Doc }) => r.data); COL_CACHE.set(col, all); return all;
}
// one short line per record: top-level plain fields only; lists shown as their length
function brief(d: Doc) {
  const o: Doc = {};
  for (const k of Object.keys(d)) {
    if (DROP.has(k) || /^(rev|updated_by|updated_at|created_by|demo|mock_.*)$/.test(k)) continue;
    const v = d[k];
    if (v == null || v === '') continue;
    if (Array.isArray(v)) { o[k] = '[' + v.length + ']'; continue; }
    if (typeof v === 'object') continue;
    const s = String(v); if (/^data:/.test(s)) continue;
    o[k] = s.length > 80 ? s.slice(0, 80) + '…' : v;
  }
  return o;
}
async function toolRun(name: string, a: Doc, tasksTxt: string) {
  if (name === 'help') return await kbHelp(String(a.query || ''));
  if (name === 'tasks') {
    const lines = tasksTxt ? tasksTxt.split('\n') : [];
    const words = tok(a.text); const st = String(a.status || '').toLowerCase();
    const hit = lines.filter((l) => { const s = l.toLowerCase(); return words.every((w) => s.includes(w)) && (!st || s.split('\t')[7] === st); });
    const by: Doc = {}; hit.forEach((l) => { const c = l.split('\t'); const k = a.group_by === 'status' ? c[7] : a.group_by === 'task' ? c[1] : c[4]; by[k] = (by[k] || 0) + 1; });
    return { total_tasks: lines.length, matched: hit.length, groups: a.group_by ? by : undefined, rows: hit.slice(0, Math.min(40, Number(a.limit) || 25)).join('\n') };
  }
  const col = String(a.collection || '');
  if (!COLS.includes(col)) return { error: 'collection not allowed', allowed: COLS };
  const all = await rowsOf(col);
  const hit = all.filter((d) => matchWhere(d, a.where) && hasAll(d, tok(a.text)));
  if (name === 'count') {
    const out: Doc = { collection: col, total_in_collection: all.length, matched: hit.length };
    if (a.group_by) { const g: Doc = {}; hit.forEach((d) => { const k = String(getPath(d, a.group_by) ?? '(blank)') || '(blank)'; g[k] = (g[k] || 0) + 1; }); out.groups = Object.fromEntries(Object.entries(g).sort((x: any, y: any) => y[1] - x[1]).slice(0, 40)); }
    if (a.sum) out.sum = hit.reduce((s, d) => s + (Number(getPath(d, a.sum)) || 0), 0);
    return out;
  }
  if (name === 'get') {
    const k = String(a.key || '').toLowerCase();
    const d = all.find((x) => [x.id, x.no, x.po_no, x.jc_no, x.order_no, x.code, x.name].some((v) => v != null && String(v).toLowerCase() === k)) || hit[0];
    if (!d) return { error: 'not found' };
    let s = JSON.stringify(clean(d)); if (s.length > 20000) s = s.slice(0, 20000) + '…(cut)';
    return { collection: col, record: s };
  }
  // search: brief rows
  const rows = hit.slice(0, Math.min(25, Math.max(1, Number(a.limit) || 10))).map(brief);
  return { collection: col, matched: hit.length, shown: rows.length, rows };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return out({ error: 'Method not allowed' }, 405);
  try {
    const b = await req.json();
    const uid = jwtUser((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!uid) return out({ error: 'Not signed in' }, 401);
    const { data: me } = await db.from('nx_profiles').select('role, email').eq('user_id', uid).maybeSingle();
    if (!me) return out({ error: 'No Nexus profile for this login' }, 403);
    const [{ data: sRow }, { data: uRows }] = await Promise.all([db.from('nx_docs').select('data').eq('collection', 'settings').eq('id', 'main').maybeSingle(), db.from('nx_docs').select('data').eq('collection', 'users')]);
    const st = (sRow?.data || {}) as Doc;
    const meUser = (uRows || []).map((r: { data: Doc }) => r.data).find((u: Doc) => String(u.email || '').toLowerCase() === String(me.email || '').toLowerCase()) || {};
    const allowed = me.role === 'superadmin' || (st.ai_users || []).includes(meUser.id);
    if (!allowed) return out({ error: 'AI access is not given to you. Ask the Super Admin.' }, 403);
    const key = Deno.env.get('ANTHROPIC_API_KEY') || '';
    if (!key) return out({ error: 'AI is not set up yet (ANTHROPIC_API_KEY secret missing).' }, 400);
    const ai = new Anthropic({ apiKey: key });

    if (b.action === 'ask') {
      COL_CACHE.clear();
      const q = String(b.question || '').slice(0, 2000).trim(); if (!q) return out({ error: 'Type a question' }, 400);
      const tasksTxt = typeof b.tasks === 'string' ? b.tasks.slice(0, 120000) : '';
      const hist = (Array.isArray(b.history) ? b.history : []).slice(-6).filter((m: Doc) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string').map((m: Doc) => ({ role: m.role, content: m.text.slice(0, 3000) }));
      const system = 'You are Ask Nexus, the assistant inside Nexus 2.0, the ERP of Zooto Fashion (footwear maker). Answer only from Nexus data through the tools; never guess numbers. ' +
        'For "how many / kitne / total" questions use count (exact; group_by for breakdowns, sum for totals). Use search to list records (it shows each record\'s field names), and get for one record\'s full detail (lines etc.). Tasks, delays, pending work, doers: use the tasks tool. ' +
        'For how-to, where-is, why or problem questions call help first and answer from it: the menu path, at most 5 short numbered steps, and for a problem the likely cause and the fix. Never invent a menu or button that the guide or data does not show. Use as few tool calls as you can. Keep answers very short: 1-3 lines; a small table only when listing more than 3 rows; no extra advice or offers. Today is ' + new Date().toISOString().slice(0, 10) + '. Reply in the user\'s language (Hinglish if they write Hinglish). Dates with the year. If the data does not answer it, say so. You only read data. Collections: ' + COLS.join(', ') + '. ' + GUIDE;
      const where = { type: 'object', description: 'exact field matches, e.g. {"status":"Open","brand":"SNITCH"}', additionalProperties: { type: 'string' } };
      const colP = { type: 'string', enum: COLS };
      const tools: any[] = [
        { name: 'count', description: 'Exact count of records in a collection, optionally filtered, grouped by a field, or summing a numeric field.', input_schema: { type: 'object', properties: { collection: colP, where, text: { type: 'string', description: 'words every record must contain' }, group_by: { type: 'string' }, sum: { type: 'string' } }, required: ['collection'] } },
        { name: 'search', description: 'List records (newest first) as short rows of their top-level fields.', input_schema: { type: 'object', properties: { collection: colP, where, text: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 25 } }, required: ['collection'] } },
        { name: 'get', description: 'Full detail of one record by its no. / id / code / name.', input_schema: { type: 'object', properties: { collection: colP, key: { type: 'string' } }, required: ['collection', 'key'] } },
        { name: 'help', description: 'Search the Nexus 2.0 help guide (every screen and menu path, how to do each job, what each status means and what changes it, common problems and their fixes). Use it for every how-to, where-is, why or problem question.', input_schema: { type: 'object', properties: { query: { type: 'string', description: 'the topic in English words, e.g. "approve BOM", "vendor not in gate entry dropdown"' } }, required: ['query'] } },
        { name: 'tasks', description: 'Tasks (FMS steps, checklist, Nexus activities, tickets): columns source, task, ref, party, doer, planned, actual, status (Pending / Late / Done / Done late), delay. Filter by words and status; group_by doer, status or task gives counts.', input_schema: { type: 'object', properties: { text: { type: 'string' }, status: { type: 'string', enum: ['Pending', 'Late', 'Done', 'Done late'] }, group_by: { type: 'string', enum: ['doer', 'status', 'task'] }, limit: { type: 'integer', minimum: 1, maximum: 40 } } } }];
      const msgs: any[] = [...hist, { role: 'user', content: q }];
      const used = { input: 0, output: 0, cache_read: 0 };
      for (let i = 0; i < 6; i++) {
        const r: any = await ai.messages.create({ model: FAST, max_tokens: 3000, system, tools, messages: msgs, output_config: { effort: 'low' }, cache_control: { type: 'ephemeral' } } as any);
        used.input += (r.usage?.input_tokens || 0) + (r.usage?.cache_creation_input_tokens || 0); used.cache_read += r.usage?.cache_read_input_tokens || 0; used.output += r.usage?.output_tokens || 0;
        if (r.stop_reason !== 'tool_use') {
          const text = (r.content || []).filter((c: Doc) => c.type === 'text').map((c: Doc) => c.text).join('\n').trim();
          await db.from('nx_docs').insert({ collection: 'audit', id: 'ai' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), data: { at: new Date().toISOString(), user: meUser.name || me.email, user_id: meUser.id || '', action: 'ai.ask', ref: q.slice(0, 120), detail: 'tokens in ' + used.input + ' / cached ' + used.cache_read + ' / out ' + used.output } });
          return out({ ok: true, answer: text || (r.stop_reason === 'refusal' ? 'The AI declined this question.' : 'No answer.'), usage: used });
        }
        msgs.push({ role: 'assistant', content: r.content });
        const results = [];
        for (const c of r.content) if (c.type === 'tool_use') { let res = JSON.stringify(await toolRun(c.name, c.input || {}, tasksTxt)); if (res.length > 30000) res = res.slice(0, 30000) + '…(cut)'; results.push({ type: 'tool_result', tool_use_id: c.id, content: res }); }
        msgs.push({ role: 'user', content: results });
      }
      return out({ ok: true, answer: 'This needs too many lookups — please ask a narrower question.', usage: used });
    }

    // BOM check before approval: the BOM, its items, the other colours' BOMs of the same article and the ordered sizes
    // are read here; the model only reviews them and writes suggestions (it changes nothing)
    if (b.action === 'bomcheck') {
      COL_CACHE.clear();
      const { data: br } = await db.from('nx_docs').select('data').eq('collection', 'boms').eq('id', String(b.id || '')).maybeSingle();
      const bom = br?.data as Doc | undefined; if (!bom) return out({ error: 'BOM not found' }, 404);
      const [mats, boms, orders] = await Promise.all([rowsOf('materials'), rowsOf('boms'), rowsOf('orders')]);
      const mBy = new Map(mats.map((m) => [String(m.code || '').toUpperCase(), m]));
      const U = (x: unknown) => String(x ?? '').trim().toUpperCase();
      const lineTxt = (l: Doc) => { const m = mBy.get(U(l.material)) || {}; const pr = Number(l.price) || Number(m.price) || 0;
        return [l.process, l.section, l.category, l.material, m.name || '?', Number(l.qty) || 0, l.uom || m.uom || '', pr, l.supplier || ''].join(' | '); };
      const cost = (bm: Doc) => (bm.lines || []).reduce((t: number, l: Doc) => { const m = mBy.get(U(l.material)) || {}; return t + (Number(l.qty) || 0) * (Number(l.price) || Number(m.price) || 0); }, 0);
      const sibs = boms.filter((x) => x.id !== bom.id && U(x.article) === U(bom.article) && U(x.brand) === U(bom.brand) && x.status !== 'Rejected')
        .sort((x, y) => (x.status === 'Final' ? 0 : 1) - (y.status === 'Final' ? 0 : 1)).slice(0, 4);
      const sizes: string[] = [];
      orders.forEach((o) => (o.lines || []).forEach((l: Doc) => { if (U(o.customer_name) === U(bom.brand) && U(l.article) === U(bom.article) && (!bom.colour || U(l.colour) === U(bom.colour)))
        (l.sizes || []).forEach((z: Doc) => { if (Number(z.qty) > 0 && !sizes.includes(String(z.size))) sizes.push(String(z.size)); }); }));
      const head = 'Columns: process | section | category | code | item name | norms per pair | uom | price Rs | supplier';
      const txt = 'BOM TO CHECK: ' + [bom.brand, bom.article, bom.style, bom.colour].filter(Boolean).join(' / ') + ' (status ' + bom.status + ', v' + (bom.version || 1) + ')\n' + head + '\n' + (bom.lines || []).map(lineTxt).join('\n') +
        '\nRaw material cost per pair from these prices: Rs ' + cost(bom).toFixed(2) + '\nSizes ordered for this article' + (bom.colour ? ' and colour' : '') + ': ' + (sizes.join(', ') || 'none found') +
        sibs.map((x) => '\n\nOTHER BOM OF THE SAME ARTICLE: colour ' + (x.colour || 'all') + ' (status ' + x.status + ')\n' + (x.lines || []).map(lineTxt).join('\n') + '\nCost per pair: Rs ' + cost(x).toFixed(2)).join('');
      const system = 'You check footwear BOMs (bill of materials) at Zooto Fashion before the Development Head approves them. You only review; you change nothing. ' +
        'Look for: items whose colour in the name does not suit the BOM colour (compare with the other colours\' BOMs of the same article: the same item type usually changes colour with the article), ' +
        'size-wise items (names ending SIZE-n) missing for an ordered size, items present in the other BOMs but missing here or extra here, norms that differ a lot from the other BOMs for the same item type, ' +
        'items with price 0, wrong uom, and duplicate items. Then give the cost: raw material cost per pair, the main cost items, and the difference from the other colours. ' +
        'Write in simple English. Format: a short line "Looks fine" or "N things to check", then numbered points (item code + what is wrong + what it should probably be), then "Cost" with 2-3 lines. At most 12 points. Do not invent items or prices that are not in the data.';
      const r: any = await ai.messages.create({ model: FAST, max_tokens: 4000, system, messages: [{ role: 'user', content: txt.slice(0, 60000) }], output_config: { effort: 'low' } } as any);
      const text = (r.content || []).filter((c: Doc) => c.type === 'text').map((c: Doc) => c.text).join('\n').trim();
      const used = { input: r.usage?.input_tokens || 0, output: r.usage?.output_tokens || 0 };
      await db.from('nx_docs').insert({ collection: 'audit', id: 'aic' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), data: { at: new Date().toISOString(), user: meUser.name || me.email, user_id: meUser.id || '', action: 'ai.bomcheck', ref: String(bom.article || '') + ' ' + String(bom.colour || ''), detail: 'tokens in ' + used.input + ' / out ' + used.output } });
      return out({ ok: true, answer: text || (r.stop_reason === 'refusal' ? 'The AI declined this check.' : 'No answer.'), cost_rs: Number(cost(bom).toFixed(2)), usage: used });
    }

    if (b.action === 'bill') {
      const data = String(b.data || ''), mt = String(b.media_type || '');
      if (!data || data.length > 14_000_000) return out({ error: 'File missing or too large (max ~10 MB)' }, 400);
      const isPdf = mt === 'application/pdf';
      if (!isPdf && !/^image\/(png|jpeg|webp|gif)$/.test(mt)) return out({ error: 'Use a PDF, JPG or PNG' }, 400);
      const src = isPdf ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } } : { type: 'image', source: { type: 'base64', media_type: mt, data } };
      const line = { type: 'object', properties: { description: { type: 'string' }, hsn: { type: 'string' }, qty: { type: 'number' }, uom: { type: 'string' }, rate: { type: 'number' }, gst_pct: { type: 'number' }, amount: { type: 'number' } }, required: ['description', 'qty'] };
      const tool = { name: 'bill', description: 'Return the fields read from the bill.', input_schema: { type: 'object', properties: {
        vendor_name: { type: 'string' }, vendor_gstin: { type: 'string' }, vendor_address: { type: 'string' }, vendor_state: { type: 'string' },
        buyer_name: { type: 'string', description: 'Bill to / buyer' }, buyer_gstin: { type: 'string' }, buyer_address: { type: 'string' }, buyer_state: { type: 'string' },
        ship_to_name: { type: 'string', description: 'Ship to / consignee, if printed separately' }, ship_to_gstin: { type: 'string' }, ship_to_address: { type: 'string' }, ship_to_state: { type: 'string' }, bill_no: { type: 'string' }, bill_date: { type: 'string', description: 'YYYY-MM-DD' }, po_no: { type: 'string', description: 'PO number printed on the bill, if any' },
        lines: { type: 'array', items: line }, taxable: { type: 'number' }, cgst: { type: 'number' }, sgst: { type: 'number' }, igst: { type: 'number' }, freight: { type: 'number' }, total: { type: 'number' },
        unclear: { type: 'array', items: { type: 'string' }, description: 'fields that could not be read clearly' } }, required: ['vendor_name', 'bill_no', 'lines', 'total'] } };
      const model = b.better ? BETTER : FAST;
      const r: any = await ai.messages.create({ model, max_tokens: 8000, tools: [tool], tool_choice: { type: 'auto' }, output_config: { effort: 'low' },
        messages: [{ role: 'user', content: [src, { type: 'text', text: 'This is a vendor bill / tax invoice received by Zooto Fashion. Read it and call the bill tool once with what is printed. Numbers as plain numbers (no commas). Leave a field out if it is not on the bill; list anything hard to read in unclear.' }] }] } as any);
      const tu = (r.content || []).find((c: Doc) => c.type === 'tool_use');
      await db.from('nx_docs').insert({ collection: 'audit', id: 'aib' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), data: { at: new Date().toISOString(), user: meUser.name || me.email, user_id: meUser.id || '', action: 'ai.bill', ref: tu?.input?.bill_no || '', detail: model + ' · tokens in ' + (r.usage?.input_tokens || 0) + ' / out ' + (r.usage?.output_tokens || 0) } });
      if (!tu) return out({ error: 'Could not read this bill. Try "Read again (better)".' }, 422);
      return out({ ok: true, bill: tu.input, model });
    }
    return out({ error: 'Unknown action' }, 400);
  } catch (e) { return out({ error: String((e as Error)?.message || e) }, 500); }
});
