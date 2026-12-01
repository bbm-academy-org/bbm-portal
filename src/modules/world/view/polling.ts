/**
 * The live page (spec 633 EARS-871, #642): while `/p/world` is open it asks
 * the server for the statuses others changed and for a new world version every
 * 30 s and whenever the member returns to the tab. One check is a re-render of
 * the page on the server (`router.refresh()`): the statuses come from the DB
 * and the world through the reader's ≈60 s cache, so a file change shows within
 * 30 + 60 s — inside the two minutes. A newer file that does not parse keeps
 * the drawn world (EARS-873): `getWorld()` serves the last valid one.
 *
 * A hidden tab does not poll; returning to it checks at once.
 */
export const POLL_INTERVAL_MS = 30_000

export interface PollingHost {
  visibilityState: DocumentVisibilityState
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

export interface PollingClock {
  setInterval(handler: () => void, ms: number): unknown
  clearInterval(id: unknown): void
}

/** Starts polling; returns the stop function. */
export function pollWorld(
  check: () => void,
  host: PollingHost,
  clock: PollingClock = {
    setInterval: (handler, ms) => globalThis.setInterval(handler, ms),
    clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
  },
  intervalMs = POLL_INTERVAL_MS,
): () => void {
  const tick = () => {
    if (host.visibilityState === 'visible') check()
  }
  const onVisibility = () => {
    if (host.visibilityState === 'visible') check()
  }
  const id = clock.setInterval(tick, intervalMs)
  host.addEventListener('visibilitychange', onVisibility)
  return () => {
    clock.clearInterval(id)
    host.removeEventListener('visibilitychange', onVisibility)
  }
}
