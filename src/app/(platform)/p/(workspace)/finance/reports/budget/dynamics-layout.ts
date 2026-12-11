/**
 * The right-hand track of the «Динамика» grid from `xl` (#703, fix round 5):
 * 30 % of the grid, never narrower than 22rem nor wider than 26rem. The glass
 * and «Куда ушли деньги» are compact panels — a vertical vessel is a narrow
 * object, and a ranked list reads worse the further its amount sits from its
 * name — so the extra width of a wide screen goes to the two charts, never to
 * them. Option A's 8 + 4 grew the glass card to ~770 px at a 2560 px viewport.
 * Inside the page's content cap (`CONTENT_COLUMN`, 1536 px) the track sits at
 * its 26rem from ~1390 px of grid, and the chart track tops out near 1100 px.
 */
export const SIDE_TRACK = 'clamp(22rem,30%,26rem)'

/**
 * The «Динамика» grid container and its four slots, in DOM order.
 *
 * - below `lg` every panel is a full row, in DOM order;
 * - `lg` (content 768–1023 px): the two charts keep full rows — at 5/12 a
 *   twelve-month axis has no room for its bars and labels — and the two compact panels,
 *   the glass and «Куда ушли деньги», pair up beneath them (5 + 7);
 * - `xl` and up: two columns, the chart (`1fr`) beside a capped `SIDE_TRACK`
 *   — option A's [monthly · glass] over [waterline · «Куда ушли деньги»], DOM
 *   order restored.
 *
 * The `lg` reorder moves only the glass (no focusable content) behind the
 * waterline; the tab order is unchanged.
 */
export const DYNAMICS_GRID =
  'grid grid-cols-12 items-stretch gap-3 xl:grid-cols-[minmax(0,1fr)_clamp(22rem,30%,26rem)]'

export const DYNAMICS_SLOTS = {
  monthly: 'col-span-12 lg:order-1 xl:order-none xl:col-span-1',
  glass: 'col-span-12 lg:order-3 lg:col-span-5 xl:order-none xl:col-span-1',
  waterline: 'col-span-12 lg:order-2 xl:order-none xl:col-span-1',
  breakdown: 'col-span-12 lg:order-4 lg:col-span-7 xl:order-none xl:col-span-1',
} as const
