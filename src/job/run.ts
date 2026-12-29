import { today } from '../core/dates'
import { isOpen } from '../core/lists'
import { maySend, morning, type LogRow, type LogState, type Message } from '../core/morning'
import type { Day, Task } from '../core/types'

export type Mode = 'normalny' | 'podglad' | 'test'
export interface Sub { endpoint: string; p256dh: string; auth: string }
export type Sent = 'ok' | 'gone' | 'error'

export interface Deps {
  now(): Date
  lastCommit: Day
  tasks(): Promise<Task[]>
  subs(): Promise<Sub[]>
  dropSub(s: Sub): Promise<void>
  ensureKeys(): Promise<void>
  send(s: Sub, m: Message): Promise<Sent>
  log: {
    get(day: Day): Promise<LogRow | null>
    /** Zajmuje dzisiejszą wysyłkę. false, gdy ktoś zrobił to pierwszy. */
    claim(day: Day, prev: LogRow | null, overdue: number): Promise<boolean>
    set(day: Day, state: LogState): Promise<void>
  }
}

async function deliver(d: Deps, subs: Sub[], m: Message) {
  let ok = 0, gone = 0, error = 0
  for (const s of subs) {
    const r = await d.send(s, m)
    if (r === 'ok') ok++
    else if (r === 'gone') { gone++; await d.dropSub(s) }
    else error++
  }
  return { ok, gone, error }
}

/** Zwraca opis do logu. Same liczby, nigdy treść zadań. Rzuca błąd, gdy nic nie dotarło. */
export async function run(mode: Mode, d: Deps): Promise<string> {
  const day = today(d.now())
  await d.ensureKeys()
  const row = await d.log.get(day)
  if (mode === 'normalny' && !maySend(row, d.now())) return `pominięto, dzisiejszy stan: ${row!.state}`

  const tasks = await d.tasks()
  const subs = await d.subs()
  const message = morning(tasks, day, d.lastCommit)
  const overdue = tasks.filter((t) => isOpen(t) && t.due < day).length
  const info = `${overdue} zaległe, urządzenia: ${subs.length}`
  if (mode === 'podglad') return `podgląd, nic nie wysłano, ${info}, długość treści: ${message.body.length}`

  if (mode === 'test') {
    if (!subs.length) throw new Error('żadne urządzenie nie ma włączonych powiadomień')
    const r = await deliver(d, subs, { ...message, title: `TEST: ${message.title}`, tag: 'test' })
    if (!r.ok) throw new Error(`test nie dotarł, wygasłe: ${r.gone}, błędy: ${r.error}`)
    return `test wysłany, ${info}, dostarczone: ${r.ok}, wygasłe: ${r.gone}, błędy: ${r.error}`
  }

  if (!(await d.log.claim(day, row, overdue))) return 'pominięto, inne uruchomienie już wysyła'
  let r
  try {
    if (!subs.length) throw new Error('żadne urządzenie nie ma włączonych powiadomień')
    r = await deliver(d, subs, message)
    if (!r.ok) throw new Error(`nic nie dotarło, wygasłe: ${r.gone}, błędy: ${r.error}`)
  } catch (e) {
    await d.log.set(day, 'failed')
    throw e
  }
  await d.log.set(day, 'sent')
  return `wysłano, ${info}, dostarczone: ${r.ok}, wygasłe: ${r.gone}, błędy: ${r.error}`
}
