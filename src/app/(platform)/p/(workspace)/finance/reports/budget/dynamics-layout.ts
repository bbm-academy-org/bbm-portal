import { CHART_WIDTH } from './BudgetCharts'

/**
 * The right-hand track of the «Динамика» grid from `xl` (#703, fix round 5):
 * 30 % of the grid, never narrower than 22rem nor wider than 26rem. The glass
 * and «Куда ушли деньги» are compact panels — a vertical vessel is a narrow
 * object, and a ranked list reads worse the further its amount sits from its
 * name — so the extra width of a wide screen goes to the two charts, never to
 * them. Option A's 8 + 4 grew the glass card to ~770 px at a 2560 px viewport.
 */
export const SIDE_TRACK = 'clamp(22rem,30%,26rem)'

/**
 * The «Динамика» grid container and its four slots, in DOM order.
 *
 * - below `lg` every panel is a full row, in DOM order;
 * - `lg` (content 768–1023 px): the two charts keep full rows — at 5/12 their
 *   month labels would shrink below legibility — and the two compact panels,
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

/**
 * One chart geometry per screen tier, each rendered and the others hidden, so
 * the labels stay within ~0.8–1.6× of their size in every card width the tier
 * allows: the phone card (narrow), the full-width card from `sm` until the
 * sidebar and the 5/12 pairs (medium), the full-width `lg` card and the `1fr`
 * `xl` card (wide), the `1fr` card from `2xl` (xwide) and from 2200 px = 137.5rem (xxwide).
 */
export const CHART_GEOMETRIES = [
  { width: CHART_WIDTH.narrow, className: 'sm:hidden' },
  { width: CHART_WIDTH.medium, className: 'hidden sm:block lg:hidden' },
  { width: CHART_WIDTH.wide, className: 'hidden lg:block 2xl:hidden' },
  { width: CHART_WIDTH.xwide, className: 'hidden 2xl:block min-[137.5rem]:hidden' },
  { width: CHART_WIDTH.xxwide, className: 'hidden min-[137.5rem]:block' },
] as const
