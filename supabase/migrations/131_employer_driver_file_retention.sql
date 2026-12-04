-- Company-side DQ file retention. 49 CFR 391.51(c) is a minimum keep:
-- the file stays for employment plus three years after it ends. These
-- columns record that clock. Nothing here deletes a file.

CREATE TABLE IF NOT EXISTS employer_driver_retention (
  company_id          UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  candidate_user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employment_status   TEXT NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active', 'inactive')),
  ended_at            TIMESTAMPTZ,
  retain_until        DATE,
  -- The retain-until day we already asked about. A later date can ask again.
  disposal_prompted_until DATE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by          UUID REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (company_id, candidate_user_id)
);

COMMENT ON TABLE employer_driver_retention IS
  'Per company, per driver: active or inactive, and the optional retain-until override. Null retain_until means ended_at plus 3 years.';

COMMENT ON COLUMN employer_driver_retention.ended_at IS
  'When the company marked the driver inactive. Starts the three-year keep.';

COMMENT ON COLUMN employer_driver_retention.retain_until IS
  'Manual keep-through date. Null uses ended_at plus three years.';

CREATE TABLE IF NOT EXISTS employer_driver_file_audit (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  candidate_user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_id             UUID,
  actor_id            UUID REFERENCES users(id) ON DELETE SET NULL,
  action              TEXT NOT NULL CHECK (action IN ('marked_active', 'marked_inactive', 'retain_until_set', 'disposed')),
  note                TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employer_driver_file_audit_company
  ON employer_driver_file_audit (company_id, candidate_user_id, created_at DESC);

COMMENT ON TABLE employer_driver_file_audit IS
  'Append-only notes for retention changes and file disposal. Rows stay after the file is gone.';

ALTER TABLE employer_driver_retention ENABLE ROW LEVEL SECURITY;
ALTER TABLE employer_driver_file_audit ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'employer_driver_retention'
      AND policyname = 'service_role_all_employer_driver_retention'
  ) THEN
    CREATE POLICY service_role_all_employer_driver_retention
      ON employer_driver_retention
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'employer_driver_file_audit'
      AND policyname = 'service_role_all_employer_driver_file_audit'
  ) THEN
    CREATE POLICY service_role_all_employer_driver_file_audit
      ON employer_driver_file_audit
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;
