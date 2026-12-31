import React, { useEffect, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  addBlockedDay,
  approveBooking,
  calendar,
  cancelBooking,
  deleteServicePhoto,
  fetchAllServices,
  fetchBlockedDays,
  fetchSmartEnabled,
  saveSmartEnabled,
  fetchBookingHorizon,
  saveBookingHorizon,
  fetchBookings,
  fetchPendingBookings,
  fetchReportedNicknames,
  moderateNickname,
  refreshCalendarEvent,
  rejectBooking,
  setBookingDuration,
  uploadServicePhoto,
  fetchDayHours,
  fetchWeeklyHours,
  removeBlockedDay,
  saveDayHours,
  saveService,
  saveWeeklyHours,
} from '../api';
import { DEFAULT_WEEKS, addDays, dayString, formatTime, lastBookableDay, mondayOf, nextDays } from '../slots';
import { Calendar } from '../calendar';
import { pickPhoto } from '../photo';
import { svcInfo } from '../photos';
import ManualBooking from './ManualBooking';
import Promotions from './Promotions';
import { ensureWeeklyPlanReminder, requestReminderPermission } from '../reminders';
import { registerAdminPush } from '../push';
import { C, Card, Chip, F, FadeIn, Input, NeonButton, PageHead, Section, SlideTabs, Stat, glow, text, ss } from '../ui';

const WEEKDAYS = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
const RO_DAYS = ['Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă', 'Duminică'];

// Stare deschis / închis, ca un comutator
function OpenToggle({ closed, onPress }) {
  return (
    <Pressable onPress={onPress} style={[styles.toggle, !closed && { borderColor: C.neon, backgroundColor: C.neon + '1A' }]}>
      <Text style={[styles.toggleText, !closed && { color: C.neon }]}>{closed ? 'ÎNCHIS' : 'DESCHIS'}</Text>
    </Pressable>
  );
}

// Intervalele rapide: azi, mâine, săptămâna asta (7 zile), luna asta (30 de zile)
const RANGES = [
  { key: 'today', label: 'Azi', days: 1, from: 0 },
  { key: 'tomorrow', label: 'Mâine', days: 1, from: 1 },
  { key: 'week', label: 'Săptămâna', days: 7, from: 0 },
  { key: 'month', label: 'Luna', days: 30, from: 0 },
  { key: 'pickDay', label: 'Alege zi', custom: true },
  { key: 'pickWeek', label: 'Alege săpt.', custom: true },
];

const minutesOf = (b) => Math.round((new Date(b.ends_at) - new Date(b.starts_at)) / 60000);

// Durata unei programări: Papu o scurtează sau o lungește, iar timpul eliberat apare imediat la clienți
function DurationEditor({ b, onClose, onSaved }) {
  const [min, setMin] = useState(minutesOf(b));
  const [saving, setSaving] = useState(false);
  const end = new Date(new Date(b.starts_at).getTime() + min * 60000);
  async function save() {
    setSaving(true);
    try {
      await setBookingDuration(b, min);
    } catch (e) {
      Alert.alert('Nu s-a salvat', e.code === '23P01' ? 'S-ar suprapune cu programarea următoare. Alege o durată mai mică.' : e.message);
      setSaving(false);
      return;
    }
    // evenimentul vechi din Google ar ține ora ocupată, deci spunem dacă nu s-a putut actualiza
    await refreshCalendarEvent(b.id).catch((e) =>
      Alert.alert('Calendar', `Durata e salvată, dar evenimentul nu s-a actualizat în Google Calendar. Schimbă-l de mână acolo, altfel ora poate apărea ocupată. (${e.message})`)
    );
    onSaved();
  }
  return (
    <View style={styles.dur}>
      <View style={styles.durRow}>
        <Pressable accessibilityLabel="Mai scurt cu 5 minute" disabled={min <= 5} onPress={() => setMin((m) => Math.max(5, m - 5))} style={[styles.navBtn, min <= 5 && { opacity: 0.3 }]}><Text style={styles.navText}>−</Text></Pressable>
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.durMin}>{min} min</Text>
          <Text style={text.muted}>gata la {formatTime(end)}</Text>
        </View>
        <Pressable accessibilityLabel="Mai lung cu 5 minute" disabled={min >= 240} onPress={() => setMin((m) => Math.min(240, m + 5))} style={[styles.navBtn, min >= 240 && { opacity: 0.3 }]}><Text style={styles.navText}>+</Text></Pressable>
      </View>
      <View style={[styles.row, { justifyContent: 'center' }]}>
        {[15, 20, 30, 45, 60].map((m) => <Chip key={m} label={String(m)} active={m === min} onPress={() => setMin(m)} />)}
      </View>
      <NeonButton title={saving ? 'Se salvează…' : 'Salvează durata'} color={C.neon} small disabled={saving || min === minutesOf(b)} onPress={save} />
      <NeonButton title="Renunță" color={C.muted} small onPress={onClose} />
    </View>
  );
}

