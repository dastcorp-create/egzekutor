import { addDays, daysBetween } from './dates'
import type { Day, Task } from './types'

export function points(t: Task, now: Day): number {
  const left = daysBetween(now, t.due)
  const time = left < 0 ? 25 + Math.min(-left, 30) : left === 0 ? 20 : left <= 3 ? 12 : left <= 7 ? 6 : 0
  const kind = t.type === 'decyzja' ? 10 : t.type === 'moje' ? 8 : 0
  return t.priority * 10 + time + kind + t.moves * 4
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
export const byDue = (a: Task, b: Task) => cmp(a.due, b.due) || b.priority - a.priority || cmp(a.created_at, b.created_at)
export const isOpen = (t: Task) => t.status === 'open'

/** Jedno zadanie na kartę „Najpierw to”. Typ czekam tylko, gdy nie ma nic innego. */
export function pickFirst(tasks: Task[], now: Day): Task | null {
  const open = tasks.filter(isOpen)
  const own = open.filter((t) => t.type !== 'czekam')
  return (own.length ? own : open).sort((a, b) => points(b, now) - points(a, now) || cmp(a.due, b.due) || cmp(a.created_at, b.created_at))[0] ?? null
}

export interface TodayLists { first: Task | null; overdue: Task[]; today: Task[]; check: Task[]; week: Task[] }

/** Podział na listy zakładki „Dziś”. Każde zadanie trafia najwyżej w jedno miejsce. */
export function todayLists(tasks: Task[], now: Day): TodayLists {
  const first = pickFirst(tasks, now)
  const out: TodayLists = { first, overdue: [], today: [], check: [], week: [] }
  const end = addDays(now, 7)
  for (const t of tasks.filter(isOpen).sort(byDue)) {
    if (t.id === first?.id) continue
    if (t.due < now) out.overdue.push(t)
    else if (t.due === now) out.today.push(t)
    else if (t.type === 'czekam' && t.check_on && t.check_on <= now) out.check.push(t)
    else if (t.due <= end) out.week.push(t)
  }
  return out
}

export interface PersonGroup { who: string; tasks: Task[]; overdue: number }

/** Sprawy u innych według osób, najpierw osoby z największą liczbą zaległych. */
export function byPerson(tasks: Task[], now: Day): PersonGroup[] {
  const map = new Map<string, PersonGroup>()
  for (const t of tasks.filter((x) => isOpen(x) && x.type === 'czekam').sort(byDue)) {
    const key = t.who.trim().toLocaleLowerCase('pl')
    const g = map.get(key) ?? { who: t.who.trim(), tasks: [], overdue: 0 }
    g.tasks.push(t)
    if (t.due < now) g.overdue++
    map.set(key, g)
  }
  return [...map.values()].sort((a, b) => b.overdue - a.overdue || b.tasks.length - a.tasks.length || a.who.localeCompare(b.who, 'pl'))
}

const fold = (s: string) => s.toLocaleLowerCase('pl').normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l')

export function search(tasks: Task[], query: string, category: string): Task[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  return tasks
    .filter((t) => !category || t.category === category)
    .filter((t) => {
      const hay = fold([t.title, t.who, t.next_step, t.measure, t.note, t.category].join(' '))
      return words.every((w) => hay.includes(w))
    })
    .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || (isOpen(a) ? byDue(a, b) : cmp(b.done_on ?? '', a.done_on ?? '')))
}
