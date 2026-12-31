import { forbidden, redirect } from 'next/navigation'

import { auth } from '@/auth'
import {
  accountBalances,
  financeOperationRights,
  FinanceRefusal,
  getOperationCard,
  getOperationsRegister,
  getOperationToCorrect,
  listAccounts,
  listCategories,
  listCounterparties,
  listCurrencies,
  listProducts,
  listProjects,
  listPurposes,
  listWaitingOperations,
  type FinanceActor,
} from '@/lib/finance'
import { parseRegisterAddress, withRegisterPanel } from '@/lib/finance/register/address'
import { listMembers } from '@/lib/member'
import { PLATFORM_USER_ROLE, resolveClaimGate } from '@/lib/platform/authGate'

import {
  cardView,
  correctionView,
  entryOptions,
  registerView,
  waitingView,
} from './operations-view'
import { OperationsScreen } from './OperationsScreen'

/**
 * `/p/finance/operations` «Операции» — spec 736 §A–§C (issues #737, #389): every recorded
 * operation, its filters, sums and card, and the forms that enter and correct one. The
 * address is the whole state of the view (EARS-908); every sum and every rule is the
 * finance module's, and this route only words it. Every signed-in member reads it
 * (EARS-901); what a reader may not open or do, the module withholds.
 */
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Операции' }

const ROUTE = '/p/finance/operations'

export default async function OperationsPage({
  searchParams = Promise.resolve({}),
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const asked = parseRegisterAddress(await searchParams)
  const session = await auth()
  // The /p layout's gate, answered again here: a page renders beside its layouts, so
  // their redirect does not keep this body from reading with an empty actor.
  const gate = resolveClaimGate(session, ROUTE, PLATFORM_USER_ROLE)
  if (gate.type === 'redirect') redirect(gate.to)
  if (gate.type === 'forbidden') forbidden()
  const actor: FinanceActor = {
    email: session?.user?.email?.trim().toLowerCase() ?? '',
    roles: (session?.user as { roles?: string[] } | undefined)?.roles ?? [],
  }
  const rights = financeOperationRights(actor)
  const correctable =
    asked.correct === null || !rights.post
      ? null
      : await getOperationToCorrect(actor, asked.correct).catch((cause: unknown) => {
          if (cause instanceof FinanceRefusal) return null
          throw cause
        })
  // An act this reader does not have opens nothing; an operation that cannot be corrected
  // opens its card, which says why (EARS-908, 921).
  const address =
    asked.correct !== null && correctable === null
      ? withRegisterPanel(asked, { op: asked.correct })
      : (asked.new !== null && !rights.enter) || (asked.view !== null && !rights.waiting)
        ? withRegisterPanel(asked, {})
        : asked

  const all = { includeRetired: true }
  const enters = rights.enter || rights.post
  const [register, card, projects, products, accounts, currencies, counterparties, waiting, entry] =
    await Promise.all([
      getOperationsRegister(actor, address),
      address.op === null ? null : getOperationCard(actor, address.op),
      listProjects(all),
      listProducts(all),
      listAccounts(all),
      listCurrencies(all),
      listCounterparties(),
      rights.waiting ? listWaitingOperations(actor) : null,
      enters
        ? Promise.all([listPurposes(all), listCategories(all), accountBalances(), listMembers()])
        : null,
    ])
  const view = registerView(register, address.group, address.size)
  const named = (rows: { id: number; name: string; retiredAt?: Date | null }[]) =>
    rows
      .map((row) => ({
        value: String(row.id),
        label: row.retiredAt ? `${row.name} (в архиве)` : row.name,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'))
  const options =
    entry === null
      ? null
      : entryOptions(
          {
            today: register.today,
            currencies,
            accounts,
            projects,
            products,
            counterparties,
            purposes: entry[0],
            categories: entry[1],
            balances: entry[2],
            members: entry[3],
          },
          register.precisions,
        )

  return (
    <OperationsScreen
      address={address}
      register={view}
      card={card === null ? null : cardView(card, register.precisions)}
      rights={rights}
      entry={options}
      correction={
        correctable === null || options === null || address.correct === null
          ? null
          : correctionView(address.correct, correctable, options)
      }
      waiting={
        waiting?.map((item) => waitingView(item, register.precisions, register.today)) ?? null
      }
      options={{
        projects: named(projects),
        products: named(products),
        accounts: named(accounts.filter((account) => !account.isSystem)),
        counterparties: named(counterparties),
        currencies: currencies.map(({ code, name }) => ({
          value: code,
          label: name,
        })),
      }}
    />
  )
}
