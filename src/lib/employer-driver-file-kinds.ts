/** Labels an employer can put on a paper they upload for one driver. The file itself is not read. */

export const EMPLOYER_DRIVER_FILE_KINDS = [
  { id: 'cdl_license', label: 'CDL License' },
  { id: 'dot_med_card', label: 'DOT Med Card' },
  { id: 'mvr', label: 'MVR' },
  { id: 'psp', label: 'PSP' },
  { id: 'employment_verification', label: 'Employment Verification' },
  { id: 'clearinghouse_report', label: 'Clearinghouse Report' },
  { id: 'dot_application', label: 'DOT Application' },
  { id: 'national_registry_verification', label: 'National Registry Verification' },
  { id: 'other', label: 'Other' },
] as const

export type EmployerDriverFileKind = (typeof EMPLOYER_DRIVER_FILE_KINDS)[number]['id']

export function isEmployerDriverFileKind(value: string): value is EmployerDriverFileKind {
  return EMPLOYER_DRIVER_FILE_KINDS.some((kind) => kind.id === value)
}

export function employerDriverFileKindLabel(id: string): string {
  return EMPLOYER_DRIVER_FILE_KINDS.find((kind) => kind.id === id)?.label ?? id
}
