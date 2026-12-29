import { describe, expect, it } from 'vitest'
import { addWorkdays, dueText, isWorkday, nextWeekday, plural, today } from '../src/core/dates'
import { parseLine, splitLines } from '../src/core/parse'
import { byPerson, pickFirst, points, search, todayLists } from '../src/core/lists'
import { firstDuePercent, review, reviewText, topNumbers } from '../src/core/stats'
import { toCsv } from '../src/core/csv'
import { closeTask, createTask, defaultCheck, editTask, emptyDraft, moveTask, moveWarning, nudgeTask, nudgeText, PAST, toDraft } from '../src/core/actions'
import type { Task } from '../src/core/types'

const NOW = '2026-12-29' // wtorek
let n = 0
const task = (p: Partial<Task> = {}): Task => ({
  id: `t${++n}`, created_at: '2026-12-01T08:00:00Z', updated_at: '2026-12-01T08:00:00Z', title: 'Oferta testowa', category: 'Inne', type: 'moje', who: 'Ja',
  due: '2027-01-20', due_first: p.due ?? '2027-01-20', priority: 2, next_step: '', start_when: '', measure: '', check_on: null, note: '', status: 'open',
  done_on: null, moves: 0, last_move_on: null, last_move_reason: '', nudges: 0, last_nudge_on: null, ...p,
})
const draft = (p = {}) => ({ ...emptyDraft(), title: 'Oferta testowa', due: '2026-12-30', ...p })
const good = (r: ReturnType<typeof moveTask>) => { if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.task }
const errs = (r: ReturnType<typeof moveTask>) => { if (r.ok) throw new Error('miało się nie zapisać'); return r.errors }

