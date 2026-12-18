'use client'

/**
 * "Which application?" — DOT or non-DOT.
 *
 * Shown when a driver opens the application and has not started one, and again
 * if they ask to change the type. The two are the same forms; the non-DOT one
 * leaves out the parts only the federal rules (49 CFR 391.21) ask for.
 */

import { Car, Truck, type LucideIcon } from 'lucide-react'
import ChoiceTile from '@/components/ui/ChoiceTile'
import Modal, { ModalHeader } from '@/components/ui/Modal'
import { applicationTypeLabel, type DriverApplicationType } from '@/lib/driver-application-type'

const OPTIONS: Array<{ type: DriverApplicationType; icon: LucideIcon; body: string }> = [
  {
    type: 'dot',
    icon: Truck,
    body: 'For commercial driving jobs: any CDL job, or a truck over 10,000 lbs. Pick this one if a company asked you for a DOT application.',
  },
  {
    type: 'non_dot',
    icon: Car,
    body: 'For driving jobs the DOT rules do not cover, like local delivery in a car or light van. Shorter: no date of birth, SSN, or driving record section.',
  },
]

interface ApplicationTypeModalProps {
  /** Set when the driver already has an application and is changing its type */
  currentType?: DriverApplicationType
  onSelect: (type: DriverApplicationType) => void
  onClose: () => void
}

export default function ApplicationTypeModal({ currentType, onSelect, onClose }: ApplicationTypeModalProps) {
  const actionFor = (type: DriverApplicationType) => {
    if (!currentType) return 'Start this one'
    return type === currentType ? 'Keep this one' : 'Switch to this one'
  }

  return (
    <Modal onClose={onClose} maxWidth='max-w-xl' paper>
      <ModalHeader
        title='Which application?'
        subtitle={
          currentType
            ? 'Your answers carry over. You sign again after a switch.'
            : 'You can change this later.'
        }
        onClose={onClose}
        paper
      />
      <div className='p-5 sm:p-6'>
        <div className='grid gap-3 sm:grid-cols-2'>
          {OPTIONS.map(({ type, icon, body }) => (
            <ChoiceTile
              key={type}
              icon={icon}
              label={applicationTypeLabel(type)}
              body={body}
              action={actionFor(type)}
              onClick={() => onSelect(type)}
            />
          ))}
        </div>
        <p className='mt-5 text-center text-sm text-[#5c6166]'>
          Not sure? Pick the DOT application. It covers every driving job.
        </p>
      </div>
    </Modal>
  )
}