// Cererile peste limită (a 3-a pe zi sau a 5-a pe săptămână). Nu țin ora ocupată până nu le aprobă Papu.
function Pending({ list, onChanged }) {
  const [busy, setBusy] = useState(null);
  async function answer(b, ok) {
    if (busy) return;
    setBusy(b.id);
    try {
      if (ok) {
        await approveBooking(b.id);
        calendar('create', { bookingId: b.id }).catch((e) => console.warn('Calendar sync:', e.message));
      } else {
        await rejectBooking(b.id);
      }
    } catch (e) {
      Alert.alert('Nu s-a putut', e.code === '23P01' ? 'Ora a fost ocupată între timp de altă programare. Sună clientul pentru altă oră.' : e.message);
    } finally {
      setBusy(null);
      onChanged();
    }
  }
  if (!list.length) return null;
  return (
    <View>
      <Section>{`De aprobat (${list.length})`}</Section>
      {list.map((b) => (
        <Card key={b.id}>
          <Text style={styles.when}>
            {new Date(b.starts_at).toLocaleDateString('ro-RO', { weekday: 'short', day: 'numeric', month: 'short' })}
            <Text style={styles.whenTime}>  {formatTime(new Date(b.starts_at))}</Text>
          </Text>
          <Text style={styles.service}>{b.services?.name} · {minutesOf(b)} min</Text>
          <Text style={text.strong}>{b.client_name}</Text>
          <Text style={text.muted}>{b.approval_reason === 'week' ? 'Are deja 4 programări în săptămâna asta.' : 'Are deja 2 programări în ziua asta.'}</Text>
          {!!b.client_phone && (
            <Pressable onPress={() => Linking.openURL(`tel:${b.client_phone}`)}><Text style={styles.phone}>SUNĂ · {b.client_phone}</Text></Pressable>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><NeonButton title="Aprobă" color={C.neon} small disabled={!!busy} onPress={() => answer(b, true)} /></View>
            <View style={{ flex: 1 }}><NeonButton title="Respinge" color={C.danger} small disabled={!!busy} onPress={() => answer(b, false)} /></View>
          </View>
        </Card>
      ))}
    </View>
  );
}

// Poreclele din Arcade raportate de jucători. Nu apare nimic dacă nu e nicio raportare.
function ReportedNicknames() {
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = () => fetchReportedNicknames().then(setList).catch((e) => console.warn('Porecle:', e.message));
  useEffect(() => { load(); }, []);
  async function act(r, action) {
    setBusy(true);
    try {
      await moderateNickname(r, action);
      await load();
    } catch (e) {
      Alert.alert('Nu s-a putut', e.message);
    } finally {
      setBusy(false);
    }
  }
  const block = (r) => Alert.alert('Blochezi jucătorul?', 'Nu mai apare deloc în clasament, nici cu altă poreclă. Programările lui nu se schimbă.', [
    { text: 'Renunță', style: 'cancel' },
    { text: 'Blochează', style: 'destructive', onPress: () => act(r, 'block') },
  ]);
  if (!list.length) return null;
  return (
    <View>
      <Section>{`Porecle raportate în Arcade (${list.length})`}</Section>
      {list.map((r) => (
        <Card key={`${r.user_id}-${r.nickname}`}>
          <Text style={text.strong}>{r.nickname}</Text>
          <Text style={text.muted}>{Number(r.reports) === 1 ? 'Raportată de un jucător' : `Raportată de ${r.reports} jucători`}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><NeonButton title="E în regulă" color={C.muted} small disabled={busy} onPress={() => act(r, 'ok')} /></View>
            <View style={{ flex: 1 }}><NeonButton title="Ascunde" color={C.danger} small disabled={busy} onPress={() => act(r, 'hide')} /></View>
          </View>
          <NeonButton title="Blochează jucătorul" color={C.danger} small disabled={busy} onPress={() => block(r)} />
        </Card>
      ))}
    </View>
  );
}

function Bookings() {
  const [pending, setPending] = useState([]);
  const [editing, setEditing] = useState(null); // programarea căreia i se schimbă durata
  const [added, setAdded] = useState(''); // confirmarea scurtă după o adăugare manuală
  const [list, setList] = useState([]);
  const [range, setRange] = useState('week');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(null); // ziua aleasă din calendar
  const [adding, setAdding] = useState(false); // formularul de programare manuală
  const days = nextDays(31);

  async function load() {
    // aduce tot ce arată calendarul (luna curentă + 2) și filtrăm local, ca schimbarea intervalului să fie instantanee
    const from = days[0];
    const to = addDays(from, 95);
    const [all, waiting] = await Promise.all([fetchBookings(from.toISOString(), to.toISOString()), fetchPendingBookings()]);
    setList(all);
    setPending(waiting);
  }
  useEffect(() => { load().catch((e) => Alert.alert('Eroare', e.message)); }, []);

  // Pentru programările deja anulate: caută evenimentul în Google Calendar și îl șterge
  async function removeFromCalendar(b) {
    try {
      const r = await calendar('delete', { bookingId: b.id });
      Alert.alert(
        r?.deleted ? 'Șters din calendar' : 'Nimic de șters',
        r?.deleted
          ? `Am șters ${r.deleted} ${r.deleted === 1 ? 'eveniment' : 'evenimente'} din Google Calendar.`
          : 'Nu am găsit evenimentul în calendarul legat de aplicație. Poate a fost șters deja sau e în alt calendar.'
      );
    } catch (e) {
      let msg = e.message;
      try {
        msg = (await e.context?.json?.())?.error ?? msg; // mesajul exact al funcției
      } catch {}
      Alert.alert('Eroare calendar', msg);
    }
  }

  async function cancel(id) {
    Alert.alert('Anulezi programarea?', 'Clientul primește notificare doar dacă are cont și aplicația pe telefon. Altfel, sună-l.', [
      { text: 'Nu' },
      {
        text: 'Da',
        style: 'destructive',
        onPress: async () => {
          // întâi anularea; doar dacă a reușit, ștergem și evenimentul din Google Calendar
          try {
            await cancelBooking(id);
          } catch (e) {
            Alert.alert('Eroare', e.message);
            return;
          }
          try {
            await calendar('delete', { bookingId: id });
          } catch (e) {
            Alert.alert('Calendar', 'Programarea e anulată, dar evenimentul nu s-a șters din Google Calendar. Șterge-l manual din calendar. (' + e.message + ')');
          }
          await load().catch(() => {});
        },
      },
    ]);
  }

  const todayKey = dayString(new Date());
  const active = list.filter((b) => b.status === 'confirmed');
  const todayCount = active.filter((b) => dayString(new Date(b.starts_at)) === todayKey).length;
  const in31 = addDays(days[0], 31);
  const next31Count = active.filter((b) => new Date(b.starts_at) < in31).length;

  const r = RANGES.find((x) => x.key === range);
  // intervalul [start, end): după rapid sau după ziua/săptămâna aleasă din calendar
  let start;
  let end;
  if (range === 'pickDay' && picked) {
    start = picked;
    end = addDays(picked, 1);
  } else if (range === 'pickWeek' && picked) {
    start = mondayOf(picked);
    end = addDays(start, 7);
  } else {
    start = addDays(days[0], r.from || 0);
    end = addDays(start, r.days || 1);
  }
  const q = query.trim().toLowerCase();
  const waitingPick = r.custom && !picked; // „Alege zi/săpt.” fără zi aleasă: nu afișăm nimic încă
  const shown = waitingPick ? [] : list.filter((b) => {
    const d = new Date(b.starts_at);
    if (d < start || d >= end) return false;
    if (!q) return true;
    return (b.client_name || '').toLowerCase().includes(q) || (b.client_phone || '').replace(/\s/g, '').includes(q.replace(/\s/g, ''));
  });

  return (
    <View>
      <View style={styles.stats}>
        <Stat value={todayCount} label="Azi" />
        <Stat value={next31Count} label="Următoarele 31 de zile" color={C.muted} />
      </View>

      <View style={{ marginTop: 12 }}>
        {adding ? (
          <ManualBooking
            onDone={(what) => {
              setAdding(false);
              setAdded(what);
              load().catch((e) => Alert.alert('Eroare', e.message));
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <NeonButton title="+ Adaugă programare" color={C.neon} onPress={() => { setAdded(''); setAdding(true); }} />
        )}
        {!!added && <Text style={[text.body, { textAlign: 'center', marginTop: 10 }]}>✓ Adăugat: {added}</Text>}
      </View>

      <Pending list={pending} onChanged={() => load().catch((e) => Alert.alert('Eroare', e.message))} />

      <View style={{ marginTop: 12 }}>
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="Caută după nume sau telefon"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
      <View style={styles.subRow}>
        {RANGES.map((x) => (
          <Chip key={x.key} label={x.label} active={range === x.key} onPress={() => setRange(x.key)} color={C.neon} />
        ))}
      </View>
      {(range === 'pickDay' || range === 'pickWeek') && (
        <View style={{ marginTop: 8 }}>
          <Calendar
            selected={picked}
            onSelect={(d) => setPicked(d)}
            monthsAhead={2}
          />
          <Text style={[text.muted, { marginTop: 6 }]}>
            {picked
              ? range === 'pickDay'
                ? `Afișez ziua ${picked.toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' })}`
                : `Afișez săptămâna de luni ${mondayOf(picked).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long' })}`
              : 'Alege o zi din calendar.'}
          </Text>
        </View>
      )}

      <Section>Programări</Section>
      {shown.length === 0 && !waitingPick && <Text style={text.muted}>{q ? 'Nicio programare pentru această căutare.' : 'Nicio programare.'}</Text>}
      {shown.map((b, i) => (
        <FadeIn key={b.id} delay={i * 80}>
          <Card color={b.status === 'cancelled' ? undefined : C.neon} style={b.status === 'cancelled' ? styles.cancelledCard : undefined}>
            <Text style={styles.when}>
              {new Date(b.starts_at).toLocaleDateString('ro-RO', { weekday: 'short', day: 'numeric', month: 'short' })}
              <Text style={styles.whenTime}>  {formatTime(new Date(b.starts_at))}</Text>
            </Text>
            {b.status === 'cancelled' && <Text style={styles.cancelledTag}>ANULATĂ DE CLIENT</Text>}
            <Text style={styles.service}>{b.services?.name} · {minutesOf(b)} min</Text>
            <Text style={text.strong}>{b.client_name}</Text>
            {!!b.promo_label && <Text style={text.body}>De plată {Number(b.price_ron)} lei ({b.promo_label})</Text>}
            {!!b.client_phone && (
              <Pressable onPress={() => Linking.openURL(`tel:${b.client_phone}`)}>
                <Text style={styles.phone}>SUNĂ · {b.client_phone}</Text>
              </Pressable>
            )}
            {b.status !== 'cancelled' && (editing === b.id ? (
              <DurationEditor b={b} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load().catch((e) => Alert.alert('Eroare', e.message)); }} />
            ) : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><NeonButton title="Schimbă durata" color={C.muted} small onPress={() => setEditing(b.id)} /></View>
                <View style={{ flex: 1 }}><NeonButton title="Anulează" color={C.danger} small onPress={() => cancel(b.id)} /></View>
              </View>
            ))}
            {b.status === 'cancelled' && (
              <Pressable onPress={() => removeFromCalendar(b)} style={styles.calRemove}>
                <Text style={styles.calRemoveText}>ȘTERGE DIN CALENDAR</Text>
              </Pressable>
            )}
          </Card>
        </FadeIn>
      ))}
    </View>
  );
}

// Un serviciu: poza, numele, durata, prețul. Fără id = serviciu nou, care apare la clienți abia după salvare.
function ServiceCard({ initial, index = 0, onSaved, onCancel }) {
  const [s, setS] = useState({ ...initial, duration_min: String(initial.duration_min), price_ron: String(initial.price_ron) });
  const [photo, setPhoto] = useState(null); // poză nouă, încă neîncărcată
  const [saving, setSaving] = useState(false);
  const isNew = !initial.id;
  const set = (field, value) => setS((x) => ({ ...x, [field]: value }));
  // fără poză pusă de Papu, clienții văd una din aplicație
  const shownPhoto = photo ? { uri: photo } : isNew ? null : svcInfo(s, index).img;

  async function choose() {
    try {
      const uri = await pickPhoto();
      if (uri) setPhoto(uri);
    } catch (e) {
      Alert.alert('Poza nu s-a putut deschide', e.message);
    }
  }
  async function save() {
    const duration = Number(s.duration_min);
    const price = Number(s.price_ron.replace(',', '.'));
    if (!s.name.trim()) return Alert.alert('Scrie numele serviciului');
    if (!Number.isInteger(duration) || duration <= 0) return Alert.alert('Durata trebuie să fie un număr de minute');
    if (!s.price_ron.trim() || !(price >= 0)) return Alert.alert('Prețul nu e valid');
    setSaving(true);
    let uploaded = null;
    try {
      if (photo) uploaded = await uploadServicePhoto(photo);
      await saveService({
        ...(isNew ? {} : { id: s.id }),
        name: s.name.trim(),
        duration_min: duration,
        price_ron: price,
        active: s.active,
        ...(uploaded ? { photo_url: uploaded } : {}),
      });
    } catch (e) {
      if (uploaded) deleteServicePhoto(uploaded).catch(() => {}); // nu lăsăm poze nefolosite pe server
      Alert.alert('Nu s-a salvat', e.message);
      setSaving(false);
      return;
    }
    if (uploaded) {
      deleteServicePhoto(s.photo_url).catch(() => {});
      set('photo_url', uploaded);
      setPhoto(null);
    }
    setSaving(false);
    Alert.alert('Salvat', `${s.name.trim()}: ${price} RON`);
    if (isNew) onSaved();
  }

  return (
    <Card color={s.active ? C.neon : undefined}>
      <Pressable onPress={choose} style={styles.photo} accessibilityLabel="Alege poza serviciului">
        {shownPhoto ? <Image source={shownPhoto} style={styles.photoImg} resizeMode="cover" /> : <Text style={text.muted}>Fără poză</Text>}
        <View style={styles.photoTag}><Text style={styles.photoTagText}>{shownPhoto ? 'Schimbă poza' : 'Adaugă poză'}</Text></View>
      </Pressable>
      <Input placeholder="Numele serviciului" value={s.name} onChangeText={(v) => set('name', v)} />
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>MINUTE</Text>
          <Input keyboardType="number-pad" value={s.duration_min} onChangeText={(v) => set('duration_min', v)} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>RON</Text>
          <Input keyboardType="decimal-pad" value={s.price_ron} onChangeText={(v) => set('price_ron', v)} />
        </View>
      </View>
      <Pressable onPress={() => set('active', !s.active)}>
        <Text style={[text.body, { color: s.active ? C.neon : C.muted }]}>{s.active ? '● Activ, apare pentru clienți' : '○ Inactiv, ascuns'}</Text>
      </Pressable>
      <NeonButton title={saving ? 'Se salvează…' : 'Salvează'} color={C.neon} small disabled={saving} onPress={save} />
      {isNew && <NeonButton title="Renunță" color={C.muted} small disabled={saving} onPress={onCancel} />}
    </Card>
  );
}

function Services() {
  const [list, setList] = useState([]);
  const [adding, setAdding] = useState(false);
  const load = () => fetchAllServices().then(setList).catch((e) => Alert.alert('Eroare', e.message));
  useEffect(() => { load(); }, []);

  return (
    <View>
      <Section>Servicii și prețuri</Section>
      {list.map((s, i) => <ServiceCard key={s.id} initial={s} index={i} />)}
      {adding ? (
        <ServiceCard initial={{ name: '', duration_min: 30, price_ron: '', active: true }} onSaved={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} />
      ) : (
        <NeonButton title="+ Serviciu nou" color={C.neon} onPress={() => setAdding(true)} />
      )}
    </View>
  );
}

// Până când pot programa clienții: câteva săptămâni în avans sau o dată aleasă. null = fără limită (~2 luni).
const HORIZON_OPTIONS = [1, 2, 3, 4, 6, 8, null];
const WD_LONG = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
const MONTHS_LONG = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
// serverul nu acceptă programări la mai mult de 100 de zile, deci nici data limită nu poate fi mai departe
const MAX_UNTIL = () => dayString(addDays(new Date(), 99));
const longDay = (d) => `${WD_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`;

function BookingHorizon() {
  const [horizon, setHorizon] = useState(undefined); // undefined = se încarcă; null = fără limită
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false); // calendarul pentru „Altă dată”
  useEffect(() => {
    fetchBookingHorizon().then(setHorizon).catch(() => setHorizon(null));
  }, []);
  async function apply(next) {
    if (saving) return;
    const before = horizon;
    setHorizon(next);
    setSaving(true);
    try {
      await saveBookingHorizon(next);
    } catch (e) {
      setHorizon(before);
      Alert.alert('Nu s-a salvat', e.message);
    } finally {
      setSaving(false);
    }
  }
  const loading = horizon === undefined;
  const last = lastBookableDay(horizon);
  // data aleasă a trecut: revine limita standard
  const expired = !!horizon?.until && horizon.until < dayString(new Date());
  const until = expired ? null : horizon?.until;
  const weeks = expired ? DEFAULT_WEEKS : horizon?.weeks || null;
  let info;
  if (loading) info = 'Se încarcă…';
  else if (until && last) info = `Clienții pot programa până ${longDay(last)}, inclusiv. După această dată, revine limita standard de ${DEFAULT_WEEKS} săptămâni.`;
  else if (last) info = `Clienții pot programa până ${longDay(last)} (${weeks === 1 ? 'o săptămână' : `${weeks} săptămâni`}, cu azi inclus).`;
  else info = 'Fără limită: clienții văd tot calendarul, cam 2 luni înainte.';

  return (
    <Card color={last ? C.neon : undefined}>
      <Text style={styles.dayName}>Programări în avans</Text>
      <Text style={styles.dayDate}>{info}</Text>
      <View style={[styles.row, { marginTop: 10 }]}>
        {HORIZON_OPTIONS.map((w) => (
          <Chip
            key={String(w)}
            label={w ? `${w} săpt.` : 'Fără limită'}
            tag={w === DEFAULT_WEEKS ? 'standard' : undefined}
            active={!loading && !until && weeks === w}
            disabled={loading || saving}
            color={C.neon}
            onPress={() => { setPicking(false); apply(w ? { weeks: w } : null); }}
          />
        ))}
        <Chip
          label={until && last ? `Până pe ${last.getDate()} ${MONTHS_LONG[last.getMonth()].slice(0, 3)}.` : 'Altă dată…'}
          active={!!(until && last) || picking}
          disabled={loading || saving}
          color={C.neon}
          onPress={() => setPicking((v) => !v)}
        />
      </View>
      {picking && (
        <View style={{ marginTop: 12 }}>
          <Text style={[styles.dayDate, { marginBottom: 8 }]}>Alege ultima zi în care se pot face programări:</Text>
          <Calendar
            selected={last && until ? last : null}
            onSelect={(d) => { setPicking(false); apply({ until: dayString(d) }); }}
            isBlocked={(k) => k > MAX_UNTIL()}
            monthsAhead={3}
          />
        </View>
      )}
    </Card>
  );
}

