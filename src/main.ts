import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import { canNudge, closeTask, createTask, editTask, emptyDraft, moveTask, nudgeTask, toDraft } from './core/actions'
import { toCsv } from './core/csv'
import { dayName, dueText, plural, shortDate, today } from './core/dates'
import { byPerson, isOpen, search, todayLists } from './core/lists'
import { parseLine, splitLines } from './core/parse'
import { percentText, review, reviewText, topNumbers } from './core/stats'
import { CATEGORIES, type Task } from './core/types'
import type { CloudStore } from './cloud'
import type { DemoStore } from './demo'
import { ConflictError, LoggedOutError, OfflineError, local, type Store } from './store'
import { closeDialog, initDialog, openForm, openMove, openNudge, openText, type FormState } from './ui/dialogs'
import { $, copy, download, h } from './ui/dom'
import { disablePush, enablePush, pushInfo, type PushInfo } from './ui/push'

// Bez adresu bazy aplikacja działa jako wersja pokazowa.
const URL_BASE = import.meta.env.VITE_SUPABASE_URL
const KEY_BASE = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
let demo: DemoStore | null = null
let cloud: CloudStore | null = null
if (URL_BASE && KEY_BASE) cloud = new (await import('./cloud')).CloudStore(URL_BASE, KEY_BASE)
else demo = new (await import('./demo')).DemoStore()
const store: Store = (cloud ?? demo)!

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
    if (e instanceof OfflineError) return 'Brak internetu. Nie zapisałem. Spróbuj ponownie, gdy wróci połączenie.'
    if (e instanceof LoggedOutError) return 'Nie zapisałem, bo sesja wygasła. Skopiuj wpisany tekst, odśwież stronę i zaloguj się.'
    if (e instanceof ConflictError) {
      await load()
      return 'Nie zapisałem, bo to zadanie zmieniono na innym urządzeniu. Wczytałem nową wersję. Otwórz zadanie jeszcze raz.'
    }
    return 'Nie udało się zapisać. Spróbuj ponownie za chwilę.'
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
    mode: 'new', id: crypto.randomUUID(), draft: { ...emptyDraft(), title: p.title, due: p.due ?? '' }, reason: '', typeTouched: false, badDate: p.badDate,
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
      const r = createTask(s.draft, today(now), s.id, now.toISOString())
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

/* ---------- poranne powiadomienie ---------- */

let push: PushInfo | null = null

async function refreshPush() {
  if (!cloud) return
  try { push = await pushInfo(cloud) } catch { return }
  showPush()
}

function showPush() {
  // Na komputerze nie przypominam o włączeniu; ustawienie jest w zakładce Rozliczenie.
  $('missed').hidden = !push?.missed
  $('push-off').hidden = !(push && (push.state === 'wylaczone' || push.state === 'zablokowane') && matchMedia('(display-mode: standalone)').matches)
  $('push-box')?.replaceChildren(...pushBox())
}

async function togglePush() {
  const on = push?.state !== 'wlaczone'
  const error = await (on ? enablePush(cloud!) : disablePush(cloud!))
  await refreshPush()
  toast(error ?? (on ? 'Poranne powiadomienie włączone.' : 'Poranne powiadomienie wyłączone.'))
}

function pushBox(): HTMLElement[] {
  const text = {
    brak: 'Ta przeglądarka nie obsługuje powiadomień. Na iPhonie działają tylko w aplikacji dodanej do ekranu głównego.',
    niegotowe: 'Powiadomienia nie są jeszcze skonfigurowane.',
    zablokowane: 'Telefon blokuje powiadomienia. Włącz je w ustawieniach telefonu: Powiadomienia, Egzekutor.',
    wylaczone: 'Wyłączone na tym urządzeniu.',
    wlaczone: 'Włączone na tym urządzeniu. Przychodzi codziennie około 6:23.',
  }
  if (!push) return [h('p', {}, 'Sprawdzam ustawienie.')]
  const can = push.state === 'wylaczone' || push.state === 'wlaczone'
  return [h('p', {}, text[push.state]), ...(can ? [h('button', { type: 'button', onclick: () => void togglePush() }, push.state === 'wlaczone' ? 'Wyłącz' : 'Włącz')] : [])]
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
    cloud && h('section', {}, h('h2', {}, 'Poranne powiadomienie'), h('div', { id: 'push-box' }, pushBox())),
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
  if (!ready) { toast('Zadania jeszcze się nie wczytały. Tekst zostaje w polu.'); return }
  if (!lines.length) { toast('Najpierw wpisz, co wpadło.'); box.focus(); return }
  setBox('')
  startLine(lines[0]!, lines.slice(1), lines.length)
})
box.addEventListener('input', () => { local.set(KEY_BOX, box.value || null); fitBox() })
box.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $<HTMLFormElement>('capture').requestSubmit() }
})
window.addEventListener('hashchange', () => { if (ready) { render(); window.scrollTo(0, 0) } })
const net = () => { $('offline').hidden = navigator.onLine }
window.addEventListener('online', net)
window.addEventListener('offline', net)

