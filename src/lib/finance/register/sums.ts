/**
 * The dashboard's values inside a statement — spec 736 EARS-912/920: the entries
 * of `./valuation.ts` beside the facts of `./facts.ts`, and the sums of them in the
 * shape `./values.ts` reads. The list and the card share it, so a fee or an
 * unknown part cannot mean one thing in a row and another on its card.
 */
import { sql, type SQL } from 'drizzle-orm'

import type { RegisterValuation } from './valuation'

export const VALUES_AS = sql.raw(
  'as v (o int, p int, k text, a numeric, v boolean, b boolean, w jsonb, d jsonb)',
)

/** One sum over the entries of `slots`, in the shape of `SumBody`. */
export const sumJson = (slots: string): SQL => {
  const mine = `slot in (${slots
    .split(' ')
    .map((slot) => `'${slot}'`)
    .join(', ')})`
  return sql.raw(`jsonb_build_object(
    'a', coalesce(sum(a) filter (where ${mine}), 0)::text,
    'u', count(*) filter (where ${mine} and a is null),
    'v', coalesce(bool_or(v) filter (where ${mine}), false),
    'b', coalesce(bool_or(b) filter (where ${mine}), false),
    'w', coalesce(jsonb_agg(distinct w) filter (where ${mine} and a is null), '[]'::jsonb),
    'd', coalesce(jsonb_agg(distinct d) filter (where ${mine} and a is null), '[]'::jsonb))`)
}

export const SUMS = sql`jsonb_build_object(
  'expenses', ${sumJson('article fee')}, 'articleExpenses', ${sumJson('article')},
  'fees', ${sumJson('fee')}, 'income', ${sumJson('i')}, 'contributions', ${sumJson('c')},
  'exchangeResult', ${sumJson('x')}, 'figure', ${sumJson('figure')})`

/**
 * The CTE `valued`: the rouble values of the operations in the CTE `from`. An
 * expense posting without an article that is not the operation's own expense is a
 * fee; one that has an article counts in it, as on the dashboard (EARS-917).
 */
export function valuedFrom(from: 'matched' | 'ops', valuation: RegisterValuation | null): SQL {
  return sql`valued as materialized (
      select v.*, l.category_id,
             case when v.k <> 'e' then v.k
                  when l.category_id is null and v.p is distinct from m.main_posting then 'fee'
                  else 'article' end as slot
        from jsonb_to_recordset(${valuation?.valuesIn('RUB') ?? '[]'}::jsonb) ${VALUES_AS}
        join ${sql.raw(from)} m on m.id = v.o
        left join legs l on l.id = v.p
       where v.k <> 'p'
    )`
}
