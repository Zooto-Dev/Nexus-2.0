// Nexus 2.0 — Tally helper bridge. The helper (a PowerShell script on the Tally computer) talks only to this function,
// outbound over HTTPS, with its own key (x-helper-key). The key is stored here only as a SHA-256 hash; it is made by the
// Super Admin in Nexus (action "newkey") and shown once in their browser. The helper never gets a database key.
//   helper:  poll   → queued Tally jobs (voucher XML built by Nexus) + heartbeat
//            result → what Tally answered (created / errors); marks the invoice / debit note / bill as in Tally
//            pdf    → Tally's own PDF of the voucher; stored privately, linked to the record, and mailed to the party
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
const EMAIL = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;

async function getDoc(col: string, id: string): Promise<Doc | null> { const { data } = await db.from('nx_docs').select('data').eq('collection', col).eq('id', id).maybeSingle(); return (data?.data as Doc) || null; }
async function putDoc(col: string, id: string, data: Doc) { await db.from('nx_docs').update({ data: { ...data, updated_at: now(), updated_by: 'Tally Helper' }, updated_at: now() }).eq('collection', col).eq('id', id); }
async function audit(action: string, ref: string, detail: string) {
  const id = 'aud_th_' + crypto.randomUUID().slice(0, 12);
  await db.from('nx_docs').insert({ collection: 'audit', id, data: { id, at: now(), user: 'Tally Helper', user_id: 'tally_helper', action, ref, detail: detail.slice(0, 500) }, updated_at: now() });
}

