import { CHART_WIDTH } from './BudgetCharts'

/**
 * The «Динамика» grid's four slots, in DOM order (#703, fix round 4).
 *
 * - below `lg` every panel is a full row, in DOM order;
 * - `lg` (content 768–1023 px): the two charts keep full rows — at 5/12 their
 *   month labels would shrink below legibility — and the two compact panels,
 *   the glass and «Куда ушли деньги», pair up beneath them (5 + 7), so the glass
 *   is never a ~900 px row with an 88 px vessel in its corner;
 * - `xl` and up: option A's 8 + 4 pairs, DOM order restored.
 *
 * The `lg` reorder moves only the glass (no focusable content) behind the
 * waterline; the tab order is unchanged.
 */
export const DYNAMICS_SLOTS = {
  monthly: 'col-span-12 lg:order-1 xl:order-none xl:col-span-8',
  glass: 'col-span-12 lg:order-3 lg:col-span-5 xl:order-none xl:col-span-4',
  waterline: 'col-span-12 lg:order-2 xl:order-none xl:col-span-8',
  breakdown: 'col-span-12 lg:order-4 lg:col-span-7 xl:order-none xl:col-span-4',
} as const

/**
 * One chart geometry per screen tier, each rendered and the others hidden, so
 * the labels stay within ~0.8–1.6× of their size in every card width the tier
 * allows: the phone card (narrow), the full-width card from `sm` until the
 * sidebar and the 8 + 4 pairs (medium), the full-width `lg` card and the
 * 8-column `xl` card (wide), the 8-column card from `2xl` (xwide).
 */
export const CHART_GEOMETRIES = [
  { width: CHART_WIDTH.narrow, className: 'sm:hidden' },
  { width: CHART_WIDTH.medium, className: 'hidden sm:block lg:hidden' },
  { width: CHART_WIDTH.wide, className: 'hidden lg:block 2xl:hidden' },
  { width: CHART_WIDTH.xwide, className: 'hidden 2xl:block' },
] as const
