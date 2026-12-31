import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import {
  addManualBooking,
  calendar,
  fetchAllServices,
  fetchBlockedDays,
  fetchBookedRanges,
  fetchCalendarBusy,
  fetchClients,
  fetchDayHours,
  fetchSmartEnabled,
  fetchWeeklyHours,
} from '../api';
import { Calendar } from '../calendar';
import { fold, searchClients } from '../clients';
import { normalizePhone } from '../phone';
import { addDays, buildSlots, dayString, formatTime, isAdjacentStart } from '../slots';
import { C, Card, Chip, F, Input, NeonButton, Section, text, ss } from '../ui';

const WD = ['Du', 'Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ'];
const today0 = () => addDays(new Date(), 0);
const dayLabel = (d) => {
  const n = Math.round((d - today0()) / 86400000);
  return n === 0 ? 'Azi' : n === 1 ? 'Mâine' : `${WD[d.getDay()]} ${d.getDate()}`;
};

// Programare adăugată rapid de Papu: numele (căutat printre clienții cunoscuți), serviciul, ziua, ora.
// Telefonul e opțional. Nu trece prin regulile clienților (limite, aprobare).
export default function ManualBooking({ onDone, onCancel }) {
  const [clients, setClients] = useState([]);
  const [client, setClient] = useState(null); // ales din listă
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [services, setServices] = useState([]);
  const [service, setService] = useState(null);
  const [day, setDay] = useState(today0);
  const [showCal, setShowCal] = useState(false);
  const [weeklyHours, setWeeklyHours] = useState([]);
  const [blocked, setBlocked] = useState(new Set());
  const [smartOn, setSmartOn] = useState(false);
  const [dayData, setDayData] = useState(null); // { key, hours, booked }; null = se încarcă
  const [slot, setSlot] = useState(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    Promise.all([fetchAllServices(), fetchWeeklyHours(), fetchBlockedDays(), fetchSmartEnabled().catch(() => false)])
      .then(([svc, wh, bd, sm]) => {
        const active = svc.filter((x) => x.active);
        setServices(active);
        setWeeklyHours(wh);
        setBlocked(new Set(bd.map((b) => b.day)));
        setSmartOn(sm);
      })
      .catch((e) => Alert.alert('Eroare', e.message));
    // fără lista de clienți, formularul merge în continuare: numele se scrie de mână
    fetchClients().then(setClients).catch((e) => console.warn('Clienți:', e.message));
  }, []);

  // Preselectat: serviciul cel mai cerut (după ultima vizită a fiecărui client)
  useEffect(() => {
    if (service || !services.length) return;
    const count = (s) => clients.filter((c) => c.serviceId === s.id).length;
    setService([...services].sort((a, b) => count(b) - count(a))[0]);
  }, [services, clients]);

  const dayKey = dayString(day);
  useEffect(() => {
    let alive = true;
    setSlot(null);
    setDayData(null);
    const fromISO = day.toISOString();
    const toISO = addDays(day, 1).toISOString();
    Promise.all([fetchDayHours(dayKey, dayKey), fetchBookedRanges(fromISO, toISO), fetchCalendarBusy(fromISO, toISO).catch(() => [])])
      .then(([hours, ours, theirs]) => alive && setDayData({ hours, booked: [...ours, ...theirs] }))
      .catch((e) => alive && Alert.alert('Eroare', e.message));
    return () => { alive = false; };
  }, [dayKey]);

  const slots = useMemo(() => {
    if (!service || !dayData) return [];
    return buildSlots({ dateStr: dayKey, durationMin: service.duration_min, weeklyHours, dayHours: dayData.hours, blockedDays: blocked, bookedRanges: dayData.booked });
  }, [dayKey, service, weeklyHours, dayData, blocked]);

  const hits = useMemo(() => (client ? [] : searchClients(clients, name)), [clients, client, name]);
  const strip = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today0(), i)), []);
  const inStrip = strip.some((d) => dayString(d) === dayKey);

  function pickClient(c) {
    setClient(c);
    setName(c.name);
    setPhone(c.phone);
    // de obicei vine pentru același lucru ca data trecută
    const last = services.find((s) => s.id === c.serviceId);
    if (last && last.id !== service?.id) { setService(last); setSlot(null); }
  }
  function typeName(v) {
    setName(v);
    if (client && fold(v) !== fold(client.name)) {
      setClient(null); // alt om: nu păstrăm telefonul celui ales înainte
      setPhone('');
    }
  }

  async function save() {
    if (savingRef.current) return;
    if (!name.trim()) return Alert.alert('Scrie numele clientului');
    let phoneValue = '';
    if (phone.trim()) {
      // un telefon vechi, venit din listă, se păstrează cum e; unul scris acum se verifică
      const p = normalizePhone(phone);
      if (!p.ok && phone !== client?.phone) return Alert.alert('Telefon', `${p.error} Sau lasă câmpul gol.`);
      phoneValue = p.ok ? p.value : phone;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const { id } = await addManualBooking({
        serviceId: service.id,
        startsAt: slot.toISOString(),
        endsAt: new Date(slot.getTime() + service.duration_min * 60000).toISOString(),
        clientName: name.trim(),
        clientPhone: phoneValue,
        clientId: client?.clientId ?? null,
      });
      // Eveniment în Google Calendar; dacă eșuează, programarea rămâne salvată
      calendar('create', { bookingId: id }).catch((e) => console.warn('Calendar sync:', e.message));
      onDone(`${name.trim()}, ${dayLabel(day).toLowerCase()} la ${formatTime(slot)}`);
    } catch (e) {
      Alert.alert('Nu s-a salvat', e.code === '23P01' ? 'Ora a fost ocupată între timp. Alege alta.' : e.message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Card>
      <Section>Programare nouă</Section>
      <Input placeholder="Numele clientului" value={name} onChangeText={typeName} autoCorrect={false} autoCapitalize="words" />
      {hits.length > 0 && (
        <View style={styles.hits}>
          {hits.map((c, i) => (
            <Pressable key={`${c.name}-${c.phone}-${i}`} onPress={() => pickClient(c)} style={[styles.hit, i > 0 && styles.hitLine]}>
              <Text style={styles.hitName}>{c.name}</Text>
              <Text style={text.muted}>{c.phone || 'fără telefon'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Input placeholder="Telefon (opțional)" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />

      <View style={[styles.row, styles.gap]}>
        {services.map((s) => (
          <Chip key={s.id} label={s.name} active={service?.id === s.id} onPress={() => { setService(s); setSlot(null); }} />
        ))}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.gap} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
        {strip.map((d) => (
          <Chip key={dayString(d)} label={dayLabel(d)} active={dayString(d) === dayKey} onPress={() => { setDay(d); setShowCal(false); }} />
        ))}
        <Chip label={inStrip ? 'Altă zi…' : day.toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' })} active={!inStrip} onPress={() => setShowCal((v) => !v)} />
      </ScrollView>
      {showCal && (
        <Calendar selected={day} onSelect={(d) => { setDay(d); setShowCal(false); }} isBlocked={(k) => blocked.has(k)} monthsAhead={3} />
      )}

      <View style={[styles.row, styles.gap]}>
        {!dayData && <Text style={text.muted}>Caut orele libere…</Text>}
        {dayData && service && slots.length === 0 && <Text style={text.muted}>Nu sunt ore libere în ziua asta.</Text>}
        {slots.map((s) => (
          <Chip key={s.toISOString()} label={formatTime(s)} active={slot?.getTime() === s.getTime()} tag={smartOn && isAdjacentStart(s, dayData.booked) ? 'recomandat' : undefined} onPress={() => setSlot(s)} />
        ))}
      </View>

      <NeonButton
        title={saving ? 'Se salvează…' : slot ? `Salvează · ${dayLabel(day)}, ${formatTime(slot)}` : 'Alege ora'}
        color={C.neon}
        onPress={save}
        disabled={saving || !slot || !name.trim()}
      />
      <NeonButton title="Renunță" color={C.muted} small onPress={onCancel} />
    </Card>
  );
}

const styles = ss({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gap: { marginTop: 10 },
  hits: { borderRadius: 18, backgroundColor: C.card, paddingHorizontal: 14, marginBottom: 6 },
  hit: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, gap: 10 },
  hitLine: { borderTopWidth: 1, borderTopColor: C.line },
  hitName: { color: C.text, fontFamily: F.semi, fontSize: 16, flexShrink: 1 },
});
