'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, Loader2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import {
  formatStamp,
  keepCountdown,
  notifyDriverFilesChanged,
  todayUtcDate,
  type RetentionView,
} from '@/lib/employer-file-retention'
import {
  EMPLOYER_DRIVER_FILE_KINDS,
  employerDriverFileKindLabel,
  type EmployerDriverFileKind,
} from '@/lib/employer-driver-file-kinds'

type FileKind = EmployerDriverFileKind

interface EmployerFile {
  id: string
  kind: FileKind
  filename: string
  note: string | null
  createdAt: string
}

const EMPTY_RETENTION: RetentionView = {
  onFile: false,
  employmentStatus: 'active',
  endedAt: null,
  retainUntil: null,
  retainUntilIsManual: false,
  disposition: 'active',
  suggestDispose: false,
}

function DqFileSwitch({ on, disabled, onClick }: { on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="DQ file on file"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50',
        on ? 'bg-emerald-600' : 'bg-stone-300',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform',
          on ? 'left-5' : 'left-0.5',
        )}
      />
    </button>
  )
}

/**
 * Company-private files on one driver. The driver never sees this list.
 */
export default function EmployerDriverFiles({ candidateUserId }: { candidateUserId: string }) {
  const [files, setFiles] = useState<EmployerFile[]>([])
  const [retention, setRetention] = useState<RetentionView>(EMPTY_RETENTION)
  const [canManage, setCanManage] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<FileKind>('cdl_license')
  const [note, setNote] = useState('')
  const [editingStatus, setEditingStatus] = useState(false)
  const [endedAt, setEndedAt] = useState(todayUtcDate())
  const [retainUntil, setRetainUntil] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/employer/drivers/${candidateUserId}/files`)
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not load files')
        setLoading(false)
        return
      }
      const nextRetention = (body.retention ?? EMPTY_RETENTION) as RetentionView
      setFiles(body.files ?? [])
      setRetention(nextRetention)
      setCanManage(body.canManage === true)
      setEndedAt(nextRetention.endedAt ? nextRetention.endedAt.slice(0, 10) : todayUtcDate())
      setRetainUntil(nextRetention.retainUntilIsManual && nextRetention.retainUntil ? nextRetention.retainUntil : '')
      setLoading(false)
    } catch {
      setError('Could not load files')
      setLoading(false)
    }
  }, [candidateUserId])

  useEffect(() => {
    void load()
  }, [load])

  const upload = async (file: File | undefined) => {
    if (!file) return
    setSaving(true)
    setError(null)
    try {
      const form = new FormData()
      form.set('file', file)
      form.set('kind', kind)
      form.set('note', note)
      const res = await fetch(`/api/employer/drivers/${candidateUserId}/files`, {
        method: 'POST',
        body: form,
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not save that file')
        setSaving(false)
        return
      }
      setFiles((current) => [body.file, ...current])
      setNote('')
      setSaving(false)
      notifyDriverFilesChanged()
    } catch {
      setError('Could not save that file')
      setSaving(false)
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const openFile = async (id: string) => {
    const res = await fetch(`/api/employer/drivers/${candidateUserId}/files?id=${encodeURIComponent(id)}`)
    const body = await res.json()
    if (!res.ok || typeof body.url !== 'string') {
      setError(body.error ?? 'Could not open that file')
      return
    }
    window.open(body.url, '_blank', 'noopener,noreferrer')
  }

  const remove = async (id: string) => {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(
        `/api/employer/drivers/${candidateUserId}/files?id=${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      )
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not delete that file')
        setSaving(false)
        return
      }
      setFiles((current) => current.filter((file) => file.id !== id))
      setSaving(false)
      notifyDriverFilesChanged()
    } catch {
      setError('Could not delete that file')
      setSaving(false)
    }
  }

  const saveStatus = async (employmentStatus: 'active' | 'inactive') => {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/employer/drivers/${candidateUserId}/retention`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employmentStatus,
          endedAt: employmentStatus === 'inactive' ? endedAt : null,
          retainUntil: employmentStatus === 'inactive' && retainUntil ? retainUntil : null,
        }),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not save that status')
        setSaving(false)
        return
      }
      setRetention(body.retention ?? EMPTY_RETENTION)
      setEditingStatus(false)
      setSaving(false)
      notifyDriverFilesChanged()
    } catch {
      setError('Could not save that status')
      setSaving(false)
    }
  }

  const employed = retention.onFile && retention.employmentStatus === 'active'
  const left = retention.onFile && retention.employmentStatus === 'inactive'
  const countdown = keepCountdown(retention.retainUntil)

  const onSwitch = () => {
    if (!canManage || saving) return
    if (employed) {
      setEndedAt(todayUtcDate())
      setRetainUntil('')
      setEditingStatus(true)
      return
    }
    if (!retention.onFile) {
      void saveStatus('active')
    }
  }

  return (
    <section>
      <div className='mb-4 rounded-xl border border-stone-200 bg-white px-3 py-3'>
        <div className='flex items-start justify-between gap-3'>
          <div>
            <p className='text-[10px] font-semibold uppercase tracking-wide text-ironside'>DQ file</p>
            <p className='mt-1 text-sm font-medium text-[#173150]'>
              {employed ? 'On file' : left ? 'Left the company' : 'Not on file'}
            </p>
          </div>
          {canManage && !left && (
            <DqFileSwitch on={employed} disabled={saving || loading || editingStatus} onClick={onSwitch} />
          )}
        </div>

        {!loading && employed && !editingStatus && (
          <p className='mt-2 text-xs text-ironside'>
            They work for your company. The DQ file stays. There is no countdown while they are employed.
          </p>
        )}
        {!loading && !retention.onFile && (
          <p className='mt-2 text-xs text-ironside'>
            Turn this on when your company holds a DQ file for them because they work here.
          </p>
        )}
        {!loading && left && (
          <p className='mt-2 text-xs text-[#173150]'>
            Left {formatStamp(retention.endedAt)}. This file must stay until {formatStamp(retention.retainUntil)}.
            {countdown ? ` ${countdown}.` : ''}
          </p>
        )}

        {canManage && editingStatus && (
          <div className='mt-3 flex flex-wrap items-end gap-2'>
            <label className='text-xs text-[#173150]'>
              Left on
              <input
                type='date'
                value={endedAt}
                onChange={(event) => setEndedAt(event.target.value)}
                className='mt-1 block rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm'
              />
            </label>
            <Button size='sm' isLoading={saving} onClick={() => void saveStatus('inactive')}>
              Start 3-year keep
            </Button>
            <Button size='sm' variant='secondary' onClick={() => setEditingStatus(false)}>
              Cancel
            </Button>
          </div>
        )}
        {editingStatus && (
          <p className='mt-2 text-xs text-ironside'>The keep runs until this date plus three years.</p>
        )}

        {canManage && left && !editingStatus && (
          <div className='mt-2 flex flex-wrap gap-2'>
            <Button size='sm' variant='secondary' disabled={saving} onClick={() => void saveStatus('active')}>
              Still employed
            </Button>
            <Button
              size='sm'
              variant='secondary'
              onClick={() => {
                setEndedAt(retention.endedAt ? retention.endedAt.slice(0, 10) : todayUtcDate())
                setRetainUntil('')
                setEditingStatus(true)
              }}
            >
              Change leave date
            </Button>
          </div>
        )}
      </div>

      <p className='mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-ironside'>
        <FileText className='h-3 w-3' /> Papers
      </p>
      <p className='mb-2 text-xs text-ironside'>Optional copies your company attaches. The driver cannot see them.</p>

      {error && (
        <p className='mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800'>{error}</p>
      )}

      {canManage && (
        <div className='mb-3 flex flex-wrap items-end gap-2'>
          <label className='text-xs text-[#173150]'>
            Type
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value as FileKind)}
              className='mt-1 block rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm text-[#173150]'
            >
              {EMPLOYER_DRIVER_FILE_KINDS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className='min-w-[12rem] flex-1 text-xs text-[#173150]'>
            Note
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder='Optional'
              className='mt-1 block w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm text-[#173150]'
            />
          </label>
          <input
            ref={inputRef}
            type='file'
            accept='application/pdf,image/jpeg,image/png,image/webp'
            className='hidden'
            onChange={(event) => void upload(event.target.files?.[0])}
          />
          <Button size='sm' isLoading={saving} onClick={() => inputRef.current?.click()}>
            Upload
          </Button>
        </div>
      )}

      {loading ? (
        <div className='flex items-center gap-2 py-3 text-xs text-ironside'>
          <Loader2 className='h-3.5 w-3.5 animate-spin' />
          Loading files…
        </div>
      ) : files.length === 0 ? (
        <p className='rounded-xl border border-dashed border-stone-200 px-3 py-3 text-xs text-ironside'>
          No files uploaded for this driver.
        </p>
      ) : (
        <ul className='divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white text-xs'>
          {files.map((file) => (
            <li key={file.id} className='flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2'>
              <span className='font-medium text-[#173150]'>{file.filename}</span>
              <span className='rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] text-[#173150]'>
                {employerDriverFileKindLabel(file.kind)}
              </span>
              <span className='text-ironside'>Uploaded {formatStamp(file.createdAt, true)}</span>
              {file.note && <span className='text-ironside'>{file.note}</span>}
              <span className='ml-auto flex items-center gap-2'>
                <Button variant='secondary' size='sm' onClick={() => void openFile(file.id)}>
                  View
                </Button>
                {canManage && (
                  <Button variant='danger' size='sm' disabled={saving} onClick={() => void remove(file.id)}>
                    Delete
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
