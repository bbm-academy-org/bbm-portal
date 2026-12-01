'use client'

import React, { useEffect, useRef, useState } from 'react'

/**
 * THE one panel of the game UI (design pick 3b, `design-source/world/README.md`
 * rules 1, 2 and 6): a leather frame with a dashed stitch and one paper sheet —
 * a header (type label, title, optional subtitle, close), a body that alone
 * scrolls, and a footer note. 448 px wide, docked at the right edge under the
 * top bar. The work card, recipe, person list, obstacle's keys and atlas (slice
 * 6c, `./WorldPanels`) are this panel with a different body; slice 6a uses it,
 * centred, for the «no valid world» error that replaces the empty scene
 * (EARS-815).
 *
 * Slice 6c: a docked panel takes the keyboard focus when it opens (its title,
 * so a screen reader reads it and Tab goes on into the body — EARS-870), and a
 * hairline appears under the header once the body is scrolled (rule 6).
 */
export interface WorldPanelProps {
  /** The type label above the title («Работа», «Цель», «Атлас»…). */
  kind: string
  title: string
  subtitle?: string
  /** The footer note. */
  note?: React.ReactNode
  /** Docked right (the default for every object panel) or centred (a page-level message). */
  placement?: 'dock' | 'center'
  onClose?: () => void
  /** `alert` for a message that replaces the scene. */
  role?: 'dialog' | 'alert'
  /** Which panel this is (`data-world-panel`), for tests and styles. */
  panel?: string
  children: React.ReactNode
}

export function WorldPanel({
  kind,
  title,
  subtitle,
  note,
  placement = 'dock',
  onClose,
  role = 'dialog',
  panel,
  children,
}: WorldPanelProps) {
  const titleId = React.useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    if (placement === 'dock') heading.current?.focus({ preventScroll: true })
  }, [placement, title, kind])

  return (
    <section
      className="wg-panel"
      data-world-panel={panel ?? ''}
      data-placement={placement}
      role={role}
      aria-labelledby={titleId}
    >
      <div className="wg-sheet" data-scrolled={scrolled || undefined}>
        <header className="wg-ph">
          <div>
            <p className="wg-kind">{kind}</p>
            <h2 className="wg-h2" id={titleId} ref={heading} tabIndex={-1}>
              {title}
            </h2>
            {subtitle ? <p className="wg-sub">{subtitle}</p> : null}
          </div>
          {onClose ? (
            <button
              type="button"
              className="wg-btn wg-round"
              aria-label="Закрыть"
              onClick={onClose}
              data-world-close
            >
              <svg className="wg-li" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          ) : null}
        </header>
        <div
          className="wg-pb"
          data-world-panel-body
          onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
        >
          {children}
        </div>
        {note ? <p className="wg-note">{note}</p> : null}
      </div>
    </section>
  )
}
