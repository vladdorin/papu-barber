// Notificări push: tokenul telefonului se salvează în Supabase, iar baza de date trimite notificarea.
//  - admin: la orice anulare făcută de un client
//  - client: când se eliberează un loc într-o zi de pe lista lui de așteptare
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { supabase } from './api';
import { getReminderPermission, requestReminderPermission } from './reminders';

// Returnează { ok: true } sau { ok: false, reason }
// ask: false = nu cere voie (doar folosește permisiunea dacă e deja dată)
async function registerPush(table, ask) {
  if (Platform.OS === 'web') return { ok: false, reason: 'web' };
  const allowed = ask ? await requestReminderPermission() : await getReminderPermission();
  if (!allowed) {
    return { ok: false, reason: 'Notificările sunt oprite pentru aplicație în Setările telefonului.' };
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    return { ok: false, reason: 'Proiectul nu e înregistrat la Expo (lipsește projectId; rulează „npx eas-cli init”).' };
  }
  let token;
  try {
    ({ data: token } = await Notifications.getExpoPushTokenAsync({ projectId }));
  } catch (e) {
    return { ok: false, reason: 'Telefonul nu a primit adresa de notificări: ' + e.message };
  }
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData?.user?.id;
  if (!uid || !token) return { ok: false, reason: 'Nu ești conectat.' };
  const { error } = await supabase
    .from(table)
    .upsert({ user_id: uid, token, updated_at: new Date().toISOString() });
  if (error) return { ok: false, reason: 'Salvarea în baza de date a eșuat: ' + error.message };
  return { ok: true };
}

export function registerAdminPush() {
  return registerPush('admin_push_tokens', true);
}

export function registerClientPush({ ask = false } = {}) {
  return registerPush('client_push_tokens', ask);
}
