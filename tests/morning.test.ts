import { describe, expect, it } from 'vitest'
import { maySend, missedMorning, morning, type LogRow } from '../src/core/morning'
import { run, type Deps, type Sent } from '../src/job/run'
import type { Task } from '../src/core/types'

const NOW = '2026-12-29' // wtorek
let n = 0
const task = (p: Partial<Task> = {}): Task => ({
  id: `m${++n}`, created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:00:00Z', title: 'Oferta testowa', category: 'Inne', type: 'moje', who: 'Ja',
  due: '2027-01-20', due_first: p.due ?? '2027-01-20', priority: 2, next_step: '', start_when: '', measure: '', check_on: null, note: '', status: 'open',
  done_on: null, moves: 0, last_move_on: null, last_move_reason: '', nudges: 0, last_nudge_on: null, ...p,
})

describe('treść powiadomienia', () => {
  it('liczby, najpierw to i sprawy u innych', () => {
    const wait = (who: string, p = {}) => task({ type: 'czekam', who, check_on: NOW, ...p })
    const m = morning([task({ due: '2026-12-27', next_step: 'Otworzyć szablon' }), task({ due: NOW }), wait('Jan Przykładowy'), wait('Jan Przykładowy', { due: '2026-12-20' }), wait('Anna Testowa'), wait('Ewa Zmyślona', { check_on: '2027-01-10' })], NOW, NOW)
    expect(m.title).toBe('2 po terminie, 1 na dziś')
    expect(m.body).toBe('Najpierw: Oferta testowa (2 dni po terminie)\nKrok: Otworzyć szablon\nSprawdź u innych: Jan Przykładowy (2), Anna Testowa')
    expect(m.tag).toBe('poranne-2026-12-29')
  })
  it('bez zadań', () => {
    const m = morning([], NOW, NOW)
    expect(m.title).toBe('Czysto na dziś')
    expect(m.body).toContain('nie wpisujesz')
    expect(morning([task({ status: 'done', done_on: NOW })], NOW, NOW).body).toBe('Nie masz otwartych spraw.')
  })
  it('złośliwy tytuł zostaje zwykłym tekstem, a długi jest skracany', () => {
    expect(morning([task({ title: '<img src=x onerror=alert(1)>' })], NOW, NOW).body).toContain('Najpierw: <img src=x onerror=alert(1)> (')
    expect(morning([task({ title: 'a'.repeat(160) })], NOW, NOW).body.length).toBeLessThan(130)
  })
  it('w poniedziałek dodaje wynik tygodnia', () => {
    const done = task({ status: 'done', done_on: '2026-12-30', due_first: '2026-12-29' })
    expect(morning([done, task()], '2027-01-04', NOW).body).toContain('Ostatnie 7 dni: zrobione 1, w pierwszym terminie 0%')
    expect(morning([done, task()], '2027-01-05', NOW).body).not.toContain('Ostatnie 7 dni')
  })
  it('przypomina, gdy od 3 dni nie ma nowych spraw', () => {
    expect(morning([task({ created_at: '2026-12-26T10:00:00Z' })], NOW, NOW).body).toContain('nie wpisujesz')
    expect(morning([task({ created_at: '2026-12-27T10:00:00Z' })], NOW, NOW).body).not.toContain('nie wpisujesz')
  })
  it('od 45. dnia bez zmian w repozytorium ostrzega o wyłączeniu', () => {
    expect(morning([task()], NOW, '2026-11-15').body).not.toContain('GitHub')
    expect(morning([task()], NOW, '2026-11-14').body).toContain('Za 15 dni GitHub wyłączy')
  })
})

describe('blokada drugiego powiadomienia', () => {
  const at = new Date('2026-12-29T06:23:00Z')
  const row = (state: LogRow['state'], min: number): LogRow => ({ state, updated_at: new Date(at.getTime() - min * 60_000).toISOString() })
  it('decyzja według stanu', () => {
    expect([null, row('sent', 300), row('failed', 1), row('sending', 29), row('sending', 31)].map((r) => maySend(r, at))).toEqual([true, false, true, false, true])
  })

  function world(results: Sent[] = ['ok'], subs = 1) {
    let log: LogRow | null = null, time = at.getTime()
    const sent: string[] = [], dropped: string[] = []
    const d: Deps = {
      now: () => new Date(time), lastCommit: NOW, tasks: async () => [task({ due: '2026-12-20', title: 'Tajny tytuł' })],
      subs: async () => Array.from({ length: subs }, (_, i) => ({ endpoint: `https://e/${i}`, p256dh: '', auth: '' })),
      dropSub: async (s) => { dropped.push(s.endpoint) }, ensureKeys: async () => {},
      send: async (_s, m) => { const r = results.shift() ?? 'ok'; if (r === 'ok') sent.push(m.title); return r },
      log: {
        get: async () => log,
        claim: async (_d, prev) => { if (log?.updated_at !== prev?.updated_at || log?.state !== prev?.state) return false; log = { state: 'sending', updated_at: new Date(time).toISOString() }; return true },
        set: async (_d, state) => { log = { state, updated_at: new Date(time).toISOString() } },
      },
    }
    return { d, sent, dropped, state: () => log?.state, later: (min: number) => { time += min * 60_000 } }
  }

  it('zapasowe uruchomienie nic nie robi po udanym', async () => {
    const w = world()
    expect(await run('normalny', w.d)).not.toContain('Tajny')
    w.later(60)
    expect(await run('normalny', w.d)).toContain('pominięto')
    expect(w.sent).toEqual(['1 po terminie'])
  })
  it('dwa równoczesne uruchomienia wysyłają raz', async () => {
    const w = world()
    await Promise.all([run('normalny', w.d), run('normalny', w.d)])
    expect(w.sent).toHaveLength(1)
  })
  it('po błędzie kończy na czerwono, a zapas próbuje ponownie', async () => {
    const w = world(['error'])
    await expect(run('normalny', w.d)).rejects.toThrow('nic nie dotarło')
    expect(w.state()).toBe('failed')
    await run('normalny', w.d)
    expect([w.state(), w.sent.length]).toEqual(['sent', 1])
  })
  it('wygasłe urządzenie jest usuwane, brak urządzeń to błąd', async () => {
    const w = world(['gone', 'ok'], 2)
    await run('normalny', w.d)
    expect(w.dropped).toEqual(['https://e/0'])
    await expect(run('normalny', world([], 0).d)).rejects.toThrow('żadne urządzenie')
  })
  it('podgląd nic nie wysyła, test nie blokuje normalnego', async () => {
    const w = world()
    await run('podglad', w.d)
    expect([w.sent.length, w.state()]).toEqual([0, undefined])
    await run('test', w.d)
    expect([w.sent, w.state()]).toEqual([['TEST: 1 po terminie'], undefined])
    await run('normalny', w.d)
    expect(w.sent).toHaveLength(2)
  })
})

it('ostrzeżenie w aplikacji: od 8:00, nie w dniu włączenia', () => {
  const eight = new Date('2026-12-29T07:00:00Z'), before = new Date('2026-12-29T06:59:00Z')
  expect([missedMorning(false, '2026-12-28', eight), missedMorning(false, '2026-12-28', before), missedMorning(true, '2026-12-28', eight), missedMorning(false, NOW, eight), missedMorning(false, null, eight)])
    .toEqual([true, false, false, false, false])
})
