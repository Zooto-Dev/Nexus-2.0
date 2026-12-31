// Nexus 2.0 ↔ Nexus_Payroll bridge: who is present today (for EA → MOM / Meetings attendees).
// Reads only today's attendance names from the payroll project; nothing else is exposed.
// Secrets (Supabase → Edge Functions → Secrets): PAYROLL_KEY — a key of the Nexus_Payroll project. Actions: present (EA), hierarchy (admin), kra_push (Nexus work → Payroll ESS My KRA),
// presence (checklist: on which dates each Nexus user punched in — yes/no only, nothing else), tickets (Payroll Admin / HR tickets as tasks).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
let ACT = '';
const out = (body: unknown, status = 200) => { if (status >= 500) console.error('nx-hr ' + ACT + ' ' + status + ': ' + JSON.stringify(body).slice(0, 300)); return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } }); };
type Doc = Record<string, any>;
const PAYROLL_URL = Deno.env.get('PAYROLL_URL') || 'https://fhayathwghpatsmvyvix.supabase.co';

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return out({ error: 'Method not allowed' }, 405);
  try {
    const b = await req.json(); ACT = String((b && b.action) || '');
    const uid = jwtUser((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!uid) return out({ error: 'Not signed in' }, 401);
    const { data: me } = await db.from('nx_profiles').select('role, email').eq('user_id', uid).maybeSingle();
    if (!me) return out({ error: 'No Nexus profile for this login' }, 403);
    const isAdmin = ['superadmin', 'admin'].includes(me.role);
    // Admin, or a user whose Access settings give EA = Edit (same rule the app uses)
    const [{ data: sRow }, { data: uRows }] = await Promise.all([db.from('nx_docs').select('data').eq('collection', 'settings').eq('id', 'main').maybeSingle(), db.from('nx_docs').select('data').eq('collection', 'users')]);
    const acc = ((sRow?.data || {}) as Doc).access || {};
    const users = (uRows || []).map((r: { data: Doc }) => r.data);
    const meUser = users.find((u) => String(u.email || '').toLowerCase() === String(me.email || '').toLowerCase()) || {};
    const lv = (o: Doc | undefined) => (o && (o.ea || o['s:ea'])) || '';
    const eaLevel = lv((acc.user || {})[meUser.id]) || lv((acc.desig || {})[(meUser.department || '') + '|' + (meUser.designation || '')]) || lv((acc.dept || {})[meUser.department || '']) || lv(acc.role_user) || 'none';
    // Nexus → Payroll: each employee's work in Nexus (responsibilities, current tasks, MIS score) for the ESS "My KRA" page.
    // Only Nexus data goes across; nothing is read from Payroll. Admin pushes everyone; anyone else only their own row.
    if (b.action === 'kra_push') {
      const key0 = Deno.env.get('PAYROLL_KEY') || '';
      if (!key0) return out({ error: 'Payroll link is not set up (PAYROLL_KEY secret missing)' }, 400);
      const rows = Array.isArray(b.rows) ? b.rows.slice(0, 300) : [];
      const mine = String(meUser.emp_code || '').trim().toUpperCase();
      const ok = rows.map((r: Doc) => ({ employee_code: String(r && r.code || '').trim().toUpperCase(), data: r && r.data }))
        .filter((r: Doc) => /^[A-Z]{1,4}\d{2,7}$/.test(r.employee_code) && r.data && typeof r.data === 'object' && JSON.stringify(r.data).length < 120000)
        .filter((r: Doc) => isAdmin || (mine && r.employee_code === mine))
        .map((r: Doc) => ({ ...r, updated_at: new Date().toISOString() }));
      if (!ok.length) return out({ ok: true, saved: 0 });
      const hr = createClient(PAYROLL_URL, key0, { auth: { persistSession: false } });
      const { error } = await hr.from('nexus_work').upsert(ok, { onConflict: 'employee_code' });
      if (error) return out({ error: 'Payroll database: ' + error.message }, 500);
      return out({ ok: true, saved: ok.length });
    }
    // Checklist: a daily task is not due on a day its doer did not punch in. Only Nexus users' employee codes,
    // only the dates they punched in (no times, no names, nothing else), at most 62 days up to today. Not stored in Nexus.
    if (b.action === 'presence') {
      const key1 = Deno.env.get('PAYROLL_KEY') || '';
      if (!key1) return out({ error: 'Payroll link is not set up (PAYROLL_KEY secret missing)' }, 400);
      const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      const ymd = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
      let to = ymd(b.to) || today; if (to > today) to = today;
      let from = ymd(b.from) || to; const min = new Date(Date.parse(to + 'T00:00:00Z') - 61 * 86400000).toISOString().slice(0, 10); if (from < min) from = min; if (from > to) from = to;
      const codes = [...new Set(users.filter((u) => u.active !== false && u.doer).map((u) => String(u.emp_code || '').trim().toUpperCase()).filter((c) => /^[A-Z]{1,4}\d{2,7}$/.test(c)))];
      if (!codes.length) return out({ ok: true, from, to, codes: 0, days: {}, valid: [] });
      const hr = createClient(PAYROLL_URL, key1, { auth: { persistSession: false } });
      const days: Record<string, Set<string>> = {};
      for (let i = 0; i < codes.length; i += 200) {
        for (let off = 0; ; off += 1000) {
          const { data, error } = await hr.from('attendance').select('employee_code, date').gte('date', from).lte('date', to).not('in_time', 'is', null).in('employee_code', codes.slice(i, i + 200)).range(off, off + 999);
          if (error) return out({ error: 'Payroll database: ' + error.message }, 500);
          (data || []).forEach((a: Doc) => { const d = String(a.date || '').slice(0, 10), c = String(a.employee_code || '').trim().toUpperCase(); if (d && c) (days[d] = days[d] || new Set()).add(c); });
          if (!data || data.length < 1000) break;
        }
      }
      // a date counts only when attendance for it is really in (at least 10% of these people punched in); otherwise nothing is hidden that day
      const need = Math.max(1, Math.ceil(codes.length * 0.1));
      const valid = Object.keys(days).filter((d) => days[d].size >= need).sort();
      const outDays: Record<string, string[]> = {}; valid.forEach((d) => { outDays[d] = [...days[d]]; });
      return out({ ok: true, from, to, codes: codes.length, days: outDays, valid });
    }
    // Payroll tickets as Nexus tasks: the doer is the person it is assigned to, else the category's owner (Settings: hr_tickets.owners,
    // default ADMIN → ABHISHEK, HR → JYOTI). Admin gets everything of the last 120 days; anyone else only what is theirs.
    if (b.action === 'tickets') {
      // Payroll → Nexus tickets: Admin / HR tickets, grievances (→ HR) and suggestions (open until the Super Admin assigns a doer
      // in Nexus: settings.hr_tickets.assign[no] = { doer, at }). Number, type, subject, details (first 500 characters), priority,
      // status, who raised it and the times come across — never attachments, resolution text or anything else from Payroll.
      const key2 = Deno.env.get('PAYROLL_KEY') || '';
      if (!key2) return out({ error: 'Payroll link is not set up (PAYROLL_KEY secret missing)' }, 400);
      const cfg = (((sRow?.data || {}) as Doc).hr_tickets || {}) as Doc;
      const owners: Record<string, string> = { ADMIN: 'ABHISHEK', HR: 'JYOTI', ...(cfg.owners || {}) };
      const assign: Record<string, Doc> = (cfg.assign || {}) as Record<string, Doc>;
      const byCode: Record<string, Doc> = {}; users.filter((u) => u.active !== false && u.emp_code).forEach((u) => { byCode[String(u.emp_code).trim().toUpperCase()] = u; });
      const since = new Date(Date.now() - 120 * 86400000).toISOString();
      const hr = createClient(PAYROLL_URL, key2, { auth: { persistSession: false } });
      const { data, error } = await hr.from('tickets').select('ticket_no, name, category, subject, details, priority, status, assigned_to, resolved_by, resolved_at, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(2000);
      if (error) return out({ error: 'Payroll database: ' + error.message }, 500);
      const { data: fb, error: fe } = await hr.from('feedback').select('id, employee_code, type, subject, details, status, created_at').in('type', ['GRIEVANCE', 'SUGGESTION']).gte('created_at', since).order('created_at', { ascending: false }).limit(2000);
      if (fe) return out({ error: 'Payroll database: ' + fe.message }, 500);
      const codeIn = (v: unknown) => { const m = String(v || '').match(/\(([A-Z]{1,4}\d{2,7})\)/i); return m ? m[1].toUpperCase() : ''; };
      const mine = String(meUser.doer || '').trim().toUpperCase();
      const pick = (no: string, dflt: string) => { const a = assign[no]; return { doer: String((a && a.doer) || dflt || '').trim().toUpperCase(), assigned_at: (a && a.at) || null }; };
      const list: Doc[] = (data || []).map((t: Doc) => {
        const cat = String(t.category || '').trim().toUpperCase(); const no = String(t.ticket_no || '');
        const au = byCode[codeIn(t.assigned_to)]; const pk = pick(no, (au && au.doer) || owners[cat] || '');
        return { no, kind: 'ticket', cat, subject: String(t.subject || '').slice(0, 140), details: String(t.details || '').slice(0, 500), priority: String(t.priority || 'NORMAL').toUpperCase(), status: String(t.status || '').toUpperCase(),
          by: String(t.name || '').slice(0, 60), doer: pk.doer, assigned_at: assign[no] ? pk.assigned_at : null, assigned: !!au || !!assign[no], created_at: t.created_at, resolved_at: t.resolved_at || null };
      });
      (fb || []).forEach((f: Doc) => {
        const type = String(f.type || '').toUpperCase(); const no = (type === 'GRIEVANCE' ? 'GRV-' : 'SUG-') + f.id;
        const pk = pick(no, type === 'GRIEVANCE' ? owners.HR : '');
        const who = byCode[String(f.employee_code || '').trim().toUpperCase()];
        list.push({ no, kind: type.toLowerCase(), cat: type === 'GRIEVANCE' ? 'GRIEVANCE' : 'SUGGESTION', subject: String(f.subject || '').slice(0, 140), details: String(f.details || '').slice(0, 500), priority: 'NORMAL', status: String(f.status || '').toUpperCase(),
          by: String((who && who.name) || f.employee_code || '').slice(0, 60), doer: pk.doer, assigned_at: assign[no] ? pk.assigned_at : null, assigned: !!assign[no], created_at: f.created_at, resolved_at: null });
      });
      // Admin sees everything (also suggestions nobody is assigned yet); anyone else only what is theirs
      return out({ ok: true, list: list.filter((t) => t.no && (isAdmin ? true : (t.doer && t.doer === mine))) });
    }
    if (!isAdmin && eaLevel !== 'edit') return out({ error: 'Only Admin or a user with EA edit access can see who is present' }, 403);

    const key = Deno.env.get('PAYROLL_KEY') || '';
    if (!key) return out({ error: 'Payroll link is not set up (PAYROLL_KEY secret missing)' }, 400);

    // who reports to whom: only the employee code, name, department, designation and the manager's code
    // come across — nothing from salary, documents or attendance. Admin only.
    if (b.action === 'hierarchy') {
      if (!isAdmin) return out({ error: 'Only Admin can read the team hierarchy' }, 403);
      const hr = createClient(PAYROLL_URL, key, { auth: { persistSession: false } });
      const emps: Doc[] = []; const profs: Doc[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await hr.from('employees').select('"Employee code", Name, Status, DEPARTMENT, DESIGNATION').range(from, from + 999);
        if (error) return out({ error: 'Payroll database: ' + error.message }, 500);
        emps.push(...(data || [])); if (!data || data.length < 1000) break;
      }
      for (let from = 0; ; from += 1000) {
        const { data, error } = await hr.from('hr_profiles').select('employee_code, reporting_manager, category').range(from, from + 999);
        if (error) return out({ error: 'Payroll database: ' + error.message }, 500);
        profs.push(...(data || [])); if (!data || data.length < 1000) break;
      }
      const byCode: Record<string, Doc> = {}; const byName: Record<string, string[]> = {};
      emps.forEach((e) => { const c = String(e['Employee code'] || '').trim().toUpperCase(); if (!c) return; byCode[c] = e; const n = String(e.Name || '').trim().toUpperCase().replace(/\s+/g, ' '); if (n) (byName[n] = byName[n] || []).push(c); });
      const mgrOf: Record<string, string> = {}; const catOf: Record<string, string> = {};
      profs.forEach((p) => { const c = String(p.employee_code || '').trim().toUpperCase(); mgrOf[c] = String(p.reporting_manager || '').trim(); catOf[c] = String(p.category || '').trim().toUpperCase(); });
      // "NAME (ZM01234)" → the code; a bare name → the one active employee with that name, else unresolved
      const resolve = (raw: string): { code: string; how: string } => {
        if (!raw) return { code: '', how: '' };
        const m = raw.match(/\(([A-Z]{2}\d{3,6})\)/i); if (m && byCode[m[1].toUpperCase()]) return { code: m[1].toUpperCase(), how: 'code' };
        const n = raw.replace(/\(.*?\)/g, '').trim().toUpperCase().replace(/\s+/g, ' ');
        const hits = (byName[n] || []).filter((c) => /active/i.test(String(byCode[c].Status || '')));
        if (hits.length === 1) return { code: hits[0], how: 'name' };
        return { code: '', how: hits.length ? 'ambiguous' : 'unknown' };
      };
      const list = Object.keys(byCode).map((c) => { const e = byCode[c]; const raw = mgrOf[c] || ''; const r = resolve(raw); return { code: c, name: String(e.Name || '').trim(), dept: String(e.DEPARTMENT || ''), desig: String(e.DESIGNATION || ''), category: catOf[c] || '', active: /active/i.test(String(e.Status || '')), mgr_raw: raw, mgr_code: r.code, mgr_how: r.how }; })
        .sort((x, y) => x.name.localeCompare(y.name));
      return out({ ok: true, count: list.length, list });
    }

    if (b.action !== 'present') return out({ error: 'Unknown action' }, 400);
    // the date as seen in India, unless one is given
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? String(b.date) : new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    const hr = createClient(PAYROLL_URL, key, { auth: { persistSession: false } });
    const { data: att, error } = await hr.from('attendance').select('employee_code, Name, in_time, out_time').eq('date', day).not('in_time', 'is', null).limit(2000);
    if (error) return out({ error: 'Payroll database: ' + error.message }, 500);
    const codes = [...new Set((att || []).map((a: Doc) => String(a.employee_code || '')).filter(Boolean))];
    const depts: Record<string, Doc> = {};
    for (let i = 0; i < codes.length; i += 200) {
      const { data: emps } = await hr.from('employees').select('"Employee code", DEPARTMENT, DESIGNATION').in('Employee code', codes.slice(i, i + 200));
      (emps || []).forEach((e: Doc) => { depts[String(e['Employee code'])] = e; });
    }
    const seen = new Set<string>();
    const list = (att || []).map((a: Doc) => ({ code: String(a.employee_code || ''), name: String(a.Name || '').trim(), dept: String(depts[String(a.employee_code || '')]?.DEPARTMENT || ''), desig: String(depts[String(a.employee_code || '')]?.DESIGNATION || ''), in: String(a.in_time || '').slice(0, 5), out: String(a.out_time || '').slice(0, 5) }))
      .filter((x: Doc) => { const k = x.code || x.name.toUpperCase(); if (!x.name || seen.has(k)) return false; seen.add(k); return true; })
      .sort((x: Doc, y: Doc) => x.name.localeCompare(y.name));
    return out({ ok: true, date: day, count: list.length, list });
  } catch (e) {
    return out({ error: String((e as Error).message || e) }, 500);
  }
});
