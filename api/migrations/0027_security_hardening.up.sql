-- Pengerasan keamanan database (aman diulang; peran yang tidak ada dilewati).
-- 1. Peran publik Supabase (anon/authenticated) & PUBLIC tidak punya akses apa pun ke skema aplikasi.
-- 2. Log audit append-only bagi API: tidak bisa diubah/dihapus walau token API bocor.
-- 3. Riwayat migrasi hanya-baca bagi API (migrasi lewat MIGRATION_DATABASE_URL / role pemilik).
-- 4. Fungsi di skema aplikasi tidak bisa dieksekusi PUBLIC (trigger tetap jalan).
-- 5. Batas waktu sesi role API: query macet / transaksi menggantung tidak menahan kunci & koneksi.
DO $$
DECLARE r text;
BEGIN
  -- Skema "public" (pengembangan lokal / CI) dibiarkan: pencabutan hanya untuk skema aplikasi khusus (mis. app).
  IF current_schema() <> 'public' THEN
  EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC', current_schema());
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM PUBLIC', current_schema());
  EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM PUBLIC', current_schema());
  EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA %I FROM PUBLIC', current_schema());
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA %I FROM %I', current_schema(), r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM %I', current_schema(), r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM %I', current_schema(), r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA %I FROM %I', current_schema(), r);
    END IF;
  END LOOP;
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC', current_schema());
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM oceanpedia_api;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON schema_migrations FROM oceanpedia_api;
    ALTER ROLE oceanpedia_api SET statement_timeout = '30s';
    ALTER ROLE oceanpedia_api SET idle_in_transaction_session_timeout = '60s';
    ALTER ROLE oceanpedia_api SET lock_timeout = '10s';
  END IF;
END $$;
