-- Added after 131 had already been applied. The daily keep notice records
-- the retain-until day it already talked about, so the next morning skips it.

ALTER TABLE employer_driver_retention
  ADD COLUMN IF NOT EXISTS disposal_prompted_until DATE;

COMMENT ON COLUMN employer_driver_retention.disposal_prompted_until IS
  'The retain-until day the company was already told about. A later date can notify again.';
