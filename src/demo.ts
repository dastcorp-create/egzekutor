import { addDays, addWorkdays, today } from './core/dates'
import { createTask, emptyDraft } from './core/actions'
import type { Draft, Task } from './core/types'
import { OfflineError, local, type Store } from './store'

const KEY = 'egzekutor-demo-1'

/** Zmyślone zadania, ułożone względem dzisiejszej daty. */
export function sample(): Task[] {
  const now = today()
  const make = (id: number, due: number, d: Partial<Draft>, extra: Partial<Task> = {}): Task => {
    const r = createTask({ ...emptyDraft(), title: '', ...d, due: addDays(now, Math.max(due, 0)) }, now, `demo-${id}`, `${addDays(now, -20)}T08:${String(id).padStart(2, '0')}:00Z`)
    if (!r.ok) throw new Error(JSON.stringify(r.errors))
    const day = addDays(now, due)
    return { ...r.task, due: day, due_first: day, ...extra }
  }
  const wait = (who: string) => ({ type: 'czekam' as const, who })
  return [
    make(1, -2, { title: 'Rozstrzygnąć rabat dla Klient Testowy A', type: 'decyzja', priority: 3, category: 'Oferty', next_step: 'Wypisać trzy warianty rabatu na jednej kartce', start_when: 'Przy biurku, zaraz po kawie', measure: 'Klient ma odpowiedź na piśmie' }, { due_first: addDays(now, -9), moves: 2, last_move_on: addDays(now, -4), last_move_reason: 'Czekałem na wyliczenia' }),
    make(2, -1, { title: 'Wysłać ofertę dla Klient Testowy B', priority: 2, category: 'Oferty', next_step: 'Otworzyć szablon i wpisać zakres', measure: 'Oferta w skrzynce klienta' }),
    make(3, -5, { title: 'Przykładowy cennik na nowy kwartał', ...wait('Jan Przykładowy'), category: 'Finanse', measure: 'Plik z cennikiem w folderze zespołu' }, { check_on: addDays(now, -6), nudges: 1, last_nudge_on: addDays(now, -3) }),
    make(4, 0, { title: 'Oddzwonić do Klient Testowy C', priority: 2, category: 'Aktualizacje', next_step: 'Sprawdzić ostatnią notatkę z rozmowy' }),
    make(5, 0, { title: 'Zatwierdzić budżet kampanii testowej', type: 'decyzja', priority: 1, category: 'Marketing', next_step: 'Porównać dwie wersje budżetu' }),
    make(6, 6, { title: 'Umowa ramowa do przejrzenia', ...wait('Anna Testowa'), priority: 3, category: 'Prawne' }, { check_on: now }),
    make(7, 12, { title: 'Zdjęcia do prezentacji testowej', ...wait('Jan Przykładowy'), category: 'Marketing' }, { check_on: addDays(now, -1) }),
    make(8, 3, { title: 'Ogłoszenie na stanowisko testowe', category: 'Rekrutacja', next_step: 'Spisać pięć wymagań' }),
    make(9, 5, { title: 'Plan spotkania zespołu', category: 'Zespół', priority: 1, next_step: 'Zebrać trzy tematy' }),
    make(10, 25, { title: 'Porządek w katalogu projektów', category: 'Projekty', priority: 1 }),
    make(11, 18, { title: 'Raport z wdrożenia testowego', ...wait('Ewa Zmyślona'), category: 'Projekty' }, { check_on: addWorkdays(now, 5) }),
    make(12, -3, { title: 'Podsumowanie miesiąca testowego', category: 'Zarządcze' }, { status: 'done', done_on: addDays(now, -3) }),
    make(13, -1, { title: 'Oferta uzupełniająca dla Klient Testowy A', category: 'Oferty' }, { status: 'done', done_on: addDays(now, -2) }),
    make(14, -4, { title: 'Odpowiedź na pismo testowe', category: 'Prawne' }, { status: 'done', done_on: addDays(now, -4), due_first: addDays(now, -10), moves: 1, last_move_on: addDays(now, -10), last_move_reason: 'Brakowało załącznika' }),
    make(15, -15, { title: 'Newsletter próbny', category: 'Marketing' }, { status: 'dropped', done_on: addDays(now, -12) }),
  ]
}

export class DemoStore implements Store {
  private tasks: Task[] = local.get<Task[]>(KEY) ?? sample()

  async list() { return this.tasks }

  async save(task: Task) {
    if (!navigator.onLine) throw new OfflineError()
    const saved = { ...task, updated_at: new Date().toISOString() }
    this.tasks = this.tasks.some((t) => t.id === task.id) ? this.tasks.map((t) => (t.id === task.id ? saved : t)) : [...this.tasks, saved]
    local.set(KEY, this.tasks)
    return saved
  }

  reset() { this.tasks = sample(); local.set(KEY, null) }
}
