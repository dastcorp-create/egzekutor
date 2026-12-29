import type { Day } from './types'

const MS = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (d: Day) => Date.parse(`${d}T00:00:00Z`)

const warsaw = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Dzisiejsza data w Warszawie, niezależnie od ustawień urządzenia. */
export function today(now: Date = new Date()): Day {
  const p = Object.fromEntries(warsaw.formatToParts(now).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

/** Zwraca datę albo null, gdy taki dzień nie istnieje. */
export function makeDay(y: number, m: number, d: number): Day | null {
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null
}

export function isDay(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  return !!m && makeDay(+m[1]!, +m[2]!, +m[3]!) !== null
}

export const addDays = (d: Day, n: number): Day => new Date(stamp(d) + n * MS).toISOString().slice(0, 10)
/** Ile dni mija od a do b. */
export const daysBetween = (a: Day, b: Day): number => Math.round((stamp(b) - stamp(a)) / MS)
/** 0 = niedziela … 6 = sobota. */
export const weekday = (d: Day): number => new Date(stamp(d)).getUTCDay()

/** Najbliższy taki dzień tygodnia po podanej dacie (nigdy ta sama data). */
export const nextWeekday = (from: Day, wd: number): Day => addDays(from, (wd - weekday(from) + 6) % 7 + 1)

function easter(y: number): Day {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return makeDay(y, Math.floor(n / 31), (n % 31) + 1)!
}

const FIXED = new Set(['01-01', '01-06', '05-01', '05-03', '08-15', '11-01', '11-11', '12-24', '12-25', '12-26'])

/** Dzień roboczy: bez weekendów i świąt ustawowo wolnych w Polsce. */
export function isWorkday(d: Day): boolean {
  const wd = weekday(d)
  if (wd === 0 || wd === 6 || FIXED.has(d.slice(5))) return false
  const e = easter(+d.slice(0, 4))
  return d !== addDays(e, 1) && d !== addDays(e, 60)
}

/** Przesuwa o n dni roboczych (n może być ujemne). */
export function addWorkdays(d: Day, n: number): Day {
  const step = n < 0 ? -1 : 1
  let left = Math.abs(n)
  while (left > 0) {
    d = addDays(d, step)
    if (isWorkday(d)) left--
  }
  return d
}

const NAMES = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota']
export const dayName = (d: Day): string => NAMES[weekday(d)]!

/** 15.01, a gdy rok jest inny niż bieżący: 15.01.2027. */
export function shortDate(d: Day, now: Day): string {
  const s = `${d.slice(8)}.${d.slice(5, 7)}`
  return d.slice(0, 4) === now.slice(0, 4) ? s : `${s}.${d.slice(0, 4)}`
}

export const plural = (n: number, one: string, few: string, many: string): string =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many

export const daysText = (n: number): string => `${n} ${plural(n, 'dzień', 'dni', 'dni')}`

/** Termin opisany słowami. */
export function dueText(due: Day, now: Day): string {
  const n = daysBetween(now, due)
  if (n < 0) return `${daysText(-n)} po terminie`
  if (n === 0) return 'dziś'
  if (n === 1) return 'jutro'
  return `${dayName(due)}, ${shortDate(due, now)}`
}
