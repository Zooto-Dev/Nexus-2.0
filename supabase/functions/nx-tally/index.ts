// Nexus 2.0 — Tally helper bridge. The helper (a PowerShell script on the Tally computer) talks only to this function,
// outbound over HTTPS, with its own key (x-helper-key). The key is stored here only as a SHA-256 hash; it is made by the
// Super Admin in Nexus (action "newkey") and shown once in their browser. The helper never gets a database key.
//   helper:  poll   → queued Tally jobs (voucher XML built by Nexus) + heartbeat
//            result → what Tally answered (created / errors); marks the invoice / debit note / bill as in Tally
//   Nexus:   newkey (Super Admin only)
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-helper-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Doc = Record<string, any>;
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
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('');
const now = () => new Date().toISOString();
const COL: Record<string, string> = { si: 'sales_invoices', dn: 'debit_notes', pb: 'purchase_bills', grn: 'grns' };

async function getDoc(col: string, id: string): Promise<Doc | null> { const { data } = await db.from('nx_docs').select('data').eq('collection', col).eq('id', id).maybeSingle(); return (data?.data as Doc) || null; }
async function putDoc(col: string, id: string, data: Doc) { await db.from('nx_docs').update({ data: { ...data, updated_at: now(), updated_by: 'Tally Helper' }, updated_at: now() }).eq('collection', col).eq('id', id); }
async function audit(action: string, ref: string, detail: string) {
  const id = 'aud_th_' + crypto.randomUUID().slice(0, 12);
  await db.from('nx_docs').insert({ collection: 'audit', id, data: { id, at: now(), user: 'Tally Helper', user_id: 'tally_helper', action, ref, detail: detail.slice(0, 500) }, updated_at: now() });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return out({ error: 'Method not allowed' }, 405);
  try {
    const b = await req.json().catch(() => ({})) as Doc;

    // ---- Nexus: the Super Admin makes a new helper key (the old one stops working) ----
    if (b.action === 'newkey') {
      const uid = jwtUser((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
      if (!uid) return out({ error: 'Not signed in' }, 401);
      const { data: me } = await db.from('nx_profiles').select('role, email').eq('user_id', uid).maybeSingle();
      if (!me || me.role !== 'superadmin') return out({ error: 'Only the Super Admin can make the helper key' }, 403);
      const raw = new Uint8Array(32); crypto.getRandomValues(raw);
      const key = 'nxth_' + Array.from(raw).map((x) => x.toString(16).padStart(2, '0')).join('');
      const { error: kErr } = await db.from('nx_tally_helper').upsert({ id: 1, key_hash: await sha(key), created_at: now(), created_by: me.email, last_seen: null });
      if (kErr) return out({ error: 'The key could not be saved: ' + kErr.message }, 500);   // never hand out a key that is not stored
      await audit('tally.helper_key', 'Tally Helper', 'new helper key made by ' + me.email + ' (the old key stops working)');
      return out({ ok: true, key });
    }

    // ---- the helper ----
    const hk = req.headers.get('x-helper-key') || '';
    if (!hk) return out({ error: 'No helper key' }, 401);
    const { data: hrow } = await db.from('nx_tally_helper').select('key_hash').eq('id', 1).maybeSingle();
    if (!hrow || hrow.key_hash !== await sha(hk)) return out({ error: 'Wrong helper key — make a new one in Nexus › Accounts › Tally Sync' }, 401);
    const info = { host: String(b.host || '').slice(0, 60), version: String(b.version || '').slice(0, 20), tally: String(b.tally || '').slice(0, 120) };
    await db.from('nx_tally_helper').update({ last_seen: now(), info }).eq('id', 1);
    await db.from('nx_docs').upsert({ collection: 'tally_helper', id: 'main', data: { id: 'main', last_seen: now(), ...info }, updated_at: now() });

    if (b.action === 'poll') {
      // switched off in Nexus (Accounts › Tally Sync): the helper gets nothing to send
      const { data: sRow } = await db.from('nx_docs').select('data').eq('collection', 'settings').eq('id', 'main').maybeSingle();
      if (!((sRow?.data as Doc)?.tally?.helper)) return out({ ok: true, jobs: [], off: true });
      const { data } = await db.from('nx_docs').select('id, data').eq('collection', 'tally_jobs').in('data->>status', ['queued', 'sent']).order('updated_at').limit(10);
      // only "create" imports go to Tally: nothing that deletes, alters or cancels, and only Import Data requests
      const safeXml = (x: string) => !x || (/<TALLYREQUEST>Import Data<\/TALLYREQUEST>/.test(x) && !/ACTION="(Delete|Alter|Cancel|Remove)"/i.test(x) && !/<TALLYREQUEST>(?!Import Data)/.test(x));
      const bad = (data || []).filter((r: { id: string; data: Doc }) => r.data.status === 'queued' && !(safeXml(String(r.data.masters || '')) && safeXml(String(r.data.vch || ''))));
      for (const r of bad) { await putDoc('tally_jobs', r.id, { ...r.data, status: 'error', error: 'Refused: only new entries may be sent to Tally' }); await audit('tally.helper_refused', String(r.data.ref_no || r.id), 'job refused (not a plain create)'); }
      const jobs = (data || []).filter((r: { id: string; data: Doc }) => !bad.includes(r) && r.data.status === 'queued').map((r: { id: string; data: Doc }) => ({ id: r.id, kind: r.data.kind, ref_no: r.data.ref_no, status: r.data.status, masters: r.data.status === 'queued' ? r.data.masters || '' : '', vch: r.data.status === 'queued' ? r.data.vch || '' : '', vch_type: r.data.vch_type || '', date: r.data.date || '', want_pdf: !!r.data.want_pdf, sent_at: r.data.sent_at || '' }));
      return out({ ok: true, jobs });
    }
    const jid = String(b.id || '');
    const { data: jrow } = await db.from('nx_docs').select('data').eq('collection', 'tally_jobs').eq('id', jid).maybeSingle();
    const job = jrow?.data as Doc | undefined;
    if (!job) return out({ error: 'Job not found' }, 404);
    const col = COL[job.kind]; const rec = col ? await getDoc(col, job.ref_id) : null;

    if (b.action === 'result') {
      const ok = b.ok === true; const resp = String(b.response || '').slice(0, 4000);
      const upd = { ...job, status: ok ? 'done' : 'error', error: ok ? '' : String(b.error || 'Tally did not create it').slice(0, 1000), response: resp, sent_at: ok ? now() : (job.sent_at || ''), tries: Number(job.tries || 0) + 1 };
      await putDoc('tally_jobs', jid, upd);
      if (ok && rec && col) await putDoc(col, job.ref_id, { ...rec, tally_at: now(), tally_by: 'Tally Helper' });
      await audit(ok ? 'tally.helper_sent' : 'tally.helper_error', String(job.ref_no || ''), ok ? 'created in Tally' : upd.error);
      return out({ ok: true });
    }
    return out({ error: 'Unknown action' }, 400);
  } catch (e) {
    return out({ error: String((e as Error).message || e) }, 500);
  }
});
