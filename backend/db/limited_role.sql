-- A limited login for the API. Run once, as the database owner, after
-- schema_portable.sql; re-run after adding tables.
--
-- Why: row-level security does not apply to a table's owner, nor to any role with
-- BYPASSRLS, which Supabase's `postgres` has. (FORCE ROW LEVEL SECURITY would only
-- cover the first case.) Connected as `postgres`, the tenant policies do nothing.
--
-- The role is created without a password. Set one yourself, and keep it out of git:
--     ALTER ROLE cerebro_app PASSWORD '...';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cerebro_app') THEN
        CREATE ROLE cerebro_app LOGIN;   -- NOSUPERUSER and NOBYPASSRLS are the defaults
    END IF;
END $$;

GRANT USAGE ON SCHEMA cerebro TO cerebro_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA cerebro TO cerebro_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA cerebro TO cerebro_app;

-- Must return one row reading: cerebro_app | f | f
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'cerebro_app';
