/**
 * Acceptance scenario 10 of spec 633 (EARS-872, #645) as an edit of a world
 * file: shared by the diff's unit tests and the stand capture
 * (`docs/evidence/645/capture.ts`), so both exercise the same change. Applied
 * to the public example (`content/world/example.yaml`, LF line endings): a
 * region at `cell: [0, -1]` (north of the capital) with a goal on a new road
 * behind a fortress, a removed building and a moved pinned building.
 */

/** The world before: the example plus a pinned shed (moved later) and a barn (removed later) in the capital. */
export function scenario10Before(example: string): string {
  return example.replace(
    'places:\n',
    `places:
  - id: shed
    title: Сарай
    kind: building
    region: capital
    pin: [1, 4]
  - id: barn
    title: Амбар
    kind: building
    region: capital
`,
  )
}

/** Scenario 10's edit: a north region with a goal behind a fortress, the barn removed, the shed moved. */
export function scenario10After(example: string): string {
  return scenario10Before(example)
    .replace(
      `  - id: barn
    title: Амбар
    kind: building
    region: capital
`,
      '',
    )
    .replace('    pin: [1, 4]', '    pin: [4, 1]')
    .replace(
      'regions:\n',
      `regions:
  - id: north
    title: Северные земли
    cell: [0, -1]
`,
    )
    .replace(
      'obstacles:\n',
      `obstacles:
  - id: north-wall
    title: Северная крепость
    kind: wall
    region: north
`,
    )
    .replace(
      'goals:\n',
      `goals:
  - id: north-goal
    title: Северная цель
    region: north
`,
    )
    .replace(
      'roads:\n',
      `roads:
  - id: north-road
    to: north-goal
    via: [north-wall]
`,
    )
    .replace(
      'works:\n',
      `works:
  - id: north-key
    title: Ключ к северной крепости
    place: client-workshop
    opens: north-wall
  - id: north-content
    title: Материалы для севера
    place: client-workshop
    fills: north-goal
`,
    )
}
