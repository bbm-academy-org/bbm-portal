/**
 * Correcting and cancelling a recorded operation — spec 736 §C (issue #389).
 *
 * One algorithm serves both: reverse, post the replacement in the same place, then check
 * that nothing else in the ledger became untrue. A refusal at any step rolls the whole
 * act back. The acts are `finance-approve`'s, and every one of them asks for a reason.
 */
import { eq, inArray } from 'drizzle-orm'

import { financeConversionStep } from '@/lib/platform/db/schema/finance/finance-conversion-step'
import {
  financeIntakeItem,
  type FinanceIntakeItemRow,
  type FinanceIntakeKind,
} from '@/lib/platform/db/schema/finance/finance-intake-item'
import { financePosting } from '@/lib/platform/db/schema/finance/finance-posting'
import {
  platformReadTransaction,
  platformTransaction,
  type PlatformTx,
} from '@/lib/platform/db/transaction'

import { assertFinanceLedgerAccess, financeAuditContext, type FinanceActor } from '../core/actor'
import { FinanceRefusal } from '../core/errors'
import { assertFxRestoreOrder, lockRealizedFxPools } from '../fx-pool-locks'
import { checkOperationValues } from '../intake/entry-rules'
import {
  assertFieldOfKind,
  FIELDS_OF_KIND,
  normalizeValues,
  OPERATION_FIELDS,
  type OperationField,
  type OperationValues,
} from '../intake/entry-shape'
import { intakeItemToView, lockIntakeItem, type FinanceIntakeItemView } from '../intake/items'
import { recordItemOperation, requireActorMemberId, type PostingItem } from '../intake/posting'
import { lockLedgerForCorrection } from '../ledger-lock'
import type { RecordedOperation } from '../operations'
import {
  findBreach,
  loadLedgerState,
  wayOut,
  type LedgerAct,
  type LedgerBreach,
  type LedgerState,
} from './check'
import { readRecordedOperation } from './recorded'
import { insertReversal } from './reversal'
import {
  actsOf,
  findOperationTarget,
  REQUEST_ACTS_NONE,
  requireOperationTarget,
  type OperationTarget,
} from './target'

/**
 * The act would have made something else in the ledger untrue (EARS-948). It names what,
 * in a form a caller can read; the message also says the way out.
 */
export class FinanceLedgerCheckRefusal extends FinanceRefusal {
  readonly breach: LedgerBreach

  constructor(message: string, breach: LedgerBreach) {
    super(message)
    this.name = 'FinanceLedgerCheckRefusal'
    this.breach = breach
  }
}

/** EARS-945: what «Исправить» may change; a field left out stays as it was posted. */
export type OperationChanges = Partial<OperationValues>

export type CorrectOperationInput = { reason: string; changes: OperationChanges }

export type OperationCorrection = {
  operationId: number
  reversalId: number
  replacementId: number
  item: FinanceIntakeItemView
}

function requireReason(reason: unknown): string {
  const text = typeof reason === 'string' ? reason.trim() : ''
  if (text === '') {
    throw new FinanceRefusal('Укажите причину: она останется рядом с операцией (EARS-941).', {
      field: 'reason',
    })
  }
  return text
}

/** The refusals «Исправить» and «Сторнировать» share. */
function assertStanding(target: OperationTarget): void {
  const { operationId, reverses, reversedBy } = target
  if (target.boundary) throw new FinanceRefusal(`${REQUEST_ACTS_NONE} (EARS-956)`)
  if (reversedBy !== null) {
    throw new FinanceRefusal(
      `Операция #${operationId} уже сторнирована операцией #${reversedBy} (EARS-315). ` +
        'Повторное сторно обнулило бы её дважды.',
    )
  }
  if (reverses !== null && target.item !== null) {
    throw new FinanceRefusal(
      `Операция #${operationId} — сторно, и отменить его нельзя: запись, по которой проводилась ` +
        `операция #${reverses}, уже закрыта или исправлена. Введите операцию заново (EARS-951).`,
    )
  }
}

/**
 * «Сторнировать» (EARS-944): reverse the operation on its own day and close the item
 * behind it with the reason.
 *
 * An operation recorded without an item has nothing to close, and its reversal may
 * itself be reversed (spec 338 EARS-315); no screen offers that.
 */
