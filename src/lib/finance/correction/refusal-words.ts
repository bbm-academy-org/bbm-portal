/**
 * What a refusal of the check says — spec 736 EARS-948 (issue #389): what would become
 * untrue, the rule, and what cannot be undone. It names the one operation the check
 * stopped at and works out no order of steps: others may stand behind it.
 */
import type { LedgerBreach } from './check'
import type { OperationTarget } from './target'

type Named = Pick<OperationTarget, 'operationId' | 'occurredOn' | 'boundary'>

const CAUTION =
  'Сторно не отменить, а оплату заявки и возврат сотруднику сторнировать нельзя: прежде чем ' +
  'начинать, посмотрите, нет ли их среди других операций в этой валюте'
/** EARS-930: an exchange is not accepted while a later one of its pair stands. */
const ACCEPTED = 'он введётся, если в силе нет более поздних операций той же пары'
const MISSING = `ведите недостающий обмен: ${ACCEPTED}`
/** The money of an old shortage came later: its date may be wrong, or an exchange missing. */
const DATE_OR_EXCHANGE =
  'Проверьте дату, которой валюта пришла на счёт: если на самом деле раньше, исправьте её. ' +
  `Если не хватает обмена, введите его: ${ACCEPTED}`
/** EARS-956. */
const NOT_YET =
  'Это оплата заявки или возврат сотруднику: такую операцию пока нельзя ни исправить, ни ' +
  'сторнировать'

const nameOf = ({ operationId, occurredOn }: Named) => `операция #${operationId} от ${occurredOn}`

/** `named`: the operation of the breach, where it has one. Without the full stop. */
export function breachWords(breach: LedgerBreach, named: Named | null, corrects: boolean): string {
  if (breach.line === 'archived-accounts') {
    return (
      `изменился бы остаток счёта «${breach.name}», а он в архиве. Верните счёт из архива, ` +
      'исправьте операцию, переведите с него деньги и снова отправьте в архив'
    )
  }
  if (named === null) {
    if (breach.line !== 'debts') throw new Error(`A breach of «${breach.line}» names an operation.`)
    return (
      `этот долг возмещает запись #${breach.itemId}, которая ждёт проведения. ` +
      'Сначала отклоните её'
    )
  }
  const { operationId, occurredOn, boundary } = named
  switch (breach.line) {
    case 'cost': {
      const currencies = breach.currencies.join(', ')
      // Money may be there in plenty and an old shortage still make its cost unknown.
      const lost = breach.shortage
        ? `на операцию #${operationId} от ${occurredOn} не хватило валюты счёта ` +
          `(${currencies}): она пришла позже. Нехватка снова стала бы незакрытой, и бюджет не ` +
          'знал бы, сколько стоит валюта на счёте'
        : `${nameOf(named)} осталась бы без денег, из которых она оплачена (${currencies}), и ` +
          'бюджет не знал бы, сколько она стоила'
      if (boundary)
        return `${lost}. ${NOT_YET}. ${breach.shortage ? DATE_OR_EXCHANGE : `В${MISSING}`}`
      return breach.shortage
        ? `${lost}. ${DATE_OR_EXCHANGE}. Иначе исправьте или сторнируйте ту операцию. ${CAUTION}`
        : `${lost}. Сначала исправьте или сторнируйте её либо в${MISSING}. ${CAUTION}`
    }
    case 'debts':
      return (
        `этот долг уже возмещён сотруднику, ${nameOf(named)}. Сначала нужно отменить ` +
        'возмещение, а его пока нельзя ни исправить, ни сторнировать'
      )
    case 'exchange-results': {
      const changed =
        'у более поздней операции той же валютной пары записан курсовой результат, и он стал бы ' +
        `другим: ${nameOf(named)}`
      if (boundary) return `${changed}. ${NOT_YET}`
      return (
        `${changed}. Чтобы ${corrects ? 'исправить' : 'сторнировать'} эту, пришлось бы ` +
        'сторнировать ту и все более поздние операции этой пары, начиная с последней, и потом ' +
        `ввести их заново. ${CAUTION}`
      )
    }
  }
}

/**
 * The corrected operation itself would lose its cost. `obstacle`: why it cannot be
 * cancelled either, null where it can. `exchanges`: it has an exchange step, as recorded or
 * as corrected, and is not accepted anew while a later one of its pair stands (EARS-930).
 */
export function ownCostWords(
  operationId: number,
  currencies: readonly string[],
  { obstacle, exchanges }: { obstacle: string | null; exchanges: boolean },
): string {
  const lost =
    `у операции #${operationId} не осталось бы известной себестоимости ` +
    `(${currencies.join(', ')}): на этом месте книги нет денег, из которых она оплачена, или ` +
    'неизвестно, чего они стоили'
  if (obstacle !== null) return `${lost}. Сторнировать её сейчас тоже нельзя: ${obstacle}`
  const again = `${lost}. Сторнируйте её и введите заново`
  return exchanges
    ? `${again}. Обмен не введётся заново, пока в силе более поздние операции его пары: сначала ` +
        'посмотрите их'
    : again
}
