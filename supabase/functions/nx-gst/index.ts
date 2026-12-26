// Nexus 2.0 — GST lookup: a GSTIN goes out, the taxpayer's public record comes back.
// The provider key never leaves this function.
// Secret (Supabase → Edge Functions → Secrets): GST_KEY — the gstinapi.in API key.
// Optional secret GST_URL to point at another provider, e.g. https://www.gstinapi.in/v1/gstin/
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Doc = Record<string, any>;
const BASE = Deno.env.get('GST_URL') || 'https://www.gstinapi.in/v1/gstin/';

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

// ---- GSTIN check, done here too so a typo never costs a lookup ----
const STATE: Record<string, string> = { '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '25': 'Daman and Diu', '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '28': 'Andhra Pradesh', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory' };
function gstinError(g: string): string {
  if (g.length !== 15) return 'GST No must be exactly 15 characters.';
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return 'GST No format is wrong — it should look like 08ABCDE1234F1Z5.';
  if (!STATE[g.slice(0, 2)]) return 'GST No starts with ' + g.slice(0, 2) + ' — that is not a valid state code.';
  const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'; let sum = 0;
  for (let i = 0; i < 14; i++) { const v = A.indexOf(g[i]) * (i % 2 ? 2 : 1); sum += Math.floor(v / 36) + (v % 36); }
  return A[(36 - (sum % 36)) % 36] === g[14] ? '' : 'GST No is not valid (last character does not match).';
}

// ---- the provider's field names differ, so look for any of the usual ones, at any depth ----
function pick(root: unknown, names: string[]): any {
  const want = names.map((n) => n.toLowerCase());
  const seen = new Set<unknown>(); const queue: unknown[] = [root];
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    seen.add(node);
    for (const [k, v] of Object.entries(node as Doc)) {
      if (want.includes(k.toLowerCase()) && v !== null && v !== '' && v !== undefined) return v;
    }
    for (const v of Object.values(node as Doc)) if (v && typeof v === 'object') queue.push(v);
  }
  return '';
}
function addressOf(v: any): string {
  if (!v) return '';
  if (typeof v === 'string') return v.replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim();
  const a = (typeof v === 'object' && (v.addr || v.address || v)) as Doc;
  const parts = [a.flno && 'Flat ' + a.flno, a.bno, a.bnm, a.st, a.loc, a.city, a.dst, a.stcd, a.pncd]
    .concat([a.line1, a.line2, a.street, a.district, a.state, a.pincode, a.pin])
    .map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
  return [...new Set(parts)].join(', ');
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
    const isAdmin = ['superadmin', 'admin'].includes(me.role);
    // Admin, or whoever Access gives Purchase / Vendors edit — the same rule the screen uses
    const [{ data: sRow }, { data: uRows }] = await Promise.all([
      db.from('nx_docs').select('data').eq('collection', 'settings').eq('id', 'main').maybeSingle(),
      db.from('nx_docs').select('data').eq('collection', 'users')
    ]);
    const acc = ((sRow?.data || {}) as Doc).access || {};
    const users = (uRows || []).map((r: { data: Doc }) => r.data);
    const meUser = users.find((u) => String(u.email || '').toLowerCase() === String(me.email || '').toLowerCase()) || {};
    const lv = (o: Doc | undefined) => (o && (o['s:vendors'] || o.purchase)) || '';
    const level = lv((acc.user || {})[meUser.id]) || lv((acc.desig || {})[(meUser.department || '') + '|' + (meUser.designation || '')]) || lv((acc.dept || {})[meUser.department || '']) || lv(acc.role_user) || 'none';
    if (!isAdmin && level !== 'edit') return out({ error: 'Only Admin or a user with Vendors edit access can look up a GST No' }, 403);

    const key = Deno.env.get('GST_KEY') || '';
    if (!key) return out({ error: 'GST lookup is not set up (GST_KEY secret missing)' }, 400);

    const gstin = String(b.gstin || '').trim().toUpperCase();
    const bad = gstinError(gstin);
    if (bad) return out({ error: bad }, 400);

    const res = await fetch(BASE + encodeURIComponent(gstin), { headers: { 'x-api-key': key, Accept: 'application/json' } });
    const text = await res.text();
    let body: unknown = text; try { body = JSON.parse(text); } catch (_e) { /* not json */ }
    if (!res.ok) {
      const msg = (typeof body === 'object' && (pick(body, ['message', 'error', 'detail']) as string)) || text.slice(0, 200);
      return out({ error: 'GST service said: ' + (msg || res.status), status: res.status }, res.status === 401 || res.status === 403 ? 502 : 502);
    }
    const legal = String(pick(body, ['lgnm', 'legal_name', 'legalname', 'legalNameOfBusiness', 'name']) || '').trim();
    const trade = String(pick(body, ['tradeNam', 'trade_name', 'tradename', 'tradeNameOfBusiness']) || '').trim();
    const status = String(pick(body, ['sts', 'status', 'gstinStatus', 'gstin_status']) || '').trim();
    const stName = STATE[gstin.slice(0, 2)] || String(pick(body, ['stj_state', 'state']) || '');
    // the PIN code and the city come as fields of their own; the one-line address leaves them out, so they are added to it
    const pinRaw = String(pick(body, ['pincode', 'pncd', 'pin', 'pin_code', 'postal_code']) || '').replace(/\D/g, '');
    const pincode = /^[1-9][0-9]{5}$/.test(pinRaw) ? pinRaw : '';
    const city = String(pick(body, ['city', 'dst', 'district']) || '').trim();
    let addr = addressOf(pick(body, ['pradr', 'principal_address', 'principalAddress', 'address', 'adr']));
    if (city && !new RegExp('\\b' + city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(addr)) addr = addr ? addr + ', ' + city : city;
    if (stName && !new RegExp('\\b' + stName + '\\b', 'i').test(addr)) addr = addr ? addr + ', ' + stName : stName;
    if (pincode && !addr.includes(pincode)) addr = addr ? addr + ' ' + pincode : pincode;
    const rgdt = String(pick(body, ['rgdt', 'registration_date', 'registrationDate', 'date_of_registration']) || '').trim();
    const type = String(pick(body, ['ctb', 'dty', 'taxpayer_type', 'taxpayerType', 'business_constitution', 'constitution']) || '').trim();
    return out({
      ok: true, gstin, legal_name: legal, trade_name: trade, name: trade || legal,
      address: addr, city, pincode, state: stName, status, registered_on: rgdt, type,
      pan: gstin.slice(2, 12),
      cancelled: /cancel|inactive|suspend/i.test(status),
      // only an Admin sees the provider's own reply, and only when asked for — used while setting this up
      raw: isAdmin && b.debug ? body : undefined
    });
  } catch (e) {
    return out({ error: String((e as Error).message || e) }, 500);
  }
});
