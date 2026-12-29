import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import { canNudge, closeTask, createTask, editTask, emptyDraft, moveTask, nudgeTask, toDraft } from './core/actions'
import { toCsv } from './core/csv'
import { dayName, dueText, plural, shortDate, today } from './core/dates'
import { byPerson, isOpen, search, todayLists } from './core/lists'
import { parseLine, splitLines } from './core/parse'
import { percentText, review, reviewText, topNumbers } from './core/stats'
import { CATEGORIES, type Task } from './core/types'
import { DemoStore } from './demo'
import { OfflineError, local } from './store'
import { closeDialog, initDialog, openForm, openMove, openNudge, openText, type FormState } from './ui/dialogs'
import { $, copy, download, h } from './ui/dom'

const store = new DemoStore()
const TABS = [['dzis', 'Dziś'], ['wszystkie', 'Wszystkie'], ['u-innych', 'U innych'], ['rozliczenie', 'Rozliczenie']] as const
const KEY_BOX = 'egzekutor-pole'
const KEY_FORM = 'egzekutor-formularz'

interface Pending { form: FormState; line: string; rest: string[]; total: number }

let tasks: Task[] = []
let shownDay = today()
const filter = { query: '', category: '' }
const box = $<HTMLTextAreaElement>('box')

/* ---------- zapis ---------- */

/** Zapisuje zadanie. Zwraca null, gdy się udało, albo komunikat błędu. */
async function save(task: Task): Promise<string | null> {
  try {
    const saved = await store.save(task)
    tasks = tasks.some((t) => t.id === saved.id) ? tasks.map((t) => (t.id === saved.id ? saved : t)) : [...tasks, saved]
    render()
    return null
  } catch (e) {
    return e instanceof OfflineError ? 'Brak internetu. Nie zapisałem. Spróbuj ponownie, gdy wróci połączenie.' : 'Nie udało się zapisać. Spróbuj ponownie za chwilę.'
  }
}

let toastTimer = 0
function toast(text: string, undo?: () => void) {
  clearTimeout(toastTimer)
  const el = $('toast')
  const button = undo && h('button', { type: 'button', onclick: () => { hide(); undo() } }, 'Cofnij')
  const hide = () => { clearTimeout(toastTimer); el.hidden = true; el.replaceChildren() }
  el.replaceChildren(h('span', {}, text), button ?? '')
  el.hidden = false
  button?.focus({ preventScroll: true })
  toastTimer = window.setTimeout(() => { const had = el.contains(document.activeElement); hide(); if (had) $('main').focus({ preventScroll: true }) }, 8000)
}

async function finish(t: Task, status: 'done' | 'dropped') {
  const error = await save(closeTask(t, status, today()))
  if (error) return toast(error)
  toast(`${status === 'done' ? 'Zrobione' : 'Odpuszczone'}: ${t.title}`, async () => {
    const e = await save(t)
    toast(e ?? 'Cofnięte.')
  })
}

/* ---------- dodawanie ---------- */

function fitBox() {
  box.style.height = 'auto'
  box.style.height = `${Math.min(box.scrollHeight + 2, 160)}px`
}

function setBox(text: string) {
  box.value = text
  local.set(KEY_BOX, text || null)
  fitBox()
}

function startLine(line: string, rest: string[], total: number) {
  const p = parseLine(line, today())
  const form: FormState = {
    mode: 'new', draft: { ...emptyDraft(), title: p.title, due: p.due ?? '' }, reason: '', typeTouched: false, badDate: p.badDate,
    step: total > 1 ? `${total - rest.length} z ${total}` : '',
  }
  showNew({ form, line, rest, total })
}

const people = () => [...new Set(tasks.map((t) => t.who))].sort((a, b) => a.localeCompare(b, 'pl'))

function showNew(p: Pending) {
  openForm(p.form, {
    people: people(),
    changed: () => local.set(KEY_FORM, p),
    async submit(s) {
      const now = new Date()
      const r = createTask(s.draft, today(now), crypto.randomUUID(), now.toISOString())
      if (!r.ok) return { errors: r.errors }
      const message = await save(r.task)
      if (message) return { message }
      local.set(KEY_FORM, null)
      closeDialog()
      if (p.rest.length) startLine(p.rest[0]!, p.rest.slice(1), p.total)
      else { toast(p.total > 1 ? 'Zapisane wszystkie.' : `Zapisane: ${r.task.title}`); box.focus({ preventScroll: true }) }
      return null
    },
    cancel() {
      // Niezapisane linie wracają do pola, żeby nic nie zginęło.
      local.set(KEY_FORM, null)
      setBox([p.line, ...p.rest, ...splitLines(box.value)].join('\n'))
      box.focus()
    },
  })
}

