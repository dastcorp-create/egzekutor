import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { addDays, today } from '../src/core/dates'

// Prawdziwy Postgres w pamięci, z rolami takimi jak w Supabase.
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
const NOW = today()
let db: PGlite

async function as<T = Record<string, unknown>>(role: string, uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [uid])
    await tx.exec(`set local role ${role}`)
    return (await tx.query<T>(sql, params)).rows
  })
}
const add = (uid: string, p: Record<string, unknown> = {}) => {
  const row = { title: 'Oferta testowa', due: addDays(NOW, 5), ...p }
  const k = Object.keys(row)
  return as<Record<string, any>>('authenticated', uid, `insert into tasks (${k}) values (${k.map((_, i) => `$${i + 1}`)}) returning *, due::text, due_first::text, last_move_on::text`, Object.values(row)).then((r) => r[0]!)
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    insert into auth.users values ('${A}'), ('${B}');`)
  const dir = new URL('../supabase/migrations/', import.meta.url)
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))
  await db.exec(`insert into mail_log values ('${A}', '${NOW}', 'sent', now(), 1)`)
}, 30_000)

describe('dostęp do danych', () => {
  it('niezalogowany nic nie widzi i nic nie zapisze', async () => {
    await add(A)
    for (const sql of ['select * from tasks', 'select * from mail_log', `insert into tasks (title, due) values ('x', '${NOW}')`, `update tasks set title = 'x'`, 'delete from tasks'])
      await expect(as('anon', '', sql), sql).rejects.toThrow('permission denied')
  })
  it('zalogowany widzi i zmienia tylko swoje', async () => {
    const mine = await add(A), other = await add(B)
    const seen = await as('authenticated', A, 'select * from tasks')
    expect(seen.map((r) => r.id)).toContain(mine.id)
    expect(seen.every((r) => r.user_id === A)).toBe(true)
    expect(await as('authenticated', A, `update tasks set title = 'x' where id = $1 returning id`, [other.id])).toEqual([])
    await expect(add(A, { user_id: B })).rejects.toThrow('row-level security')
    expect(await as('authenticated', B, 'select * from mail_log')).toEqual([])
    expect(await as('authenticated', A, 'select * from mail_log')).toHaveLength(1)
    await expect(as('authenticated', A, `update mail_log set state = 'failed'`)).rejects.toThrow('permission denied')
  })
  it('nie da się oddać zadania innemu kontu', async () => {
    const t = await add(A)
    const [r] = await as('authenticated', A, 'update tasks set user_id = $1 where id = $2 returning user_id', [B, t.id])
    expect(r!.user_id).toBe(A)
  })
  it('każda tabela ma włączone reguły dostępu', async () => {
    const r = await db.query<{ relname: string }>(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)
    expect(r.rows).toEqual([])
  })
})

describe('powiadomienia', () => {
  const sub = (uid: string, n: string) => as('authenticated', uid, `insert into push_subs (endpoint, p256dh, auth) values ('https://push.example/${n}', '${'k'.repeat(87)}', '${'a'.repeat(22)}')`)
  it('każdy widzi i usuwa tylko swoje urządzenia', async () => {
    await sub(A, 'a'); await sub(B, 'b')
    expect(await as('authenticated', A, 'select endpoint from push_subs')).toEqual([{ endpoint: 'https://push.example/a' }])
    expect(await as('authenticated', A, 'delete from push_subs returning endpoint')).toHaveLength(1)
    expect(await as('service_role', '', 'select endpoint from push_subs')).toEqual([{ endpoint: 'https://push.example/b' }])
    await expect(as('anon', '', 'select * from push_subs')).rejects.toThrow('permission denied')
  })
  it('część prywatna klucza jest poza zasięgiem aplikacji', async () => {
    await as('service_role', '', `insert into push_keys (public_key, private_key) values ('jawny', 'tajny')`)
    expect(await as('authenticated', A, 'select public_key from push_keys')).toEqual([{ public_key: 'jawny' }])
    await expect(as('authenticated', A, 'select private_key from push_keys')).rejects.toThrow('permission denied')
    await expect(as('authenticated', A, 'select * from push_keys')).rejects.toThrow('permission denied')
    await expect(as('anon', '', 'select public_key from push_keys')).rejects.toThrow('permission denied')
  })
})

describe('reguły w bazie', () => {
  it.each([
    [{ title: '  ' }], [{ title: 'a'.repeat(161) }], [{ due: null }], [{ who: ' ' }], [{ type: 'czekam' }], [{ type: 'inne' }], [{ category: 'Obca' }],
    [{ priority: 4 }], [{ due: addDays(NOW, -1) }], [{ status: 'done' }], [{ done_on: NOW }],
  ])('odrzuca %o', async (p) => { await expect(add(A, p)).rejects.toThrow() })

  it('pierwszy termin i liczba przesunięć są poza zasięgiem aplikacji', async () => {
    const t = await add(A, { due_first: addDays(NOW, 90), moves: 7 })
    expect([t.due_first, t.moves]).toEqual([addDays(NOW, 5), 0])
    const move = (due: string, reason: string) => as<Record<string, any>>('authenticated', A,
      `update tasks set due = $1, last_move_reason = $2, due_first = $1, moves = 0 where id = $3 returning due_first::text, moves, last_move_on::text`, [due, reason, t.id])
    await expect(move(addDays(NOW, 9), ' ')).rejects.toThrow('powodu')
    expect(await move(addDays(NOW, 9), 'Brak danych')).toEqual([{ due_first: addDays(NOW, 5), moves: 1, last_move_on: NOW }])
    expect((await move(addDays(NOW, 7), 'x'))[0]!.moves).toBe(1)
    await expect(move(addDays(NOW, -1), 'x')).rejects.toThrow('przeszłości')
  })
  it('zaległe zadanie można zamknąć i przywrócić', async () => {
    const t = await add(A)
    await db.exec(`alter table tasks disable trigger all; update tasks set due = '${addDays(NOW, -3)}' where id = '${t.id}'; alter table tasks enable trigger all`)
    await as('authenticated', A, `update tasks set status = 'done', done_on = $1 where id = $2`, [NOW, t.id])
    const [r] = await as('authenticated', A, `update tasks set status = 'open', done_on = null where id = $1 returning status`, [t.id])
    expect(r!.status).toBe('open')
  })
  it('jeden wpis o mailu na dzień', async () => {
    await expect(as('service_role', '', `insert into mail_log (user_id, date, state) values ('${A}', '${NOW}', 'sending')`)).rejects.toThrow('duplicate key')
  })
})
