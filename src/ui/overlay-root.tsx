'use client'

import * as React from 'react'

const OverlayContainer = React.createContext<HTMLElement | null>(null)

/**
 * Where a kit overlay portals to: the nearest `OverlayRoot`, or — with none
 * above it — `undefined`, which Radix reads as `document.body`, its own default.
 */
export function useOverlayContainer(): HTMLElement | undefined {
  return React.useContext(OverlayContainer) ?? undefined
}

/**
 * A subtree whose portalled overlays stay inside it (#728). Radix portals to
 * `document.body`, so a sheet or a select opened from a surface with its own
 * scoped theme (`data-bbm-language`, `src/ui/theme.css`) left that scope and
 * rendered in the stock theme and font. Every kit overlay reads this root's
 * container instead and inherits fonts, tokens and dark values like the page.
 *
 * The container is set from a ref callback: React re-renders with it before the
 * paint and in the same commit Radix waits for, so an overlay that is open on
 * the first render (`?request=N`) never mounts on the body first. It is
 * `display: contents`, so a grid or flex root lays out as if it were not there —
 * every overlay in it is `position: fixed`.
 */
export function OverlayRoot({ children, ...props }: React.ComponentProps<'div'>) {
  const [container, setContainer] = React.useState<HTMLDivElement | null>(null)
  return (
    <div {...props}>
      <OverlayContainer.Provider value={container}>{children}</OverlayContainer.Provider>
      <div ref={setContainer} data-slot="overlay-container" className="contents" />
    </div>
  )
}
