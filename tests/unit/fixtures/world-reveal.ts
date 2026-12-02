import { type RevealedGround, type WorldLayout } from '@/lib/world'

/**
 * Ground that reveals the whole world (#671): every cell of every region, the
 * ground between them and a road's width of margin. The drawing rules of
 * spec 633 §D–§F apply on revealed ground; a test of one of them that is not
 * about the fog builds its scene on this, so it reads every object whatever
 * the statuses. The fog itself is tested on the derived ground
 * (`tests/unit/world-fog.spec.ts`).
 */
export function revealEverything(layout: WorldLayout): RevealedGround {
  const cells = [
    ...Object.values(layout.regions).flatMap((r) => [
      { x: r.x, y: r.y },
      { x: r.x + r.size - 1, y: r.y + r.size - 1 },
    ]),
    ...layout.roads.flatMap((r) => r.path),
  ]
  const margin = 4
  const xs = cells.map((c) => c.x)
  const ys = cells.map((c) => c.y)
  const keys = new Set<string>()
  for (let y = Math.min(...ys) - margin; y <= Math.max(...ys) + margin; y += 1) {
    for (let x = Math.min(...xs) - margin; x <= Math.max(...xs) + margin; x += 1) {
      keys.add(`${x},${y}`)
    }
  }
  return {
    keys,
    has: (c) => keys.has(`${c.x},${c.y}`),
    frontiers: new Map(layout.roads.map((r) => [r.id, r.path.length - 1])),
  }
}
