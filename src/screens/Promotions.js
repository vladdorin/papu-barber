// Admin → Promoții: Papu alege cui dă promoția, ce primește și când. Restul se completează singur.
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { announcePromotion, deletePromotion, fetchAllServices, fetchClients, fetchPromoReach, fetchPromotions, savePromotion } from '../api';
import { Calendar } from '../calendar';
import { searchClients } from '../clients';
import { autoMessage, birthdayText, limitsText, periodText, promoState, quickRange, rewardText, servicesText } from '../promo';
import { dayString } from '../slots';
import { C, Card, Chip, F, Input, NeonButton, Section, text } from '../ui';

const TEMPLATES = [
  { audience: 'birthday', title: 'De ziua clientului', sub: 'Fiecare o primește automat, de ziua lui', init: { kind: 'percent', value: '20', bday_before: 3, bday_after: 3, notify_before: 7 } },
  { audience: 'all', title: 'Pentru toți', sub: 'Azi, în weekend sau cât vrei tu', init: { kind: 'percent', value: '10', ...quickRange('week') } },
  { audience: 'new', title: 'Client nou', sub: 'La prima programare din cont', init: { kind: 'percent', value: '10' } },
  { audience: 'one', title: 'Un singur client', sub: 'Îl alegi după nume', init: { kind: 'gift', gift: '', once: true } },
];
const WHO = { birthday: 'De ziua clientului', all: 'Pentru toți', new: 'Client nou', one: 'Un singur client' };
const STATE = { on: 'Pornită', planned: 'Începe curând', stopped: 'Oprită', ended: 'Încheiată' };
const BDAY = [['Doar în ziua lui', 0, 0], ['Săptămâna aceea', 3, 3], ['O lună în jur', 15, 15]];
const NOTIFY = [['Cu 7 zile înainte', 7], ['Cu 3 zile înainte', 3], ['Doar în ziua lui', 0]];
const PERIODS = [['today', 'Doar azi'], ['weekend', 'Weekend'], ['week', '7 zile'], ['month', 'Luna asta'], ['open', 'Fără sfârșit']];
const DAYS = [['Lu', 1], ['Ma', 2], ['Mi', 3], ['Jo', 4], ['Vi', 5], ['Sâ', 6], ['Du', 0]];
const HOURS = [['Oricând', null, null], ['Până la 12', null, '12:00'], ['12–16', '12:00', '16:00'], ['După 16', '16:00', null]];
const hm = (t) => (t ? t.slice(0, 5) : null);

const blank = { kind: 'percent', value: '', gift: '', client_id: null, client_name: null, service_ids: null, weekdays: null, hour_from: null, hour_to: null, bday_before: 0, bday_after: 0, notify_before: 7, once: false, ...quickRange('open') };

function describe(p, services) {
  const when = p.audience === 'birthday' ? birthdayText(p) : periodText(p.from_day, p.to_day);
  return [when, servicesText(p, services), limitsText(p), p.once ? 'o singură dată de client' : ''].filter(Boolean).join(' · ');
}

function Label({ children }) {
  return <Text style={st.label}>{children}</Text>;
}
function Row({ children }) {
  return <View style={st.row}>{children}</View>;
}

