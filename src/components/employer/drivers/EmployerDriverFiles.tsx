'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, Loader2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import Modal, { ModalHeader } from '@/components/ui/Modal'
import { cn } from '@/lib/utils'
import {
  formatStamp,
  notifyDriverFilesChanged,
  todayUtcDate,
  type FileDisposition,
  type RetentionView,
} from '@/lib/employer-file-retention'

type FileKind = 'dot_application' | 'application' | 'other'

interface EmployerFile {
  id: string
  kind: FileKind
  filename: string
  note: string | null
  createdAt: string
}

const KIND_LABEL: Record<FileKind, string> = {
  dot_application: 'DOT application',
  application: 'Application',
  other: 'Other',
}

const EMPTY_RETENTION: RetentionView = {
  employmentStatus: 'active',
  endedAt: null,
  retainUntil: null,
  retainUntilIsManual: false,
  disposition: 'active',
  suggestDispose: false,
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
 * Company-private files on one driver. The driver never sees this list.
 */
export default function EmployerDriverFiles({ candidateUserId }: { candidateUserId: string }) {
  const [files, setFiles] = useState<EmployerFile[]>([])
  const [retention, setRetention] = useState<RetentionView>(EMPTY_RETENTION)
  const [canManage, setCanManage] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<FileKind>('dot_application')
  const [note, setNote] = useState('')
  const [editingStatus, setEditingStatus] = useState(false)
  const [endedAt, setEndedAt] = useState(todayUtcDate())
  const [retainUntil, setRetainUntil] = useState('')
  const [disposeOpen, setDisposeOpen] = useState(false)
  const [disposeNote, setDisposeNote] = useState('')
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

  const dispose = async () => {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/employer/drivers/${candidateUserId}/files/dispose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note: disposeNote,
          fileIds: files.map((file) => file.id),
        }),
      })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not remove those files')
        setSaving(false)
        return
      }
      setFiles([])
      setDisposeOpen(false)
      setDisposeNote('')
      setSaving(false)
      notifyDriverFilesChanged()
    } catch {
      setError('Could not remove those files')
      setSaving(false)
    }
  }

  return (
    <section>
      <p className='mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-ironside'>
        <FileText className='h-3 w-3' /> Files
        {!loading && <StatusBadge disposition={retention.disposition} />}
      </p>
      <p className='mb-2 text-xs text-ironside'>
        Only your company can see these. The driver cannot. Inactive files stay for three years after the end date, then you choose whether to remove them.
      </p>

      {!loading && (
        <div className='mb-3 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-[#173150]'>
          {retention.employmentStatus === 'active' ? (
            <p>Active. No retention clock yet.</p>
          ) : (
            <p>
              Inactive since {formatStamp(retention.endedAt)}. Retain until {formatStamp(retention.retainUntil)}
              {retention.retainUntilIsManual ? ' (set by you)' : ' (end date plus 3 years)'}.
            </p>
          )}

          {retention.suggestDispose && files.length > 0 && (
            <p className='mt-2 font-medium'>
              It has been over three years inactive. Remove these files?
            </p>
          )}

          {canManage && (
            <div className='mt-2 flex flex-wrap items-end gap-2'>
              {retention.employmentStatus === 'active' && !editingStatus && (
                <Button size='sm' variant='secondary' onClick={() => setEditingStatus(true)}>
                  Mark inactive
                </Button>
              )}
              {retention.employmentStatus === 'inactive' && !editingStatus && (
                <>
                  <Button size='sm' variant='secondary' disabled={saving} onClick={() => void saveStatus('active')}>
                    Mark active
                  </Button>
                  <Button size='sm' variant='secondary' onClick={() => setEditingStatus(true)}>
                    Edit dates
                  </Button>
                  {files.length > 0 && (
                    <Button size='sm' variant='danger' onClick={() => setDisposeOpen(true)}>
                      Remove files
                    </Button>
                  )}
                </>
              )}
              {editingStatus && (
                <>
                  <label className='text-xs text-[#173150]'>
                    Employment ended
                    <input
                      type='date'
                      value={endedAt}
                      onChange={(event) => setEndedAt(event.target.value)}
                      className='mt-1 block rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm'
                    />
                  </label>
                  <label className='text-xs text-[#173150]'>
                    Retain until
                    <input
                      type='date'
                      value={retainUntil}
                      onChange={(event) => setRetainUntil(event.target.value)}
                      className='mt-1 block rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm'
                    />
                  </label>
                  <Button size='sm' isLoading={saving} onClick={() => void saveStatus('inactive')}>
                    Save inactive
                  </Button>
                  <Button size='sm' variant='secondary' onClick={() => setEditingStatus(false)}>
                    Cancel
                  </Button>
                </>
              )}
            </div>
          )}
          {editingStatus && (
            <p className='mt-2 text-ironside'>Leave retain-until blank to use the end date plus three years.</p>
          )}
        </div>
      )}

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
              <option value='dot_application'>DOT application</option>
              <option value='application'>Application</option>
              <option value='other'>Other</option>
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
                {KIND_LABEL[file.kind]}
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

      {disposeOpen && (
        <Modal onClose={() => setDisposeOpen(false)} zIndex={1100} paper>
          <ModalHeader
            paper
            title='Remove these files'
            subtitle='This writes a note and then deletes the files. It does not happen on its own.'
            onClose={() => setDisposeOpen(false)}
          />
          <div className='space-y-3 p-4'>
            <label className='block text-xs text-[#173150]'>
              Why are you removing them?
              <textarea
                value={disposeNote}
                onChange={(event) => setDisposeNote(event.target.value)}
                rows={3}
                className='mt-1 block w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm'
              />
            </label>
            <div className='flex justify-end gap-2'>
              <Button variant='secondary' size='sm' onClick={() => setDisposeOpen(false)}>
                Cancel
              </Button>
              <Button variant='danger' size='sm' isLoading={saving} disabled={!disposeNote.trim()} onClick={() => void dispose()}>
                Remove {files.length} {files.length === 1 ? 'file' : 'files'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
