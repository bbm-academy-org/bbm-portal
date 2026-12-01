import React from 'react'

import { EXAMPLE_NOTICE, STALE_NOTICE, type WorldNotices as Notices } from './notices'
import { WorldPanel } from './WorldPanel'

/**
 * The source messages as game UI (spec 633 §B, #640): small paper notes under
 * the left capsule for a world that IS shown (the example, a kept last valid
 * world, a stale copy), and — when nothing valid can be shown — the centred
 * panel that replaces the empty scene (EARS-815).
 */
export function WorldNotices({ notices, asOf }: { notices: Notices; asOf: string }) {
  if (notices.blocking) {
    return (
      <WorldPanel
        kind="Ошибка"
        title="Мир не удалось показать"
        subtitle={notices.blocking.message}
        placement="center"
        role="alert"
        note="Исправьте файл мира и нажмите «Перечитать мир» вверху справа."
      >
        <div data-world-error="no-world">
          {notices.blocking.errors.length > 0 ? (
            <ErrorList errors={notices.blocking.errors} />
          ) : (
            <p>Проверьте, что репозиторий доступен и файл на месте.</p>
          )}
        </div>
      </WorldPanel>
    )
  }

  const notes: React.ReactNode[] = []
  if (notices.example) {
    notes.push(
      <div key="example" className="wg-notice" role="status" data-world-notice="example">
        <span>
          <b>{EXAMPLE_NOTICE}</b>
          <small>Показан публичный пример: доступ к файлу мира команды не настроен.</small>
        </span>
      </div>,
    )
  }
  if (notices.invalid) {
    notes.push(
      <div
        key="invalid"
        className="wg-notice"
        data-tone="error"
        role="alert"
        data-world-notice="invalid"
      >
        <span>
          <b>{notices.invalid.message}</b>
          <ErrorList errors={notices.invalid.errors} />
        </span>
      </div>,
    )
  }
  if (notices.stale) {
    notes.push(
      <div key="stale" className="wg-notice" role="status" data-world-notice="stale">
        <span>
          <b>{STALE_NOTICE}</b>
          <small>
            Репозиторий сейчас недоступен — показана копия от {formatAsOf(asOf)}.
            {notices.stale.detail ? ` ${notices.stale.detail}` : ''}
          </small>
        </span>
      </div>,
    )
  }
  if (notes.length === 0) return null
  return <div className="wg-notes">{notes}</div>
}

function ErrorList({ errors }: { errors: string[] }) {
  return (
    <ul className="wg-errors">
      {errors.map((error, i) => (
        <li key={i}>
          <code>{error}</code>
        </li>
      ))}
    </ul>
  )
}

function formatAsOf(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  })
}
