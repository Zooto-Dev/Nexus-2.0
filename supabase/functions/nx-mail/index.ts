// Nexus 2.0 mail sender: hands a queued mail (nx_docs collection 'mail_queue') to the Google Apps Script mailer.
// The browser only says WHICH queued mail to send; the text and recipients are read here from the database,
// and recipients must be a known address (Settings alert emails, users, vendors), so nobody can use this to
// mail arbitrary people from the company account.
// Secrets (Supabase → Edge Functions → Secrets): GAS_MAIL_URL (Apps Script web-app URL), GAS_MAIL_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Doc = Record<string, any>;
const EMAIL = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;
// m<mobile>@mobile.zootofashion.com is only a login name for people who sign in with their mobile (no mailbox): never mailed
const list = (s: unknown) => String(s ?? '').split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => x && !x.endsWith('@mobile.zootofashion.com'));
const MAX_PDF = 5 * 1024 * 1024;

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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// can this domain receive mail? '' = yes (or DNS not reachable: the bounce check still runs), else the reason
async function domainError(dom: string): Promise<string> {
  const ask = async (type: string) => (await (await fetch('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(dom) + '&type=' + type, { headers: { accept: 'application/dns-json' } })).json()) as Doc;
  try {
    const mx = await ask('MX');
    if (mx.Status === 3) return 'the domain ' + dom + ' does not exist';
    const recs = (mx.Answer || []).filter((a: Doc) => a.type === 15);
    if (recs.length) return recs.every((a: Doc) => /^0\s+\.?$/.test(String(a.data).trim())) ? dom + ' does not accept mail' : '';
    const a = await ask('A');
    return (a.Answer || []).some((x: Doc) => x.type === 1) ? '' : dom + ' has no mail server';
  } catch (_e) { return ''; }
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, adminKey(), { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return out({ error: 'Method not allowed' }, 405);
  try {
    const b = await req.json();
    const uid = jwtUser((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!uid) return out({ error: 'Not signed in' }, 401);
    const { data: me } = await db.from('nx_profiles').select('role, email').eq('user_id', uid).maybeSingle();
    if (!me) return out({ error: 'No Nexus profile for this login' }, 403);
    const isAdmin = ['superadmin', 'admin'].includes(me.role);

    const url = Deno.env.get('GAS_MAIL_URL') || '', secret = Deno.env.get('GAS_MAIL_SECRET') || '';
    if (!/^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(url) || !secret) return out({ ok: false, error: 'Mail is not set up yet (GAS_MAIL_URL / GAS_MAIL_SECRET)' });

    // addresses Nexus may write to
    const docs = async (col: string) => ((await db.from('nx_docs').select('data').eq('collection', col)).data || []).map((r: { data: Doc }) => r.data);
    const [settingsRow, users, vendors, contacts, leads, vreqs] = await Promise.all([db.from('nx_docs').select('data').eq('collection', 'settings').eq('id', 'main').maybeSingle(), docs('users'), docs('vendors'), docs('contacts'), docs('leads'), docs('vendor_requests')]);
    const allowed = new Set<string>();
    Object.values((settingsRow.data?.data || {}) as Doc).forEach((v) => { if (typeof v === 'string') list(v).filter((x) => EMAIL.test(x)).forEach((x) => allowed.add(x)); });
    [...users, ...vendors, ...contacts, ...leads, ...vreqs].forEach((u) => list(u.email).filter((x) => EMAIL.test(x)).forEach((x) => allowed.add(x)));

    // every mail that goes to a vendor carries the purchase mailbox in CC (Settings: purchase_cc, else the company email)
    const sDoc = (settingsRow.data?.data || {}) as Doc;
    const purchaseCc = list(sDoc.purchase_cc || sDoc.email || '').find((x) => EMAIL.test(x)) || '';
    const vendorMails = new Set<string>(); vendors.forEach((v) => list(v.email).filter((x) => EMAIL.test(x)).forEach((x) => vendorMails.add(x)));
    const sendOne = async (row: Doc, pdf?: { b64: string; name: string }) => {
      const to = list(row.to), cc = list(row.cc);
      if (purchaseCc && [...to, ...cc].some((x) => vendorMails.has(x)) && !to.includes(purchaseCc) && !cc.includes(purchaseCc)) { cc.push(purchaseCc); row = { ...row, cc: cc.join(',') }; }
      const bad = [...to, ...cc].find((x) => !EMAIL.test(x) || !allowed.has(x));
      let status = 'sent', error = '';
      if (!to.length) { status = 'no_recipient'; error = 'No recipient'; }
      else if (bad) { status = 'failed'; error = bad + ' is not a Nexus user, vendor or Settings alert email'; }
      else {
        const payload: Doc = { secret, to: to.join(','), cc: cc.join(','), subject: String(row.subject || '').slice(0, 250), body: String(row.body || '').slice(0, 20000), ref: String(row.ref || '') };
        // sender settings of this mail type: name, no-reply, reply-to and the Gmail alias to send from
        payload.name = String(row.name || 'Nexus 2.0').replace(/[\r\n<>"]+/g, ' ').slice(0, 80);
        payload.noReply = row.no_reply === true;
        const rt = list(row.reply_to)[0] || '', fr = list(row.from)[0] || '';
        if (EMAIL.test(rt)) payload.replyTo = rt;
        if (EMAIL.test(fr)) payload.from = fr;
        if (pdf) payload.attachments = [{ name: pdf.name, mime: 'application/pdf', data: pdf.b64 }];
        try {
          const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), redirect: 'follow' });
          const j = await r.json().catch(() => ({}));
          if (!j.ok) { status = 'failed'; error = String(j.error || 'Apps Script answered ' + r.status).slice(0, 300); }
        } catch (e) { status = 'failed'; error = String((e as Error).message || e).slice(0, 300); }
      }
      const data = { ...row, status, error, sent_at: status === 'sent' ? new Date().toISOString() : (row.sent_at || ''), tries: (Number(row.tries) || 0) + 1 };
      await db.from('nx_docs').update({ data, updated_at: new Date().toISOString() }).eq('collection', 'mail_queue').eq('id', row.id);
      return { id: row.id, status, error };
    };

    // Google Calendar for EA → Meetings (create / update / cancel / list), passed to the Apps Script
    if (b.action === 'calendar') {
      // Admin, or a user whose Access settings give EA = Edit (same rule the app uses)
      const acc = ((settingsRow.data?.data || {}) as Doc).access || {};
      const meUser = users.find((u) => String(u.email || '').toLowerCase() === String(me.email || '').toLowerCase()) || {};
      const lv = (o: Doc | undefined) => (o && (o.ea || o['s:ea'])) || '';
      const eaLevel = lv((acc.user || {})[meUser.id]) || lv((acc.desig || {})[(meUser.department || '') + '|' + (meUser.designation || '')]) || lv((acc.dept || {})[meUser.department || '']) || lv(acc.role_user) || 'none';
      if (!isAdmin && eaLevel !== 'edit') return out({ error: 'Only Admin or a user with EA edit access can manage meetings' }, 403);
      const op = String(b.op || '');
      if (!['create', 'update', 'cancel', 'list'].includes(op)) return out({ error: 'Unknown calendar action' }, 400);
      const guests = [...new Set((Array.isArray(b.guests) ? b.guests : []).map((x: unknown) => String(x).trim().toLowerCase()).filter((x: string) => EMAIL.test(x)))].slice(0, 30);
      const payload: Doc = { secret, action: 'calendar', op, id: String(b.id || '').slice(0, 300), title: String(b.title || '').slice(0, 200), start: String(b.start || ''), end: String(b.end || ''), from: String(b.from || ''), to: String(b.to || ''), guests, location: String(b.location || '').slice(0, 300), description: String(b.description || '').slice(0, 5000), meet: b.meet === true };
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), redirect: 'follow' });
        const j = await r.json().catch(() => ({}));
        if (!j.ok) return out({ ok: false, error: String(j.error || 'Apps Script answered ' + r.status).slice(0, 300) });
        return out(j);
      } catch (e) { return out({ ok: false, error: String((e as Error).message || e).slice(0, 300) }); }
    }
    // email check (vendor email IDs): domain takes mail → a short mail is sent → no bounce within ~35 s = OK
    if (b.action === 'verify') {
      const emails = [...new Set((Array.isArray(b.emails) ? b.emails : []).map((x: unknown) => String(x).trim().toLowerCase()))].filter(Boolean).slice(0, 10) as string[];
      if (!emails.length) return out({ error: 'No email' }, 400);
      const since = new Date(Date.now() - 864e5).toISOString();
      const { count } = await db.from('nx_docs').select('id', { count: 'exact', head: true }).eq('collection', 'mail_queue').eq('data->>kind', 'verify').eq('data->>uid', uid).gte('updated_at', since);
      const cap = isAdmin ? 300 : 60;   // a day per user; Admin checks the whole vendor list
      if ((count || 0) + emails.length > cap) return out({ error: 'Daily limit of ' + cap + ' email checks reached — try tomorrow' }, 429);
      const s = (settingsRow.data?.data || {}) as Doc;
      const company = String(s.company || 'Zooto Fashion Pvt Ltd').replace(/[\r\n<>"]+/g, ' ').slice(0, 80);
      const subject = 'Email ID registered with ' + company;
      const body = 'Dear Sir / Madam,\n\nThis email ID has been registered with ' + company + ' for purchase orders and other communication.\n\nNo reply is needed.\n\nRegards,\n' + company;
      const res: Record<string, { ok: boolean; reason: string }> = {};
      const sent: string[] = [];
      for (const e of emails) {
        if (!EMAIL.test(e)) { res[e] = { ok: false, reason: 'Email ID is not valid' }; continue; }
        const de = await domainError(e.split('@')[1]);
        if (de) { res[e] = { ok: false, reason: de }; continue; }
        try {
          // sent from the mailbox itself (not no-reply) so that a bounce comes back to it and can be found
          const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret, to: e, subject, body, name: company, ref: 'email-check' }), redirect: 'follow' });
          const j = await r.json().catch(() => ({}));
          if (j.ok) sent.push(e); else res[e] = { ok: false, reason: 'mail could not be sent: ' + String(j.error || r.status).slice(0, 200) };
        } catch (x) { res[e] = { ok: false, reason: 'mail could not be sent: ' + String((x as Error).message || x).slice(0, 200) }; }
      }
      if (sent.length) {
        await sleep(35000);
        let bounced: string[] = [], note = '';
        try {
          const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret, action: 'bounces', emails: sent }), redirect: 'follow' });
          const j = await r.json().catch(() => ({}));
          if (j.ok && Array.isArray(j.bounced)) bounced = j.bounced.map((x: unknown) => String(x).toLowerCase()); else note = ' (bounce check not available — update the Apps Script)';
        } catch (_x) { note = ' (bounce check failed)'; }
        sent.forEach((e) => { res[e] = bounced.includes(e) ? { ok: false, reason: 'mail bounced — this address does not exist' } : { ok: true, reason: 'mail delivered' + note }; });
      }
      const now = new Date().toISOString();
      await db.from('nx_docs').upsert(emails.map((e) => ({ collection: 'mail_queue', id: 'vchk_' + crypto.randomUUID(), updated_at: now,
        data: { kind: 'verify', uid, to: e, subject, body, ref: 'email-check', status: res[e].ok ? 'sent' : 'failed', error: res[e].ok ? '' : res[e].reason, at: now, sent_at: res[e].ok ? now : '', by: me.email || '', name: company } })).map((r) => ({ ...r, data: { ...r.data, id: r.id } })));
      // a vendor's email that passed is marked verified here, on the server (the browser cannot set it: a DB trigger keeps it)
      const vid = String(b.vendor_id || '');
      if (vid && emails.length === 1 && res[emails[0]]?.ok) {
        const { data: vrow } = await db.from('nx_docs').select('data').eq('collection', 'vendors').eq('id', vid).maybeSingle();
        if (vrow?.data) await db.from('nx_docs').update({ data: { ...vrow.data, email_ok: emails[0], email_ok_at: now }, updated_at: now }).eq('collection', 'vendors').eq('id', vid);
      }
      return out({ ok: true, results: emails.map((e) => ({ email: e, ...res[e] })) });
    }
    // one queued mail (normal use, right after it is queued); a failed one only by Admin
    if (b.id) {
      const { data: rec } = await db.from('nx_docs').select('data').eq('collection', 'mail_queue').eq('id', String(b.id)).maybeSingle();
      const row = rec?.data as Doc | undefined;
      if (!row) return out({ error: 'Mail not found' }, 404);
      if (row.status === 'sent') return out({ ok: true, skipped: 'already sent' });
      if (row.status !== 'queued' && !isAdmin) return out({ error: 'Only Admin can resend a mail' }, 403);
      if (row.attach_pdf && !b.pdf) return out({ error: 'This mail goes with its PDF — send it again from where it was made' }, 400);
      let pdf: { b64: string; name: string } | undefined;
      if (b.pdf) {
        const bytes = atob(String(b.pdf).slice(0, 8)).slice(0, 5);
        if (bytes !== '%PDF-' || String(b.pdf).length > MAX_PDF * 1.4) return out({ error: 'PDF missing or invalid' }, 400);
        pdf = { b64: String(b.pdf), name: String(b.pdf_name || 'Nexus.pdf').replace(/[^\w.-]/g, '_').slice(0, 80) };
      }
      const r = await sendOne(row, pdf);
      return out({ ok: r.status === 'sent', ...r });
    }
    // Admin: send everything still queued (e.g. mails made while mail was not set up)
    if (b.action === 'flush') {
      if (!isAdmin) return out({ error: 'Only Admin' }, 403);
      const rows = (await docs('mail_queue')).filter((r) => r.status === 'queued' && !r.attach_pdf).slice(0, 25);
      const res = [];
      for (const r of rows) res.push(await sendOne(r));
      return out({ ok: res.every((r) => r.status === 'sent'), sent: res.filter((r) => r.status === 'sent').length, failed: res.filter((r) => r.status !== 'sent').length });
    }
    return out({ error: 'Nothing to do' }, 400);
  } catch (e) {
    return out({ error: String((e as Error).message || e) }, 500);
  }
});
