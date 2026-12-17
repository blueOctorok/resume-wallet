import type { FmcsaDotCheck } from '@/lib/fmcsa-carriers'

const MUTED = 'text-gray-500 dark:text-gray-400'
const GOOD = 'text-green-700 dark:text-green-400'
const BAD = 'text-red-600 dark:text-red-400'

/**
 * What FMCSA has on file for a pending company's USDOT number, shown above the
 * Approve button. The reviewer compares it to the company name and work email.
 * It is evidence for a person to read — DOT numbers are public, so a match
 * alone does not prove the applicant works there.
 */
export default function FmcsaCheckLine({ check }: { check: FmcsaDotCheck }) {
  if (check.status === 'unavailable') {
    return <p className={`text-xs ${MUTED}`}>FMCSA check unavailable right now.</p>
  }
  if (check.status === 'not_found') {
    return <p className={`text-xs font-medium ${BAD}`}>FMCSA has no carrier with this DOT number.</p>
  }

  return (
    <div className='text-xs'>
      <p className='text-gray-700 dark:text-gray-300'>
        FMCSA: {check.legalName}
        {check.dbaName && ` (dba ${check.dbaName})`}
      </p>
      {(check.address || check.phone) && (
        <p className={MUTED}>{[check.address, check.phone].filter(Boolean).join(' · ')}</p>
      )}
      {check.allowedToOperate !== null && (
        <p className={`font-medium ${check.allowedToOperate ? GOOD : BAD}`}>
          {check.allowedToOperate ? 'Allowed to operate' : 'Not allowed to operate'}
        </p>
      )}
    </div>
  )
}
