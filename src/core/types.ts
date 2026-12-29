export const CATEGORIES = ['Oferty', 'Aktualizacje', 'Zarządcze', 'Rekrutacja', 'Projekty', 'Marketing', 'Finanse', 'Zespół', 'Prawne', 'Inne'] as const
export type Category = (typeof CATEGORIES)[number]
export const TYPES = ['moje', 'czekam', 'decyzja'] as const
export type TaskType = (typeof TYPES)[number]
export type Status = 'open' | 'done' | 'dropped'
export type Priority = 1 | 2 | 3
/** Data kalendarzowa bez godziny: RRRR-MM-DD. */
export type Day = string

export const ME = 'Ja'
export const TITLE_MAX = 160

/** Pola, które wpisuje użytkownik. */
export interface Draft {
  title: string
  category: Category
  type: TaskType
  who: string
  due: Day
  priority: Priority
  next_step: string
  start_when: string
  measure: string
  check_on: Day
  note: string
}

export interface Task extends Omit<Draft, 'check_on'> {
  id: string
  created_at: string
  updated_at: string
  due_first: Day
  check_on: Day | null
  status: Status
  done_on: Day | null
  moves: number
  last_move_on: Day | null
  last_move_reason: string
  nudges: number
  last_nudge_on: Day | null
}
