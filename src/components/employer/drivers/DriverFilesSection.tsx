'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight, FolderOpen, Loader2 } from 'lucide-react'
import HubSectionPanel from '@/components/hub/HubSectionPanel'
import BlockCard from '@/components/ui/BlockCard'
import Button from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import {
  DRIVER_FILES_CHANGED,
  formatStamp,
  keepCountdown,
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

type FileFilter = 'all' | 'employed' | 'left'

const FILTERS: Array<{ id: FileFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'employed', label: 'Employed' },
  { id: 'left', label: 'Left' },
]

function matches(filter: FileFilter, retention: RetentionView): boolean {
  if (filter === 'all') return true
  if (filter === 'employed') return retention.employmentStatus === 'active'
  return retention.employmentStatus === 'inactive'
}

function StatusBadge({ employed }: { employed: boolean }) {
  return (
    <span
      className={cn(
        'rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1',
        employed
          ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
          : 'bg-amber-50 text-amber-900 ring-amber-200',
      )}
    >
      {employed ? 'Employed' : 'Left'}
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
  return (
    <HubSectionPanel isDark={false} accent="teal" className="mb-8">
      <BlockCard
        variant="embed"
        paper
        icon={FolderOpen}
        title="DQ files"
        description="Drivers your company holds a DQ file for. While they work here there is no clock. After they leave, the file stays for three years."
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
              ? 'No DQ files yet. Open a driver and turn on DQ file on file.'
              : 'Nothing in this filter.'}
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {visible.map((driver) => {
              const employed = driver.retention.employmentStatus === 'active'
              const countdown = keepCountdown(driver.retention.retainUntil)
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
                        <StatusBadge employed={employed} />
                      </div>
                      <p className="mt-1 text-xs text-ironside">
                        {employed
                          ? 'DQ file on file. No countdown while they work here.'
                          : `Left ${formatStamp(driver.retention.endedAt)}. Keep until ${formatStamp(driver.retention.retainUntil)}. ${countdown ?? ''}`}
                      </p>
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