export async function reverseOperation(
  actor: FinanceActor,
  operationId: number,
  input: { reason: string },
): Promise<RecordedOperation> {
  assertFinanceLedgerAccess(actor)
  const reason = requireReason(input?.reason)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    await lockLedgerForCorrection(tx)
    const target = await requireOperationTarget(tx, operationId)
    assertStanding(target)
    const { item } = target
    if (item !== null) await lockStandingItem(tx, item.id, operationId)
    if (target.reverses !== null) await assertRestorable(tx, operationId)

    const before = await loadLedgerState(tx)
    const reversal = await insertReversal(tx, operationId, reason)
    if (item !== null) await closeItem(tx, actor, item.id, reason)
    await assertNothingElseBroken(tx, before, { operationId, replacementId: null })
    return reversal
  })
}

export type OperationToCorrect = {
  /** As the operation was posted; `changes` of the correction are told from these. */
  values: OperationValues
  /** Shown and not editable: the kind, who paid, who filed it, its link (EARS-945). */
  item: FinanceIntakeItemView
}

/**
 * What «Исправить» opens with. An operation that may not be corrected is refused here in
 * the words the act itself would use.
 */
export async function getOperationToCorrect(
  actor: FinanceActor,
  operationId: number,
): Promise<OperationToCorrect> {
  assertFinanceLedgerAccess(actor)
  return platformReadTransaction(async (tx) => {
    const { id } = await requireCorrectable(tx, operationId)
    const [row] = await tx.select().from(financeIntakeItem).where(eq(financeIntakeItem.id, id))
    const { values } = await readRecordedOperation(tx, operationId, row.kind as FinanceIntakeKind)
    return { values, item: intakeItemToView(row) }
  })
}

/**
 * «Исправить» (EARS-942): reverse the operation, post one with the corrected values in
 * its place, and point the item at it. The item stays posted throughout.
 */
export async function correctOperation(
  actor: FinanceActor,
  operationId: number,
  input: CorrectOperationInput,
): Promise<OperationCorrection> {
  assertFinanceLedgerAccess(actor)
  const reason = requireReason(input?.reason)
  const changes = parseChanges(input.changes)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    await lockLedgerForCorrection(tx)
    const { id: itemId, target } = await requireCorrectable(tx, operationId)
    const row = await lockStandingItem(tx, itemId, operationId)
    const postedBy = await requireActorMemberId(tx, actor)
    const { item, values } = await correctedItem(tx, row, target, changes, reason)

    const before = await loadLedgerState(tx)
    const reversal = await insertReversal(tx, operationId, reason)
    const replacement = await recordItemOperation(tx, item)
    const [updated] = await tx
      .update(financeIntakeItem)
      .set({
        ...itemFacts(row.kind as FinanceIntakeKind, values),
        operationId: replacement.id,
        postedBy,
        postedAt: new Date(),
      })
      .where(eq(financeIntakeItem.id, row.id))
      .returning()
    await assertNothingElseBroken(tx, before, { operationId, replacementId: replacement.id })
    return {
      operationId,
      reversalId: reversal.id,
      replacementId: replacement.id,
      item: intakeItemToView(updated),
    }
  })
}

/**
 * The closing EARS-944 offers where an operation was reversed before cancelling closed
 * the item behind it. The ledger does not change.
 */
export async function closeReversedOperation(
  actor: FinanceActor,
  operationId: number,
  input: { reason: string },
): Promise<FinanceIntakeItemView> {
  assertFinanceLedgerAccess(actor)
  const reason = requireReason(input?.reason)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    await lockLedgerForCorrection(tx)
    const target = await requireOperationTarget(tx, operationId)
    if (target.boundary) throw new FinanceRefusal(`${REQUEST_ACTS_NONE} (EARS-956)`)
    if (target.item === null || !actsOf(target).close) {
      throw new FinanceRefusal(
        `У операции #${operationId} закрывать нечего: закрывается запись, операция которой ` +
          'сторнирована, а сама она ещё числится проведённой (EARS-944).',
      )
    }
    await lockIntakeItem(tx, target.item.id)
    return closeItem(tx, actor, target.item.id, reason)
  })
}

// ── the parts ────────────────────────────────────────────────────────────────

