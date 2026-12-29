import { addDays, daysBetween, dueText, today, weekday } from './dates'
import { byPerson, isOpen, pickFirst } from './lists'
import { firstDuePercent, percentText, review, topNumbers } from './stats'
import type { Day, Task } from './types'

export interface Message { title: string; body: string; tag: string }

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

export const OFF_AFTER = 60
const WARN_FROM = 45

/** Treść porannego powiadomienia. Zwykły tekst, najwyżej kilka krótkich linii. */
export function morning(tasks: Task[], now: Day, lastCommit: Day): Message {
  const n = topNumbers(tasks, now)
  const counts = [n.overdue && `${n.overdue} po terminie`, n.today && `${n.today} na dziś`].filter(Boolean).join(', ')
  const lines: string[] = []

  const first = pickFirst(tasks, now)
  if (first) {
    lines.push(`Najpierw: ${cut(first.title, 80)} (${dueText(first.due, now)})`)
    if (first.next_step) lines.push(`Krok: ${cut(first.next_step, 80)}`)
  }
  const ask = byPerson(tasks.filter((t) => t.id !== first?.id && (t.due <= now || (t.check_on !== null && t.check_on <= now))), now)
  if (ask.length) {
    const names = ask.slice(0, 3).map((g) => (g.tasks.length > 1 ? `${cut(g.who, 30)} (${g.tasks.length})` : cut(g.who, 30)))
    lines.push(`Sprawdź u innych: ${names.join(', ')}${ask.length > 3 ? ` i jeszcze ${ask.length - 3}` : ''}`)
  }
  if (weekday(now) === 1) lines.push(`Ostatnie 7 dni: zrobione ${review(tasks, now).done.length}, w pierwszym terminie ${percentText(firstDuePercent(tasks, now, 7))}`)

  const newest = tasks.reduce<Day>((m, t) => { const d = today(new Date(t.created_at)); return d > m ? d : m }, '')
  if (!newest || newest <= addDays(now, -3)) lines.push('Od co najmniej 3 dni nie wpisujesz nowych spraw.')

  const idle = daysBetween(lastCommit, now)
  if (idle >= WARN_FROM) {
    const left = Math.max(OFF_AFTER - idle, 0)
    lines.push(`Za ${left} dni GitHub wyłączy te powiadomienia. Zmień cokolwiek w pliku POMYSLY.md na GitHubie.`)
  }
  if (!lines.length && !tasks.some(isOpen)) lines.push('Nie masz otwartych spraw.')
  return { title: counts || 'Czysto na dziś', body: lines.join('\n'), tag: `poranne-${now}` }
}

export type LogState = 'sending' | 'sent' | 'failed'
export interface LogRow { state: LogState; updated_at: string }

/** Czy wolno wysłać: nie po „sent” i nie w trakcie świeżej wysyłki. */
export const maySend = (row: LogRow | null, now: Date): boolean =>
  !row || row.state === 'failed' || (row.state === 'sending' && now.getTime() - Date.parse(row.updated_at) > 30 * 60_000)

/** Ostrzeżenie w aplikacji, że rano nic nie wyszło. Dopiero od 8:00 i nie w dniu włączenia powiadomień. */
export function missedMorning(sentToday: boolean, enabledOn: Day | null, now: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' }).format(now))
  return !sentToday && !!enabledOn && enabledOn < today(now) && hour >= 8
}
