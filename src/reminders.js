// Memento-uri locale pentru programări: cu o zi înainte și cu o oră înainte.
// Sunt programate pe telefon (gratuit, fără server), deci merg și cu aplicația închisă.
// Limită: se programează doar pe telefonul pe care s-a făcut programarea sau pe care s-a deschis Contul meu.
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

const KEY = 'papu-reminders-v1'; // { [bookingId]: [notificationId, ...] | { ids: [...], guest: true } }
const idsOf = (entry) => (Array.isArray(entry) ? entry : entry?.ids ?? []);
const LEADS = [
  { ms: 24 * 60 * 60 * 1000, text: (t, s, d, who) => `Papu the Barber îți amintește că ${who ? `${who} are` : 'ai'} programare mâine, ${d}, la ora ${t} (${s}). Strada Tulnicului nr. 16.` },
  { ms: 60 * 60 * 1000, text: (t, s, d, who) => `Peste o oră, la ${t}, ${who ? `${who} are` : 'ai'} programare la Papu (${s}). Strada Tulnicului nr. 16.` },
];

// Cum apar notificările când aplicația e deschisă
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

async function loadMap() {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) || '{}');
  } catch {
    return {};
  }
}

async function saveMap(map) {
  await AsyncStorage.setItem(KEY, JSON.stringify(map));
}

// Verifică permisiunea fără să întrebe. Întoarce true dacă notificările sunt permise.
export async function getReminderPermission() {
  if (Platform.OS === 'web') return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

// Cere voie o singură dată. Întoarce true dacă notificările sunt permise.
export async function requestReminderPermission() {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Programări',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

// Programează cele două memento-uri pentru o programare. booking: { id, starts_at, serviceName, guest, forName }
// forName: numele persoanei, când programarea e făcută pentru altcineva
// guest: programare făcută fără cont (nu apare în „Contul meu”, deci sincronizarea contului nu o atinge)
export async function scheduleBookingReminders(booking) {
  if (Platform.OS === 'web') return;
  const map = await loadMap();
  if (map[booking.id]) return; // deja programate
  const start = new Date(booking.starts_at);
  const time = start.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
  const service = booking.serviceName || 'programarea ta';
  const date = start.toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const ids = [];
  for (const lead of LEADS) {
    const fireAt = new Date(start.getTime() - lead.ms);
    if (fireAt.getTime() <= Date.now()) continue; // momentul a trecut deja
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Papu the Barber',
        body: lead.text(time, service, date, booking.forName),
        data: { bookingId: booking.id },
        ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt },
    });
    ids.push(id);
  }
  if (ids.length) {
    map[booking.id] = booking.guest ? { ids, guest: true } : ids;
    await saveMap(map);
  }
}

// Șterge memento-urile unei programări (la anulare)
export async function cancelBookingReminders(bookingId) {
  if (Platform.OS === 'web') return;
  const map = await loadMap();
  for (const id of idsOf(map[bookingId])) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
  delete map[bookingId];
  await saveMap(map);
}

// Aduce la zi memento-urile după lista programărilor din cont: adaugă ce lipsește
// și șterge ce nu mai e confirmat (anulat din admin sau de pe alt telefon).
// Sincronizările merg pe rând: două deodată ar programa același memento de două ori.
let syncing = Promise.resolve();
export function syncReminders(bookings) {
  syncing = syncing.catch(() => {}).then(() => doSync(bookings));
  return syncing;
}
async function doSync(bookings) {
  if (Platform.OS === 'web') return;
  const upcoming = bookings.filter((b) => b.status === 'confirmed' && new Date(b.starts_at) > new Date());
  const keep = new Set(upcoming.map((b) => b.id));
  const map = await loadMap();
  for (const [id, entry] of Object.entries(map)) {
    if (entry?.guest) continue; // programările de vizitator nu sunt în listă; le lăsăm în pace
    if (!keep.has(id)) await cancelBookingReminders(id);
  }
  for (const b of upcoming) {
    await scheduleBookingReminders({ id: b.id, starts_at: b.starts_at, serviceName: b.services?.name, forName: b.for_other ? b.client_name : null });
  }
}

// Notificare săptămânală pentru admin (luni, la 9:00): să facă programul pentru următoarele 2 săptămâni.
// Se programează o singură dată pe telefonul admin-ului, ca repetare săptămânală locală.
const PLAN_KEY = 'papu-plan-reminder-v1';
export async function ensureWeeklyPlanReminder() {
  if (Platform.OS === 'web') return;
  if (!(await getReminderPermission())) return;
  if (await AsyncStorage.getItem(PLAN_KEY)) return; // deja programată
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Papu the Barber',
      body: 'Fă programul pentru următoarele 2 săptămâni.',
      ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday: 2, // luni (1 = duminică)
      hour: 9,
      minute: 0,
      repeats: true,
    },
  });
  await AsyncStorage.setItem(PLAN_KEY, id);
}

// Ține mementourile la zi fără să deschizi „Contul meu”: la pornire, la revenirea în aplicație
// și când sosește sau e apăsată o notificare (ex. Papu a anulat programarea).
// load: întoarce programările contului, sau null dacă nu le poate citi (atunci nu ștergem nimic).
export function watchReminders(load) {
  if (Platform.OS === 'web') return () => {};
  const run = async () => {
    try {
      if (!(await getReminderPermission())) return;
      const list = await load();
      if (list) await syncReminders(list);
    } catch (e) {
      console.warn('Reminders watch:', e.message);
    }
  };
  run();
  const subs = [
    AppState.addEventListener('change', (state) => state === 'active' && run()),
    Notifications.addNotificationReceivedListener((n) => n.request.content.data?.type === 'cancelled' && run()),
    Notifications.addNotificationResponseReceivedListener((r) => r.notification.request.content.data?.type === 'cancelled' && run()),
  ];
  return () => subs.forEach((x) => x.remove());
}