async function requireCorrectable(
  tx: PlatformTx,
  operationId: number,
): Promise<{ id: number; target: OperationTarget }> {
  const target = await requireOperationTarget(tx, operationId)
  assertStanding(target)
  if (target.item === null || !actsOf(target).correct) {
    throw new FinanceRefusal(
      `Операция #${operationId} записана без позиции приёмки: исправить её нельзя. ` +
        'Сторнируйте её и введите заново.',
    )
  }
  return { id: target.item.id, target }
}

async function lockStandingItem(
  tx: PlatformTx,
  itemId: number,
  operationId: number,
): Promise<FinanceIntakeItemRow> {
  const row = await lockIntakeItem(tx, itemId)
  // The trigger behind this admits nothing else; the message is for a person.
  if (row.status !== 'posted' || row.operationId !== operationId) {
    throw new FinanceRefusal(
      `Запись #${itemId} больше не относится к операции #${operationId}. Обновите страницу.`,
    )
  }
  return row
}

/** What the item says of its new operation: the fields of its kind, which is what its guard admits. */
function itemFacts<T extends OperationValues>(kind: FinanceIntakeKind, values: T): Partial<T> {
  const facts = Object.fromEntries(
    FIELDS_OF_KIND[kind].map((field) => [field, values[field]]),
  ) as Partial<T>
  // An income may have been filed with its one amount said twice.
  return kind === 'income' ? { ...facts, paidAmount: null, paidCurrency: null } : facts
}

async function closeItem(
  tx: PlatformTx,
  actor: FinanceActor,
  itemId: number,
  reason: string,
): Promise<FinanceIntakeItemView> {
  const [closed] = await tx
    .update(financeIntakeItem)
    .set({
      status: 'refused',
      operationId: null,
      closedByReversal: true,
      refusalReason: reason,
      decidedBy: await requireActorMemberId(tx, actor),
      decidedAt: new Date(),
    })
    .where(eq(financeIntakeItem.id, itemId))
    .returning()
  return intakeItemToView(closed)
}

/** Undoing the reversal of an exchange brings a recorded result back: see `assertFxRestoreOrder`. */
async function assertRestorable(tx: PlatformTx, reversalId: number): Promise<void> {
  const postings = await tx
    .select({ stepId: financePosting.conversionStepId })
    .from(financePosting)
    .where(eq(financePosting.operationId, reversalId))
  const stepIds = [...new Set(postings.flatMap(({ stepId }) => (stepId === null ? [] : [stepId])))]
  if (stepIds.length === 0) return
  const steps = await tx
    .select()
    .from(financeConversionStep)
    .where(inArray(financeConversionStep.id, stepIds))
  await assertFxRestoreOrder(tx, steps, await lockRealizedFxPools(tx, steps), reversalId)
}

const EDITABLE = new Set<string>(OPERATION_FIELDS)

/** EARS-945/952: anything else on the operation is put right by cancelling and entering again. */
function parseChanges(changes: unknown): OperationChanges {
  if (changes === null || typeof changes !== 'object') {
    throw new FinanceRefusal('Назовите, что исправить.')
  }
  const parsed: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue
    if (!EDITABLE.has(key)) {
      throw new FinanceRefusal(
        `Поле «${key}» исправлением не меняется. Вид операции, кто заплатил, кто подал запись и её ` +
          'источник исправляются сторно и новой записью (EARS-945).',
        { field: key },
      )
    }
    parsed[key] = value
  }
  return parsed as OperationChanges
}

/** The item as it will post: what was changed, and the rest copied from the operation (EARS-946). */
async function correctedItem(
  tx: PlatformTx,
  row: FinanceIntakeItemRow,
  target: OperationTarget,
  changes: OperationChanges,
  reason: string,
): Promise<{ item: PostingItem; values: OperationValues & { projectId: number } }> {
  const kind = row.kind as FinanceIntakeKind
  for (const field of Object.keys(changes) as OperationField[]) {
    assertFieldOfKind(kind, field)
    if (row.personalFunds && field === 'accountId') {
      throw new FinanceRefusal(
        'Расход оплатил сотрудник, счёта компании у него нет. Кто заплатил, исправляется сторно и ' +
          'новой записью (EARS-945).',
        { field },
      )
    }
  }
  const recorded = await readRecordedOperation(tx, target.operationId, kind)
  const next = normalizeValues({ ...recorded.values, ...changes })
  const kept = new Set(OPERATION_FIELDS.filter((field) => next[field] === recorded.values[field]))
  if (kept.size === OPERATION_FIELDS.length) {
    throw new FinanceRefusal('Ничего не изменено: исправлять нечего.')
  }
  const values = await checkOperationValues(tx, kind, next, {
    kept,
    personalFunds: row.personalFunds,
  })

  const sameAmounts = (['amount', 'currency', 'paidAmount', 'paidCurrency'] as const).every(
    (field) => kept.has(field),
  )
  const { exchange } = recorded
  return {
    values,
    item: {
      ...row,
      ...values,
      kind,
      source: row.source as PostingItem['source'],
      replacement: {
        replaces: target.operationId,
        dayOrderOf: target.dayOrderOf ?? target.operationId,
        reason,
        keptAccountIds: recorded.accountIds,
        keptPurpose: kept.has('purposeId')
          ? { categoryId: recorded.categoryId, sameProduct: kept.has('productId') }
          : null,
        keptRate: sameAmounts && exchange !== null ? exchange.rate : null,
        keptResult:
          sameAmounts && kept.has('occurredOn') && exchange !== null ? exchange.result : null,
      },
    },
  }
}

