/**
 * The right-hand track of a panel pair from `xl` (#703, fix round 5): 30 % of
 * the grid, never narrower than 22rem nor wider than 26rem. The runway with its
 * glass and «Куда ушли деньги» are compact panels — a vertical vessel is a narrow
 * object, and a ranked list reads worse the further its amount sits from its
 * name — so the extra width of a wide screen goes to the two charts, never to
 * them. The page is full width (no content cap), so from ~1390 px of grid the
 * track holds its 26rem and every further pixel goes to the chart track.
 */
export const SIDE_TRACK = 'clamp(22rem,30%,26rem)'

/**
 * The dashboard's two pairs (#704) — [net result over the waterline · runway]
 * and [monthly columns · «Куда ушли деньги»] — on one grid, so the second pair's
 * columns continue the first one's. Below `xl` every panel is a full row in DOM
 * order: a twelve-month axis has no room beside a neighbour there.
 */
export const PAIR_GRID =
  'grid grid-cols-1 items-stretch gap-3 xl:grid-cols-[minmax(0,1fr)_clamp(22rem,30%,26rem)]'
