// Poreclele raportate de pe acest telefon: nu le mai arătăm, indiferent ce decide Papu
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'papu-arcade-hidden-v1';
async function load() {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) || '[]');
  } catch {
    return [];
  }
}
export async function hideNickname(nickname) {
  const list = await load();
  if (!list.includes(nickname)) await AsyncStorage.setItem(KEY, JSON.stringify([...list, nickname].slice(-200)));
}
export async function withoutHidden(rows) {
  const hidden = await load();
  return (rows || []).filter((r) => r.is_me || !hidden.includes(r.nickname));
}
