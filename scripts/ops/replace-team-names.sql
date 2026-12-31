-- Run once after the team-create Edge Function that generates random names is deployed.
-- Gives every older team the same style of name. Nothing displays or looks teams up by name.
-- Safe to run again: replaced rows no longer match.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
UPDATE public.teams SET name = 'Team-' || left(replace(id::text, '-', ''), 12)
WHERE name IS DISTINCT FROM 'Team-' || left(replace(id::text, '-', ''), 12);
COMMIT;