function Hours() {
  const [rows, setRows] = useState([]);
  const [smartOn, setSmartOn] = useState(false);
  useEffect(() => {
    fetchSmartEnabled().then(setSmartOn).catch(() => {});
  }, []);
  function toggleSmart() {
    const next = !smartOn;
    Alert.alert(
      next ? 'Pornești programarea inteligentă?' : 'Oprești programarea inteligentă?',
      next
        ? 'Clienții vor vedea doar orele care se lipesc de programările existente, fără pauze goale între ele.'
        : 'Clienții vor vedea din nou toate orele libere din program.',
      [{ text: 'Renunță', style: 'cancel' }, { text: next ? 'Pornește' : 'Oprește', onPress: () => applySmart(next) }]
    );
  }
  async function applySmart(next) {
    setSmartOn(next);
    try {
      await saveSmartEnabled(next);
    } catch (e) {
      setSmartOn(!next);
      Alert.alert('Eroare', e.message);
    }
  }
  useEffect(() => {
    fetchWeeklyHours()
      .then((data) => setRows([...data].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7))))
      .catch((e) => Alert.alert('Eroare', e.message));
  }, []);

  function update(weekday, field, value) {
    setRows((r) => r.map((x) => (x.weekday === weekday ? { ...x, [field]: value } : x)));
  }
  async function save() {
    try {
      await saveWeeklyHours(rows.map((r) => ({
        weekday: r.weekday,
        closed: r.closed,
        open_time: r.closed ? null : r.open_time,
        close_time: r.closed ? null : r.close_time,
      })));
      Alert.alert('Program salvat');
    } catch (e) {
      Alert.alert('Eroare', e.message);
    }
  }

  return (
    <View>
      <Card color={smartOn ? C.neon : undefined}>
        <View style={styles.dayHead}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.dayName}>Programare inteligentă</Text>
            <Text style={styles.dayDate}>Clienții văd doar orele care nu lasă pauze goale între programări.</Text>
          </View>
          <Pressable onPress={toggleSmart} style={[styles.toggle, smartOn && { borderColor: C.neon, backgroundColor: C.neon + '1A' }]}>
            <Text style={[styles.toggleText, smartOn && { color: C.neon }]}>{smartOn ? 'ACTIV' : 'OPRIT'}</Text>
          </Pressable>
        </View>
      </Card>
      <BookingHorizon />
      <Section>Program standard</Section>
      {rows.map((r) => (
        <Card key={r.weekday} color={r.closed ? undefined : C.neon}>
          <View style={styles.dayHead}>
            <Text style={styles.dayName}>{WEEKDAYS[r.weekday]}</Text>
            <OpenToggle closed={r.closed} onPress={() => update(r.weekday, 'closed', !r.closed)} />
          </View>
          {!r.closed && (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Input placeholder="HH:MM" value={r.open_time?.slice(0, 5) || ''} onChangeText={(v) => update(r.weekday, 'open_time', v)} />
              </View>
              <View style={{ flex: 1 }}>
                <Input placeholder="HH:MM" value={r.close_time?.slice(0, 5) || ''} onChangeText={(v) => update(r.weekday, 'close_time', v)} />
              </View>
            </View>
          )}
        </Card>
      ))}
      <NeonButton title="Salvează programul" color={C.neon} onPress={save} />
    </View>
  );
}

