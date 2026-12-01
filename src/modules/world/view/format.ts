/**
 * Small wording helpers of the game panels (spec 633 slice 6c, #642). The
 * client never imports the world library's values (it pulls the server-side
 * reader), so the panels' few formatters live here.
 */

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

/** «2 работы», «5 работ», «1 работа». */
export function worksCount(n: number): string {
  return `${n} ${plural(n, 'работа', 'работы', 'работ')}`
}

/** «5 текущих работ», «1 текущая работа». */
export function currentWorksCount(n: number): string {
  return `${n} ${plural(n, 'текущая работа', 'текущие работы', 'текущих работ')}`
}

/** «4 препятствия», «1 препятствие», «5 препятствий» — the problems list's title. */
export function problemsCount(n: number): string {
  return `${n} ${plural(n, 'препятствие', 'препятствия', 'препятствий')}`
}

/** The panels' footer: how fresh the shown world is («мир перечитан 4 минуты назад»). */
export function freshness(asOf: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(asOf).getTime()) / 60_000))
  const when =
    minutes === 0
      ? 'только что'
      : `${minutes} ${plural(minutes, 'минуту', 'минуты', 'минут')} назад`
  return `Данные могли устареть: мир перечитан ${when}.`
}

export const EXAMPLE_NOTE = 'Пример, не рабочий мир: статус здесь не сохранится.'

const DAY = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: 'numeric',
  month: 'long',
})
const TIME = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  hour: '2-digit',
  minute: '2-digit',
})

/** «28 ноября, 14:05», Moscow time — the same as the server's card model. */
export function changeTime(value: Date | string | null): string | null {
  if (value === null) return null
  const date = new Date(value)
  return `${DAY.format(date)}, ${TIME.format(date)}`
}
