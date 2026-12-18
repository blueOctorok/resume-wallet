'use client'

/**
 * "Log in or sign up" — asks which side first.
 *
 * Sign-in itself is one door: the server decides the hub from the account,
 * never from this choice. The choice matters for someone new, because the two
 * sides start differently. A driver's account begins the moment they enter an
 * email. A company goes through the access form (work email, terms, approval).
 * Without this step a new employer who clicked "Log in" ended up with a
 * driver account.
 */

import { Building2, Truck, type LucideIcon } from 'lucide-react'
import ChoiceTile from '@/components/ui/ChoiceTile'
import Modal, { ModalHeader } from '@/components/ui/Modal'
import type { AccountSide } from './landing-shared'

interface SideOption {
  side: AccountSide
  icon: LucideIcon
  label: string
  body: string
  action: string
}

const SIDES: SideOption[] = [
  {
    side: 'driver',
    icon: Truck,
    label: 'I’m a driver',
    body: 'Your DOT application, your resume, and the jobs you applied to.',
    action: 'Log in or start free',
  },
  {
    side: 'employer',
    icon: Building2,
    label: 'I’m an employer',
    body: 'Your applicants, driver search, and screening orders.',
    action: 'Log in with company email',
  },
]

interface LoginRoleModalProps {
  onClose: () => void
  onLogIn: (side: AccountSide) => void
  /** A company with no account yet — opens the access form instead of sign-in */
  onEmployerAccess: () => void
}

export default function LoginRoleModal({ onClose, onLogIn, onEmployerAccess }: LoginRoleModalProps) {
  return (
    <Modal onClose={onClose} maxWidth='max-w-xl' paper>
      <ModalHeader title='Log in or sign up' subtitle='Which side are you on?' onClose={onClose} paper />
      <div className='p-5 sm:p-6'>
        <div className='grid gap-3 sm:grid-cols-2'>
          {SIDES.map(({ side, ...tile }) => (
            <ChoiceTile key={side} {...tile} onClick={() => onLogIn(side)} />
          ))}
        </div>

        <p className='mt-5 text-center text-sm text-[#5c6166]'>
          Hiring and new to Provven?{' '}
          <button
            type='button'
            onClick={onEmployerAccess}
            className='font-semibold text-[#f15a2b] underline decoration-[#f15a2b]/50 underline-offset-4 hover:decoration-[#f15a2b]'
          >
            Get employer access
          </button>
        </p>
      </div>
    </Modal>
  )
}
