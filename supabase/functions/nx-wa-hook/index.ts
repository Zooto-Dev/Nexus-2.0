// Nexus 2.0 WhatsApp webhook (Meta calls this; it is public, so every POST must carry Meta's signature).
// Secrets: WA_VERIFY_TOKEN (any text you choose, typed again in Meta), WA_APP_SECRET (Meta app secret).
// Optional WA_FORWARD_URL: the old Apps Script web-app URL, so its vendor-reply tracking keeps working.
// Order status for customers: a sender whose number is in a brand's CDB "WhatsApp numbers" who writes hi / status / order /
// menu gets a menu; replies show that brand's job cards from nx_order_status. Nobody else gets an answer, and every step
// checks the brand against the sender's number again. Sending uses WA_TOKEN / WA_PHONE_ID.
import { createClient } from 'npm:@supabase/supabase-js@2';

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
        try { await orderBot(db, m); } catch (e) { console.error('order bot', (e as Error).message); }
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
