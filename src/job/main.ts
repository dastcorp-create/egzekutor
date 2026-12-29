import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { generateVAPIDKeys, sendNotification } from 'web-push'
import { today } from '../core/dates'
import type { LogRow } from '../core/morning'
import type { Task } from '../core/types'
import { run, type Deps, type Mode, type Sub } from './run'

const need = (k: string): string => {
  const v = process.env[k]?.trim()
  if (!v) throw new Error(`brak ustawienia ${k}`)
  return v
}

// Komunikaty błędów z zewnątrz mogą zawierać treść, więc do logu trafia tylko kod.
const check = <T extends { error: { code?: string } | null; status: number }>(what: string, r: T): T => {
  if (r.error) throw new Error(`baza, ${what}: HTTP ${r.status}, kod ${r.error.code || 'brak'}`)
  return r
}

async function main() {
  const mode = (process.env.TRYB || 'normalny') as Mode
  if (!['normalny', 'podglad', 'test'].includes(mode)) throw new Error('nieznany tryb')
  const user = need('APP_USER_ID')
  if (!/^[0-9a-f-]{36}$/i.test(user)) throw new Error('APP_USER_ID nie wygląda jak identyfikator użytkownika')
  const key = need('SUPABASE_SECRET_KEY')
  if (!key.startsWith('sb_secret_')) throw new Error('SUPABASE_SECRET_KEY musi zaczynać się od sb_secret_')
  const [owner, repo] = need('GITHUB_REPOSITORY').split('/')

  const db = createClient(need('SUPABASE_URL'), key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (i, init) => fetch(i, { ...init, signal: AbortSignal.timeout(20_000) }) },
  })
  let vapid = { subject: `https://${owner}.github.io/${repo}/`, publicKey: '', privateKey: '' }

  const deps: Deps = {
    now: () => new Date(),
    lastCommit: today(new Date(Number(execFileSync('git', ['log', '-1', '--format=%ct'], { encoding: 'utf8' })) * 1000)),
    async ensureKeys() {
      const read = async () => check('klucze', await db.from('push_keys').select('public_key,private_key').eq('id', 1).maybeSingle()).data
      let k = await read()
      if (!k) {
        const n = generateVAPIDKeys()
        const r = await db.from('push_keys').insert({ id: 1, public_key: n.publicKey, private_key: n.privateKey })
        if (r.error?.code !== '23505') check('zapis kluczy', r)
        k = await read()
      }
      vapid = { ...vapid, publicKey: k!.public_key, privateKey: k!.private_key }
    },
    async tasks() {
      const all: Task[] = []
      for (;;) {
        const { data } = check('zadania', await db.from('tasks').select('*').eq('user_id', user).order('id').range(all.length, all.length + 999))
        all.push(...(data as Task[]))
        if (data!.length < 1000) return all
      }
    },
    async subs() {
      return check('urządzenia', await db.from('push_subs').select('endpoint,p256dh,auth').eq('user_id', user)).data as Sub[]
    },
    async dropSub(s) { check('usunięcie urządzenia', await db.from('push_subs').delete().eq('user_id', user).eq('endpoint', s.endpoint)) },
    async send(s, m) {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m),
          { vapidDetails: vapid, TTL: 12 * 3600, urgency: 'high', timeout: 20_000 })
        return 'ok'
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        console.log(`urządzenie odrzuciło powiadomienie: HTTP ${code ?? 'brak odpowiedzi'}`)
        return code === 404 || code === 410 ? 'gone' : 'error'
      }
    },
    log: {
      async get(day) { return check('dziennik', await db.from('mail_log').select('state,updated_at').eq('user_id', user).eq('date', day).maybeSingle()).data as LogRow | null },
      async claim(day, prev, overdue) {
        const row = { state: 'sending', overdue, updated_at: new Date().toISOString() }
        if (!prev) {
          const r = await db.from('mail_log').insert({ user_id: user, date: day, ...row })
          if (r.error?.code === '23505') return false
          check('dziennik', r)
          return true
        }
        const r = check('dziennik', await db.from('mail_log').update(row).eq('user_id', user).eq('date', day).eq('state', prev.state).eq('updated_at', prev.updated_at).select('date'))
        return r.data!.length === 1
      },
      async set(day, state) { check('dziennik', await db.from('mail_log').update({ state, updated_at: new Date().toISOString() }).eq('user_id', user).eq('date', day)) },
    },
  }
  console.log(await run(mode, deps))
}

main().catch((e: unknown) => {
  console.log(`::error::Poranne powiadomienie: ${e instanceof Error ? e.message : 'nieznany błąd'}`)
  process.exit(1)
})
