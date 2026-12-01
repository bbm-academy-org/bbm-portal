// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { POLL_INTERVAL_MS, pollWorld, type PollingHost } from '@/modules/world/view/polling'

/** EARS-871: the open page checks every 30 s and on returning to the tab (#642). */

function host(): PollingHost & { fire: () => void; listeners: number } {
  const listeners = new Set<() => void>()
  return {
    visibilityState: 'visible',
    addEventListener: (_t, l) => listeners.add(l),
    removeEventListener: (_t, l) => listeners.delete(l),
    fire: () => listeners.forEach((l) => l()),
    get listeners() {
      return listeners.size
    },
  }
}

describe('world polling (spec 633 EARS-871)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('checks every 30 seconds while the tab is visible', () => {
    const check = vi.fn()
    const stop = pollWorld(check, host())
    expect(POLL_INTERVAL_MS).toBe(30_000)
    vi.advanceTimersByTime(29_999)
    expect(check).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(check).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_000)
    expect(check).toHaveBeenCalledTimes(3)
    stop()
  })

  it('a hidden tab does not poll; returning to it checks at once', () => {
    const check = vi.fn()
    const h = host()
    const stop = pollWorld(check, h)
    h.visibilityState = 'hidden'
    h.fire()
    vi.advanceTimersByTime(90_000)
    expect(check).not.toHaveBeenCalled()
    h.visibilityState = 'visible'
    h.fire()
    expect(check).toHaveBeenCalledTimes(1)
    stop()
  })

  it('stopping removes the timer and the listener', () => {
    const check = vi.fn()
    const h = host()
    pollWorld(check, h)()
    expect(h.listeners).toBe(0)
    vi.advanceTimersByTime(120_000)
    expect(check).not.toHaveBeenCalled()
  })
})
