-- The WhatsApp task flow state (wa_flow: a Super Admin's half-done task) is read by admins only, like the logs.
alter policy "nx read" on public.nx_docs using ((collection <> ALL (ARRAY['wa_log'::text, 'mail_queue'::text, 'audit'::text, 'wa_flow'::text])) OR nx_is_admin());