let ready = false

/** Pobiera zadania. Zwraca false, gdy się nie udało. */
async function load(): Promise<boolean> {
  try {
    tasks = await store.list()
    render()
    return true
  } catch (e) {
    if (e instanceof LoggedOutError) showLogin()
    return false
  }
}

const chrome = (on: boolean) => { for (const id of ['top', 'nav']) $(id).hidden = !on; if (!on) for (const id of ['missed', 'push-off']) $(id).hidden = true }

function showLogin() {
  ready = false
  tasks = []
  chrome(false)
  const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', required: true })
  const password = h('input', { id: 'password', type: 'password', autocomplete: 'current-password', required: true })
  const error = h('p', { cls: 'error', role: 'alert' })
  const button = h('button', { type: 'submit', cls: 'solid' }, 'Zaloguj się')
  $('main').replaceChildren(h('form', { cls: 'login', novalidate: true, onsubmit: async (e: Event) => {
    e.preventDefault()
    if (button.disabled) return
    if (!email.value.trim() || !password.value) { error.textContent = 'Wpisz adres i hasło.'; return }
    button.disabled = true
    error.textContent = (await cloud!.login(email.value.trim(), password.value)) ?? ''
    button.disabled = false
    if (!error.textContent) await start()
  } }, h('h1', {}, 'Egzekutor'),
    h('div', { cls: 'field' }, h('label', { for: 'email' }, 'E-mail'), email),
    h('div', { cls: 'field' }, h('label', { for: 'password' }, 'Hasło'), password),
    error, h('div', { cls: 'actions' }, button)))
}

async function start() {
  chrome(true)
  $('logout').hidden = !cloud
  $('demo').hidden = !demo
  setBox(local.get<string>(KEY_BOX) ?? '')
  $('main').replaceChildren(h('p', { cls: 'empty', role: 'status' }, 'Wczytuję zadania.'))
  if (!(await load())) {
    if (!$('top').hidden) $('main').replaceChildren(h('p', { cls: 'empty' }, 'Nie udało się wczytać zadań. Sprawdź internet.'), h('button', { type: 'button', onclick: () => void start() }, 'Spróbuj ponownie'))
    return
  }
  ready = true
  void refreshPush()
  const pending = local.get<Pending>(KEY_FORM)
  if (pending) showNew(pending)
}

$('reset').addEventListener('click', () => { demo?.reset(); void load().then(() => toast('Przykłady przywrócone.')) })
$('push-on').addEventListener('click', () => void togglePush())
$('logout').addEventListener('click', async () => {
  // Wylogowany telefon nie powinien pokazywać treści zadań.
  if (push?.state === 'wlaczone') await disablePush(cloud!)
  push = null
  await cloud?.logout()
  local.set(KEY_BOX, null)
  local.set(KEY_FORM, null)
  showLogin()
})
// Po powrocie do aplikacji pokaż zmiany z innych urządzeń, a po północy nowy dzień.
const idle = () => ready && !$<HTMLDialogElement>('dialog').open && document.activeElement?.id !== 'query'
document.addEventListener('visibilitychange', () => { if (!document.hidden && idle()) { void load(); void refreshPush() } })
setInterval(() => { if (today() !== shownDay && idle()) render() }, 60_000)

if (cloud && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => { /* aplikacja działa też bez tego */ })

initDialog()
net()
if (cloud && !(await cloud.loggedIn())) showLogin()
else await start()