function Blocked() {
  const [blocked, setBlocked] = useState([]);
  const load = () => fetchBlockedDays().then((d) => setBlocked(d.map((x) => x.day)));
  useEffect(() => { load(); }, []);

  async function toggle(d) {
    const key = dayString(d);
    try {
      if (blocked.includes(key)) await removeBlockedDay(key);
      else await addBlockedDay(key, null);
      load();
    } catch (e) {
      Alert.alert('Eroare', e.message);
    }
  }

  return (
    <View>
      <Section>Zile blocate</Section>
      <Text style={[text.muted, { marginBottom: 6 }]}>Apasă pe o zi ca s-o blochezi. Încă o apăsare o deblochează.</Text>
      <Card>
        <Calendar
          isBlocked={(k) => blocked.includes(k)}
          disableBlocked={false}
          onSelect={toggle}
          monthsAhead={2}
        />
      </Card>
    </View>
  );
}

function WeekPlanner() {
  const [offset, setOffset] = useState(0); // 0 = săptămâna curentă; nu se pot edita săptămânile trecute
  const [rows, setRows] = useState([]);
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    const start = addDays(mondayOf(new Date()), offset * 7);
    setWeekStart(start);
    setLoadError('');
    Promise.all([
      fetchWeeklyHours(),
      // Dacă tabelul de planificare nu există încă, afișăm programul standard și anunțăm eroarea
      fetchDayHours(dayString(start), dayString(addDays(start, 6))).catch((e) => {
        setLoadError('Planificarea nu s-a încărcat: ' + e.message + ' (rulează blocul SQL pentru day_hours)');
        return [];
      }),
      // Zilele blocate (tab-ul Blocat) apar închise și aici
      fetchBlockedDays().catch(() => []),
    ])
      .then(([weekly, planned, blockedAll]) => {
        const byDay = Object.fromEntries(planned.map((d) => [d.day, d]));
        const blockedSet = new Set(blockedAll.map((b) => b.day));
        setRows(
          Array.from({ length: 7 }, (_, i) => {
            const date = addDays(start, i);
            const key = dayString(date);
            const p = byDay[key];
            const blocked = blockedSet.has(key);
            // În JS getDay(): Duminică = 0
            const def = weekly.find((h) => h.weekday === date.getDay());
            const src = blocked && !p ? { closed: true } : p ?? def ?? { closed: true };
            return {
              dateStr: key,
              date,
              label: RO_DAYS[i],
              closed: !!src.closed,
              open: src.open_time?.slice(0, 5) ?? '',
              close: src.close_time?.slice(0, 5) ?? '',
              planned: !!p,
              blocked,
            };
          })
        );
      })
      .catch((e) => Alert.alert('Eroare', e.message));
  }, [offset]);

  function update(dateStr, field, value) {
    setRows((r) => r.map((x) => (x.dateStr === dateStr ? { ...x, [field]: value } : x)));
  }

  async function save() {
    const invalid = rows.find((r) => !r.closed && (!/^\d{2}:\d{2}$/.test(r.open) || !/^\d{2}:\d{2}$/.test(r.close)));
    if (invalid) {
      Alert.alert('Oră invalidă', `Completează ora în format HH:MM pentru ${invalid.label}.`);
      return;
    }
    try {
      await saveDayHours(
        // Zilele blocate fără planificare explicită nu se scriu: deblocarea le redă programul standard
        rows.filter((r) => !(r.blocked && !r.planned)).map((r) => ({
          day: r.dateStr,
          closed: r.closed,
          open_time: r.closed ? null : r.open,
          close_time: r.closed ? null : r.close,
        }))
      );
      Alert.alert('Săptămâna a fost salvată');
    } catch (e) {
      Alert.alert('Eroare', e.message);
    }
  }

  const weekEnd = addDays(weekStart, 6);
  const fmt = (d) => d.toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit' });

  return (
    <View>
      <Section>Planificare pe săptămâni</Section>
      <View style={styles.weekNav}>
        <Pressable
          disabled={offset === 0}
          onPress={() => setOffset((o) => o - 1)}
          style={[styles.navBtn, offset === 0 && { opacity: 0.25 }]}
        >
          <Text style={styles.navText}>‹</Text>
        </Pressable>
        <Text style={styles.weekRange}>{fmt(weekStart)} – {fmt(weekEnd)}</Text>
        <Pressable onPress={() => setOffset((o) => o + 1)} style={styles.navBtn}>
          <Text style={styles.navText}>›</Text>
        </Pressable>
      </View>
      <Text style={text.muted}>Zilele „planificat” au program setat special. Restul folosesc programul standard.</Text>
      {!!loadError && <Text style={[text.body, { color: C.danger, marginTop: 8 }]}>{loadError}</Text>}

      {rows.map((r) => (
        <Card key={r.dateStr} color={r.planned ? C.neon : undefined}>
          <View style={styles.dayHead}>
            <View>
              <Text style={styles.dayName}>{r.label}</Text>
              <Text style={styles.dayDate}>
                {fmt(r.date)}{r.blocked ? ' · BLOCAT' : r.planned ? ' · PLANIFICAT' : ''}
              </Text>
            </View>
            <OpenToggle closed={r.closed} onPress={() => update(r.dateStr, 'closed', !r.closed)} />
          </View>
          {!r.closed && (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Input placeholder="HH:MM" value={r.open} onChangeText={(v) => update(r.dateStr, 'open', v)} />
              </View>
              <View style={{ flex: 1 }}>
                <Input placeholder="HH:MM" value={r.close} onChangeText={(v) => update(r.dateStr, 'close', v)} />
              </View>
            </View>
          )}
        </Card>
      ))}
      <NeonButton title="Salvează săptămâna" color={C.neon} onPress={save} />
    </View>
  );
}

