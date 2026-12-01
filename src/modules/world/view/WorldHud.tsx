'use client'

import React, { useTransition } from 'react'

/**
 * The game's top bar (spec 633 «The surface», design pick 3b rule 3): two
 * leather capsules. Left: «← На портал» and the world name. Right: «Атлас»,
 * «Что мешает» with the number of current problems, and the round «Перечитать
 * мир». Nothing else sits on the bar — no portal chrome, no `src/ui`.
 *
 * Slice 6c (#642): «Атлас» opens the atlas (EARS-868) and shows pressed while
 * it is open. Slice 6d (#643): «Что мешает» opens the problems list the same
 * way, its number the length of that list (EARS-881); with no world to list
 * both render inert (`aria-disabled`).
 */
export interface WorldHudProps {
  problems: number
  /** «Перечитать мир» (EARS-817): the server action; the page re-renders with what it read. */
  reread: () => Promise<{ ok: boolean }>
  /** Opens or closes the atlas; absent (inert) with no world to list. */
  onAtlas?: () => void
  atlasOpen?: boolean
  /** Opens or closes the problems list; absent (inert) with no world to list. */
  onProblems?: () => void
  problemsOpen?: boolean
}

export function WorldHud({
  problems,
  reread,
  onAtlas,
  atlasOpen = false,
  onProblems,
  problemsOpen = false,
}: WorldHudProps) {
  const [pending, startTransition] = useTransition()

  return (
    <nav className="wg-hud" data-world-hud aria-label="Мир команды">
      <div className="wg-cap">
        <a className="wg-btn" href="/p" data-world-back>
          <svg className="wg-li" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
          На портал
        </a>
        <h1 className="wg-title">Мир команды</h1>
      </div>
      <div className="wg-cap">
        <button
          type="button"
          className="wg-btn"
          aria-disabled={onAtlas ? undefined : true}
          aria-pressed={onAtlas ? atlasOpen : undefined}
          onClick={onAtlas}
          data-world-atlas
        >
          <svg className="wg-li" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />
          </svg>
          Атлас
        </button>
        <button
          type="button"
          className="wg-btn"
          aria-disabled={onProblems ? undefined : true}
          aria-pressed={onProblems ? problemsOpen : undefined}
          onClick={onProblems}
          data-world-problems
        >
          <svg className="wg-li" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3l10 18H2zM12 10v5M12 18v.5" />
          </svg>
          Что мешает
          <span className="wg-count" data-zero={problems === 0} aria-label={`проблем: ${problems}`}>
            {problems}
          </span>
        </button>
        <button
          type="button"
          className="wg-btn wg-round"
          aria-label="Перечитать мир"
          title="Перечитать мир"
          aria-busy={pending}
          disabled={pending}
          data-world-reread
          onClick={() =>
            startTransition(async () => {
              await reread()
            })
          }
        >
          <svg className="wg-li" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </button>
      </div>
    </nav>
  )
}
