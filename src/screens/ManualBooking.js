import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  addManualBooking,
  calendar,
  fetchAllServices,
  fetchBlockedDays,
  fetchBookedRanges,
  fetchCalendarBusy,
  fetchDayHours,
  fetchSmartEnabled,
  fetchWeeklyHours,
} from '../api';
import { Calendar } from '../calendar';
import { normalizePhone } from '../phone';
import { addDays, buildSlots, dayString, formatTime, isAdjacentStart } from '../slots';
import { C, Card, Chip, F, Input, NeonButton, Section, text, ss } from '../ui';

// Programare adăugată de admin direct din tab-ul Programări (ex. client venit fără programare).
// Nu trece prin create_booking, deci nu se leagă de contul adminului.
export default function ManualBooking({ onDone, onCancel }) {
  const [services, setServices] = useState([]);
  const [service, setService] = useState(null);
  const [openServices, setOpenServices] = useState(false);
  const [day, setDay] = useState(null);
  const [weeklyHours, setWeeklyHours] = useState([]);
  const [dayHours, setDayHours] = useState([]);
  const [blocked, setBlocked] = useState(new Set());
  const [booked, setBooked] = useState([]);
  const [slot, setSlot] = useState(null);
  const [smartOn, setSmartOn] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      fetchAllServices(),
      fetchWeeklyHours(),
      fetchBlockedDays(),
      fetchSmartEnabled().catch(() => false),
    ])
      .then(([svc, wh, bd, sm]) => {
        setServices(svc.filter((x) => x.active));
        setWeeklyHours(wh);
        setBlocked(new Set(bd.map((b) => b.day)));
        setSmartOn(sm);
      })
      .catch((e) => Alert.alert('Eroare', e.message));
  }, []);

  // La schimbarea zilei: programul zilei și ocupările (inclusiv Google Calendar)
  useEffect(() => {
    if (!day) return undefined;
    let alive = true;
    setSlot(null);
    const from = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const to = addDays(from, 1);
    const fromISO = from.toISOString();
    const toISO = to.toISOString();
    Promise.all([
      fetchDayHours(dayString(day), dayString(day)),
      fetchBookedRanges(fromISO, toISO),
      fetchCalendarBusy(fromISO, toISO).catch(() => []),
    ])
      .then(([dh, ours, theirs]) => {
        if (!alive) return;
        setDayHours(dh);
        setBooked([...ours, ...theirs]);
      })
      .catch((e) => alive && Alert.alert('Eroare', e.message));
    return () => {
      alive = false;
    };
  }, [day]);

  const slots = useMemo(() => {
    if (!day || !service) return [];
    return buildSlots({
      dateStr: dayString(day),
      durationMin: service.duration_min,
      weeklyHours,
      dayHours,
      blockedDays: blocked,
      bookedRanges: booked,
    });
  }, [day, service, weeklyHours, dayHours, blocked, booked]);

  async function save() {
    if (!service || !day || !slot) {
      Alert.alert('Completează serviciul, ziua și ora');
      return;
    }
    if (name.trim().length < 2) {
      Alert.alert('Completează numele');
      return;
    }
    const p = normalizePhone(phone);
    if (!p.ok) {
      Alert.alert('Telefon', p.error);
      return;
    }
    setSaving(true);
    try {
      const { id } = await addManualBooking({
        serviceId: service.id,
        startsAt: slot.toISOString(),
        endsAt: new Date(slot.getTime() + service.duration_min * 60 * 1000).toISOString(),
        clientName: name.trim(),
        clientPhone: p.value,
      });
      // Eveniment în Google Calendar; dacă eșuează, programarea rămâne salvată
      calendar('create', { bookingId: id }).catch((e) => console.warn('Calendar sync:', e.message));
      Alert.alert('Programarea a fost adăugată');
      onDone();
    } catch (e) {
      Alert.alert('Eroare', e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <Section>Programare nouă</Section>
      <Text style={text.muted}>Serviciu</Text>
      <Pressable onPress={() => setOpenServices((o) => !o)} style={styles.select}>
        <Text style={[styles.selectText, !service && { color: C.muted }]}>
          {service ? `${service.name} · ${service.duration_min} min · ${service.price_ron} RON` : 'Alege serviciul'}
        </Text>
        <Text style={styles.caret}>{openServices ? '▲' : '▼'}</Text>
      </Pressable>
      {openServices && (
        <View style={styles.menu}>
          {services.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => {
                setService(s);
                setSlot(null);
                setOpenServices(false);
              }}
              style={[styles.option, service?.id === s.id && { backgroundColor: C.neon + '1A' }]}
            >
              <Text style={[styles.optionText, service?.id === s.id && { color: C.neon }]}>{s.name}</Text>
              <Text style={text.muted}>{s.duration_min} min · {s.price_ron} RON</Text>
            </Pressable>
          ))}
        </View>
      )}

      <Text style={[text.muted, styles.label]}>Ziua {service ? '' : '(alege serviciul întâi)'}</Text>
      <Calendar
        selected={day}
        onSelect={setDay}
        isBlocked={(k) => blocked.has(k)}
        disableBlocked={false}
        monthsAhead={1}
      />

      {day && !service && (
        <Text style={[text.muted, styles.label]}>Alege întâi serviciul de sus, ca să vezi orele libere.</Text>
      )}

      {day && service && (
        <View>
          <Text style={[text.muted, styles.label]}>Ora</Text>
          {slots.length === 0 && <Text style={text.muted}>Nu sunt ore libere în această zi.</Text>}
          <View style={styles.row}>
            {slots.map((s) => (
              <Chip
                key={s.toISOString()}
                label={formatTime(s)}
                active={slot?.getTime() === s.getTime()}
                tag={smartOn && isAdjacentStart(s, booked) ? 'RECOMANDAT' : undefined}
                color={C.neon}
                onPress={() => setSlot(s)}
              />
            ))}
          </View>
        </View>
      )}

      {slot && (
        <View>
          <Input placeholder="Nume" value={name} onChangeText={setName} />
          <Input placeholder="Telefon" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <NeonButton title={saving ? 'Se salvează…' : 'Salvează programarea'} color={C.neon} onPress={save} disabled={saving} />
        </View>
      )}

      <View style={{ marginTop: 10 }}>
        <NeonButton title="Renunță" color={C.muted} onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = ss({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  label: { marginTop: 10, marginBottom: 4 },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  selectText: { color: C.text, fontFamily: F.semi, fontSize: 18, letterSpacing: 0.5, flex: 1 },
  caret: { color: C.neon, fontFamily: F.display, fontSize: 16, marginLeft: 10 },
  menu: { borderWidth: 1, borderColor: C.border, marginBottom: 8 },
  option: { paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: C.border },
  optionText: { color: C.text, fontFamily: F.display, fontSize: 18, letterSpacing: 0.5 },
});
