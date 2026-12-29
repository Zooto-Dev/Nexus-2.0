// Nexus 2.0 — the Tally Helper has been removed (Dec 2026). Entries go to Tally from the browser on the Tally computer.
// This function stays only to answer an old helper that may still be running: it gets nothing to do.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-helper-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
Deno.serve((req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  return new Response(JSON.stringify({ error: 'The Tally Helper has been removed from Nexus. Uninstall it from this computer.' }), { status: 410, headers: { ...cors, 'Content-Type': 'application/json' } });
});
