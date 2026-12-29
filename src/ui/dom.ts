type Child = Node | string | null | undefined | false
type Props = Record<string, unknown>

/** Tworzy element. Teksty trafiają wyłącznie jako zwykły tekst, nigdy jako kod HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'value') (el as HTMLInputElement).value = String(v)
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : String(v))
  }
  el.append(...kids.flat().filter((c): c is Node | string => !!c))
  return el
}

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export async function copy(text: string, field?: HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    if (!field) return false
    field.select()
    return document.execCommand('copy')
  }
}

interface Saver { save(f: { filename: string; data: Blob }): Promise<unknown> }

export async function download(filename: string, text: string): Promise<void> {
  const data = new Blob([text], { type: 'text/csv;charset=utf-8' })
  // Podgląd na claude.ai blokuje zwykłe pobieranie i ma do tego własną funkcję.
  const host = (globalThis as { claude?: { use?(n: string): Promise<Saver | null> } }).claude
  if (host?.use) {
    const d = await host.use('downloads')
    if (!d) throw new Error('niedostępne')
    await d.save({ filename, data })
    return
  }
  const url = URL.createObjectURL(data)
  h('a', { href: url, download: filename }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
