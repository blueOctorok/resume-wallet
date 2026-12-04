'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight, FolderOpen, Loader2 } from 'lucide-react'
import HubSectionPanel from '@/components/hub/HubSectionPanel'
import BlockCard from '@/components/ui/BlockCard'
import Button from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import {
  DISPOSITION_LABEL,
  DRIVER_FILES_CHANGED,
  formatStamp,
  type FileDisposition,
  type RetentionView,
} from '@/lib/employer-file-retention'
import { useDriverBoardStore } from '@/stores/driver-board-store'

interface CompanyFile {
  id: string
  filename: string
  createdAt: string
}

interface DriverFileGroup {
  userId: string
  name: string
  retention: RetentionView
  files: CompanyFile[]
}

type FileFilter = 'all' | 'active' | 'inactive' | 'ready'

const FILTERS: Array<{ id: FileFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'inactive', label: 'Inactive' },
  { id: 'ready', label: 'Ready to remove' },
]

function matches(filter: FileFilter, retention: RetentionView): boolean {
  if (filter === 'all') return true
  if (filter === 'active') return retention.disposition === 'active'
  if (filter === 'ready') return retention.suggestDispose
  return retention.employmentStatus === 'inactive'
}

function StatusBadge({ disposition }: { disposition: FileDisposition }) {
  const className =
    disposition === 'active'
      ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
      : disposition === 'retain'
        ? 'bg-amber-50 text-amber-900 ring-amber-200'
        : 'bg-[#f15a2b]/10 text-[#173150] ring-[#f15a2b]/40'
  return (
    <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1', className)}>
      {disposition === 'active' ? 'Active' : 'Inactive'}
    </span>
  )
}

/**
 * Second way into the same company files that live on each driver card.
 * Click a row to open that driver's file.
 */
export default function DriverFilesSection() {
  const openDriver = useDriverBoardStore((state) => state.openDriver)
  const [drivers, setDrivers] = useState<DriverFileGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<FileFilter>('all')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/employer/driver-files')
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not load driver files')
        setLoading(false)
        return
      }
      setDrivers(body.drivers ?? [])
      setError(null)
      setLoading(false)
    } catch {
      setError('Could not load driver files')
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const onChange = () => void load()
    window.addEventListener(DRIVER_FILES_CHANGED, onChange)
    return () => window.removeEventListener(DRIVER_FILES_CHANGED, onChange)
  }, [load])

  const visible = useMemo(
    () => drivers.filter((driver) => matches(filter, driver.retention)),
    [drivers, filter],
  )
  const readyCount = drivers.filter((driver) => driver.retention.suggestDispose).length

  return (
    <HubSectionPanel isDark={false} accent="teal" className="mb-8">
      <BlockCard
        variant="embed"
        paper
        icon={FolderOpen}
        title="Driver files"
        description="The same files that sit on each driver. Active stays. Inactive is kept for three years, then you can remove it."
      >
        <div className="mb-3 flex flex-wrap gap-1.5">
          {FILTERS.map((chip) => (
            <Button
              key={chip.id}
              type="button"
              size="sm"
              variant={filter === chip.id ? 'primary' : 'secondary'}
              onClick={() => setFilter(chip.id)}
            >
              {chip.label}
              {chip.id === 'ready' && readyCount > 0 ? ` (${readyCount})` : ''}
            </Button>
          ))}
        </div>

        {error && (
          <p className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-ironside">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading files…
          </div>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-200 px-3 py-4 text-xs text-ironside">
            {drivers.length === 0
              ? 'No company files yet. Open a driver and upload from their file.'
              : 'Nothing in this filter.'}
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {visible.map((driver) => {
              const newest = driver.files[0]?.createdAt ?? null
              return (
                <li key={driver.userId}>
                  <button
                    type="button"
                    onClick={() => openDriver(driver.userId)}
                    className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-stone-50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-[#173150]">{driver.name}</span>
                        <StatusBadge disposition={driver.retention.disposition} />
                        {driver.retention.disposition !== 'active' && (
                          <span className="text-[10px] text-ironside">
                            {DISPOSITION_LABEL[driver.retention.disposition]}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-ironside">
                        {driver.files.length} {driver.files.length === 1 ? 'file' : 'files'}
                        {newest ? ` · latest upload ${formatStamp(newest, true)}` : ''}
                        {driver.retention.endedAt ? ` · inactive since ${formatStamp(driver.retention.endedAt)}` : ''}
                        {driver.retention.retainUntil
                          ? ` · retain until ${formatStamp(driver.retention.retainUntil)}`
                          : ''}
                      </p>
                      {driver.retention.suggestDispose && (
                        <p className="mt-1 text-xs font-medium text-[#173150]">
                          Inactive for more than three years. Open the file if you want to remove it.
                        </p>
                      )}
                    </div>
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-ironside" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </BlockCard>
    </HubSectionPanel>
  )
}
