import type { Task } from './types'

const COLS: [string, keyof Task][] = [
  ['Zadanie', 'title'], ['Kategoria', 'category'], ['Typ', 'type'], ['Kto', 'who'], ['Termin', 'due'], ['Pierwszy termin', 'due_first'],
  ['Priorytet', 'priority'], ['Pierwszy krok', 'next_step'], ['Kiedy i gdzie zaczynam', 'start_when'], ['Miernik', 'measure'],
  ['Kiedy sprawdzam', 'check_on'], ['Notatka', 'note'], ['Stan', 'status'], ['Zamknięte', 'done_on'], ['Przesunięcia', 'moves'],
  ['Ostatnie przesunięcie', 'last_move_on'], ['Powód przesunięcia', 'last_move_reason'], ['Monity', 'nudges'], ['Ostatni monit', 'last_nudge_on'],
  ['Dodane', 'created_at'],
]
const STATUS = { open: 'otwarte', done: 'zrobione', dropped: 'odpuszczone' }

function cell(v: string): string {
  // Apostrof z przodu sprawia, że Excel traktuje wpis jak tekst, a nie formułę.
  const safe = /^\s*[=+\-@]|^[\t\r\n]/.test(v) ? `'${v}` : v
  return `"${safe.replaceAll('"', '""')}"`
}

export function toCsv(tasks: Task[]): string {
  const rows = tasks.map((t) => COLS.map(([, k]) => cell(k === 'status' ? STATUS[t.status] : String(t[k] ?? ''))))
  return '\uFEFF' + [COLS.map(([h]) => cell(h)), ...rows].map((r) => r.join(';')).join('\r\n') + '\r\n'
}