// Tally's PDF to the party: debit note → vendor, sales invoice → customer; purchase mailbox in CC (same mailer as nx-mail)
async function mailPdf(job: Doc, rec: Doc, b64: string, name: string): Promise<string> {
  const url = Deno.env.get('GAS_MAIL_URL') || '', secret = Deno.env.get('GAS_MAIL_SECRET') || '';
  if (!url || !secret) return 'mail not set up';
  const { data: sRow } = await db.from('nx_docs').select('data').eq('collection', 'settings').eq('id', 'main').maybeSingle();
  const s = (sRow?.data || {}) as Doc; const co = String(s.company || 'Zooto Fashion Pvt Ltd');
  const cc = String(s.purchase_cc || s.email || '').split(/[,;\s]+/).find((x) => EMAIL.test(x)) || '';
  let to = '', subject = '', body = '';
  if (job.kind === 'dn') {
    const { data: vs } = await db.from('nx_docs').select('data').eq('collection', 'vendors');
    const v = (vs || []).map((r: { data: Doc }) => r.data).find((x) => String(x.name || '').toLowerCase() === String(rec.vendor || '').toLowerCase());
    to = String(v?.email || '').toLowerCase();
    subject = 'Debit Note ' + rec.no + ' against Invoice ' + (rec.invoice || '-') + ' — ' + co;
    body = 'Dear ' + (rec.vendor || 'Sir / Madam') + ',\n\nPlease find attached our Debit Note ' + rec.no + ' against your Invoice No. ' + (rec.invoice || '-') + ' for short / rejected material.\n\nDebit Note value: Rs ' + Number(rec.total || 0).toLocaleString('en-IN') + ' (incl. GST)\n\nKindly adjust this amount in your ledger and acknowledge by replying to this email.\n\nRegards,\nAccounts / Purchase Department\n' + co;
  } else if (job.kind === 'si') {
    to = String(rec.bill?.email || '').toLowerCase();
    if (!to) { const { data: cs } = await db.from('nx_docs').select('data').eq('collection', 'customers'); const c = (cs || []).map((r: { data: Doc }) => r.data).find((x) => x.id === rec.customer_id); to = String(c?.email || '').toLowerCase(); }
    subject = 'Tax Invoice ' + rec.no + ' — ' + co;
    body = 'Dear Sir / Madam,\n\nPlease find attached our Tax Invoice ' + rec.no + ' dated ' + (rec.date || '') + (rec.so ? ' against your order ' + rec.so : '') + '.\n\nInvoice value: Rs ' + Number(rec.total || 0).toLocaleString('en-IN') + '\n\nRegards,\nAccounts\n' + co;
  } else return 'no mail for this kind';
  if (!EMAIL.test(to)) return 'no email for the party';
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow',
    body: JSON.stringify({ secret, to, cc, subject, body, name: co + ' — Accounts', replyTo: cc || undefined, from: cc || undefined, ref: String(rec.no || ''), attachments: [{ name, mime: 'application/pdf', data: b64 }] }) });
  const j = await r.json().catch(() => ({}));
  const mid = 'mq_th_' + crypto.randomUUID().slice(0, 12);
  await db.from('nx_docs').insert({ collection: 'mail_queue', id: mid, data: { id: mid, to, cc, subject, body, ref: String(rec.no || ''), name: co + ' — Accounts', status: j.ok ? 'sent' : 'failed', error: j.ok ? '' : String(j.error || r.status), at: now(), sent_at: j.ok ? now() : '', by: 'Tally Helper', attach_pdf: true }, updated_at: now() });
  return j.ok ? 'mailed to ' + to : 'mail failed: ' + String(j.error || r.status).slice(0, 150);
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
      const { data } = await db.from('nx_docs').select('id, data').eq('collection', 'tally_jobs').in('data->>status', ['queued', 'sent']).order('updated_at').limit(10);
      // only "create" imports go to Tally: nothing that deletes, alters or cancels, and only Import Data requests
      const safeXml = (x: string) => !x || (/<TALLYREQUEST>Import Data<\/TALLYREQUEST>/.test(x) && !/ACTION="(Delete|Alter|Cancel|Remove)"/i.test(x) && !/<TALLYREQUEST>(?!Import Data)/.test(x));
      const bad = (data || []).filter((r: { id: string; data: Doc }) => r.data.status === 'queued' && !(safeXml(String(r.data.masters || '')) && safeXml(String(r.data.vch || ''))));
      for (const r of bad) { await putDoc('tally_jobs', r.id, { ...r.data, status: 'error', error: 'Refused: only new entries may be sent to Tally' }); await audit('tally.helper_refused', String(r.data.ref_no || r.id), 'job refused (not a plain create)'); }
      // helpers before 1.8 tried to make Tally print by itself, which crashed Tally: they get no PDF jobs
      const oldHelper = /^1\.[0-7]$/.test(String(b.version || ''));
      const jobs = (data || []).filter((r: { id: string; data: Doc }) => !bad.includes(r) && !(oldHelper && r.data.status === 'sent')).map((r: { id: string; data: Doc }) => ({ id: r.id, kind: r.data.kind, ref_no: r.data.ref_no, status: r.data.status, masters: r.data.status === 'queued' ? r.data.masters || '' : '', vch: r.data.status === 'queued' ? r.data.vch || '' : '', vch_type: r.data.vch_type || '', date: r.data.date || '', want_pdf: !!r.data.want_pdf, sent_at: r.data.sent_at || '', vchid: (String(r.data.response || '').match(/<LASTVCHID>\s*(\d+)/) || [])[1] || '' }));
      return out({ ok: true, jobs });
    }
    const jid = String(b.id || '');
    const { data: jrow } = await db.from('nx_docs').select('data').eq('collection', 'tally_jobs').eq('id', jid).maybeSingle();
    const job = jrow?.data as Doc | undefined;
    if (!job) return out({ error: 'Job not found' }, 404);
    const col = COL[job.kind]; const rec = col ? await getDoc(col, job.ref_id) : null;

    if (b.action === 'result') {
      const ok = b.ok === true; const resp = String(b.response || '').slice(0, 4000);
      const upd = { ...job, status: ok ? (job.want_pdf ? 'sent' : 'done') : 'error', error: ok ? '' : String(b.error || 'Tally did not create it').slice(0, 1000), response: resp, sent_at: ok ? now() : (job.sent_at || ''), tries: Number(job.tries || 0) + 1 };
      await putDoc('tally_jobs', jid, upd);
      if (ok && rec && col) await putDoc(col, job.ref_id, { ...rec, tally_at: now(), tally_by: 'Tally Helper' });
      await audit(ok ? 'tally.helper_sent' : 'tally.helper_error', String(job.ref_no || ''), ok ? 'created in Tally' : upd.error);
      return out({ ok: true });
    }
    // what the helper tried to get Tally's PDF automatically (kept on the job so the method can be found / fixed)
    if (b.action === 'diag') { await putDoc('tally_jobs', jid, { ...job, diag: String(b.diag || '').slice(0, 6000), diag_at: now() }); return out({ ok: true }); }
    if (b.action === 'pdf') {
      const b64 = String(b.pdf || ''); if (atob(b64.slice(0, 8)).slice(0, 5) !== '%PDF-' || b64.length > 14e6) return out({ error: 'Not a PDF' }, 400);
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const path = new Date().toISOString().slice(0, 7) + '/' + job.kind + '-' + String(job.ref_no || jid).replace(/[^A-Za-z0-9_-]/g, '_') + '-' + Date.now().toString(36) + '.pdf';
      const { error } = await db.storage.from('tally-docs').upload(path, bytes, { contentType: 'application/pdf' });
      if (error) return out({ error: 'Upload failed: ' + error.message }, 500);
      let mail = '';
      if (rec && col) { await putDoc(col, job.ref_id, { ...rec, tally_pdf: path, tally_pdf_at: now() }); if (job.mail) mail = await mailPdf(job, rec, b64, String(job.ref_no || 'Document').replace(/[^A-Za-z0-9_-]/g, '_') + '.pdf'); }
      await putDoc('tally_jobs', jid, { ...job, status: 'done', pdf: path, mail_result: mail });
      if (rec && col && mail.startsWith('mailed')) { const r2 = await getDoc(col, job.ref_id); if (r2) await putDoc(col, job.ref_id, { ...r2, mailed_at: now() }); }
      await audit('tally.helper_pdf', String(job.ref_no || ''), 'Tally PDF saved' + (mail ? ' · ' + mail : ''));
      return out({ ok: true, path, mail });
    }
    return out({ error: 'Unknown action' }, 400);
  } catch (e) {
    return out({ error: String((e as Error).message || e) }, 500);
  }
});