export default function AdminScreen() {
  const [tab, setTab] = useState('bookings');
  const [push, setPush] = useState(null); // { ok, reason }: merg notificările la anulări pe acest telefon?
  // luni dimineața: memento să faci programul pentru următoarele 2 săptămâni (doar pe telefonul admin-ului)
  useEffect(() => {
    requestReminderPermission()
      .then(() => ensureWeeklyPlanReminder())
      .catch((e) => console.warn('Plan reminder:', e.message));
    registerAdminPush()
      .then(setPush)
      .catch((e) => setPush({ ok: false, reason: e.message }));
  }, []);
  // „Program” are subtaburi: programul standard, planificarea pe săptămâni și zilele blocate
  const [sub, setSub] = useState('hours');
  const tabs = [
    ['bookings', 'Programări', C.neon],
    ['schedule', 'Program', C.neon],
    ['services', 'Prețuri', C.neon],
    ['promos', 'Promoții', C.neon],
  ];
  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <PageHead kicker="// PANOU ADMIN" title="Papu" />
      <SlideTabs tabs={tabs} value={tab} onChange={setTab} />
      {/* key = tab: la schimbarea tab-ului, conținutul apare din nou cu animație */}
      <FadeIn key={tab} style={{ marginTop: 4 }}>
        {tab === 'bookings' && push && !push.ok && push.reason !== 'web' && (
          <Card color={C.danger} style={{ marginBottom: 10 }}>
            <Text style={styles.pushWarn}>Notificările la anulări nu merg încă pe acest telefon. {push.reason}</Text>
          </Card>
        )}
        {tab === 'bookings' && <ReportedNicknames />}
        {tab === 'bookings' && <Bookings />}
        {tab === 'schedule' && (
          <View>
            <View style={styles.subRow}>
              <Chip label="Standard" active={sub === 'hours'} onPress={() => setSub('hours')} color={C.neon} />
              <Chip label="Pe săptămâni" active={sub === 'week'} onPress={() => setSub('week')} color={C.neon} />
              <Chip label="Blocat" active={sub === 'blocked'} onPress={() => setSub('blocked')} color={C.neon} />
            </View>
            {sub === 'hours' && <Hours />}
            {sub === 'week' && <WeekPlanner />}
            {sub === 'blocked' && <Blocked />}
          </View>
        )}
        {tab === 'services' && <Services />}
        {tab === 'promos' && <Promotions />}
      </FadeIn>
    </ScrollView>
  );
}

