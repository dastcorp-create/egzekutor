import type { Task } from './core/types'

/** Miejsce zapisu zadań: wersja pokazowa albo Supabase. */
export interface Store {
  list(): Promise<Task[]>
  save(task: Task): Promise<Task>
}

export class OfflineError extends Error {}
export class LoggedOutError extends Error {}
/** Zadanie zmieniono w międzyczasie na innym urządzeniu. */
export class ConflictError extends Error {}

/** Podręczna pamięć przeglądarki; działa też, gdy jest zablokowana. */
export const local = {
  get<T>(key: string): T | null {
    try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null } catch { return null }
  },
  set(key: string, value: unknown): void {
    try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)) } catch { /* tryb prywatny */ }
  },
}
