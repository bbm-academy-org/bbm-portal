import type {
  EnteredBody,
  EnterOperationBody,
  LastOperationBody,
  OperationActBody,
  OperationStateBody,
  RefusalBody,
  WaitingActBody,
} from '../api/operations/operation-contract'
import { OPERATIONS_API } from '../api/operations/operation-contract'
import { DOCUMENTS_ENDPOINT } from '../requests/constants'

/** The calls of the operation screens. A refusal is the module's own, with its field. */
export type Answered<T> =
  | { ok: true; body: T }
  /** `lost`: no answer came, so the act may have been done all the same. */
  | { ok: false; refusal: RefusalBody; lost?: boolean }

const NO_ANSWER = 'Портал не ответил. Проверьте связь и повторите.'
const ENTRY_LOST =
  'Портал не ответил. Введённое осталось в форме: проверьте связь и повторите, вторая операция не появится.'
const ACT_LOST =
  'Портал не ответил, а изменилась ли операция, пока не видно. Введённое осталось: проверьте связь и повторите.'
const refusalOf = (message: string): RefusalBody => ({ message, field: null, breach: null })

async function call<T>(url: string, body?: unknown): Promise<Answered<T>> {
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      ...(body !== undefined && {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    })
    const text = await response.text()
    if (response.ok) return { ok: true, body: JSON.parse(text) as T }
    return { ok: false, refusal: readRefusal(text) }
  } catch {
    return { ok: false, refusal: refusalOf(NO_ANSWER), lost: true }
  }
}

/** The gate in front of the module and the document address answer in plain text. */
function readRefusal(text: string): RefusalBody {
  try {
    const { message, field = null, breach = null } = JSON.parse(text) as Partial<RefusalBody>
    if (typeof message === 'string' && message !== '') return { message, field, breach }
  } catch {
    if (text.trim() !== '' && text.length < 1_000 && !text.includes('<')) return refusalOf(text)
  }
  return refusalOf('Не получилось. Повторите попытку.')
}

export async function enter(body: EnterOperationBody): Promise<Answered<EnteredBody>> {
  const answer = await call<EnteredBody>(OPERATIONS_API, body)
  return !answer.ok && answer.lost ? { ...answer, refusal: refusalOf(ENTRY_LOST) } : answer
}

export type ActDone = {
  /** The card to open. */
  operationId: number
  /** Learnt by reading the operation again: an earlier send had done it. */
  before: boolean
}

/**
 * An act on a recorded operation. An answer that was lost, now or at an earlier try, leaves
 * open whether the act was done; the ledger knows, so it is asked before anything is said.
 */
export async function actOn(
  operationId: number,
  body: OperationActBody,
  lostBefore: boolean,
): Promise<Answered<ActDone>> {
  const url = `${OPERATIONS_API}/${operationId}`
  const answer = await call<{ operationId: number }>(`${url}/actions`, body)
  if (answer.ok) return { ok: true, body: { ...answer.body, before: false } }
  if (!answer.lost && !lostBefore) return answer
  const state = await call<OperationStateBody>(url)
  if (state.ok) {
    const { reversed, replacedBy, closed } = state.body
    // Put right instead of cancelled, by whoever it was: the replacement is what is true.
    if (body.act !== 'close' && replacedBy !== null) {
      return { ok: true, body: { operationId: replacedBy, before: true } }
    }
    if (body.act === 'close' ? closed : body.act === 'cancel' && reversed) {
      return { ok: true, body: { operationId, before: true } }
    }
  }
  return answer.lost ? { ...answer, refusal: refusalOf(ACT_LOST) } : answer
}

export const actOnWaiting = (itemId: number, body: WaitingActBody) =>
  call<{ operationId: number | null }>(`${OPERATIONS_API}/waiting/${itemId}/actions`, body)

export const lastWith = (kind: string, counterpartyId: number) =>
  call<LastOperationBody>(`${OPERATIONS_API}/last?kind=${kind}&counterparty=${counterpartyId}`)

/**
 * Store one document, attached to a waiting item or to nothing yet. An upload the archive
 * did not finish is repeated once by its own id, so no second copy is stored (EARS-514).
 */
export async function upload(
  file: File,
  kind: string,
  itemId?: number,
): Promise<Answered<{ id: number }>> {
  const form = new FormData()
  form.set('file', file)
  form.set('kind', kind)
  if (itemId !== undefined) form.set('intakeItemId', String(itemId))
  try {
    let response = await fetch(DOCUMENTS_ENDPOINT, { method: 'POST', body: form })
    if (response.status === 503) {
      const { id } = (await response.json()) as { id: number }
      response = await fetch(`${DOCUMENTS_ENDPOINT}/${id}`, { method: 'PUT', body: file })
      if (response.status === 503) {
        return {
          ok: false,
          refusal: {
            ...refusalOf('Хранилище документов не ответило. Повторите.'),
            field: 'documentIds',
          },
        }
      }
    }
    const text = await response.text()
    if (response.ok) return { ok: true, body: JSON.parse(text) as { id: number } }
    return { ok: false, refusal: { ...readRefusal(text), field: 'documentIds' } }
  } catch {
    return { ok: false, refusal: { ...refusalOf(NO_ANSWER), field: 'documentIds' } }
  }
}
