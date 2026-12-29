import type { CloudStore } from '../cloud'
import { today } from '../core/dates'
import { missedMorning } from '../core/morning'

/** Stan porannego powiadomienia na tym urządzeniu. */
export type PushState = 'brak' | 'niegotowe' | 'zablokowane' | 'wylaczone' | 'wlaczone'

export interface PushInfo { state: PushState; missed: boolean }

let key: string | null = null
let reg: ServiceWorkerRegistration | null = null

export async function pushInfo(cloud: CloudStore): Promise<PushInfo> {
  const [k, devices, sent] = await Promise.all([cloud.pushKey(), cloud.devices(), cloud.sentOn(today())])
  key = k
  const first = devices[0] ? today(new Date(devices[0].created_at)) : null
  const missed = missedMorning(sent, first, new Date())
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { state: 'brak', missed }
  if (!key) return { state: 'niegotowe', missed }
  reg = await navigator.serviceWorker.ready
  if (Notification.permission === 'denied') return { state: 'zablokowane', missed }
  const sub = await reg.pushManager.getSubscription()
  if (!sub || Notification.permission !== 'granted') return { state: 'wylaczone', missed }
  // Telefon ma zgodę, ale baza o nim nie wie (np. po czyszczeniu): dopisz go.
  if (!devices.some((d) => d.endpoint === sub.endpoint)) await cloud.addDevice(sub.toJSON())
  return { state: 'wlaczone', missed }
}

const bytes = (k: string) => Uint8Array.from(atob(k.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

/** Wywołuj wprost z kliknięcia: iPhone pokazuje pytanie o zgodę tylko wtedy. */
export async function enablePush(cloud: CloudStore): Promise<string | null> {
  if (!reg || !key) return 'Powiadomienia nie są jeszcze gotowe. Odśwież aplikację.'
  if ((await Notification.requestPermission()) !== 'granted') return 'Bez zgody telefonu nie wyślę powiadomienia. Zmienisz to w ustawieniach telefonu.'
  try {
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
    await cloud.addDevice(sub.toJSON())
    return null
  } catch {
    return 'Nie udało się włączyć powiadomień. Sprawdź internet i spróbuj ponownie.'
  }
}

export async function disablePush(cloud: CloudStore): Promise<string | null> {
  try {
    const sub = await reg?.pushManager.getSubscription()
    if (sub) {
      // Najpierw telefon: nawet bez internetu przestanie pokazywać treść zadań.
      await sub.unsubscribe()
      await cloud.removeDevice(sub.endpoint)
    }
    return null
  } catch {
    return 'Nie udało się wyłączyć powiadomień. Spróbuj ponownie.'
  }
}
