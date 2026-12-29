import { addWorkdays, dayName, isDay, shortDate } from './dates'
import { CATEGORIES, ME, TITLE_MAX, TYPES, type Day, type Draft, type Task } from './types'

export type Errors = Partial<Record<keyof Draft | 'reason', string>>
export type Result = { ok: true; task: Task } | { ok: false; errors: Errors }

export const PAST = 'Ta data już minęła. Sprawdź rok.'

export const emptyDraft = (): Draft => ({
  title: '', category: 'Inne', type: 'moje', who: ME, due: '', priority: 2, next_step: '', start_when: '', measure: '', check_on: '', note: '',
})

export const toDraft = (t: Task): Draft => ({
  title: t.title, category: t.category, type: t.type, who: t.who, due: t.due, priority: t.priority,
  next_step: t.next_step, start_when: t.start_when, measure: t.measure, check_on: t.check_on ?? '', note: t.note,
})

/** Domyślnie sprawdzam dzień roboczy przed terminem, ale nie wcześniej niż dziś. */
export function defaultCheck(due: Day, now: Day): Day {
  const d = addWorkdays(due, -1)
  return d < now ? now : d
}

const isMe = (who: string) => who.trim().toLocaleLowerCase('pl') === ME.toLocaleLowerCase('pl')

function check(d: Draft): Errors {
  const e: Errors = {}
  const title = d.title.trim()
  if (!title) e.title = 'Wpisz, co jest do zrobienia.'
  else if (title.length > TITLE_MAX) e.title = `Za długie o ${title.length - TITLE_MAX} zn. Limit to ${TITLE_MAX}, resztę przenieś do notatki.`
  if (!d.who.trim()) e.who = 'Wpisz, kto trzyma piłkę.'
  else if (d.type === 'czekam' && isMe(d.who)) e.who = 'Typ „czekam” oznacza, że robi to ktoś inny. Wpisz kto.'
  if (!d.due) e.due = 'Wybierz termin. Bez niego nie zapiszę.'
  else if (!isDay(d.due)) e.due = 'Taka data nie istnieje.'
  if (d.check_on && !isDay(d.check_on)) e.check_on = 'Taka data nie istnieje.'
  if (!CATEGORIES.includes(d.category)) e.category = 'Wybierz kategorię z listy.'
  if (!TYPES.includes(d.type)) e.type = 'Wybierz typ z listy.'
  return e
}

const clean = (d: Draft, now: Day) => ({
  ...d,
  title: d.title.trim(), who: isMe(d.who) ? ME : d.who.trim(), next_step: d.next_step.trim(),
  start_when: d.start_when.trim(), measure: d.measure.trim(), note: d.note.trim(),
  check_on: d.check_on || (d.type === 'czekam' ? defaultCheck(d.due, now) : null),
})

export function createTask(d: Draft, now: Day, id: string, stamp: string): Result {
  const errors = check(d)
  if (!errors.due && d.due < now) errors.due = PAST
  if (Object.keys(errors).length) return { ok: false, errors }
  return {
    ok: true,
    task: {
      ...clean(d, now), id, created_at: stamp, updated_at: stamp, due_first: d.due, status: 'open', done_on: null,
      moves: 0, last_move_on: null, last_move_reason: '', nudges: 0, last_nudge_on: null,
    },
  }
}

/** Zmiana terminu. Późniejszy termin liczy się jako przesunięcie, pierwszy termin nigdy się nie zmienia. */
function withDue(t: Task, due: Day, reason: string, now: Day): Task {
  return due > t.due ? { ...t, due, moves: t.moves + 1, last_move_on: now, last_move_reason: reason.trim() } : { ...t, due }
}

export function moveTask(t: Task, due: Day, reason: string, now: Day): Result {
  const errors: Errors = {}
  if (!due) errors.due = 'Wybierz nową datę.'
  else if (!isDay(due)) errors.due = 'Taka data nie istnieje.'
  else if (due < now) errors.due = PAST
  else if (due === t.due) errors.due = 'To jest obecny termin. Wybierz inną datę.'
  if (!reason.trim()) errors.reason = 'Napisz jednym zdaniem, dlaczego.'
  if (Object.keys(errors).length) return { ok: false, errors }
  const moved = withDue(t, due, reason, now)
  return { ok: true, task: { ...moved, check_on: t.type === 'czekam' ? defaultCheck(due, now) : t.check_on } }
}

export function editTask(t: Task, d: Draft, reason: string, now: Day): Result {
  const errors = check(d)
  if (!errors.due && d.due !== t.due && d.due < now) errors.due = PAST
  if (!errors.due && d.due > t.due && !reason.trim()) errors.reason = 'Późniejszy termin to przesunięcie. Napisz jednym zdaniem, dlaczego.'
  if (Object.keys(errors).length) return { ok: false, errors }
  const c = clean(d, now)
  // Zmienił się termin, a dzień sprawdzenia został stary: policz go od nowa.
  if (d.type === 'czekam' && d.due !== t.due && c.check_on === t.check_on) c.check_on = defaultCheck(d.due, now)
  return { ok: true, task: { ...withDue(t, d.due, reason, now), ...c } }
}

export const closeTask = (t: Task, status: 'done' | 'dropped', now: Day): Task => ({ ...t, status, done_on: now })

export const nudgeTask = (t: Task, now: Day): Task => ({ ...t, nudges: t.nudges + 1, last_nudge_on: now, check_on: addWorkdays(now, 2) })

export const canNudge = (t: Task): boolean => t.status === 'open' && !isMe(t.who)

export const moveWarning = (t: Task): string | null =>
  t.moves >= 2 ? `Przesunięte już ${t.moves} razy. Zrób teraz 15 minut, oddaj komuś albo odpuść świadomie.` : null

export function nudgeText(t: Task, now: Day): string {
  const say = (d: Day) => `${dayName(d)}, ${shortDate(d, now)}`
  const when = t.due < now ? `termin był ${shortDate(t.due, now)}, proszę o wynik do: ${say(addWorkdays(now, 1))}` : t.due === now ? 'dziś' : say(t.due)
  return [
    'Cześć, dzięki, że trzymasz ten temat.',
    '',
    `Proszę o: ${t.title}`,
    `Na kiedy: ${when}`,
    `Kto: ${t.who}`,
    ...(t.measure ? [`Gotowe, gdy: ${t.measure}`] : []),
    '',
    'Jeśli coś blokuje, napisz mi jednym zdaniem co, a pomogę.',
  ].join('\n')
}
