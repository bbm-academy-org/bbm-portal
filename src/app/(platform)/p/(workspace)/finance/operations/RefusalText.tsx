'use client'

import { Button } from '@/ui/button'

import type { RefusalBody } from '../api/operations/operation-contract'

import { refusalView } from './operations-view'

export type RefusalLinks = {
  /** The words of the module as a reader sees them. */
  words: (message: string) => string
  /** May this reader open the directory of accounts, where an archived one is restored? */
  accounts: boolean
  onOpen: (operationId: number) => void
  onWaiting: () => void
  /** «Исправить» of an operation; null for a reader who does not correct. */
  onCorrect: ((operationId: number) => void) | null
}

/** A refusal in full, with the way to what it names (spec 736 EARS-948). */
export function RefusalText({ refusal, links }: { refusal: RefusalBody; links: RefusalLinks }) {
  const { paragraphs, target } = refusalView(refusal)
  const LINK = 'h-auto justify-start p-0 text-13 font-medium whitespace-normal text-brand'
  return (
    <div className="flex flex-col items-start gap-1.5 text-pretty text-ink-1 [&_p]:mb-0!">
      {paragraphs.map((text) => (
        <p key={text}>{text}</p>
      ))}
      {target?.kind === 'operation' && (
        <Button variant="link" className={LINK} onClick={() => links.onOpen(target.id)}>
          Открыть операцию № {target.id}
        </Button>
      )}
      {target?.kind === 'waiting' && (
        <Button variant="link" className={LINK} onClick={links.onWaiting}>
          Открыть «Ждут проведения»
        </Button>
      )}
      {target?.kind === 'account' &&
        (links.accounts ? (
          <Button asChild variant="link" className={LINK}>
            <a
              href={`/p/admin/finance/accounts/show/${target.id}`}
              target="_blank"
              rel="noreferrer"
            >
              Открыть счёт «{target.name}» в справочнике
            </a>
          </Button>
        ) : (
          <p>Счёт возвращает из архива тот, кто вводит операции, или администратор.</p>
        ))}
    </div>
  )
}
