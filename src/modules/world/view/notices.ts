import type { WorldLoad } from '@/lib/world'

/**
 * What the page says about where the shown world came from (spec 633 §B,
 * EARS-809, EARS-813–816, #640). Pure, from the loader's result; the page draws
 * it as the game's own UI.
 */
export interface WorldNotices {
  /** EARS-809: built from the public example. */
  example: boolean
  /** EARS-815: nothing valid to show — this REPLACES the empty scene. */
  blocking: { message: string; errors: string[] } | null
  /** EARS-813/814: the newest file is invalid; the last valid world stays on screen. */
  invalid: { message: string; errors: string[] } | null
  /** EARS-816: the repository could not be reached; the cached world is shown. */
  stale: { detail: string | null } | null
}

export const EXAMPLE_NOTICE = 'Пример, не рабочий мир'
export const STALE_NOTICE = 'Данные могли устареть'

type NoticeInput = Pick<
  WorldLoad,
  'world' | 'example' | 'failure' | 'errors' | 'message' | 'file' | 'stale'
>

export function worldNotices(load: NoticeInput): WorldNotices {
  const example = load.example
  if (!load.world) {
    // The loader's message names the repository and the file (EARS-815); the
    // fallback keeps that promise for a result that came without one.
    const message = load.message ?? `Нет корректного мира для показа: ${load.file}`
    const errors = load.failure?.kind === 'parse' ? load.errors : []
    return { example, blocking: { message, errors }, invalid: null, stale: null }
  }
  const invalid =
    load.failure?.kind === 'parse'
      ? {
          message: load.message ?? `Новая версия мира в ${load.file} содержит ошибки`,
          errors: load.errors,
        }
      : null
  const readFailed = load.failure?.kind === 'read'
  const stale =
    load.stale || readFailed ? { detail: readFailed ? (load.errors[0] ?? null) : null } : null
  return { example, blocking: null, invalid, stale }
}