const styles = ss({
  pad: { padding: 16, paddingBottom: 60 },
  subRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 4 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 14, marginBottom: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 4 },
  label: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5, marginTop: 6 },
  when: { color: C.text, fontFamily: F.display, fontSize: 24, letterSpacing: 1, textTransform: 'uppercase' },
  cancelledCard: { opacity: 0.6 },
  calRemove: { alignSelf: 'flex-start', paddingVertical: 8, marginTop: 2 },
  calRemoveText: { color: C.text, fontFamily: F.semi, fontSize: 13, letterSpacing: 1.5, textDecorationLine: 'underline' },
  cancelledTag: { alignSelf: 'flex-start', color: C.text, backgroundColor: C.danger, fontFamily: F.display, fontSize: 12, letterSpacing: 1.5, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4, overflow: 'hidden' },
  pushWarn: { color: C.muted, fontFamily: F.body, fontSize: 13, lineHeight: 18 },
  whenTime: { color: C.neon, fontFamily: F.display, fontSize: 24 },
  service: { color: C.neon, fontFamily: F.bodySemi, fontSize: 15, marginTop: 2 },
  phone: { color: C.neon, fontFamily: F.mono, fontSize: 12, letterSpacing: 1, marginVertical: 4, ...glow(C.neon, 4) },
  dayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  dayName: { color: C.text, fontFamily: F.semi, fontSize: 20, letterSpacing: 0.5 },
  dayDate: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 1, marginTop: 2 },
  toggle: { borderWidth: 1, borderColor: C.border, borderRadius: 4, paddingVertical: 6, paddingHorizontal: 12 },
  toggleText: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5 },
  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 8 },
  navBtn: {
    width: 42,
    height: 38,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  dur: { marginTop: 10 },
  durRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  durMin: { color: C.text, fontFamily: F.bold, fontSize: 24, letterSpacing: -0.6 },
  photo: { width: '100%', aspectRatio: 1.6, borderRadius: 18, overflow: 'hidden', backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  photoImg: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  photoTag: { position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  photoTagText: { color: C.text, fontFamily: F.semi, fontSize: 13 },
  navText: { color: C.neon, fontSize: 24, lineHeight: 26 },
  weekRange: { color: C.text, fontFamily: F.display, fontSize: 22, letterSpacing: 1 },
});
