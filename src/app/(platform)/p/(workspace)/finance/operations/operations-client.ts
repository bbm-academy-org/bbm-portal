import type {
  EnteredBody,
  EnterOperationBody,
  LastOperationBody,
  OperationActBody,
  RefusalBody,
  WaitingActBody,
} from '../api/operations/operation-contract'
import { OPERATIONS_API } from '../api/operations/operation-contract'
import { DOCUMENTS_ENDPOINT } from '../requests/constants'

/** The calls of the operation screens. A refusal is the module's own, with its field. */
export type Answered<T> = { ok: true; body: T } | { ok: false; refusal: RefusalBody }

const NO_ANSWER =
  'Портал не ответил. Введённое осталось в форме: проверьте связь и повторите, вторая операция не появится.'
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
    return { ok: false, refusal: refusalOf(NO_ANSWER) }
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

export const enter = (body: EnterOperationBody) => call<EnteredBody>(OPERATIONS_API, body)

export const actOn = (operationId: number, body: OperationActBody) =>
  call<{ operationId: number }>(`${OPERATIONS_API}/${operationId}/actions`, body)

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
