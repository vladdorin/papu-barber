// Scoruri în așteptare, comune pentru jocuri: dacă trimiterea eșuează (fără internet sau fără cont),
// scorul rămâne salvat local și se trimite data viitoare. Jocurile merg și fără internet.
import AsyncStorage from '@react-native-async-storage/async-storage';

const MAX = 50;

export function createPending(key) {
  async function load() {
    try {
      return JSON.parse((await AsyncStorage.getItem(key)) || '[]');
    } catch (e) {
      return [];
    }
  }

  async function save(list) {
    await AsyncStorage.setItem(key, JSON.stringify(list.slice(-MAX)));
  }

  async function add(item) {
    const list = await load();
    if (!list.some((x) => x.client_id === item.client_id)) list.push(item);
    await save(list);
  }

  // submit(item) întoarce { status }. Scorurile acceptate sau duplicate se scot din listă.
  // Erorile de date (22023) le scoatem, ca să nu rămână blocate. Erorile de rețea rămân pentru mai târziu.
  let running = null;
  function flush(submit) {
    if (running) return running; // o singură trimitere odată (altfel același scor ar pleca de două ori)
    running = (async () => {
      const list = await load();
      if (!list.length) return 0;
      const rest = [];
      for (const item of list) {
        try {
          const res = await submit(item);
          if (res?.status === 'accepted' || res?.status === 'duplicate') continue;
          if (res?.status === 'auth_required' || res?.status === 'not_opted_in' || res?.status === 'rate_limited') rest.push(item);
        } catch (e) {
          if (e?.code === '22023') continue;
          rest.push(item);
        }
      }
      // între timp poate s-a adăugat un scor nou: îl păstrăm
      const now = await load();
      const sent = new Set(list.map((x) => x.client_id));
      await save([...rest, ...now.filter((x) => !sent.has(x.client_id))]);
      return rest.length;
    })().finally(() => {
      running = null;
    });
    return running;
  }

  return { load, add, flush };
}
