import { canNudge, defaultCheck, moveWarning, nudgeText, type Errors, type Result } from '../core/actions'
import { addDays, dueText, isDay, nextWeekday, shortDate, today } from '../core/dates'
import { CATEGORIES, ME, type Day, type Draft, type Task } from '../core/types'
import { $, copy, h } from './dom'

const dialog = () => $<HTMLDialogElement>('dialog')
let onCancel: (() => void) | null = null

export function closeDialog() {
  onCancel = null
  dialog().close()
}

export function initDialog() {
  dialog().addEventListener('cancel', (e) => {
    e.preventDefault()
    const f = onCancel
    closeDialog()
    f?.()
  })
}

function open(title: string, body: (Node | null)[], cancel?: () => void) {
  onCancel = cancel ?? null
  dialog().replaceChildren(h('h2', { id: 'dialog-title', tabindex: '-1' }, title), ...body.filter((x): x is Node => !!x))
  if (!dialog().open) dialog().showModal()
  dialog().scrollTop = 0
}

const cancelButton = (label = 'Anuluj') => h('button', { type: 'button', onclick: () => { const f = onCancel; closeDialog(); f?.() } }, label)

function field(name: string, label: string, control: HTMLElement, extra?: Node) {
  control.id = `f-${name}`
  control.setAttribute('aria-describedby', `e-${name}`)
  return h('div', { cls: 'field' }, h('label', { for: control.id }, label), extra, control, h('p', { cls: 'error', id: `e-${name}` }))
}

/** Pokazuje błędy przy polach i ustawia kursor na pierwszym z nich. */
function showErrors(errors: Errors) {
  let first: HTMLElement | null = null
  for (const p of dialog().querySelectorAll<HTMLElement>('.error')) {
    const name = p.id.slice(2)
    const msg = errors[name as keyof Errors] ?? ''
    p.textContent = msg
    const el = $(`f-${name}`)
    el?.toggleAttribute('aria-invalid', false)
    if (msg && el) {
      el.setAttribute('aria-invalid', 'true')
      const more = el.closest('details')
      if (more) more.open = true
      first ??= el
    }
  }
  first?.focus()
}

function general(msg: string) { $('form-error').textContent = msg }
const generalError = () => h('p', { cls: 'error', id: 'form-error', role: 'alert' })

function dateField(name: string, label: string, value: Day, change: (d: Day) => void) {
  const now = today()
  const input = h('input', { type: 'date', value })
  const say = h('span', { cls: 'say' })
  const picks: [string, Day][] = [['Dziś', now], ['Jutro', addDays(now, 1)], ['Piątek', nextWeekday(now, 5)], ['Za tydzień', addDays(now, 7)]]
  const buttons = picks.map(([t, d]) => h('button', { type: 'button', onclick: () => { input.value = d; update() } }, t))
  const paint = () => {
    say.textContent = isDay(input.value) ? dueText(input.value, today()) : ''
    let hit = false
    buttons.forEach((b, i) => { const on = !hit && picks[i]![1] === input.value; hit ||= on; b.setAttribute('aria-pressed', String(on)) })
  }
  const update = () => { paint(); change(input.value) }
  input.addEventListener('input', update)
  paint()
  return field(name, label, input, h('div', { cls: 'picks', role: 'group', 'aria-label': 'Szybki termin' }, buttons, say))
}

export interface FormState { mode: 'new' | 'edit'; id?: string; draft: Draft; reason: string; typeTouched: boolean; badDate?: string | null; step?: string }

export interface FormHooks {
  people: string[]
  original?: Task
  changed(s: FormState): void
  submit(s: FormState): Promise<{ errors?: Errors; message?: string } | null>
  cancel(): void
}