function PromoForm({ initial, services, onSaved, onCancel }) {
  const editing = !!initial.id;
  const [p, setP] = useState({ ...initial, value: initial.value == null ? '' : String(initial.value).replace('.', ','), gift: initial.gift || '', hour_from: hm(initial.hour_from), hour_to: hm(initial.hour_to) });
  const [custom, setCustom] = useState(false); // „Alege zilele”
  const [half, setHalf] = useState(null); // prima zi atinsă în calendar, cât așteptăm ultima
  const [more, setMore] = useState(!!(initial.service_ids || initial.weekdays || initial.hour_from || initial.hour_to));
  const [message, setMessage] = useState(editing ? initial.message : null); // null = textul propus
  const [announce, setAnnounce] = useState(!editing);
  const [reach, setReach] = useState(null);
  const [clients, setClients] = useState([]);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (o) => setP((x) => ({ ...x, ...o }));
  const birthday = p.audience === 'birthday';

  useEffect(() => {
    if (p.audience === 'one') fetchClients().then((l) => setClients(l.filter((c) => c.clientId))).catch((e) => console.warn('Clienți:', e.message));
  }, []);
  useEffect(() => {
    if (p.audience === 'one' && !p.client_id) return;
    fetchPromoReach(p.audience, p.client_id).then(setReach).catch(() => setReach(null));
  }, [p.client_id]);

  const value = Number(String(p.value).replace(',', '.'));
  const clean = { ...p, value: p.kind === 'gift' ? null : value, gift: p.kind === 'gift' ? p.gift.trim() : null };
  const ready = p.kind === 'gift' ? p.gift.trim().length > 1 : value > 0;
  const msg = message ?? autoMessage(ready ? clean : { ...clean, value: '…', gift: '…' }, services);
  const period = PERIODS.find(([k]) => { const r = quickRange(k); return r.from_day === p.from_day && r.to_day === p.to_day; })?.[0];
  const found = useMemo(() => searchClients(clients, query), [clients, query]);

  function tapDay(d) {
    const k = dayString(d);
    if (!half) { setHalf(k); set({ from_day: k, to_day: k }); return; }
    set(k < half ? { from_day: k, to_day: half } : { from_day: half, to_day: k });
    setHalf(null);
  }
  const toggleIn = (list, v, all) => {
    const next = list?.includes(v) ? list.filter((x) => x !== v) : [...(list || []), v];
    return !next.length || next.length === all ? null : next; // toate = fără restricție
  };

  async function save() {
    if (p.audience === 'one' && !p.client_id) return Alert.alert('Alege clientul');
    if (p.kind === 'gift' && !ready) return Alert.alert('Scrie ce primește gratis');
    if (p.kind !== 'gift' && !ready) return Alert.alert('Scrie cât e reducerea');
    if (p.kind === 'percent' && value > 100) return Alert.alert('Reducerea poate fi cel mult 100%');
    if (msg.trim().length < 3) return Alert.alert('Scrie mesajul pentru clienți');
    setSaving(true);
    let saved;
    try {
      saved = await savePromotion({ ...clean, message: msg.trim(), active: true });
    } catch (e) {
      setSaving(false);
      return Alert.alert('Nu s-a salvat', e.message);
    }
    let note = '';
    if (announce && !birthday) {
      try {
        const n = await announcePromotion(saved.id);
        note = n === 1 ? 'Anunțul a plecat către un client.' : `Anunțul a plecat către ${n} clienți.`;
      } catch (e) {
        note = `Clienții nu au fost anunțați: ${e.message}`;
      }
    }
    Alert.alert('Promoția e pornită', note);
    onSaved();
  }

  const count = reach?.count;
  let reachText = 'Se verifică la câți clienți ajunge…';
  if (count === 0) reachText = 'Momentan nu ajunge la nimeni: notificările merg doar la clienții cu aplicația pe telefon, care au acceptat ofertele. Ceilalți văd promoția când se programează.';
  else if (count) reachText = `Ajunge la ${count === 1 ? 'un client care a' : `${count} clienți care au`} acceptat ofertele. Ceilalți văd promoția când se programează.`;

  return (
    <Card>
      <Text style={st.title}>{WHO[p.audience]}</Text>

      {p.audience === 'one' && (
        <>
          <Label>Cui</Label>
          {p.client_id ? (
            <Row><Chip label={`${p.client_name}  ×`} active onPress={() => set({ client_id: null, client_name: null })} /></Row>
          ) : (
            <>
              <Input placeholder="Caută clientul după nume" value={query} onChangeText={setQuery} autoCorrect={false} />
              {found.map((c) => (
                <Pressable key={c.clientId} style={st.hit} onPress={() => { set({ client_id: c.clientId, client_name: c.name }); setQuery(''); }}>
                  <Text style={st.hitName}>{c.name}</Text><Text style={text.muted}>{c.phone}</Text>
                </Pressable>
              ))}
              {!!query && !found.length && <Text style={text.muted}>Niciun client cu cont nu are numele ăsta.</Text>}
            </>
          )}
        </>
      )}

      <Label>Ce primește</Label>
      <Row>
        <Chip label="% reducere" active={p.kind === 'percent'} onPress={() => set({ kind: 'percent', value: '20' })} />
        <Chip label="Lei reducere" active={p.kind === 'amount'} onPress={() => set({ kind: 'amount', value: '10' })} />
        <Chip label="Ceva gratis" active={p.kind === 'gift'} onPress={() => set({ kind: 'gift' })} />
      </Row>
      {p.kind === 'gift' ? (
        <>
          <Input placeholder="Ex: aranjat barba, ceară, o cafea" value={p.gift} onChangeText={(v) => set({ gift: v })} maxLength={60} />
          <Text style={text.muted}>Prețul rămâne la fel. Vezi cadoul la programare.</Text>
        </>
      ) : (
        <Row>
          {(p.kind === 'percent' ? ['10', '15', '20', '25', '50'] : ['5', '10', '15', '20', '30']).map((v) => (
            <Chip key={v} label={p.kind === 'percent' ? `${v}%` : `${v} lei`} active={p.value === v} onPress={() => set({ value: v })} />
          ))}
          <Input style={st.small} placeholder="Altă valoare" keyboardType="decimal-pad" value={p.value} onChangeText={(v) => set({ value: v.replace(/[^\d.,]/g, '') })} maxLength={6} />
        </Row>
      )}

      <Label>Când se aplică</Label>
      {birthday ? (
        <Row>
          {BDAY.map(([label, a, b]) => <Chip key={label} label={label} active={p.bday_before === a && p.bday_after === b} onPress={() => set({ bday_before: a, bday_after: b })} />)}
        </Row>
      ) : (
        <Row>
          {PERIODS.map(([k, label]) => <Chip key={k} label={label} active={!custom && period === k} onPress={() => { setCustom(false); setHalf(null); set(quickRange(k)); }} />)}
          <Chip label="Alege zilele" active={custom || !period} onPress={() => setCustom(true)} />
        </Row>
      )}
      {!birthday && custom && (
        <View style={{ marginTop: 6 }}>
          <Text style={[text.muted, { marginBottom: 6 }]}>{half ? 'Acum apasă pe ultima zi.' : 'Apasă pe prima zi, apoi pe ultima.'}</Text>
          <Calendar selected={half ? new Date(`${half}T12:00:00`) : null} onSelect={tapDay} isMarked={(k) => !!p.to_day && k >= p.from_day && k <= p.to_day} monthsAhead={11} />
        </View>
      )}
      <Text style={text.muted}>
        {birthday ? `Se aplică ${birthdayText(p)}.` : `Se aplică ${periodText(p.from_day, p.to_day)}.`} Contează ziua tunsorii, nu ziua în care se programează.
      </Text>

      <Pressable onPress={() => setMore((v) => !v)} style={{ paddingVertical: 10 }} accessibilityRole="button">
        <Text style={st.link}>{more ? 'Mai puține opțiuni' : 'Mai multe opțiuni: servicii, zile, ore'}</Text>
      </Pressable>
      {more && (
        <>
          <Label>La ce servicii</Label>
          <Row>
            <Chip label="Toate" active={!p.service_ids} onPress={() => set({ service_ids: null })} />
            {services.filter((s) => s.active).map((s) => <Chip key={s.id} label={s.name} active={!!p.service_ids?.includes(s.id)} onPress={() => set({ service_ids: toggleIn(p.service_ids, s.id, Infinity) })} />)}
          </Row>
          <Label>În ce zile</Label>
          <Row>
            <Chip label="Toate" active={!p.weekdays} onPress={() => set({ weekdays: null })} />
            {DAYS.map(([label, d]) => <Chip key={d} label={label} active={!!p.weekdays?.includes(d)} onPress={() => set({ weekdays: toggleIn(p.weekdays, d, 7) })} />)}
          </Row>
          <Label>La ce ore</Label>
          <Row>
            {HOURS.map(([label, a, b]) => <Chip key={label} label={label} active={p.hour_from === a && p.hour_to === b} onPress={() => set({ hour_from: a, hour_to: b })} />)}
          </Row>
          {(p.audience === 'all' || p.audience === 'one') && (
            <View style={st.switchRow}>
              <Text style={[text.body, { flex: 1 }]}>O singură dată de client{p.audience === 'all' && p.once ? '\u00a0(doar cu cont)' : ''}</Text>
              <Switch value={p.once} onValueChange={(v) => set({ once: v })} trackColor={{ false: C.border, true: C.neon }} thumbColor={C.card} activeThumbColor={C.card} />
            </View>
          )}
        </>
      )}

      <Label>{birthday ? 'Când îl anunțăm' : 'Notificarea'}</Label>
      {birthday ? (
        <Row>
          {NOTIFY.map(([label, d]) => <Chip key={d} label={label} active={p.notify_before === d} onPress={() => set({ notify_before: d })} />)}
        </Row>
      ) : (
        <View style={st.switchRow}>
          <Text style={[text.body, { flex: 1 }]}>Anunță clienții acum</Text>
          <Switch value={announce} onValueChange={setAnnounce} trackColor={{ false: C.border, true: C.neon }} thumbColor={C.card} activeThumbColor={C.card} />
        </View>
      )}
      <Input multiline style={{ minHeight: 84, textAlignVertical: 'top', paddingTop: 12 }} value={msg} onChangeText={setMessage} maxLength={180} accessibilityLabel="Mesajul pentru clienți" />
      {message !== null && <Pressable onPress={() => setMessage(null)} style={{ paddingVertical: 6 }}><Text style={st.link}>Pune textul propus</Text></Pressable>}
      {birthday && <Text style={text.muted}>Chiar în ziua lui primește oricum „La mulți ani” de la tine, cu oferta în mesaj.</Text>}
      {(birthday || announce) && !(p.audience === 'one' && !p.client_id) && <Text style={text.muted}>{reachText}</Text>}
      {birthday && reach && !reach.auto && <Text style={text.danger}>Trimiterea automată nu e pornită pe server. Reducerea se aplică, dar clienții nu sunt anunțați de ziua lor.</Text>}

      <NeonButton title={saving ? 'Se salvează…' : editing ? 'Salvează promoția' : 'Pornește promoția'} color={C.neon} disabled={saving} onPress={save} />
      <NeonButton title="Renunță" color={C.muted} small disabled={saving} onPress={onCancel} />
    </Card>
  );
}

