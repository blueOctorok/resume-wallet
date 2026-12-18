-- A driver's application is now one of two kinds: the DOT application
-- (49 CFR 391.21) or a shorter non-DOT application.
--
-- NULL means the driver has not picked yet. That happens when a row is created
-- before they open the application (a license scan prefills one). The app asks
-- "which application?" the first time they open a row with no type.

-- Every application that exists today is a DOT application.
--
-- Adding the column WITH a default stamps 'dot' on the existing rows without
-- running an UPDATE. That matters: this table has a BEFORE UPDATE trigger that
-- sets updated_at, so an UPDATE backfill would make every application look
-- like it was edited today.
ALTER TABLE driver_applications
  ADD COLUMN IF NOT EXISTS application_type text DEFAULT 'dot';

-- Rows created from now on start with no type (NULL) until the driver picks.
ALTER TABLE driver_applications
  ALTER COLUMN application_type DROP DEFAULT;

ALTER TABLE driver_applications
  ADD CONSTRAINT driver_applications_application_type_check
  CHECK (application_type IN ('dot', 'non_dot'));

COMMENT ON COLUMN driver_applications.application_type IS
  'dot = 49 CFR 391.21 application. non_dot = same forms without the DOT-only parts; never counts as the DOT application in a qualification file. NULL = not picked yet.';
