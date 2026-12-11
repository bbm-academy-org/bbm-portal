/**
 * «Платежи впереди» beside «Деньги сейчас» from `xl` (#703, fix round 6): the
 * accounts table sets the row's height and the payments panel takes it — size
 * containment keeps the list from growing the row, so «Итого» never sits over
 * an empty band. The list wraps its overflow into a clipped second column, so
 * only whole payments show; the rest are one click away («все заявки →»).
 * Stacked below `xl`, the panel keeps its natural height.
 */
export const AHEAD_PANEL = 'col-span-12 xl:col-span-4 xl:[contain:size]'
/** The panel body, a column that may shrink below its content, so the list gets the height left. */
export const AHEAD_BODY = 'flex min-h-0 flex-col'
export const AHEAD_LIST = 'flex min-h-0 flex-1 flex-col flex-wrap overflow-hidden'
