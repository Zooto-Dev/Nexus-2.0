-- Run on the Nexus_Payroll project (fhayathwghpatsmvyvix), applied 31-Dec-2026.
-- nx-hr reads Admin / HR tickets with the Payroll server key; that role had no SELECT on tickets
-- ("permission denied for table tickets"), so no ticket ever reached Nexus. Read-only grant:
grant select on table public.tickets to service_role;
-- grievances / suggestions (feedback table), read-only:
grant select on table public.feedback to service_role;
