/**
 * «Платежи впереди» beside «Деньги сейчас» from `xl` (#703, fix round 6): the
 * accounts table sets the row's height and the payments panel takes it — size
 * containment keeps the list from growing the row, so «Итого» never sits over
 * an empty band; the intrinsic size keeps room for two payments beside a short
 * accounts table. Stacked below `xl`, the panel keeps its natural height.
 */
export const AHEAD_PANEL =
  'col-span-12 xl:col-span-4 xl:[contain:size] xl:[contain-intrinsic-height:12rem]'
/** The panel body, a column that may shrink below its content, so the list gets the height left. */
export const AHEAD_BODY = 'flex min-h-0 flex-col'
export const AHEAD_LIST = 'xl:min-h-0 xl:flex-1 xl:overflow-hidden xl:[container-type:size]'
/**
 * The rows, the soonest first, each 3.25rem high: from `xl` a row the list has no whole
 * room for is not rendered at all, so no link stays in the tab order out of sight (the
 * rest are one click away, «все заявки →»). Written out in full for Tailwind's scanner.
 */
export const AHEAD_ROWS = [
  '',
  'xl:[@container(height<6.5rem)]:hidden',
  'xl:[@container(height<9.75rem)]:hidden',
  'xl:[@container(height<13rem)]:hidden',
  'xl:[@container(height<16.25rem)]:hidden',
] as const
