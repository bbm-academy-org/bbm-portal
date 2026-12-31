import type {
  EnteredBody,
  EnterOperationBody,
  LastOperationBody,
  OperationActBody,
  OperationStateBody,
  RefusalBody,
  WaitingActBody,
  WaitingStateBody,
} from '../api/operations/operation-contract'
import { OPERATIONS_API } from '../api/operations/operation-contract'
import { DOCUMENTS_ENDPOINT } from '../requests/constants'

/** The calls of the operation screens. A refusal is the module's own, with its field. */
export type Answered<T> =
  | { ok: true; body: T }
  /** `lost`: no answer came, so the act may have been done all the same. */
  | {
      ok: false
      refusal: RefusalBody
      lost?: boolean
      /** Whether an earlier send was done could not be read either. */
      unknown?: boolean
      /** Read again, the record is not what the page shows. */
      moved?: boolean
    }

const NO_ANSWER = 'Портал не ответил. Проверьте связь и повторите.'
const ENTRY_LOST =
  'Портал не ответил. Введённое осталось в форме: проверьте связь и повторите, вторая операция не появится.'
const ACT_LOST =
  'Портал не ответил, а изменилась ли операция, пока не видно. Введённое осталось: проверьте связь и повторите.'
const WAITING_LOST =
  'Портал не ответил, и пока не видно, сделано ли это. Проверьте связь и повторите: дважды это не запишется.'
const UPLOAD_LOST =
  'Портал не ответил, файл мог не дойти. Введённое осталось в форме: проверьте связь и повторите, к операции файл приложится один раз.'
const ATTACH_LOST =
  'Портал не ответил, и файла у записи пока не видно. Проверьте связь и повторите: второй копии не будет.'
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
    // The server in front gave up waiting; the portal may have done it all the same.
    if (response.status === 502 || response.status === 504) throw new Error(response.statusText)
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
  /** Done by somebody else in the meantime, so what was sent is not in it. */
  byOther?: boolean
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
    const { reversed, replacedBy, byReader, closed } = state.body
    // Put right instead of cancelled, by whoever it was: the replacement is what is true.
    if (body.act !== 'close' && replacedBy !== null) {
      return { ok: true, body: { operationId: replacedBy, before: true, byOther: !byReader } }
    }
    if (body.act === 'close' ? closed : body.act === 'cancel' && reversed) {
      return { ok: true, body: { operationId, before: true } }
    }
  }
  if (answer.lost) return { ...answer, refusal: refusalOf(ACT_LOST), unknown: true }
  return state.ok ? answer : { ...answer, unknown: true }
}

const DONE_AT: Record<WaitingActBody['act'], readonly WaitingStateBody['status'][]> = {
  approve: ['approved', 'posted'],
  post: ['posted'],
  refuse: ['refused'],
}
const CLOSED_WORDS: Partial<Record<WaitingStateBody['status'], string>> = {
  posted: 'проведена',
  refused: 'отклонена',
  cancelled: 'отозвана',
  reversed: 'проведена и сторнирована',
}

/** An act on a waiting item; after a lost answer the item itself says whether it was done. */
export async function actOnWaiting(
  itemId: number,
  body: WaitingActBody,
  lostBefore: boolean,
): Promise<Answered<{ operationId: number | null }>> {
  const url = `${OPERATIONS_API}/waiting/${itemId}`
  const answer = await call<{ operationId: number | null }>(`${url}/actions`, body)
  if (answer.ok || (!answer.lost && !lostBefore)) return answer
  const state = await call<WaitingStateBody>(url)
  if (state.ok) {
    const { status, operationId } = state.body
    if (DONE_AT[body.act].includes(status)) return { ok: true, body: { operationId } }
    const closed = CLOSED_WORDS[status]
    if (closed !== undefined) {
      const refusal = refusalOf(`Портал не ответил, а запись уже ${closed}.`)
      return { ok: false, refusal: answer.lost ? refusal : answer.refusal, moved: true }
    }
  }
  return answer.lost ? { ...answer, refusal: refusalOf(WAITING_LOST), unknown: true } : answer
}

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
    if (response.status === 502 || response.status === 504) throw new Error(response.statusText)
    return { ok: false, refusal: { ...readRefusal(text), field: 'documentIds' } }
  } catch {
    return { ok: false, refusal: { ...refusalOf(UPLOAD_LOST), field: 'documentIds' }, lost: true }
  }
}

/**
 * Attach one file to a waiting item. After a lost answer the item is asked for a document
 * it did not have; sent again, the same file is the same document (EARS-514).
 */
export async function attachToWaiting(
  itemId: number,
  { file, kind }: { file: File; kind: string },
  known: readonly number[],
): Promise<Answered<{ id: number }>> {
  const answer = await upload(file, kind, itemId)
  if (answer.ok || !answer.lost) return answer
  const state = await call<WaitingStateBody>(`${OPERATIONS_API}/waiting/${itemId}`)
  const arrived = state.ok
    ? state.body.documents.find(
        (one) =>
          !known.includes(one.id) &&
          one.name === file.name &&
          one.size === file.size &&
          one.kind === kind,
      )
    : undefined
  if (arrived !== undefined) return { ok: true, body: { id: arrived.id } }
  return { ...answer, refusal: { ...answer.refusal, message: ATTACH_LOST } }
}