describe('dziś w Warszawie', () => {
  it('liczy datę w strefie Europe/Warsaw, także latem', () => {
    expect(today(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
    expect(today(new Date('2026-12-31T22:30:00Z'))).toBe('2026-12-31')
    expect(today(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-02')
  })
})

describe('rozpoznawanie dat', () => {
  it.each([
    ['Oferta testowa na jutro', 'Oferta testowa', '2026-12-30'],
    ['Dziś zadzwonić do Klient Testowy A', 'zadzwonić do Klient Testowy A', NOW],
    ['raport pojutrze', 'raport', '2026-12-31'],
    ['Umowa do piątku', 'Umowa', '2027-01-01'],
    ['Umowa w środę rano', 'Umowa rano', '2026-12-30'],
    ['Umowa na wtorek', 'Umowa', '2027-01-05'],
    ['umowa piatek', 'umowa', '2027-01-01'],
    ['Budżet 31.12', 'Budżet', '2026-12-31'],
    ['Budżet do 15.01', 'Budżet', '2027-01-15'],
    ['Budżet 29.12', 'Budżet', NOW],
    ['Budżet 28.12', 'Budżet', '2027-12-28'],
    ['Budżet do 15.01.2027.', 'Budżet.', '2027-01-15'],
    ['Budżet 5.1.2027 r.', 'Budżet', '2027-01-05'],
  ])('%s', (line, title, due) => expect(parseLine(line, NOW)).toEqual({ title, due, badDate: null }))

  it('29 lutego bez roku trafia w najbliższy rok przestępny', () => {
    expect(parseLine('Raport 29.02', NOW).due).toBe('2028-02-29')
    expect(parseLine('Raport 29.02', '2028-02-29').due).toBe('2028-02-29')
    expect(parseLine('Raport 29.02', '2028-03-01').due).toBe('2032-02-29')
    expect(parseLine('Raport 29.02', '2097-01-01').due).toBe('2104-02-29')
  })
  it('zgłasza dni, które nie istnieją', () => {
    expect(parseLine('Raport 29.02.2027', NOW)).toEqual({ title: 'Raport 29.02.2027', due: null, badDate: '29.02.2027' })
    expect(parseLine('Raport do 31.04', NOW).badDate).toBe('31.04')
  })
  it('data z przeszłości z rokiem nie jest poprawiana po cichu', () => {
    expect(parseLine('Oferta na 15.01.2026', NOW)).toEqual({ title: 'Oferta na 15.01.2026', due: '2026-01-15', badDate: null })
  })
  it.each(['Rabat 12.10%', 'Dopłata 12.10 zł', 'Wersja 2.5', 'Pozycja 99.50', 'Środki dla zespołu', 'Rozdział 1.12.3', 'Jutrzenka'])('nie widzi daty w: %s', (l) =>
    expect(parseLine(l, NOW)).toEqual({ title: l, due: null, badDate: null }))
  it('każda niepusta linia to osobne zadanie', () => expect(splitLines(' a \r\n\n b\n')).toEqual(['a', 'b']))
  it('dzień tygodnia nigdy nie oznacza dzisiaj', () => {
    expect(nextWeekday(NOW, 2)).toBe('2027-01-05')
    expect(nextWeekday(NOW, 1)).toBe('2027-01-04')
  })
})

describe('dni robocze', () => {
  it('pomija weekendy i polskie święta', () => {
    expect(isWorkday('2027-01-01')).toBe(false)
    expect(isWorkday('2027-01-06')).toBe(false)
    expect(isWorkday('2027-03-29')).toBe(false) // Poniedziałek Wielkanocny
    expect(isWorkday('2027-05-27')).toBe(false) // Boże Ciało
    expect(isWorkday('2026-12-24')).toBe(false)
    expect(isWorkday('2026-12-28')).toBe(true)
    expect(addWorkdays('2026-12-31', 2)).toBe('2027-01-05')
    expect(addWorkdays('2027-01-04', -1)).toBe('2026-12-31')
  })
  it('sprawdzam dzień roboczy przed terminem, ale nie wcześniej niż dziś', () => {
    expect(defaultCheck('2027-01-04', NOW)).toBe('2026-12-31')
    expect(defaultCheck(NOW, NOW)).toBe(NOW)
  })
})

describe('punkty i „Najpierw to”', () => {
  it.each([
    [{ due: '2026-12-28' }, 20 + 26 + 8], [{ due: '2026-10-01' }, 20 + 55 + 8], [{ due: NOW }, 20 + 20 + 8],
    [{ due: '2027-01-01' }, 20 + 12 + 8], [{ due: '2027-01-02' }, 20 + 6 + 8], [{ due: '2027-01-05' }, 20 + 6 + 8], [{ due: '2027-01-06' }, 28],
    [{ type: 'decyzja', priority: 3, moves: 2 }, 30 + 10 + 8], [{ type: 'czekam', priority: 1 }, 10],
  ] as [Partial<Task>, number][])('%o', (p, sum) => expect(points(task(p), NOW)).toBe(sum))

  it('typ czekam wybiera tylko, gdy nie ma innych', () => {
    const late = task({ type: 'czekam', who: 'Jan Przykładowy', due: '2026-12-01', priority: 3 }), mine = task({ priority: 1 })
    expect(pickFirst([late, mine], NOW)).toBe(mine)
    expect(pickFirst([late], NOW)).toBe(late)
    expect(pickFirst([task({ status: 'done' })], NOW)).toBeNull()
  })
  it('przy remisie wygrywa wcześniejszy termin, potem starsze', () => {
    const a = task({ due: '2027-01-01' }), b = task({ due: '2026-12-31' }), c = task({ due: '2026-12-31', created_at: '2026-11-01T08:00:00Z' })
    expect(pickFirst([a, b], NOW)).toBe(b)
    expect(pickFirst([a, b, c], NOW)).toBe(c)
  })
})

describe('listy', () => {
  it('każde zadanie pojawia się najwyżej raz', () => {
    const all = [
      task({ due: '2026-12-20' }), task({ due: '2026-12-27' }), task({ due: NOW }), task({ type: 'czekam', who: 'A', due: '2026-12-27', check_on: '2026-12-26' }),
      task({ type: 'czekam', who: 'A', due: '2026-12-30', check_on: NOW }), task({ type: 'czekam', who: 'A', due: '2027-02-01', check_on: '2026-12-28' }),
      task({ due: '2027-01-05' }), task({ due: '2027-01-06' }), task({ due: NOW, status: 'dropped' }),
    ]
    const l = todayLists(all, NOW)
    const ids = [l.first!, ...l.overdue, ...l.today, ...l.check, ...l.week].map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect([l.overdue.length, l.today.length, l.check.length, l.week.length]).toEqual([2, 1, 2, 1])
  })
  it('u innych: najpierw osoba z największą liczbą zaległych', () => {
    const c = (who: string, due: string) => task({ type: 'czekam', who, due })
    const g = byPerson([c('Anna Testowa', '2027-01-10'), c('Anna Testowa', '2027-01-11'), c('Jan Przykładowy', '2026-12-01'), c('jan przykładowy ', '2027-01-11')], NOW)
    expect(g.map((x) => [x.who, x.tasks.length, x.overdue])).toEqual([['Jan Przykładowy', 2, 1], ['Anna Testowa', 2, 0]])
  })
  it('szuka bez polskich znaków', () => {
    const t = task({ title: 'Zażółć łódź', category: 'Prawne' })
    expect(search([t], 'lodz zazolc', '')).toEqual([t])
    expect(search([t], '', 'Oferty')).toEqual([])
  })
})

describe('procent w pierwszym terminie', () => {
  it('liczy zamknięte w 30 dniach względem pierwszego terminu', () => {
    const d = (done_on: string, due_first: string, p = {}) => task({ status: 'done', done_on, due_first, due: '2027-01-30', ...p })
    expect(firstDuePercent([d(NOW, NOW), d(NOW, '2026-12-28'), d('2026-11-30', '2026-12-01'), d('2026-11-29', '2026-11-01'), task({ status: 'dropped', done_on: NOW })], NOW, 30)).toBe(67)
    expect(firstDuePercent([], NOW, 30)).toBeNull()
  })
  it('przesunięcie nie poprawia wyniku', () => {
    const t = task({ due: '2026-12-28' })
    const m = good(moveTask(t, '2026-12-31', 'Brak danych', NOW))
    expect(m.due_first).toBe('2026-12-28')
    expect(firstDuePercent([closeTask(m, 'done', NOW)], NOW, 30)).toBe(0)
    expect(review([m], NOW).moved).toHaveLength(1)
  })
  it('liczby na górze i tekst rozliczenia', () => {
    const all = [task({ due: '2026-12-20', title: 'Zaległe testowe' }), task({ due: NOW }), task({ type: 'czekam', who: 'A' })]
    expect(topNumbers(all, NOW)).toEqual({ overdue: 1, today: 1, others: 1, percent: null })
    expect(reviewText(all, NOW)).toContain('- Zaległe testowe (Ja, 9 dni)')
  })
})

describe('zapis i zmiana terminu', () => {
  it('nie zapisuje bez terminu, osoby i treści', () => {
    const e = errs(createTask({ ...emptyDraft(), who: ' ' }, NOW, 'x', 's'))
    expect(Object.keys(e).sort()).toEqual(['due', 'title', 'who'])
    expect(errs(createTask(draft({ title: 'a'.repeat(161) }), NOW, 'x', 's')).title).toContain('o 1 zn.')
    expect(errs(createTask(draft({ type: 'czekam' }), NOW, 'x', 's')).who).toBeTruthy()
  })
  it('odrzuca datę z przeszłości', () => {
    expect(errs(createTask(draft({ due: '2025-12-30' }), NOW, 'x', 's')).due).toBe(PAST)
    expect(errs(moveTask(task(), '2026-12-28', 'bo', NOW)).due).toBe(PAST)
    expect(errs(editTask(task(), draft({ due: '2026-12-28' }), '', NOW)).due).toBe(PAST)
  })
  it('nowe zadanie: pierwszy termin i dzień sprawdzenia', () => {
    const t = good(createTask(draft({ type: 'czekam', who: ' Jan Przykładowy ', due: '2027-01-04' }), NOW, 'x', 's'))
    expect([t.due_first, t.check_on, t.who, t.moves]).toEqual(['2027-01-04', '2026-12-31', 'Jan Przykładowy', 0])
  })
  it('przesunięcie wymaga powodu, a po dwóch pokazuje ostrzeżenie', () => {
    let t = task({ due: NOW })
    expect(errs(moveTask(t, '2026-12-30', ' ', NOW)).reason).toBeTruthy()
    expect(errs(moveTask(t, NOW, 'bo', NOW)).due).toBeTruthy()
    t = good(moveTask(t, '2026-12-30', 'bo', NOW))
    expect(moveWarning(t)).toBeNull()
    t = good(moveTask(t, '2026-12-31', 'bo', NOW))
    expect(moveWarning(t)).toBe('Przesunięte już 2 razy. Zrób teraz 15 minut, oddaj komuś albo odpuść świadomie.')
  })
  it('późniejszy termin przez edycję to przesunięcie, wcześniejszy nie', () => {
    const t = task({ due: '2026-12-30' })
    expect(errs(editTask(t, { ...toDraft(t), due: '2027-01-04' }, '', NOW)).reason).toBeTruthy()
    const later = good(editTask(t, { ...toDraft(t), due: '2027-01-04' }, 'bo', NOW))
    expect([later.moves, later.due, later.due_first, later.last_move_reason]).toEqual([1, '2027-01-04', '2026-12-30', 'bo'])
    expect(good(editTask(t, { ...toDraft(t), due: NOW }, '', NOW)).moves).toBe(0)
  })
  it('zaległe zadanie można edytować bez zmiany terminu', () => {
    const t = task({ due: '2026-12-01' })
    expect(good(editTask(t, { ...toDraft(t), note: 'x' }, '', NOW))).toEqual({ ...t, note: 'x' })
  })
  it('monit: licznik, dzień sprawdzenia i treść', () => {
    const t = task({ type: 'czekam', who: 'Jan Przykładowy', due: '2026-12-22' })
    const m = nudgeTask(t, '2026-12-31')
    expect([m.nudges, m.last_nudge_on, m.check_on]).toEqual([1, '2026-12-31', '2027-01-05'])
    const s = nudgeText(t, NOW)
    for (const x of ['Cześć', t.title, 'termin był 22.12', 'środa, 30.12', 'Jan Przykładowy']) expect(s).toContain(x)
  })
})

describe('CSV i odmiana', () => {
  it('ma BOM, średniki i blokuje formuły', () => {
    const s = toCsv([task({ title: '=1+1', note: 'a "b"; c\nd', who: '@x' })])
    expect(s.startsWith('\uFEFF"Zadanie";"Kategoria"')).toBe(true)
    expect(s).toContain(`"'=1+1"`)
    expect(s).toContain(`"'@x"`)
    expect(s).toContain('"a ""b""; c\nd"')
  })
  it('odmienia po polsku', () => {
    expect([1, 2, 5, 12, 22].map((x) => plural(x, 'a', 'b', 'c'))).toEqual(['a', 'b', 'c', 'c', 'b'])
    expect(dueText('2026-12-28', NOW)).toBe('1 dzień po terminie')
    expect(dueText('2027-01-04', NOW)).toBe('poniedziałek, 04.01.2027')
  })
})
