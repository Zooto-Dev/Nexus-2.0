// Nexus bill reading for the gate: reads ONE vendor bill / tax invoice (photo or PDF) sent by the caller and returns its fields.
// Every signed-in Nexus user may call it — it reads only the file it is given, never Nexus data — so each invoice is read
// at the gate (Store > Inwarding) and its purchase bill is made. Ask Nexus and the BOM check stay in nx-ai (ticked users only).
// Secret (Supabase → Edge Functions → Secrets): ANTHROPIC_API_KEY. It never leaves this function.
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return out({ error: 'Method not allowed' }, 405);
  try {
    const b = await req.json();
    const uid = jwtUser((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!uid) return out({ error: 'Not signed in' }, 401);
    const { data: me } = await db.from('nx_profiles').select('role, email').eq('user_id', uid).maybeSingle();
    if (!me) return out({ error: 'No Nexus profile for this login' }, 403);
    const { data: uRows } = await db.from('nx_docs').select('data').eq('collection', 'users');
    const meUser = (uRows || []).map((r: { data: Doc }) => r.data).find((u: Doc) => String(u.email || '').toLowerCase() === String(me.email || '').toLowerCase()) || {};
    if (meUser.active === false) return out({ error: 'This Nexus user is not active' }, 403);
    const key = Deno.env.get('ANTHROPIC_API_KEY') || '';
    if (!key) return out({ error: 'AI is not set up yet (ANTHROPIC_API_KEY secret missing).' }, 400);
    const ai = new Anthropic({ apiKey: key });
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
    await db.from('nx_docs').insert({ collection: 'audit', id: 'aib' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), data: { at: new Date().toISOString(), user: meUser.name || me.email, user_id: meUser.id || '', action: 'ai.bill', ref: tu?.input?.bill_no || '', detail: 'gate · ' + model + ' · tokens in ' + (r.usage?.input_tokens || 0) + ' / out ' + (r.usage?.output_tokens || 0) } });
    if (!tu) return out({ error: 'Could not read this bill. Try "Read again (better)".' }, 422);
    return out({ ok: true, bill: tu.input, model });
  } catch (e) { return out({ error: String((e as Error)?.message || e) }, 500); }
});
