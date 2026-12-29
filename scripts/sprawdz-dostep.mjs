// Sprawdza prawdziwą bazę oczami obcej osoby: z kluczem publicznym, bez logowania.
// Wypisuje tylko wyniki, nigdy treść.
const url = process.env.VITE_SUPABASE_URL?.replace(/\/+$/, '')
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) {
  console.log('::error::Brak zmiennych VITE_SUPABASE_URL lub VITE_SUPABASE_PUBLISHABLE_KEY.')
  process.exit(1)
}
if (!key.startsWith('sb_publishable_')) {
  console.log('::error::To nie jest klucz publiczny (publishable). Usuń go ze zmiennych.')
  process.exit(1)
}
let bad = 0
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(`${ok ? 'OK ' : 'ŹLE'} ${name}${ok ? '' : ` ${info}`}`) }
const call = (path, init = {}) => fetch(url + path, { ...init, headers: { apikey: key, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000) })
// 42501 = tabela istnieje, ale brak uprawnień. Brak tabeli dałby inny kod, więc nie przejdzie po cichu.
const denied = async (r) => { const code = (await r.json().catch(() => ({})))?.code; return [code === '42501', `(HTTP ${r.status}, kod ${code ?? 'brak'})`] }

for (const t of ['tasks', 'mail_log', 'push_subs', 'push_keys']) check(`obcy nie czyta: ${t}`, ...(await denied(await call(`/rest/v1/${t}?select=*&limit=1`))))
check('obcy nie zapisuje: tasks', ...(await denied(await call('/rest/v1/tasks', { method: 'POST', body: JSON.stringify({ title: 'Test dostępu', due: '2099-01-01' }) }))))
const r = await call('/auth/v1/settings')
const s = await r.json().catch(() => ({}))
check('rejestracja nowych osób wyłączona', s.disable_signup === true, `(HTTP ${r.status})`)
check('logowanie anonimowe wyłączone', s.external?.anonymous_users === false)
process.exit(bad ? 1 : 0)
