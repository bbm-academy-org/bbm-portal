/**
 * The facts of every operation as the register reads them — spec 736 EARS-903,
 * 904, 907 — as SQL the list and the card share.
 *
 * Nothing here is stored: the kind, the amount and «in force» are read from the
 * postings and the reversal chain each time. A reversal's postings are its
 * original's with the sign turned, so they are read with the sign turned back
 * (`n`) and the pair shows one kind. `ops.sign` turns them again for a sum: a
 * reversal is in force alone while its original is dated ahead, and gives back.
 *
 * «In force» is spec 338 EARS-340's rule as `activeOperations`
 * (`../current-money.ts`) states it over the operations dated `today` or earlier:
 * cancel from the reversal nobody has reversed, in pairs. It has to be SQL here
 * because the totals are the database's (EARS-913) and stand when the replay
 * fails; `finance-register.int.spec.ts` holds the two to the same answer.
 */
import { sql, type SQL } from 'drizzle-orm'

import { dayPlaceSql } from '../day-order'

/**
 * The project a posting gives its operation (spec 736 EARS-905), for the filters,
 * the sums and the row alike: what was spent, earned or contributed says whose the
 * operation is. The recorded exchange result sits on the fund only because posting
 * needs a project there (`realizedFxPostings`), and the dashboard counts it for no
 * project (spec 338 EARS-345), so it gives none. `p` is the posting, `a` its account.
 */
export const PROJECT_OF_POSTING = sql.raw(
  `case when a.kind in ('expense', 'income', 'equity') then p.project_id end`,
)

/**
 * The CTEs `standing`, `legs`, `amounts` and `ops`; the statement must open with
 * `with recursive`. `root` narrows them to the chain of one first operation.
 */
export function operationFacts(today: string, root?: number): SQL {
  return sql`
    chain as (
      select o.id, o.id as root_id, 0 as depth,
             case when o.occurred_on <= ${today}::date then o.id end as segment
        from core.finance_operation o
       where o.reverses is null ${root === undefined ? sql`` : sql`and o.id = ${root}`}
      union all
      select o.id, c.root_id, c.depth + 1,
             case when o.occurred_on <= ${today}::date then coalesce(c.segment, o.id) end
        from chain c
        join core.finance_operation o on o.reverses = c.id
    ),
    standing as (
      select id, root_id, depth, segment is null as ahead,
             coalesce(segment = id, false) and count(*) over (partition by segment) % 2 = 1 as active
        from chain
    ),
    legs as materialized (
      select p.id, p.operation_id, p.account_id, p.currency, p.category_id,
             ${PROJECT_OF_POSTING} as project_id,
             p.product_id, a.kind as account_kind, not a.is_system as money, p.amount as raw,
             case when s.depth % 2 = 0 then p.amount else -p.amount end as n
        from core.finance_posting p
        join core.finance_account a on a.id = p.account_id
        join standing s on s.id = p.operation_id
    ),
    nets as materialized (
      select operation_id, account_id, currency, sum(n) as net
        from legs where money group by operation_id, account_id, currency
    ),
    moved as (
      select operation_id,
             array_agg(currency) filter (where net < 0) as paid_in,
             array_agg(currency) filter (where net > 0) as received_in,
             -sum(net) filter (where net < 0 and currency = 'RUB') as roubles_out
        from nets group by operation_id
    ),
    shape as (
      select operation_id,
             bool_or(account_kind = 'equity' and n < 0) as contributes,
             bool_or(account_kind = 'liability' and n > 0) as repays,
             bool_or(account_kind = 'income' and n < 0) as earns,
             coalesce(
               min(id) filter (where account_kind = 'expense' and category_id is not null),
               min(id) filter (where account_kind = 'expense')
             ) as first_expense
        from legs group by operation_id
    ),
    kinds as (
      select s.operation_id, s.first_expense, m.roubles_out,
             case
               when s.contributes then 'contribution'
               when s.repays then 'reimbursement'
               when m.paid_in && m.received_in then 'transfer'
               when m.paid_in is not null and m.received_in is not null then 'conversion'
               when s.earns then 'income'
               else 'expense'
             end as kind
        from shape s left join moved m on m.operation_id = s.operation_id
    ),
    amounts as materialized (
      select l.operation_id, l.currency, sum(l.n) as amount
        from legs l join kinds k on k.operation_id = l.operation_id
       where l.money or (l.account_kind = 'liability' and k.kind = 'expense')
       group by l.operation_id, l.currency
    ),
    own as (
      select operation_id, array_agg(currency) as currencies, sum(amount) as total
        from amounts group by operation_id
    ),
    ops as materialized (
      select o.id, o.occurred_on, ${dayPlaceSql('o')} as day_place, o.source, o.reverses, s.root_id, s.active, s.ahead, k.kind,
             case when s.depth % 2 = 0 then 1 else -1 end as sign,
             coalesce(o.purpose_id, first.purpose_id) as purpose_id,
             -- The payee the operation was posted with, not the one its item names now (spec 736 EARS-949).
             io.counterparty_id,
             -- The dashboard's line: only an operation's own intake item names one (spec 584 EARS-716).
             case when o.id = s.root_id then io.counterparty_id end as line_counterparty_id,
             i.note, i.created_by as item_author, w.currencies,
             case when k.kind = 'expense' then k.first_expense end as main_posting,
             case when k.kind = 'expense' then main.category_id end as article_id,
             case
               when k.kind = 'expense' then coalesce(main.category_id::text, 'none')
               when k.kind = 'income' then 'income'
               else 'internal'
             end as article_key,
             case
               when w.currencies <> array['RUB'] then null
               when k.kind = 'transfer' then k.roubles_out
               else abs(w.total)
             end as roubles
        from core.finance_operation o
        join standing s on s.id = o.id
        join core.finance_operation first on first.id = s.root_id
        join kinds k on k.operation_id = o.id
        left join own w on w.operation_id = o.id
        left join legs main on main.id = k.first_expense
        left join core.finance_intake_operation io on io.operation_id = s.root_id
        left join core.finance_intake_item i on i.id = io.intake_item_id
    )`
}
