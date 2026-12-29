import { createClient } from '@supabase/supabase-js'
import type { Task } from './core/types'
import { ConflictError, LoggedOutError, OfflineError, type Store } from './store'

const COLS = 'id,created_at,updated_at,title,category,type,who,due,due_first,priority,next_step,start_when,measure,check_on,note,status,done_on,moves,last_move_on,last_move_reason,nudges,last_nudge_on'
const PAGE = 1000

/** Zadania w Supabase. Używa wyłącznie klucza publicznego; dostępu pilnują reguły w bazie. */
export class CloudStore implements Store {
  private db
  private known = new Map<string, string>()

  constructor(url: string, key: string) {
    this.db = createClient(url, key, {
      auth: { detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) }) },
    })
  }

  async loggedIn(): Promise<boolean> {
    return !!(await this.db.auth.getSession()).data.session
  }

  /** Zwraca null, gdy się udało, albo komunikat. */
  async login(email: string, password: string): Promise<string | null> {
    const { error } = await this.db.auth.signInWithPassword({ email, password })
    if (!error) return null
    if (error.code === 'invalid_credentials') return 'Zły adres albo hasło.'
    if (error.status === 429) return 'Za dużo prób. Odczekaj kilka minut.'
    return error.status ? 'Logowanie się nie udało. Spróbuj ponownie za chwilę.' : 'Brak połączenia z bazą. Sprawdź internet i spróbuj ponownie.'
  }

  async logout() { await this.db.auth.signOut({ scope: 'local' }); this.known.clear() }

  async list(): Promise<Task[]> {
    const all: Task[] = []
    for (;;) {
      const r = await this.db.from('tasks').select(COLS).order('id').range(all.length, all.length + PAGE - 1)
      if (r.error) throw await this.problem(r)
      all.push(...(r.data as Task[]))
      if (r.data.length < PAGE) break
    }
    this.known = new Map(all.map((t) => [t.id, t.updated_at]))
    return all
  }

  async save(task: Task): Promise<Task> {
    const { id, created_at: _c, updated_at: _u, due_first: _d, ...row } = task
    const seen = this.known.get(id)
    let r = seen
      ? await this.db.from('tasks').update(row).eq('id', id).eq('updated_at', seen).select(COLS).maybeSingle()
      : await this.db.from('tasks').insert({ id, ...row }).select(COLS).maybeSingle()
    // Poprzednia próba doszła do bazy, tylko odpowiedź zginęła po drodze.
    if (!seen && r.error?.code === '23505') r = await this.db.from('tasks').select(COLS).eq('id', id).maybeSingle()
    if (r.error) throw await this.problem(r)
    if (!r.data) throw (await this.loggedIn()) ? new ConflictError() : new LoggedOutError()
    const saved = r.data as Task
    this.known.set(id, saved.updated_at)
    return saved
  }

  /* ---------- poranne powiadomienie ---------- */

  async pushKey(): Promise<string | null> {
    const r = await this.db.from('push_keys').select('public_key').eq('id', 1).maybeSingle()
    if (r.error) throw await this.problem(r)
    return r.data?.public_key ?? null
  }

  async addDevice(s: PushSubscriptionJSON): Promise<void> {
    const r = await this.db.from('push_subs').insert({ endpoint: s.endpoint, p256dh: s.keys?.p256dh, auth: s.keys?.auth })
    if (r.error && r.error.code !== '23505') throw await this.problem(r)
  }

  async removeDevice(endpoint: string): Promise<void> {
    const r = await this.db.from('push_subs').delete().eq('endpoint', endpoint)
    if (r.error) throw await this.problem(r)
  }

  async devices(): Promise<{ endpoint: string; created_at: string }[]> {
    const r = await this.db.from('push_subs').select('endpoint,created_at').order('created_at')
    if (r.error) throw await this.problem(r)
    return r.data
  }

  async sentOn(day: string): Promise<boolean> {
    const r = await this.db.from('mail_log').select('state').eq('date', day).maybeSingle()
    if (r.error) throw await this.problem(r)
    return r.data?.state === 'sent'
  }

  private async problem(r: { status: number; error: { message: string } | null }): Promise<Error> {
    if (!r.status) return new OfflineError()
    if (r.status === 401 || !(await this.loggedIn())) return new LoggedOutError()
    return new Error(r.error?.message)
  }
}
