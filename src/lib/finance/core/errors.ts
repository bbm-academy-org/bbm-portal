/**
 * The finance module's refusals (spec 338 EARS-326, EARS-330).
 *
 * Two classes, and the split is the one the caller acts on:
 *
 *  - `FinanceRefusal` — the ledger's rules said no (unbalanced, wrong currency,
 *    a product where the binding forbids one, a frozen precision, the fund row).
 *    The admin should read the message and change the input.
 *  - `FinanceAccessRefusal` — the CALLER may not do this at all (EARS-330). The
 *    admin cannot fix it by changing the input, and a surface renders it as a
 *    bare 403 rather than as a form error (spec 311 EARS-418).
 *
 * The messages are Russian sentences naming the offending value, following the
 * module convention of `src/lib/hours/core/errors.ts` and `src/lib/member`: they
 * are shown to the owner, and EARS-326 requires a readable message rather than a
 * raw constraint error. Which is also why every one of these is raised BEFORE
 * the write reaches Postgres wherever the check is expressible in the module —
 * the database constraints behind them are the accident guard, not the UX.
 */

/**
 * The ledger refused the fact as described.
 *
 * `field` names the input at fault, by its key in the input of the refused act (spec
 * 736, issue #389): a form puts the message beside it, an agent asks its person about
 * it. Null where no single input is at fault, or where an older path does not say.
 */
export class FinanceRefusal extends Error {
  readonly field: string | null

  constructor(message: string, at: { field?: string } = {}) {
    super(message)
    this.name = 'FinanceRefusal'
    this.field = at.field ?? null
  }
}

/** The caller is not allowed to write to the finance module at all (EARS-330). */
export class FinanceAccessRefusal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FinanceAccessRefusal'
  }
}

/**
 * THE ONE SENTENCE FOR A CALLER WITH NO MEMBER RECORD (#473 item 4).
 *
 * Four modules — counterparties, documents, intake items, purpose proposals —
 * each carried their own copy of it, and every copy ended in «Заведите
 * участника — src/lib/member»: a path inside a private repository, printed on
 * a live screen in the board's 403 Alert. The reader cannot open a repository
 * path, and the module the sentence named is not where they would go anyway;
 * the workspace's own «Участники» section is. One function now, so the copy is
 * written once and the leak cannot come back in the fifth module.
 *
 * `obligation` is the clause that differs between the callers — «документ
 * обязан называть загрузившего», «позиция приёмки обязана называть автора» —
 * because WHICH write is being refused is the one useful thing the four
 * messages ever said differently.
 */
export function financeMemberRecordRefusal(
  email: string,
  obligation: string,
): FinanceAccessRefusal {
  return new FinanceAccessRefusal(
    `У ${email} нет записи в реестре участников, а ${obligation}. ` +
      'Попросите администратора завести участника в разделе «Участники» — ' +
      'после этого повторите действие.',
  )
}