function showEdit(t: Task) {
  openForm({ mode: 'edit', id: t.id, draft: toDraft(t), reason: '', typeTouched: false }, {
    people: people(), original: t, changed: () => {}, cancel: () => {},
    async submit(s) {
      const r = editTask(t, s.draft, s.reason, today())
      if (!r.ok) return { errors: r.errors }
      const message = await save(r.task)
      if (message) return { message }
      closeDialog()
      toast('Zapisane.')
      return null
    },
  })
}

function showMove(t: Task) {
  openMove(t, async (due, reason) => {
    const r = moveTask(t, due, reason, today())
    if (!r.ok) return r
    const error = await save(r.task)
    if (error) return error
    closeDialog()
    toast(`Nowy termin: ${dueText(due, today())}.`)
    return null
  })
}

function showNudge(t: Task) {
  openNudge(t, async () => {
    const next = nudgeTask(t, today())
    const error = await save(next)
    if (error) return `Tekst skopiowany, ale nie policzyłem monitu. ${error}`
    closeDialog()
    toast(`Skopiowane. Sprawdzisz ${dueText(next.check_on!, today())}.`)
    return null
  })
}

/* ---------- widoki ---------- */

const act = (label: string, t: Task, f: (t: Task) => void, cls?: string) =>
  h('button', { type: 'button', cls, 'aria-label': `${label}: ${t.title}`, onclick: () => f(t) }, label)

const buttons = (t: Task) => h('div', { cls: 'actions' },
  act('Zrobione', t, (x) => void finish(x, 'done'), 'solid'),
  canNudge(t) && act('Monit', t, showNudge), act('Przesuń', t, showMove), act('Odpuść', t, (x) => void finish(x, 'dropped')), act('Edytuj', t, showEdit))

function meta(t: Task) {
  const now = today()
  const bits = [t.who, t.category]
  if (t.type === 'decyzja') bits.push('decyzja')
  if (t.priority === 3) bits.push('priorytet wysoki')
  if (t.moves) bits.push(`przesunięte ${t.moves} ${t.moves === 1 ? 'raz' : 'razy'}`)
  if (t.nudges) bits.push(`${t.nudges} ${plural(t.nudges, 'monit', 'monity', 'monitów')}`)
  const when = isOpen(t) ? dueText(t.due, now) : `${t.status === 'done' ? 'zrobione' : 'odpuszczone'} ${shortDate(t.done_on!, now)}`
  return h('p', { cls: 'meta' }, h('b', { cls: isOpen(t) && t.due < now ? 'late' : '' }, when), ` · ${bits.join(' · ')}`)
}

const row = (t: Task) => h('li', { cls: isOpen(t) ? '' : 'closed' }, h('div', {}, h('h3', {}, t.title), meta(t), t.next_step && isOpen(t) && h('p', { cls: 'step' }, t.next_step)), isOpen(t) && buttons(t))

const section = (title: string, list: Task[], note = '') => list.length > 0 && h('section', {}, h('h2', {}, title, h('span', {}, note || String(list.length))), h('ul', {}, list.map(row)))

function viewToday() {
  const l = todayLists(tasks, today())
  if (!l.first) return [h('p', { cls: 'empty' }, 'Czysto. Nie masz żadnych otwartych spraw. Wpisz u góry, co wpadło.')]
  const t = l.first
  return [
    h('section', { cls: 'first', 'aria-labelledby': 'first' }, h('h2', { id: 'first' }, 'Najpierw to'), h('h3', {}, t.title),
      h('p', { cls: 'step' }, t.next_step ? `Pierwszy krok: ${t.next_step}` : 'Nie ma pierwszego kroku. Dopisz, od czego zaczniesz.'), t.start_when && h('p', {}, `Zaczynam: ${t.start_when}`), meta(t), buttons(t)),
    section('Po terminie', l.overdue), section('Na dziś', l.today), section('Sprawdź u innych', l.check), section('Najbliższe 7 dni', l.week),
  ]
}

