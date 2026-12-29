import { addDays, makeDay, nextWeekday } from './dates'
import type { Day } from './types'

export interface Parsed {
  title: string
  due: Day | null
  /** Zapis wygląda jak data, ale taki dzień nie istnieje (np. 31.02). */
  badDate: string | null
}

const PRE = String.raw`(?<![\p{L}\p{N}])(?:(?:na|do|w|we)\s+)?`
const END = String.raw`(?![\p{L}\p{N}])`

const WORDS: [string, (t: Day) => Day][] = [
  ['dziś|dzis|dzisiaj', (t) => t],
  ['jutro|jutra', (t) => addDays(t, 1)],
  ['pojutrze', (t) => addDays(t, 2)],
  ['poniedziałek|poniedziałku|poniedzialek|poniedzialku', (t) => nextWeekday(t, 1)],
  ['wtorek|wtorku', (t) => nextWeekday(t, 2)],
  ['środa|środę|środy|sroda|srode|srody', (t) => nextWeekday(t, 3)],
  ['czwartek|czwartku', (t) => nextWeekday(t, 4)],
  ['piątek|piątku|piatek|piatku', (t) => nextWeekday(t, 5)],
  ['sobota|sobotę|soboty|sobote', (t) => nextWeekday(t, 6)],
  ['niedziela|niedzielę|niedzieli|niedziele', (t) => nextWeekday(t, 0)],
]
const RULES = WORDS.map(([w, f]) => [new RegExp(`${PRE}(?:${w})${END}`, 'iu'), f] as const)

// Kwoty i procenty (12.50 zł, 12.10%) to nie daty.
const NUM = new RegExp(
  String.raw`(?<![\p{L}\p{N}.,])(?:(?:na|do|w)\s+)?(?<![\p{N}.,])(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?(?![\p{L}\p{N}%]|[.,]\d|\s?(?:%|zł|pln|eur|euro|usd|tys|mln|kg|pkt))(?:\s?r\.)?`,
  'giu',
)

interface Hit { at: number; len: number; due: Day | null; text: string }

function numeric(line: string, t: Day): Hit | null {
  for (const m of line.matchAll(NUM)) {
    const d = +m[1]!, mo = +m[2]!
    if (d < 1 || d > 31 || mo < 1 || mo > 12) continue
    if (!m[3] && m[2]!.length < 2) continue
    let due: Day | null = null
    if (m[3]) due = makeDay(+m[3], mo, d)
    else {
      // Najbliższy rok, w którym ten dzień istnieje i jeszcze nie minął (29.02 bywa co 4, a czasem co 8 lat).
      const y = +t.slice(0, 4)
      for (let i = 0; i <= 8 && !due; i++) {
        const c = makeDay(y + i, mo, d)
        if (c && c >= t) due = c
      }
    }
    return { at: m.index, len: m[0].length, due, text: m[0].replace(/^\D+/, '') }
  }
  return null
}

const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')

/** Czyta jedną linię: wyjmuje pierwszą datę, reszta to treść zadania. */
export function parseLine(line: string, t: Day): Parsed {
  const hits: Hit[] = []
  const n = numeric(line, t)
  if (n) hits.push(n)
  for (const [re, f] of RULES) {
    const m = re.exec(line)
    if (m) hits.push({ at: m.index, len: m[0].length, due: f(t), text: m[0] })
  }
  const hit = hits.sort((a, b) => a.at - b.at)[0]
  const whole = tidy(line)
  if (!hit) return { title: whole, due: null, badDate: null }
  if (!hit.due) return { title: whole, due: null, badDate: hit.text }
  // Data z przeszłości: zostaw tekst bez zmian, formularz poprosi o sprawdzenie roku.
  if (hit.due < t) return { title: whole, due: hit.due, badDate: null }
  return { title: tidy(`${line.slice(0, hit.at)} ${line.slice(hit.at + hit.len)}`), due: hit.due, badDate: null }
}

export const splitLines = (text: string): string[] => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