async function assertNothingElseBroken(
  tx: PlatformTx,
  before: LedgerState,
  act: LedgerAct,
): Promise<void> {
  const after = await loadLedgerState(tx)
  const breach = findBreach(before, after, act)
  if (breach === null) return
  const message =
    breach.line === 'cost' && breach.cause === 'own'
      ? await ownCostMessage(tx, before, after, act, breach.currencies)
      : `Отказано: ${await breachReason(tx, before, after, breach, act)} (EARS-948).`
  throw new FinanceLedgerCheckRefusal(message, breach)
}

/**
 * The corrected operation itself would lose its cost. «Cancel it and enter it again» is
 * said only where cancelling it would pass; otherwise what stands in the way is named.
 */
async function ownCostMessage(
  tx: PlatformTx,
  before: LedgerState,
  after: LedgerState,
  act: LedgerAct,
  currencies: readonly string[],
): Promise<string> {
  const cancelled = {
    ...after,
    operations: after.operations.filter(({ operationId }) => operationId !== act.replacementId),
  }
  const cancelling = { ...act, replacementId: null }
  const obstacle = findBreach(before, cancelled, cancelling)
  const lost =
    `Отказано: у операции #${act.operationId} не осталось бы известной себестоимости ` +
    `(${currencies.join(', ')}): на этом месте книги нет денег, из которых она оплачена, или ` +
    'неизвестно, чего они стоили.'
  return obstacle === null
    ? `${lost} Сторнируйте её и введите заново (EARS-948).`
    : `${lost} Сторнировать её сейчас тоже нельзя: ${await breachReason(tx, before, cancelled, obstacle, cancelling)} (EARS-948).`
}

/**
 * Said instead of a way out that would only lead round: see `wayOut`. Dating the money
 * earlier undoes the circle, but only a person knows whether it did come earlier.
 */
const NO_WAY_OUT =
  'Начать с неё тоже нельзя: валюты на счёте не хватало ещё раньше, и такие операции держат ' +
  'друг друга. Проверьте дату операции, которой валюта пришла на счёт: если на самом деле ' +
  'раньше, исправьте дату и повторите. Если дата верна, исправить это здесь пока нечем, ' +
  'сообщите администратору'

/** More than these nobody does in one go. */
const STEPS_SAID = 6

