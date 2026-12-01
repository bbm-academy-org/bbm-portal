import type { WorkStatus } from '@/lib/world'

/**
 * The page's status colours (spec 633 EARS-830, #640): at most five, one per
 * status, and ONLY for the game's panels — the status chip on the work card
 * (slice 6c) and in the problems list (6d). The scene never imports this file:
 * state in the world is shown by the objects themselves, never by a coloured
 * marker on a character or an object. Values from the design pick 3b
 * (`design-source/world/page.html`, the one status chip: dot + label).
 */
export interface StatusTone {
  /** The chip's dot. */
  dot: string
  /** The chip's fill. */
  tint: string
  /** The chip's text. */
  text: string
}

export const STATUS_TONES: Readonly<Record<WorkStatus, StatusTone>> = {
  not_started: { dot: '#a39689', tint: '#ece4d8', text: '#665b51' },
  in_progress: { dot: '#2a8c88', tint: '#d3ece9', text: '#185f5c' },
  delivering: { dot: '#e98a1f', tint: '#fbe2c2', text: '#94500b' },
  waiting: { dot: '#d0533a', tint: '#f6d6cd', text: '#9a3322' },
  done: { dot: '#4f9a3a', tint: '#d9ecc9', text: '#336b25' },
}