export default function Promotions() {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [services, setServices] = useState([]);
  const [form, setForm] = useState(null); // promoția nouă sau cea modificată
  const [busy, setBusy] = useState(null);
  const load = () => fetchPromotions().then((l) => { setList(l); setError(''); }).catch((e) => { setList([]); setError(e.message); });
  useEffect(() => {
    load();
    fetchAllServices().then(setServices).catch(() => {});
  }, []);

  async function run(p, fn) {
    setBusy(p.id);
    try {
      await fn();
      await load();
    } catch (e) {
      Alert.alert('Nu s-a putut', e.message);
    } finally {
      setBusy(null);
    }
  }
  const remove = (p) => Alert.alert('Ștergi promoția?', 'Programările făcute deja cu ea își păstrează prețul.', [
    { text: 'Renunță', style: 'cancel' },
    { text: 'Șterge', style: 'destructive', onPress: () => run(p, () => deletePromotion(p.id)) },
  ]);

  if (form) return <View style={{ marginTop: 12 }}><PromoForm initial={form} services={services} onCancel={() => setForm(null)} onSaved={() => { setForm(null); load(); }} /></View>;
  return (
    <View>
      {!!error && <Card><Text style={text.body}>{error}</Text></Card>}
      <Section>Promoție nouă</Section>
      <View style={st.grid}>
        {TEMPLATES.map((t) => (
          <Pressable key={t.audience} disabled={!!error} onPress={() => setForm({ ...blank, ...t.init, audience: t.audience })} style={({ pressed }) => [st.tpl, (pressed || error) && { opacity: 0.6 }]} accessibilityRole="button">
            <Text style={st.tplTitle}>{t.title}</Text>
            <Text style={st.tplSub}>{t.sub}</Text>
          </Pressable>
        ))}
      </View>

      <Section>Promoțiile tale</Section>
      {list?.length === 0 && !error && <Text style={text.muted}>Nicio promoție încă. Alege una de mai sus.</Text>}
      {list?.map((p) => {
        const state = promoState(p);
        const live = state === 'on' || state === 'planned';
        return (
          <Card key={p.id} style={!live && { opacity: 0.65 }}>
            <View style={st.head}>
              <Text style={st.who}>{p.audience === 'one' && p.client_name ? `Pentru ${p.client_name}` : WHO[p.audience]}</Text>
              <Text style={[st.state, live && st.stateOn]}>{STATE[state]}</Text>
            </View>
            <Text style={st.title}>{rewardText(p)}</Text>
            <Text style={text.muted}>{describe(p, services)}</Text>
            <Text style={text.muted}>{p.used ? `Folosită la ${p.used === 1 ? 'o programare' : `${p.used} programări`}` : 'Nefolosită încă'}</Text>
            <View style={st.actions}>
              <View style={{ flex: 1 }}><NeonButton title={state === 'ended' ? 'Pornește din nou' : 'Modifică'} color={C.muted} small disabled={!!busy} onPress={() => setForm(state === 'ended' ? { ...p, ...quickRange('week') } : p)} /></View>
              <View style={{ flex: 1 }}>
                {state === 'ended' ? (
                  <NeonButton title="Șterge" color={C.danger} small disabled={!!busy} onPress={() => remove(p)} />
                ) : (
                  <NeonButton title={p.active ? 'Oprește' : 'Pornește'} color={p.active ? C.danger : C.neon} small disabled={!!busy} onPress={() => run(p, () => savePromotion({ ...p, active: !p.active }))} />
                )}
              </View>
            </View>
            {state === 'stopped' && <Pressable onPress={() => remove(p)} disabled={!!busy} style={{ alignSelf: 'center', paddingVertical: 8 }}><Text style={st.link}>Șterge</Text></Pressable>}
          </Card>
        );
      })}
      {!!list?.length && <Text style={text.muted}>Reducerile nu se adună: clientul o primește pe cea mai mare. Un cadou se adaugă la reducere.</Text>}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginVertical: 4 },
  label: { fontFamily: F.semi, fontSize: 15, color: C.text, marginTop: 16, marginBottom: 4 },
  title: { fontFamily: F.bold, fontSize: 21, letterSpacing: -0.6, color: C.text },
  link: { fontFamily: F.semi, fontSize: 14, color: C.brass },
  small: { minWidth: 118, marginVertical: 0, flexGrow: 1 },
  hit: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  hitName: { fontFamily: F.semi, fontSize: 16, color: C.text },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tpl: { flexGrow: 1, flexBasis: '45%', minHeight: 104, padding: 16, borderRadius: 22, backgroundColor: '#ffffff' },
  tplTitle: { fontFamily: F.bold, fontSize: 17, letterSpacing: -0.4, color: C.text },
  tplSub: { fontFamily: F.body, fontSize: 13.5, lineHeight: 19, color: C.muted, marginTop: 4 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginBottom: 4 },
  who: { flexShrink: 1, fontFamily: F.medium, fontSize: 14, color: C.muted },
  state: { fontFamily: F.semi, fontSize: 13, color: C.muted },
  stateOn: { color: C.brass },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
});