/** What would become untrue and the way out, without the full stop. */
async function breachReason(
  tx: PlatformTx,
  before: LedgerState,
  after: LedgerState,
  breach: LedgerBreach,
  act: LedgerAct,
): Promise<string> {
  const target = async (operationId: number) => {
    const found = await findOperationTarget(tx, operationId)
    if (found === null) throw new Error(`Operation #${operationId} is not in its own ledger.`)
    return found
  }
  const named = ({ operationId, occurredOn }: OperationTarget) =>
    `операция #${operationId} от ${occurredOn}`
  const notYet = (one: OperationTarget) =>
    one.boundary
      ? '. Но это оплата заявки или возврат сотруднику: такую операцию пока нельзя ни исправить, ' +
        'ни сторнировать'
      : ''

  const way = wayOut(before, after, act)
  const accusative = (one: OperationTarget) => named(one).replace('операция', 'операцию')
  /** What to do, in the order in which every cancelling passes. */
  const steps = async (first: readonly number[]) => {
    const said: string[] = []
    for (const id of first.slice(0, STEPS_SAID)) {
      said.push(id === act.operationId ? 'эту' : accusative(await target(id)))
    }
    const left = first.length - said.length
    // Done as far as said, the act is refused with the rest.
    if (left > 0)
      return `Сторнируйте по порядку: ${said.join(', ')}; дальше повторите: отказ назовёт ещё ${left}`
    const others = first.filter((id) => id !== act.operationId).length
    if (way.kind === 'anew') {
      return `Сторнируйте по порядку: ${said.join(', ')}; потом введите всё это заново по порядку дат`
    }
    if (act.replacementId !== null) {
      return others > 1
        ? `Сторнируйте по порядку: ${said.join(', ')}; потом исправьте эту и введите их заново`
        : `Сторнируйте ${said[0]}, исправьте эту и введите ту заново`
    }
    return `Сторнируйте по порядку: ${said.join(', ')}; потом введите заново все, кроме этой`
  }

  switch (breach.line) {
    case 'cost': {
      const spent = await target(breach.operationId)
      const currencies = breach.currencies.join(', ')
      // Money may be there in plenty and an old shortage still make its cost unknown.
      const lost = breach.shortage
        ? `на операцию #${spent.operationId} от ${spent.occurredOn} не хватило валюты счёта ` +
          `(${currencies}): она пришла позже. Нехватка снова стала бы незакрытой, и бюджет не ` +
          'знал бы, сколько стоит валюта на счёте'
        : `${named(spent)} осталась бы без денег, из которых она оплачена (${currencies}), и ` +
          'бюджет не знал бы, сколько она стоила'
      if (way.kind === 'circle' && !spent.boundary) return `${lost}. ${NO_WAY_OUT}`
      if (way.kind === 'request' && way.operationId !== spent.operationId) {
        return (
          `${lost}. Сначала введите недостающий обмен. Отменить её не выйдет: пришлось бы ` +
          `отменить и ${accusative(await target(way.operationId))}, а это оплата заявки или ` +
          'возврат сотруднику: такую операцию пока нельзя ни исправить, ни сторнировать'
        )
      }
      // Begun with the one named, the next refusal says what follows; any other order is told.
      if ((way.kind === 'open' || way.kind === 'anew') && way.first[0] !== spent.operationId) {
        return `${lost}. ${await steps(way.first)}; или введите недостающий обмен`
      }
      return (
        `${lost}. Сначала ` +
        `исправьте или сторнируйте её либо введите недостающий обмен${notYet(spent)}`
      )
    }
    case 'debts': {
      if (breach.operationId === null) {
        return (
          `этот долг возмещает запись #${breach.itemId}, которая ждёт проведения. ` +
          'Сначала отклоните её'
        )
      }
      const repaid = await target(breach.operationId)
      return (
        `этот долг уже возмещён сотруднику, ${named(repaid)}. Сначала нужно отменить ` +
        `возмещение, а его пока нельзя ни исправить, ни сторнировать`
      )
    }
    case 'exchange-results': {
      const next = await target(breach.operationId)
      const changed =
        'у более поздней операции той же валютной пары записан курсовой результат, и он стал бы ' +
        `другим: ${named(next)}`
      if (way.kind === 'request') {
        const request = await target(way.operationId)
        if (way.without !== null) {
          return (
            `${changed}. Для этого пришлось бы отменить и ` +
            `${accusative(await target(way.without))}, а без неё ${named(request)}, — оплата ` +
            'заявки или возврат сотруднику — осталась бы без денег. Сначала введите ' +
            'недостающий обмен'
          )
        }
        return request.operationId === next.operationId
          ? `${changed}${notYet(next)}`
          : `${changed}. Для этого пришлось бы отменить операции этой пары, начиная с последней, а ` +
              `среди них ${named(request)}, — оплата заявки или возврат сотруднику: такую операцию ` +
              'пока нельзя ни исправить, ни сторнировать'
      }
      if (way.kind === 'circle') return `${changed}. ${NO_WAY_OUT}`
      return `${changed}. ${await steps(way.first)}`
    }
    case 'archived-accounts':
      return (
        `изменился бы остаток счёта «${breach.name}», а он в архиве. Верните счёт из архива, ` +
        'исправьте операцию, переведите с него деньги и снова отправьте в архив'
      )
  }
}
