import { forbidden, redirect } from 'next/navigation'

import { auth } from '@/auth'
import {
  getOperationCard,
  getOperationsRegister,
  listAccounts,
  listCounterparties,
  listCurrencies,
  listProducts,
  listProjects,
  type FinanceActor,
} from '@/lib/finance'
import { parseRegisterAddress, registerCardId } from '@/lib/finance/register/address'
import { PLATFORM_USER_ROLE, resolveClaimGate } from '@/lib/platform/authGate'

import { PageBody, PageHead } from '../PageHead'

import { cardView, registerView } from './operations-view'
import { OperationsScreen } from './OperationsScreen'

/**
 * `/p/finance/operations` «Операции» — spec 736 §A (issue #737): every recorded
 * operation, its filters, sums and card. The address is the whole state of the view
 * (EARS-908); every sum is the finance module's, and this route only words it.
 * Every signed-in member reads it (EARS-901); what a reader may not open — a note, the
 * content of a document — the module withholds.
 */
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Операции' }

const ROUTE = '/p/finance/operations'

export default async function OperationsPage({
  searchParams = Promise.resolve({}),
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const address = parseRegisterAddress(await searchParams)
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
  const all = { includeRetired: true }
  const opened = registerCardId(address)
  const [register, card, projects, products, accounts, currencies, counterparties] =
    await Promise.all([
      getOperationsRegister(actor, address),
      opened === null ? null : getOperationCard(actor, opened),
      listProjects(all),
      listProducts(all),
      listAccounts(all),
      listCurrencies(all),
      listCounterparties(),
    ])
  const view = registerView(register, address.group, address.size)
  const named = (rows: { id: number; name: string; retiredAt?: Date | null }[]) =>
    rows
      .map((row) => ({
        value: String(row.id),
        label: row.retiredAt ? `${row.name} (в архиве)` : row.name,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'))

  return (
    <section aria-labelledby="operations-heading">
      <PageHead
        title="Операции"
        titleId="operations-heading"
        sub={`все движения денег · на ${view.todayText}`}
      />
      <PageBody>
        <OperationsScreen
          address={address}
          register={view}
          card={card === null ? null : cardView(card, register.precisions)}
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
      </PageBody>
    </section>
  )
}
