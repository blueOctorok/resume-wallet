-- Employer paper labels. The old three (DOT application, application, other)
-- were a menu the employer picked. These five replace that menu.
-- No rows use the old values.

ALTER TABLE employer_driver_files DROP CONSTRAINT employer_driver_files_kind_check;

ALTER TABLE employer_driver_files
  ADD CONSTRAINT employer_driver_files_kind_check
  CHECK (kind IN (
    'cdl_license',
    'dot_med_card',
    'mvr',
    'psp',
    'employment_verification'
  ));
