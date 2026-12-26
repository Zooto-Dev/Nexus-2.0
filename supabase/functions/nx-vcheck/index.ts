// Nexus 2.0 vendor mobile check. A WhatsApp (approved hello template) goes to the mobile typed for a vendor;
// only when WhatsApp reports it DELIVERED (or read) is the number marked verified on the vendor — here, on the
// server (a DB trigger stops the browser from setting mobile_ok itself). Failed / not delivered in ~45 s = not verified.
// Secrets: WA_TOKEN, WA_PHONE_ID (same as nx-wa), optional WA_HELLO_TEMPLATE.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const GRAPH = 'https://graph.facebook.com/v20.0/';
type Doc = Record<string, any>;
const safe = (s: unknown) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 200) || 'Sir / Madam';
const phone = (m: unknown) => { const d = String(m ?? '').replace(/\D/g, ''); return d.length === 10 ? '91' + d : d.length === 12 && d.startsWith('91') ? d : ''; };
function adminKey(): string {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); const v = k.default || Object.values(k)[0]; if (v) return String(v); } catch (_e) { /* not set */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
function jwtUser(jwt: string): string {
  try {
    const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const p = JSON.parse(atob(part + '='.repeat((4 - part.length % 4) % 4)));
    return p.role === 'authenticated' ? String(p.sub || '') : '';
  } catch (_e) { return ''; }
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, adminKey(), { auth: { persistSession: false } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return out({ error: 'Method not allowed' }, 405);
  try {
    const b = await req.json();
    const uid = jwtUser((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!uid) return out({ error: 'Not signed in' }, 401);
    const { data: me } = await db.from('nx_profiles').select('role, email').eq('user_id', uid).maybeSingle();
    if (!me) return out({ error: 'No Nexus profile for this login' }, 403);
    const token = Deno.env.get('WA_TOKEN') || '', phoneId = Deno.env.get('WA_PHONE_ID') || '';
    if (!token || !phoneId) return out({ error: 'WhatsApp is not set up (WA_TOKEN / WA_PHONE_ID)' }, 400);
    const to = phone(b.mobile); if (!to) return out({ error: 'Enter a valid 10-digit mobile number' }, 400);
    const vid = String(b.vendor_id || '');
    const { data: vrow } = await db.from('nx_docs').select('data').eq('collection', 'vendors').eq('id', vid).maybeSingle();
    if (!vrow?.data) return out({ error: 'Vendor not found — save the vendor first' }, 404);
    const tpl = String(Deno.env.get('WA_HELLO_TEMPLATE') || 'nexus_hello').replace(/[^a-z0-9_]/g, '').slice(0, 64);
    // a check sent earlier that was delivered after the 45 s wait (last 30 days): verified now, no new message
    const ten0 = to.slice(-10);
    const { data: prev } = await db.from('nx_wa_msgs').select('id').eq('dir', 'out').eq('event', 'vcheck').eq('wa', to).in('status', ['delivered', 'read']).gte('at', new Date(Date.now() - 30 * 864e5).toISOString()).limit(1);
    if (prev && prev.length) {
      const now0 = new Date().toISOString();
      const { data: f0 } = await db.from('nx_docs').select('data').eq('collection', 'vendors').eq('id', vid).maybeSingle();
      if (f0?.data) await db.from('nx_docs').update({ data: { ...f0.data, mobile_ok: ten0, mobile_ok_at: now0 }, updated_at: now0 }).eq('collection', 'vendors').eq('id', vid);
      return out({ ok: true, reason: 'WhatsApp delivered earlier', mobile: ten0 });
    }
    // limits a day: 40 checks per user (300 for Admin), 400 in all
    const isAdmin = ['superadmin', 'admin'].includes(String(me.role || ''));
    const since = new Date(Date.now() - 864e5).toISOString();
    const { data: urow } = await db.from('nx_docs').select('data').eq('collection', 'users').ilike('data->>email', me.email).limit(1);
    const byName = String(urow?.[0]?.data?.name || me.email);
    const [{ count: all }, { count: mine }] = await Promise.all([
      db.from('nx_wa_msgs').select('id', { count: 'exact', head: true }).eq('dir', 'out').eq('event', 'vcheck').gte('at', since),
      db.from('nx_wa_msgs').select('id', { count: 'exact', head: true }).eq('dir', 'out').eq('event', 'vcheck').eq('by_name', byName).gte('at', since)
    ]);
    if ((all || 0) >= 400 || (mine || 0) >= (isAdmin ? 300 : 40)) return out({ error: 'Daily limit of mobile checks reached — try tomorrow' }, 429);
    const name = safe(vrow.data.name);
    const sendRaw = async (payload: Doc): Promise<[string, string]> => {
      const r = await fetch(GRAPH + phoneId + '/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }) });
      const j = await r.json().catch(() => ({}));
      return [j.messages?.[0]?.id || '', j.messages && j.messages.length ? '' : String(j.error?.error_data?.details || j.error?.message || r.status)];
    };
    const tryLang = (lang: string) => sendRaw({ to, type: 'template', template: { name: tpl, language: { code: lang }, components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }] } });
    let [wamid, err] = await tryLang('en');
    if (err && /language|locale/i.test(err)) [wamid, err] = await tryLang('en_US');
    if (err && /parameter|component/i.test(err)) [wamid, err] = await sendRaw({ to, type: 'template', template: { name: tpl, language: { code: 'en' } } });
    await db.from('nx_wa_msgs').insert({ id: wamid || crypto.randomUUID(), wa: to, name: String(vrow.data.name || '') || null, dir: 'out', type: 'template', body: 'Mobile check for vendor ' + name, template: tpl, status: err ? 'failed' : 'sent', error: err || null, by_name: byName, seen: true, event: 'vcheck', rid: vid, ref: String(vrow.data.name || '') });
    if (err || !wamid) return out({ ok: false, reason: 'WhatsApp could not be sent: ' + String(err || 'no message id').slice(0, 200) });
    let st = '', why = '';
    for (let i = 0; i < 15 && !['delivered', 'read', 'failed'].includes(st); i++) {
      await sleep(3000);
      const { data: m } = await db.from('nx_wa_msgs').select('status, error').eq('id', wamid).maybeSingle();
      st = String(m?.status || ''); why = String(m?.error || '');
    }
    if (st !== 'delivered' && st !== 'read') return out({ ok: false, reason: st === 'failed' ? 'WhatsApp not delivered' + (why ? ': ' + why.slice(0, 200) : ' — the number may not be on WhatsApp') : 'WhatsApp not delivered within 45 seconds — the number may not be on WhatsApp or the phone is off; try again' });
    const now = new Date().toISOString(); const ten = to.slice(-10);
    const { data: fresh } = await db.from('nx_docs').select('data').eq('collection', 'vendors').eq('id', vid).maybeSingle();
    if (fresh?.data) await db.from('nx_docs').update({ data: { ...fresh.data, mobile_ok: ten, mobile_ok_at: now }, updated_at: now }).eq('collection', 'vendors').eq('id', vid);
    return out({ ok: true, reason: 'WhatsApp ' + st, mobile: ten });
  } catch (e) {
    return out({ error: String((e as Error).message || e) }, 500);
  }
});