export function openForm(s: FormState, hooks: FormHooks) {
  const d = s.draft
  const text = (k: 'title' | 'next_step' | 'start_when' | 'measure' | 'who') =>
    h('input', { type: 'text', value: d[k], autocomplete: 'off', oninput: (e: Event) => { d[k] = (e.target as HTMLInputElement).value; hooks.changed(s) } })
  const select = (k: 'category' | 'type' | 'priority', opts: [string, string][]) =>
    h('select', { onchange: (e: Event) => {
      const v = (e.target as HTMLSelectElement).value
      Object.assign(d, { [k]: k === 'priority' ? Number(v) : v })
      if (k === 'type') s.typeTouched = true
      sync()
    } }, opts.map(([v, t]) => h('option', { value: v, selected: String(d[k]) === v }, t)))

  const who = text('who')
  who.setAttribute('list', 'people')
  who.addEventListener('focus', () => who.select())
  who.addEventListener('input', () => {
    // Inna osoba niż „Ja” oznacza, że czekam. Własny wybór typu ma pierwszeństwo.
    if (!s.typeTouched && d.type !== 'decyzja') d.type = who.value.trim().toLocaleLowerCase('pl') === ME.toLocaleLowerCase('pl') || !who.value.trim() ? 'moje' : 'czekam'
    sync()
  })
  const type = select('type', [['moje', 'moje (robię ja)'], ['czekam', 'czekam (robi ktoś inny)'], ['decyzja', 'decyzja (muszę rozstrzygnąć)']])
  const check = h('input', { type: 'date', value: d.check_on, oninput: (e: Event) => { d.check_on = (e.target as HTMLInputElement).value; hooks.changed(s) } })
  const checkHint = h('span', { cls: 'say' })
  const note = h('textarea', { rows: '3', value: d.note, oninput: (e: Event) => { d.note = (e.target as HTMLTextAreaElement).value; hooks.changed(s) } })
  const reason = h('input', { type: 'text', value: s.reason, autocomplete: 'off', oninput: (e: Event) => { s.reason = (e.target as HTMLInputElement).value; hooks.changed(s) } })
  const reasonField = field('reason', 'Dlaczego później? To liczy się jako przesunięcie.', reason)
  const save = h('button', { type: 'submit', cls: 'solid' }, 'Zapisz')

  function sync() {
    type.value = d.type
    checkHint.textContent = d.type === 'czekam' && !d.check_on && isDay(d.due) ? `Puste pole oznacza ${shortDate(defaultCheck(d.due, today()), today())}.` : ''
    reasonField.hidden = !(hooks.original && d.due > hooks.original.due)
    hooks.changed(s)
  }

  const form = h('form', { novalidate: true, onsubmit: async (e: Event) => {
    e.preventDefault()
    if (save.disabled) return
    save.disabled = true
    general('')
    const r = await hooks.submit(s)
    save.disabled = false
    if (!r) return
    showErrors(r.errors ?? {})
    general(r.message ?? '')
  } },
    field('title', 'Zadanie', text('title')),
    field('who', 'Kto trzyma piłkę', who),
    dateField('due', 'Termin', d.due, (v) => { d.due = v; sync() }),
    reasonField,
    field('next_step', 'Pierwszy krok na 15 minut', text('next_step')),
    field('measure', 'Po czym poznam, że zrobione', text('measure')),
    h('details', {}, h('summary', {}, 'Więcej'),
      field('type', 'Typ', type),
      field('priority', 'Priorytet', select('priority', [['3', 'wysoki'], ['2', 'średni'], ['1', 'niski']])),
      field('category', 'Kategoria', select('category', CATEGORIES.map((c) => [c, c]))),
      field('start_when', 'Kiedy i gdzie zaczynam', text('start_when')),
      field('check_on', 'Kiedy sprawdzam', check, checkHint),
      field('note', 'Notatka', note)),
    h('datalist', { id: 'people' }, hooks.people.map((p) => h('option', { value: p }))),
    generalError(),
    h('div', { cls: 'actions' }, save, cancelButton()))

  open(s.mode === 'edit' ? 'Edytuj zadanie' : s.step ? `Nowe zadanie ${s.step}` : 'Nowe zadanie', [form], hooks.cancel)
  sync()
  if (s.badDate) showErrors({ due: `Dzień ${s.badDate} nie istnieje. Wybierz termin.` })
  else if (d.due && d.due < today() && s.mode === 'new') showErrors({ due: 'Ta data już minęła. Sprawdź rok.' })
  else if (s.mode === 'new' && d.title && d.due) save.focus()
  else $('dialog-title').focus()
}

export function openMove(t: Task, submit: (due: Day, reason: string) => Promise<Result | string | null>) {
  let due = ''
  const reason = h('input', { type: 'text', autocomplete: 'off' })
  const warning = moveWarning(t)
  const save = h('button', { type: 'submit', cls: 'solid' }, 'Przesuń')
  open('Przesuń termin', [h('form', { novalidate: true, onsubmit: async (e: Event) => {
    e.preventDefault()
    if (save.disabled) return
    save.disabled = true
    general('')
    const r = await submit(due, reason.value)
    save.disabled = false
    if (typeof r === 'string') general(r)
    else if (r && !r.ok) showErrors(r.errors)
  } },
    h('p', { cls: 'about' }, t.title, h('br'), `Obecny termin: ${dueText(t.due, today())}`),
    warning && h('p', { cls: 'warning', role: 'alert' }, warning),
    dateField('due', 'Nowy termin', '', (v) => { due = v }),
    field('reason', 'Dlaczego? Jedno zdanie.', reason),
    generalError(),
    h('div', { cls: 'actions' }, save, cancelButton()))])
  $('dialog-title').focus()
}

export function openNudge(t: Task, copied: () => Promise<string | null>) {
  if (!canNudge(t)) return
  const area = h('textarea', { id: 'nudge', rows: '10', value: nudgeText(t, today()) })
  const button = h('button', { type: 'button', cls: 'solid', onclick: async () => {
    general('')
    button.disabled = true
    if (!(await copy(area.value, area))) general('Nie udało się skopiować. Zaznacz tekst i skopiuj go ręcznie. Monit nie został policzony.')
    else general((await copied()) ?? '')
    button.disabled = false
  } }, 'Kopiuj monit')
  open(`Monit: ${t.who}`, [
    h('label', { for: 'nudge' }, 'Możesz poprawić tekst przed skopiowaniem. Aplikacja sama nic nie wysyła.'), area, generalError(),
    h('div', { cls: 'actions' }, button, cancelButton('Zamknij'))])
  button.focus()
}

export function openText(title: string, text: string) {
  const area = h('textarea', { id: 'plain', rows: '12', value: text })
  open(title, [h('label', { for: 'plain' }, 'Przeglądarka nie pozwoliła skopiować. Zaznacz i skopiuj ręcznie.'), area, h('div', { cls: 'actions' }, cancelButton('Zamknij'))])
  area.select()
}