function viewAll() {
  const out = h('div', { id: 'results', 'aria-live': 'polite' })
  const paint = () => {
    const found = search(tasks, filter.query, filter.category)
    const open = found.filter(isOpen), closed = found.filter((t) => !isOpen(t))
    out.replaceChildren(...[section('Otwarte', open), section('Zamknięte', closed), !found.length && h('p', { cls: 'empty' }, 'Nic nie pasuje. Zmień szukane słowo albo kategorię.')].filter((x): x is HTMLElement => !!x))
  }
  paint()
  return [h('div', { cls: 'filters' },
    h('div', {}, h('label', { for: 'query' }, 'Szukaj'), h('input', { id: 'query', type: 'search', value: filter.query, oninput: (e: Event) => { filter.query = (e.target as HTMLInputElement).value; paint() } })),
    h('div', {}, h('label', { for: 'category' }, 'Kategoria'), h('select', { id: 'category', onchange: (e: Event) => { filter.category = (e.target as HTMLSelectElement).value; paint() } },
      h('option', { value: '' }, 'Wszystkie'), CATEGORIES.map((c) => h('option', { value: c, selected: c === filter.category }, c))))), out]
}

function viewOthers() {
  const groups = byPerson(tasks, today())
  if (!groups.length) return [h('p', { cls: 'empty' }, 'Nikt nie jest Ci nic winien. Sprawy typu „czekam” pojawią się tutaj.')]
  return groups.map((g) => section(g.who, g.tasks, g.overdue ? `${g.overdue} po terminie z ${g.tasks.length}` : String(g.tasks.length)))
}

function viewReview() {
  const now = today(), r = review(tasks, now)
  const nums: [string, string][] = [['Zrobione w 7 dni', String(r.done.length)], ['W pierwszym terminie, 30 dni', percentText(r.percent)], ['Wisi po terminie', String(r.overdue.length)], ['Przesunięte w 7 dni', String(r.moved.length)]]
  return [
    h('dl', { cls: 'big' }, nums.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    h('div', { cls: 'actions' },
      h('button', { type: 'button', cls: 'solid', onclick: async () => {
        const text = reviewText(tasks, today())
        if (await copy(text)) toast('Rozliczenie skopiowane.')
        else openText('Rozliczenie', text)
      } }, 'Kopiuj rozliczenie'),
      h('button', { type: 'button', onclick: async () => {
        try { await download(`egzekutor-${today()}.csv`, toCsv(tasks)) } catch { toast('Nie udało się pobrać pliku.') }
      } }, 'Pobierz CSV')),
    section('Zrobione w 7 dni', r.done), section('Wisi po terminie', r.overdue),
  ]
}

const VIEWS = { dzis: viewToday, wszystkie: viewAll, 'u-innych': viewOthers, rozliczenie: viewReview }
const current = () => TABS.find(([k]) => k === location.hash.slice(1))?.[0] ?? 'dzis'

function render() {
  const now = today(), n = topNumbers(tasks, now), tab = current()
  shownDay = now
  const top: [string, string][] = [['po terminie', String(n.overdue)], ['na dziś', String(n.today)], ['u innych', String(n.others)], ['w 1. terminie', percentText(n.percent)]]
  $('numbers').replaceChildren(...top.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))))
  $('tabs').replaceChildren(...TABS.map(([k, t]) => h('a', { href: `#${k}`, 'aria-current': k === tab ? 'page' : undefined }, t)))
  $('main').replaceChildren(h('p', { cls: 'date' }, `${dayName(now)}, ${shortDate(now, now)}`), ...VIEWS[tab]().filter((x): x is HTMLElement => !!x))
}

/* ---------- start ---------- */

$('capture').addEventListener('submit', (e) => {
  e.preventDefault()
  const lines = splitLines(box.value)
  if (!lines.length) { toast('Najpierw wpisz, co wpadło.'); box.focus(); return }
  setBox('')
  startLine(lines[0]!, lines.slice(1), lines.length)
})
box.addEventListener('input', () => { local.set(KEY_BOX, box.value || null); fitBox() })
box.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $<HTMLFormElement>('capture').requestSubmit() }
})
$('reset').addEventListener('click', async () => { store.reset(); tasks = await store.list(); render(); toast('Przykłady przywrócone.') })
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0) })
const net = () => { $('offline').hidden = navigator.onLine }
window.addEventListener('online', net)
window.addEventListener('offline', net)
// Aplikacja otwarta przez noc ma rano pokazać nowy dzień.
const newDay = () => { if (today() !== shownDay && !$<HTMLDialogElement>('dialog').open) render() }
document.addEventListener('visibilitychange', newDay)
setInterval(newDay, 60_000)

initDialog()
net()
tasks = await store.list()
render()
setBox(local.get<string>(KEY_BOX) ?? '')
const pending = local.get<Pending>(KEY_FORM)
if (pending) showNew(pending)
