-- More labels an employer can put on a paper they attach to a driver.
-- The file itself is still not read.

ALTER TABLE employer_driver_files DROP CONSTRAINT employer_driver_files_kind_check;

ALTER TABLE employer_driver_files
  ADD CONSTRAINT employer_driver_files_kind_check
  CHECK (kind IN (
    'cdl_license',
    'dot_med_card',
    'mvr',
    'psp',
    'employment_verification',
    'clearinghouse_report',
    'dot_application',
    'national_registry_verification',
    'other'
  ));
