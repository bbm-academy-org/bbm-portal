'use client'

import { FileTextIcon, PaperclipIcon, XIcon } from 'lucide-react'
import { useId, useState } from 'react'

import { Button } from '@/ui/button'
import { Input } from '@/ui/input'
import { Label } from '@/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { cn } from '@/ui/utils'

import { DOCUMENT_KIND_LABELS } from '../requests/constants'
import { DOCUMENT_UPLOAD_ACCEPT, documentUploadRefusal } from '../requests/request-board-model'

export type FormDocument = {
  key: string
  file: File
  kind: string
  /** Set once it is stored, so that a second attempt does not store it again. */
  id: number | null
}

/** What the file most likely is; the person sees it beside the file and may change it. */
export const defaultDocumentKind = (operation: string): string =>
  operation === 'expense' ? 'fiscal_receipt' : 'payment_order'

const sizeText = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} КБ`
    : `${(bytes / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ`

/** The documents of an operation being entered: chosen here, stored when it is sent. */
export function DocumentsField({
  documents,
  defaultKind,
  hint,
  error,
  disabled,
  onChange,
  onRefused,
}: {
  documents: readonly FormDocument[]
  defaultKind: string
  hint: string
  error: string | null
  disabled: boolean
  onChange: (documents: FormDocument[]) => void
  onRefused: (message: string) => void
}) {
  const id = useId()
  const [over, setOver] = useState(false)
  const add = (files: FileList | null) => {
    const added = [...(files ?? [])]
    const refusals = added.map(documentUploadRefusal).filter((one) => one !== null)
    const fine = added.filter((file) => documentUploadRefusal(file) === null)
    if (fine.length > 0) {
      onChange([
        ...documents,
        ...fine.map((file) => ({ key: crypto.randomUUID(), file, kind: defaultKind, id: null })),
      ])
    }
    // After the change, which takes the words of the time before away.
    if (refusals.length > 0) onRefused(refusals.join(' '))
  }
  return (
    <div className="flex flex-col gap-1.5" data-control="documents">
      <Label htmlFor={id} className={cn('text-13 font-medium', error !== null && 'text-neg')}>
        Документ
      </Label>
      {documents.map((document) => (
        <div
          key={document.key}
          className="flex items-center gap-x-2.5 rounded-md border border-line px-3 py-1.5 max-md:flex-wrap"
        >
          <FileTextIcon aria-hidden className="size-4 shrink-0 text-ink-3" />
          <span className="min-w-0 flex-1 truncate text-13" title={document.file.name}>
            {document.file.name}
          </span>
          <span className="shrink-0 text-12 text-ink-3">{sizeText(document.file.size)}</span>
          <Select
            value={document.kind}
            disabled={disabled || document.id !== null}
            onValueChange={(kind) =>
              onChange(documents.map((one) => (one.key === document.key ? { ...one, kind } : one)))
            }
          >
            <SelectTrigger
              size="sm"
              aria-label={`Вид документа ${document.file.name}`}
              // A phone has no room for the name and the kind in one line.
              className="max-w-36 border-0 px-1.5 text-12 max-md:order-last max-md:h-9 max-md:w-full max-md:max-w-none"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(DOCUMENT_KIND_LABELS).map(([kind, label]) => (
                <SelectItem key={kind} value={kind}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Убрать ${document.file.name}`}
            disabled={disabled}
            onClick={() => onChange(documents.filter((one) => one.key !== document.key))}
          >
            <XIcon />
          </Button>
        </div>
      ))}
      <Label
        htmlFor={id}
        className={cn(
          'relative flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-dashed border-line-strong px-3 py-2 text-13 font-normal text-ink-2 transition-colors hover:bg-raised has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
          over && 'border-brand bg-brand-soft',
          error !== null && 'border-neg',
          disabled && 'pointer-events-none opacity-50',
        )}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          if (!disabled) add(event.dataTransfer.files)
        }}
      >
        <PaperclipIcon aria-hidden className="size-4 shrink-0 text-ink-3" />
        <span>
          {documents.length === 0 ? 'Перетащите чек или счёт либо ' : 'Ещё один: перетащите или '}
          <span className="text-brand">выберите файл</span>
        </span>
        <Input
          id={id}
          type="file"
          multiple
          accept={DOCUMENT_UPLOAD_ACCEPT}
          disabled={disabled}
          aria-describedby={`${id}-hint`}
          aria-invalid={error !== null}
          className="sr-only h-px w-px"
          onChange={(event) => {
            add(event.target.files)
            // The same file may be chosen again after it was taken away.
            event.target.value = ''
          }}
        />
      </Label>
      <p id={`${id}-hint`} className={cn('text-12 text-ink-3', error !== null && 'text-neg')}>
        {error ?? hint}
      </p>
    </div>
  )
}
