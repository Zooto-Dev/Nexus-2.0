// Nexus AI: "Ask Nexus" (questions answered from live Nexus data) and bill / invoice reading.
// Only users the Super Admin ticks in Settings → AI access (settings.main.ai_users) may call it; Super Admin always can.
// Secret (Supabase → Edge Functions → Secrets): ANTHROPIC_API_KEY. It never leaves this function.
// The model only READS: it has one search tool over a fixed list of collections; contact fields are stripped.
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
// collections the AI may read
const COLS = ['orders', 'job_cards', 'purchase_orders', 'grns', 'inwards', 'vendors', 'materials', 'items', 'boms', 'samples', 'dispatches', 'issues', 'requisitions', 'tickets', 'checklist', 'escalations', 'customers', 'kits', 'stock_adj', 'prod_reports', 'rfd_receipts', 'dispatch_entries', 'sourcing', 'price_requests', 'opening_stock', 'rtvs', 'rgps'];
const DROP = new Set(['email', 'mobile', 'phone', 'real_email', 'real_mobile', 'wa_numbers', 'contacts', 'pan', 'bank', 'account_no', 'ifsc', 'password', 'pin', 'pin_seed', 'seed', 'otp', 'token', 'photos', 'files', 'image', 'images', 'attachments', 'proof']);
function clean(v: any, depth = 0): any {
  if (v == null || typeof v !== 'object') return typeof v === 'string' && v.length > 300 ? v.slice(0, 300) + '…' : v;
  if (depth > 4) return '…';
  if (Array.isArray(v)) return v.slice(0, 60).map((x) => clean(x, depth + 1));
  const o: Doc = {}; for (const k of Object.keys(v)) { if (DROP.has(k) || /^data:|base64/.test(String(v[k]).slice(0, 20))) continue; o[k] = clean(v[k], depth + 1); } return o;
}
async function search(col: string, text: string, limit: number) {
  if (!COLS.includes(col)) return { error: 'collection not allowed', allowed: COLS };
  const { data } = await db.from('nx_docs').select('data').eq('collection', col).order('updated_at', { ascending: false }).limit(4000);
  const words = String(text || '').toLowerCase().split(/\s+/).filter(Boolean);
  const all = (data || []).map((r: { data: Doc }) => r.data);
  const hit = words.length ? all.filter((d) => { const s = JSON.stringify(d).toLowerCase(); return words.every((w) => s.includes(w)); }) : all;
  const rows = hit.slice(0, Math.min(40, Math.max(1, limit || 20))).map((d) => clean(d));
  let s = JSON.stringify(rows); if (s.length > 60000) s = s.slice(0, 60000) + '…(cut)';
  return { collection: col, total_in_collection: all.length, matched: hit.length, shown: rows.length, rows: s };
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
      const q = String(b.question || '').slice(0, 2000).trim(); if (!q) return out({ error: 'Type a question' }, 400);
      const ctx = typeof b.tasks === 'string' ? b.tasks.slice(0, 40000) : '';
      const hist = (Array.isArray(b.history) ? b.history : []).slice(-6).filter((m: Doc) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string').map((m: Doc) => ({ role: m.role, content: m.text.slice(0, 4000) }));
      const system = 'You are Ask Nexus, the assistant inside Nexus 2.0, the ERP of Zooto Fashion (footwear maker). Answer from Nexus data only: call the search tool to look things up; never invent numbers. ' +
        'Today is ' + new Date().toISOString().slice(0, 10) + '. Reply in the language the user writes in (Hinglish if they write Hinglish), short and clear; use a small table when listing rows. Dates with the year. If the data does not answer it, say so. You can only read data, never change it. ' +
        'Collections: ' + COLS.join(', ') + '. Tasks, planned/actual and delays are in the TASKS block below (from the user\'s own Nexus screen), not in the collections.\n\nTASKS (open and recent, tab separated: source, task, ref, party, doer, planned, actual, status, delay min):\n' + (ctx || '(none sent)');
      const tools: any[] = [{ name: 'search', description: 'Read Nexus records. Returns the newest records of a collection whose text contains every word of `text` (empty text = newest records).', input_schema: { type: 'object', properties: { collection: { type: 'string', enum: COLS }, text: { type: 'string', description: 'words to match, e.g. a PO no., vendor, article, brand' }, limit: { type: 'integer', minimum: 1, maximum: 40 } }, required: ['collection'] } }];
      const msgs: any[] = [...hist, { role: 'user', content: q }];
      let used = { input: 0, output: 0 };
      for (let i = 0; i < 6; i++) {
        const r: any = await ai.messages.create({ model: FAST, max_tokens: 4000, system, tools, messages: msgs, output_config: { effort: 'low' } } as any);
        used.input += r.usage?.input_tokens || 0; used.output += r.usage?.output_tokens || 0;
        if (r.stop_reason !== 'tool_use') {
          const text = (r.content || []).filter((c: Doc) => c.type === 'text').map((c: Doc) => c.text).join('\n').trim();
          await db.from('nx_docs').insert({ collection: 'audit', id: 'ai' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), data: { at: new Date().toISOString(), user: meUser.name || me.email, user_id: meUser.id || '', action: 'ai.ask', ref: q.slice(0, 120), detail: 'tokens in ' + used.input + ' / out ' + used.output } });
          return out({ ok: true, answer: text || (r.stop_reason === 'refusal' ? 'The AI declined this question.' : 'No answer.'), usage: used });
        }
        msgs.push({ role: 'assistant', content: r.content });
        const results = [];
        for (const c of r.content) if (c.type === 'tool_use') results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(await search(String(c.input?.collection || ''), String(c.input?.text || ''), Number(c.input?.limit || 20))) });
        msgs.push({ role: 'user', content: results });
      }
      return out({ ok: true, answer: 'This needs too many lookups — please ask a narrower question.', usage: used });
    }

    if (b.action === 'bill') {
      const data = String(b.data || ''), mt = String(b.media_type || '');
      if (!data || data.length > 14_000_000) return out({ error: 'File missing or too large (max ~10 MB)' }, 400);
      const isPdf = mt === 'application/pdf';
      if (!isPdf && !/^image\/(png|jpeg|webp|gif)$/.test(mt)) return out({ error: 'Use a PDF, JPG or PNG' }, 400);
      const src = isPdf ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } } : { type: 'image', source: { type: 'base64', media_type: mt, data } };
      const line = { type: 'object', properties: { description: { type: 'string' }, hsn: { type: 'string' }, qty: { type: 'number' }, uom: { type: 'string' }, rate: { type: 'number' }, gst_pct: { type: 'number' }, amount: { type: 'number' } }, required: ['description', 'qty'] };
      const tool = { name: 'bill', description: 'Return the fields read from the bill.', input_schema: { type: 'object', properties: {
        vendor_name: { type: 'string' }, vendor_gstin: { type: 'string' }, bill_no: { type: 'string' }, bill_date: { type: 'string', description: 'YYYY-MM-DD' }, po_no: { type: 'string', description: 'PO number printed on the bill, if any' },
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
