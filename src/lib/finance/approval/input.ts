/**
 * What the acts on a voted budget accept, and the readable refusal of anything else
 * (spec 746, issues #766 and #768).
 */
import { z } from 'zod'

import { FinanceRefusal } from '../core/errors'

/** The largest values of the columns these are kept in. */
const MAX_ID = 2_147_483_647
const MAX_AMOUNT = 2n ** 63n - 1n

export const id = (error: string) =>
  z.number({ error }).int(error).positive(error).max(MAX_ID, error)

/** Far wider than any real budget; a year outside it is a slip of the keyboard. */
const EARLIEST_DAY = '2000-01-01'
const LATEST_DAY = '2100-12-31'
export const day = (field: string) => {
  const error = `${field} — календарный день в виде ГГГГ-ММ-ДД, с ${EARLIEST_DAY} по ${LATEST_DAY}.`
  return z.iso
    .date({ error })
    .refine((value) => value >= EARLIEST_DAY && value <= LATEST_DAY, { error })
}

export const amount = (field: string) => {
  const error = `${field} — целое число минимальных единиц валюты, от нуля до ${MAX_AMOUNT}.`
  return z
    .union([z.bigint(), z.string().trim().regex(/^\d+$/, error), z.number().int(error)], { error })
    .transform((value) => BigInt(value))
    .refine((value) => value >= 0n && value <= MAX_AMOUNT, { error })
}

/** The version of the draft the person was looking at (EARS-1011). */
export const draftVersion = z.string({ error: 'Не указано, какая версия черновика была открыта.' })

export function parseOrRefuse<T extends z.ZodType>(
  schema: T,
  input: unknown,
  what: string,
): z.output<T> {
  const parsed = schema.safeParse(input, {
    error: (issue) =>
      issue.code === 'unrecognized_keys'
        ? `лишние поля: ${issue.keys.join(', ')}.`
        : 'Передайте данные бюджета объектом.',
  })
  if (parsed.success) return parsed.data
  const reasons = [...new Set(parsed.error.issues.map((issue) => issue.message))]
  throw new FinanceRefusal(`${what}: ${reasons.join(' ')}`)
}
