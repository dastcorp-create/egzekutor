import { addDays, dayName, daysText, daysBetween, shortDate } from './dates'
import { byDue, isOpen } from './lists'
import type { Day, Task } from './types'

const within = (d: Day | null, now: Day, days: number) => !!d && d > addDays(now, -days) && d <= now
const doneIn = (tasks: Task[], now: Day, days: number) => tasks.filter((t) => t.status === 'done' && within(t.done_on, now, days))

/** Procent zrobionych w pierwszym obiecanym terminie. null, gdy nic nie zrobiono. */
export function firstDuePercent(tasks: Task[], now: Day, days: number): number | null {
  const done = doneIn(tasks, now, days)
  return done.length ? Math.round((100 * done.filter((t) => t.done_on! <= t.due_first).length) / done.length) : null
}

export const percentText = (p: number | null): string => (p === null ? 'brak' : `${p}%`)

export function topNumbers(tasks: Task[], now: Day) {
  const open = tasks.filter(isOpen)
  return {
    overdue: open.filter((t) => t.due < now).length,
    today: open.filter((t) => t.due === now).length,
    others: open.filter((t) => t.type === 'czekam').length,
    percent: firstDuePercent(tasks, now, 30),
  }
}

export function review(tasks: Task[], now: Day) {
  return {
    done: doneIn(tasks, now, 7).sort((a, b) => (a.done_on! < b.done_on! ? 1 : -1)),
    percent: firstDuePercent(tasks, now, 30),
    overdue: tasks.filter((t) => isOpen(t) && t.due < now).sort(byDue),
    moved: tasks.filter((t) => within(t.last_move_on, now, 7)),
  }
}

export function reviewText(tasks: Task[], now: Day): string {
  const r = review(tasks, now)
  const out = [
    `Rozliczenie, ${dayName(now)} ${shortDate(now, now)}.${now.slice(0, 4)}`,
    '',
    `Zrobione w 7 dni: ${r.done.length}`,
    `W pierwszym terminie (30 dni): ${percentText(r.percent)}`,
    `Wisi po terminie: ${r.overdue.length}`,
    `Przesunięte w 7 dni: ${r.moved.length}`,
  ]
  if (r.done.length) out.push('', 'Zrobione:', ...r.done.map((t) => `- ${t.title}`))
  if (r.overdue.length) out.push('', 'Po terminie:', ...r.overdue.map((t) => `- ${t.title} (${t.who}, ${daysText(daysBetween(t.due, now))})`))
  return out.join('\n')
}
