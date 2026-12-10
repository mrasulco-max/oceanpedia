DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    GRANT UPDATE, DELETE ON audit_log TO oceanpedia_api;
    GRANT INSERT, UPDATE, DELETE ON schema_migrations TO oceanpedia_api;
    ALTER ROLE oceanpedia_api RESET statement_timeout;
    ALTER ROLE oceanpedia_api RESET idle_in_transaction_session_timeout;
    ALTER ROLE oceanpedia_api RESET lock_timeout;
  END IF;
END $$;
