'use client'

import type { ReactNode } from 'react'
import { X, CheckCircle, Clock, AlertCircle, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import Card from './Card'

// ── Types ─────────────────────────────────────────────────────────────────────

export type BlockStatus = 'complete' | 'in-progress' | 'empty'

type BlockCardHeaderVisual =
  | { icon: LucideIcon; headerIconSlot?: undefined }
  /** Custom tile content (e.g. Stormi robot) instead of a Lucide icon */
  | { headerIconSlot: ReactNode; icon?: undefined }

export type BlockCardProps = BlockCardHeaderVisual & {
  title: string
  description?: string
  status?: BlockStatus
  /** Shows an X button in the header to remove the block from the hub */
  onRemove?: () => void
  /** Extra controls in the header row (e.g. hub hive Edit + Add) */
  headerActions?: ReactNode
  /**
   * `embed` — header + content only (no rounded `Card`); no left accent/sigil (outer vault frames the block); extra padding. Use inside `HubSectionPanel` (hub) or `VaultHorizontalVaultShell`.
   */
  variant?: 'default' | 'embed'
  /** Paper face — keep midnight type even when `data-theme=dark` (career card / Build). */
  paper?: boolean
  /** `plain` drops the square icon plate so a profile photo can be the header mark. */
  headerIconFrame?: 'tile' | 'plain'
  className?: string
  children?: React.ReactNode
}

// ── Status config ─────────────────────────────────────────────────────────────

const statusConfig: Record<BlockStatus, {
  icon: LucideIcon
  label: string
  classes: string
}> = {
  complete: {
    icon: CheckCircle,
    label: 'Complete',
    classes: 'text-emerald-500 dark:text-emerald-400',
  },
  'in-progress': {
    icon: Clock,
    label: 'In Progress',
    classes: 'text-dark-amber',
  },
  empty: {
    icon: AlertCircle,
    label: 'Not Started',
    classes: 'text-gray-400 dark:text-gray-500',
  },
}

// ── Component ─────────────────────────────────────────────────────────────────

/**
 * BlockCard — the universal shell for every composable hub block.
 *
 * All blocks must use this component as their outer wrapper. This enforces
 * a consistent layout across the hub: icon + title header, optional status
 * badge, and a standard card container.
 *
 * Usage:
 *   <BlockCard icon={ClipboardList} title="DOT Application" status="in-progress">
 *     <DotApplicationContent />
 *   </BlockCard>
 *   <BlockCard icon={LayoutGrid} title="Your blocks" headerActions={...}>…hive…</BlockCard>
 *   <HubSectionPanel><BlockCard variant="embed" … /></HubSectionPanel> — candidate hub sections; no nested Card.
 *   <BlockCard headerIconSlot={<Image … />} title="Ask Stormi" … /> — image in the icon tile.
 */
function BlockCardChrome({
  icon: Icon,
  headerIconSlot,
  title,
  description,
  status,
  onRemove,
  headerActions,
  children,
  paper = false,
  headerIconFrame = 'tile',
  /** Inside vault shell — no left accent bar (vault already frames the block) + roomier padding */
  embed = false,
}: Omit<BlockCardProps, 'variant' | 'className'> & { embed?: boolean }) {
  const statusInfo = status ? statusConfig[status] : null
  const StatusIcon = statusInfo?.icon

  return (
    <>
      {!embed && (
        <>
          <div
            aria-hidden
            className='pointer-events-none absolute left-0 top-0 h-full w-1 bg-gradient-to-b from-teal-500/80 via-cyan-500/50 to-violet-500/60 dark:from-teal-400/70 dark:via-teal-500/40 dark:to-violet-500/50'
          />
          <div
            aria-hidden
            className='pointer-events-none absolute left-2 top-3 flex gap-0.5 opacity-30 dark:opacity-25'
          >
            <span
              className='h-1.5 w-1.5 rounded-full border border-teal-600/70 dark:border-teal-400/60'
            />
            <span
              className='h-1.5 w-1.5 rounded-full border border-teal-600/50 dark:border-teal-400/40'
            />
          </div>
        </>
      )}
      <div
        className={cn(
          // Stack on narrow viewports so titles wrap and actions don't squeeze the label column.
          'flex flex-col gap-3 border-b sm:flex-row sm:items-start sm:justify-between sm:gap-3',
          paper ? 'border-ironside/25' : 'border-slate-300/90 dark:border-gray-700/50',
          embed
            ? 'px-5 py-4 sm:px-6 sm:py-5'
            : 'p-4 pl-5 sm:p-5 sm:pl-6',
        )}
      >
        <div className='flex min-w-0 w-full flex-1 items-center gap-3 sm:w-auto'>
          <div
            className={cn(
              'flex flex-shrink-0 items-center justify-center',
              headerIconFrame === 'plain'
                ? 'overflow-visible'
                : cn(
                    'h-11 w-11 overflow-hidden rounded-2xl',
                    paper
                      ? 'bg-[#f15a2b]/10 ring-1 ring-[#f15a2b]/20'
                      : 'bg-gradient-to-br from-teal-500/20 via-cyan-500/12 to-violet-500/15 shadow-inner shadow-teal-900/5 ring-1 ring-teal-500/25 dark:from-teal-400/25 dark:via-teal-500/10 dark:to-violet-500/20 dark:ring-teal-400/30',
                  ),
            )}
          >
            {headerIconSlot != null ? (
              headerIconSlot
            ) : Icon != null ? (
              <Icon
                className={paper ? 'h-5 w-5 text-ember' : 'h-5 w-5 text-ember'}
              />
            ) : null}
          </div>

          <div className='min-w-0 flex-1'>
            {/* font-display → Montserrat (same family as body; weight does the hierarchy) */}
            <h3
              className={cn(
                'font-display text-[0.95rem] font-semibold tracking-tight break-words sm:truncate',
                paper ? 'text-[#173150]' : 'text-stone-900 dark:text-[#f4f1ea]',
              )}
            >
              {title}
            </h3>
            {description && (
              <p
                className={cn(
                  'mt-0.5 text-xs break-words line-clamp-3 sm:line-clamp-none sm:truncate',
                  paper ? 'text-ironside' : 'text-slate-600 dark:text-gray-400',
                )}
              >
                {description}
              </p>
            )}
          </div>
        </div>

        <div className='flex w-full flex-shrink-0 flex-wrap items-center gap-2 justify-start sm:w-auto sm:justify-end'>
          {headerActions}
          {statusInfo && StatusIcon && (
            <span
              className={cn(
                'flex items-center gap-1 text-xs font-medium',
                statusInfo.classes,
              )}
            >
              <StatusIcon className='w-3.5 h-3.5' />
              {statusInfo.label}
            </span>
          )}
          {onRemove && (
            <button
              onClick={onRemove}
              title={`Remove ${title} block`}
              className='p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors'
            >
              <X className='w-4 h-4' />
            </button>
          )}
        </div>
      </div>

      {children && (
        <div className={embed ? 'px-5 py-6 sm:px-6 sm:py-7' : 'p-4 sm:p-5'}>
          {children}
        </div>
      )}
    </>
  )
}

export default function BlockCard({
  variant = 'default',
  className,
  children,
  ...chromeProps
}: BlockCardProps) {
  if (variant === 'embed') {
    return (
      <div className={cn('relative overflow-hidden', className)}>
        <BlockCardChrome embed {...chromeProps}>
          {children}
        </BlockCardChrome>
      </div>
    )
  }

  return (
    <Card variant='elevated' className={cn('overflow-hidden relative', className)}>
      <BlockCardChrome embed={false} {...chromeProps}>
        {children}
      </BlockCardChrome>
    </Card>
  )
}
