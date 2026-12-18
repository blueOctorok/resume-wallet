import { ArrowRight, type LucideIcon } from 'lucide-react'

interface ChoiceTileProps {
  icon: LucideIcon
  label: string
  body: string
  /** The line at the bottom that says what clicking does */
  action: string
  onClick: () => void
}

/**
 * One option in a "pick one" modal (log-in side, application type).
 * Paper colors only — these modals always render with `paper`.
 */
export default function ChoiceTile({ icon: Icon, label, body, action, onClick }: ChoiceTileProps) {
  return (
    <button
      type='button'
      onClick={onClick}
      className='group flex flex-col rounded-xl border border-ironside/30 bg-white p-5 text-left transition-all duration-200 hover:border-[#f15a2b]/60 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f15a2b]'
    >
      <span className='flex h-10 w-10 items-center justify-center rounded-xl bg-[#f15a2b]/10 text-[#f15a2b] ring-1 ring-[#f15a2b]/25'>
        <Icon className='h-5 w-5' aria-hidden />
      </span>
      <span className='mt-4 text-lg font-semibold text-[#173150]'>{label}</span>
      <span className='mt-1 text-sm leading-relaxed text-[#5c6166]'>{body}</span>
      <span className='mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#f15a2b]'>
        {action}
        <ArrowRight className='h-4 w-4 transition-transform group-hover:translate-x-1' aria-hidden />
      </span>
    </button>
  )
}
