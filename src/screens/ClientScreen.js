import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  calendar,
  createBooking,
  fetchBlockedDays,
  fetchBookedRanges,
  fetchCalendarBusy,
  fetchDayHours,
  fetchInstagramPosts,
  fetchMyProfile,
  fetchServices,
  fetchWeeklyHours,
  fetchSmartEnabled,
  fetchBookingHorizon,
  fetchMyWaitlist,
  joinWaitlist,
  leaveWaitlist,
} from '../api';
import { registerClientPush } from '../push';
import { addDays, beyondHorizon, buildSlots, dayString, formatTime, isAdjacentStart, lastBookableDay, monthsUntil } from '../slots';
import { Calendar } from '../calendar';
import ServiceCarousel from './ServiceCarousel';
import { C, Card, Chip, F, FadeIn, Input, NeonButton, Section, glow, text } from '../ui';
import { Confetti, Marquee, RevealText, Slideshow } from '../fx';
import { requestReminderPermission, scheduleBookingReminders } from '../reminders';
import { registerScroller, tourRef } from '../tour';
import { normalizePhone } from '../phone';

const INSTAGRAM_URL = 'https://www.instagram.com/papu.the.barber/';

// Locația salonului. Apăsarea deschide Google Maps (link, fără cheie API, fără costuri).
const LOCATION = {
  name: 'PAPU THE BARBER',
  street: 'Strada Tulnicului nr. 16',
  city: 'Alba Iulia',
};
export const MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  `${LOCATION.street}, ${LOCATION.city}`
)}`;

const WD_LONG = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
const MONTHS_LONG = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

// Fotografii locale (licență liberă, Shopify Burst), câte una pentru fiecare serviciu
const PHOTOS = [
  require('../../assets/photos/fade.jpg'),
  require('../../assets/photos/razor.jpg'),
  require('../../assets/photos/pole.jpg'),
  require('../../assets/photos/shave.jpg'),
  require('../../assets/photos/clippers.jpg'),
  require('../../assets/photos/beard.jpg'),
];

// Hero de sus: diaporama cu fotografiile din Instagram și fotografiile locale, titlu mare, buton de programare
function Hero({ images, onCta }) {
  // „PROGRAMEAZĂ-TE” e un singur cuvânt lung: mărimea titlului se potrivește cu lățimea ecranului, ca să încapă pe un rând
  const { width } = useWindowDimensions();
  const titleSize = Math.min(58, Math.floor((Math.min(width, 520) - 40) / 7.4));
  return (
    <View style={styles.hero}>
      <Slideshow images={images} height={440} interval={5000}>
        <LinearGradient
          colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.92)', '#000000']}
          locations={[0, 0.45, 0.8, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Slideshow>
      <View style={styles.heroText}>
        <RevealText text="PROGRAMEAZĂ-TE ACUM" style={[styles.heroTitle, { fontSize: titleSize, lineHeight: Math.round(titleSize * 0.97) }]} delay={150} />
        <FadeIn delay={700}>
          <Text style={styles.heroSub}>Tuns și barbă, făcute cu atenție. Garanție până la ușă.</Text>
          <View ref={tourRef('cta')} style={{ alignSelf: 'stretch' }}>
            <NeonButton title="Alege serviciul dorit  →" onPress={onCta} />
          </View>
        </FadeIn>
      </View>
    </View>
  );
}

// Fotografia fiecărui serviciu, după nume (fără diferență de litere mari/mici). Dacă numele nu există,
// se folosește rotația din PHOTOS. fx = unde e subiectul pe orizontală (0 = stânga, 1 = dreapta),
// ar = lățime / înălțime: cardul e înalt și arată doar o fâșie din poză, centrată pe subiect.
const SERVICE_PHOTOS = {
  tuns: { src: require('../../assets/photos/tuns.jpg'), fx: 0.5, ar: 701 / 438 },
  'aranjat barbă': { src: require('../../assets/photos/barba.jpg'), fx: 0.55, ar: 679 / 452 },
  barbă: { src: require('../../assets/photos/barba.jpg'), fx: 0.55, ar: 679 / 452 },
  'tuns + barbă': { src: require('../../assets/photos/tuns-barba.jpg'), fx: 0.62, ar: 679 / 452 },
};
function photoFor(service, i) {
  return SERVICE_PHOTOS[(service.name || '').trim().toLowerCase()] || { src: PHOTOS[i % PHOTOS.length] };
}

function LocationCard() {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true })
    ).start();
  }, []);
  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 2.6] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] });

  return (
    <FadeIn>
      <Pressable onPress={() => Linking.openURL(MAPS_URL)}>
        <View style={styles.mapCard}>
          {/* Străzi stilizate, în tonuri de gri, ca o hartă întunecată */}
          {[-30, 40, 110, 160].map((r, i) => (
            <View key={`h${i}`} style={[styles.street, { top: 40 + i * 52, transform: [{ rotate: `${r / 8}deg` }] }]} />
          ))}
          {[20, 90, 170, 250].map((l, i) => (
            <View key={`v${i}`} style={[styles.streetV, { left: l }]} />
          ))}

          <View style={styles.pinWrap}>
            <Animated.View style={[styles.pinRing, { transform: [{ scale: ringScale }], opacity: ringOpacity }]} />
            <View style={styles.pin}>
              <Text style={styles.pinIcon}>✂︎</Text>
            </View>
          </View>

          <View style={styles.mapInfo}>
            <Text style={styles.mapName}>{LOCATION.name}</Text>
            <Text style={styles.mapAddr}>{LOCATION.street}</Text>
            <Text style={styles.mapAddr}>{LOCATION.city}</Text>
            <Text style={styles.mapCta}>DESCHIDE ÎN GOOGLE MAPS  →</Text>
          </View>
        </View>
      </Pressable>
    </FadeIn>
  );
}

// canBook: ești conectat sau ai ales să continui ca vizitator.
// onNeedChoice: apelat când nu poți programa încă, ca să afișeze alegerea „cont sau vizitator”.
// initialService: serviciul ales înainte, din ecranul de alegere.
export default function ClientScreen({ canBook = false, onNeedChoice = () => {}, initialService = null, onScrolledChange = () => {}, headerH = 0 }) {
  // poziția benzii cu text (în conținutul derulat) și înălțimea barei de sus, ca să știm când o atinge
  const tickerY = useRef(null);
  const headerRef = useRef(headerH);
  headerRef.current = headerH;
  // imaginea de sus se șterge (fade, pe ultimii 120 px) până când banda cu text ajunge sub bara de sus
  const heroFade = useRef(new Animated.Value(1)).current;
  // la plecarea de pe Programare, bara de sus revine transparentă
  useEffect(() => () => onScrolledChange(false), []);
  const [services, setServices] = useState([]);
  const [weeklyHours, setWeeklyHours] = useState([]);
  const [dayHours, setDayHours] = useState([]);
  const [blocked, setBlocked] = useState(new Set());
  const [service, setService] = useState(null);
  const [day, setDay] = useState(null);
  const [booked, setBooked] = useState([]);
  const [smartOn, setSmartOn] = useState(false);
  const [horizon, setHorizon] = useState(null); // până când se poate programa (null = fără limită)
  const lastDay = lastBookableDay(horizon);
  const [slot, setSlot] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [done, setDone] = useState(false);
  const [posts, setPosts] = useState([]);
  const [loggedIn, setLoggedIn] = useState(false);
  // lista de așteptare a clientului: { 'AAAA-LL-ZZ': id }
  const [waitDays, setWaitDays] = useState({});
  const [waitBusy, setWaitBusy] = useState(false);
  useEffect(() => {
    if (!loggedIn) return;
    fetchMyWaitlist()
      .then((list) => setWaitDays(Object.fromEntries(list.map((w) => [w.day, w.id]))))
      .catch((e) => console.warn('Waitlist:', e.message));
  }, [loggedIn]);
  const scrollRef = useRef(null);
  // tutorialul poate derula pagina până la servicii
  // derulare lină, pas cu pas, pentru tutorial (scrollTo animat nu se vede bine pe toate telefoanele)
  const offsetRef = useRef(0);
  useEffect(
    () =>
      registerScroller('client', (to, ms = 1100) => {
        // 'services' = titlul „SERVICII” chiar sub bara de sus (poziția reală, nu un număr fix)
        const target = to === 'services' ? Math.max(0, servicesTop.current - headerRef.current - 8) : to;
        const from = offsetRef.current;
        const t0 = Date.now();
        const id = setInterval(() => {
          const k = Math.min(1, (Date.now() - t0) / ms);
          const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; // easeInOutCubic
          const y = from + (target - from) * e;
          offsetRef.current = y;
          scrollRef.current?.scrollTo({ y, animated: false });
          if (k >= 1) clearInterval(id);
        }, 16);
      }),
    []
  );
  const dayY = useRef(0);
  // Derulare spre „Ziua” în așteptare: se face abia după ce secțiunea are poziția finală (după încărcarea serviciilor)
  const pendingDayScroll = useRef(false);
  // Unde se termină lista de servicii = unde începe „Ziua”. Se actualizează și pe web când se încarcă serviciile
  // (pe web, onLayout vine doar la schimbarea mărimii, nu și a poziției, deci dayY poate rămâne vechi).
  const servicesEnd = useRef(0);
  const servicesTop = useRef(0); // începutul secțiunii „SERVICII” (ținta butonului din hero)
  function tryPendingDayScroll() {
    if (!pendingDayScroll.current || !services.length || !servicesEnd.current) return;
    pendingDayScroll.current = false;
    setTimeout(scrollToDay, 80);
  }
  const timeY = useRef(0);
  const detailsY = useRef(0);
  const [slotsReady, setSlotsReady] = useState(false); // ocupările zilei sunt încărcate

  // Dacă ești conectat, completăm datele din profil. Vizitatorii le scriu manual.
  function prefillFromProfile() {
    fetchMyProfile()
      .then((p) => {
        if (!p) return;
        setLoggedIn(true);
        setName((n) => n || `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim());
        setPhone((ph) => ph || p.phone || '');
      })
      .catch(() => {});
  }
  useEffect(() => {
    prefillFromProfile();
  }, []);

  useEffect(() => {
    fetchInstagramPosts().then(setPosts).catch(() => setPosts([]));
  }, []);

  useEffect(() => {
    (async () => {
      setServices(await fetchServices());
      setWeeklyHours(await fetchWeeklyHours());
      fetchSmartEnabled().then(setSmartOn).catch(() => setSmartOn(false));
      fetchBookingHorizon().then(setHorizon).catch(() => setHorizon(null));
      const today = new Date();
      // calendarul arată luna curentă + 2 luni (max ~92 de zile)
      setDayHours(await fetchDayHours(dayString(today), dayString(addDays(today, 95))));
      const bd = await fetchBlockedDays();
      setBlocked(new Set(bd.map((b) => b.day)));
    })().catch((e) => Alert.alert('Eroare', e.message));
  }, []);

  // Serviciul ales dinainte (după ce clientul a continuat ca vizitator)
  useEffect(() => {
    if (!initialService) return;
    setService(initialService);
    setSlot(null);
    setDay(null);
    // pagina tocmai s-a reconstruit (după alegerea cont / vizitator): așteptăm poziția finală a secțiunii
    pendingDayScroll.current = true;
    const fallback = setTimeout(() => {
      if (pendingDayScroll.current) {
        pendingDayScroll.current = false;
        scrollToDay();
      }
    }, 1500);
    return () => clearTimeout(fallback);
  }, [initialService]);

  // Zi închisă: blocată de admin, sau fără program (excepție pe dată are prioritate față de săptămânal)
  function isClosed(k) {
    if (blocked.has(k)) return true;
    if (beyondHorizon(k, horizon)) return true; // după limita de săptămâni în avans aleasă de Papu
    const [y, m, d] = k.split('-').map(Number);
    const weekday = new Date(y, m - 1, d).getDay();
    const hours = dayHours.find((h) => h.day === k) ?? weeklyHours.find((h) => h.weekday === weekday);
    return !hours || hours.closed || !hours.open_time || !hours.close_time;
  }

  // Zi cu program diferit de cel standard (punct pe calendar). Planificarea săptămânii salvează toate zilele,
  // așa că marcăm doar ce diferă efectiv de programul standard.
  function isSpecial(k) {
    const o = dayHours.find((h) => h.day === k);
    if (!o || o.closed) return false; // zilele închise apar deja tăiate
    const [y, m, d] = k.split('-').map(Number);
    const w = weeklyHours.find((h) => h.weekday === new Date(y, m - 1, d).getDay());
    if (!w || w.closed) return true;
    return o.open_time?.slice(0, 5) !== w.open_time?.slice(0, 5) || o.close_time?.slice(0, 5) !== w.close_time?.slice(0, 5);
  }

  function scrollToDay() {
    const y = Math.max(dayY.current, servicesEnd.current);
    scrollRef.current?.scrollTo({ y: Math.max(0, y - headerRef.current - 16), animated: true });
  }

  function pickService(s) {
    if (!canBook) {
      onNeedChoice(s);
      return;
    }
    setService(s);
    setSlot(null);
    setDay(null);
    setTimeout(scrollToDay, 300);
  }

  // Încarcă intervalele ocupate pentru ziua aleasă. Până se încarcă, nu arătăm ore (ca să nu apară și să dispară).
  useEffect(() => {
    if (!day) return undefined;
    let alive = true;
    setBooked([]);
    setSlotsReady(false);
    const from = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const to = new Date(from.getTime() + 24 * 3600 * 1000);
    const fromISO = from.toISOString();
    const toISO = to.toISOString();
    Promise.all([
      fetchBookedRanges(fromISO, toISO),
      // Dacă Google Calendar nu răspunde, afișăm doar programările din aplicație
      fetchCalendarBusy(fromISO, toISO).catch(() => []),
    ])
      .then(([ours, theirs]) => {
        if (alive) setBooked([...ours, ...theirs]);
      })
      .catch((e) => alive && Alert.alert('Eroare', e.message))
      .finally(() => alive && setSlotsReady(true));
    return () => {
      alive = false;
    };
  }, [day]);

  // După ce s-a încărcat ziua, derulăm direct la ore
  useEffect(() => {
    if (!day || !slotsReady) return undefined;
    const t = setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, timeY.current - headerRef.current - 16), animated: true }), 150);
    return () => clearTimeout(t);
  }, [day, slotsReady]);

  // După ce alegi ora, derulăm direct la datele tale
  useEffect(() => {
    if (!slot) return undefined;
    const t = setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, detailsY.current - headerRef.current - 16), animated: true }), 150);
    return () => clearTimeout(t);
  }, [slot]);

  const slots = useMemo(() => {
    if (!day || !service) return [];
    return buildSlots({
      dateStr: dayString(day),
      durationMin: service.duration_min,
      weeklyHours,
      dayHours,
      blockedDays: blocked,
      bookedRanges: booked,
      smart: smartOn,
      // ca pe server: golul minim = cel mai scurt serviciu activ
      minServiceMin: services.length ? Math.min(...services.map((x) => x.duration_min)) : 15,
    });
  }, [day, service, services, weeklyHours, dayHours, blocked, booked, smartOn]);

  const dayFull = !!day && slotsReady && slots.length === 0 && booked.length > 0;
  const waitId = day ? waitDays[dayString(day)] : null;

  async function joinWait() {
    setWaitBusy(true);
    try {
      const key = dayString(day);
      await joinWaitlist(key, service.id);
      const list = await fetchMyWaitlist();
      setWaitDays(Object.fromEntries(list.map((w) => [w.day, w.id])));
      // cere voie pentru notificări și salvează adresa telefonului, ca să primești anunțul
      registerClientPush({ ask: true }).catch(() => {});
    } catch (e) {
      Alert.alert('Nu s-a putut', e.message);
    } finally {
      setWaitBusy(false);
    }
  }

  async function leaveWait() {
    setWaitBusy(true);
    try {
      await leaveWaitlist(waitId);
      setWaitDays((m) => {
        const next = { ...m };
        delete next[dayString(day)];
        return next;
      });
    } catch (e) {
      Alert.alert('Nu s-a putut', e.message);
    } finally {
      setWaitBusy(false);
    }
  }

  // un singur apel la o apăsare (dublu-tap pe rețea lentă ar trimite două programări)
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);

  async function confirm() {
    if (savingRef.current) return;
    if (!name.trim()) {
      Alert.alert('Completează numele');
      return;
    }
    const phoneRes = normalizePhone(phone);
    if (!phoneRes.ok) {
      Alert.alert('Telefon invalid', phoneRes.error);
      return;
    }
    const endsAt = new Date(slot.getTime() + service.duration_min * 60 * 1000);
    savingRef.current = true;
    setSaving(true);
    try {
      const booking = await createBooking({
        serviceId: service.id,
        startsAt: slot.toISOString(),
        endsAt: endsAt.toISOString(),
        clientName: name.trim(),
        clientPhone: phoneRes.value,
      });
      // Programarea e deja salvată; evenimentul din Google Calendar se creează în fundal
      calendar('create', { bookingId: booking.id }).catch((e) => console.warn('Calendar sync:', e.message));
      // memento-uri: cu o zi și cu o oră înainte (dacă ai permis notificările)
      requestReminderPermission()
        .then((ok) => ok && scheduleBookingReminders({ id: booking.id, starts_at: slot.toISOString(), serviceName: service.name, guest: !loggedIn }))
        .catch((e) => console.warn('Reminders:', e.message));
      setDone(true);
    } catch (e) {
      // 23P01 = suprapunere cu o programare existentă
      const taken = e.code === '23P01';
      Alert.alert(taken ? 'Slotul nu mai este liber' : 'Nu s-a putut programa', taken ? 'Alege alt interval.' : e.message);
      setSlot(null);
      setDay((d) => (d ? new Date(d) : d));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function reset() {
    setDone(false);
    setService(null);
    setDay(null);
    setSlot(null);
    setName('');
    setPhone('');
    prefillFromProfile(); // după o programare, datele din cont rămân completate
  }

  if (done) {
    return (
      <View style={styles.center}>
        <Confetti />
        <FadeIn>
          <Card color={C.lime} style={{ width: '100%', padding: 24 }}>
            <Text style={styles.bigOk}>CONFIRMAT</Text>
            <Text style={text.strong}>{service.name}</Text>
            <Text style={text.body}>
              {day.toLocaleDateString('ro-RO')} la {formatTime(slot)}
            </Text>
            <Text style={text.muted}>Plata se face la salon.</Text>
            <Text style={text.muted}>Pentru modificări sună la 0745 210 590.</Text>
            {loggedIn && <Text style={[text.muted, { marginTop: 6 }]}>O găsești oricând în „Contul meu”.</Text>}
          </Card>
        </FadeIn>
        <NeonButton title="Programare nouă" onPress={reset} color={C.lime} />
      </View>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.container}
      scrollEventThrottle={16}
      onScroll={(e) => {
        const y = e.nativeEvent.contentOffset.y;
        offsetRef.current = y;
        if (tickerY.current == null) return;
        // d: cât de departe e banda cu text de bara de sus (0 = o atinge)
        const d = tickerY.current - (y + headerRef.current);
        // bara devine opacă doar când banda cu text ajunge chiar sub ea
        onScrolledChange(d <= 0);
        heroFade.setValue(Math.max(0, Math.min(1, d / 120)));
      }}
    >
      <Animated.View style={[styles.heroWrap, { opacity: heroFade }]}>
        <Hero
          images={[...posts.slice(0, 4).map((p) => p.imageUrl), ...PHOTOS]}
          onCta={() => scrollRef.current?.scrollTo({ y: Math.max(0, servicesTop.current - headerRef.current + 10), animated: true })}
        />
      </Animated.View>
      <View onLayout={(e) => { tickerY.current = e.nativeEvent.layout.y; }}>
        <Marquee
          items={['PROGRAMEAZĂ-TE ONLINE', 'PAPU THE BARBER', 'BARBERSHOP ALBA IULIA']}
          style={styles.ticker}
          textStyle={styles.tickerText}
        />
      </View>

      {/* Serviciile: carusel cu glisare și săgeți. Sfârșitul lui = unde începe „Ziua” (pentru derulare). */}
      <ServiceCarousel
        services={services}
        selectedId={service?.id}
        onPick={pickService}
        photoFor={photoFor}
        onLayout={(e) => {
          const { y, height } = e.nativeEvent.layout;
          servicesTop.current = y;
          servicesEnd.current = height > 0 ? y + height : 0;
          tryPendingDayScroll();
        }}
      />

      {service && (
        <View
          onLayout={(e) => {
            dayY.current = e.nativeEvent.layout.y;
            tryPendingDayScroll();
          }}
        >
          <Section>Ziua</Section>
          {lastDay && (
            <Text style={[text.muted, { marginBottom: 8 }]}>
              Programările sunt deschise până {WD_LONG[lastDay.getDay()]}, {lastDay.getDate()} {MONTHS_LONG[lastDay.getMonth()]}.
            </Text>
          )}
          <Calendar
            selected={day}
            onSelect={(d) => { setDay(d); setSlot(null); }}
            isBlocked={isClosed}
            isMarked={isSpecial}
            monthsAhead={monthsUntil(lastDay, 2)}
          />
        </View>
      )}

      {day && (
        <View onLayout={(e) => { timeY.current = e.nativeEvent.layout.y; }}>
          <Section>Ora</Section>
          {!slotsReady && <Text style={text.muted}>Se încarcă intervalele libere…</Text>}
          {slotsReady && slots.length === 0 && !dayFull && <Text style={text.muted}>Nu sunt intervale libere în această zi.</Text>}
          {dayFull && (
            <Card color={C.pink}>
              <Text style={styles.waitTitle}>ZIUA E PLINĂ</Text>
              <Text style={text.body}>Papu nu mai are locuri libere în această zi.</Text>
              {waitId ? (
                <>
                  <Text style={[text.muted, { marginTop: 6 }]}>
                    Ești pe lista de așteptare. Dacă se eliberează un loc, primești notificare și îl vezi în „Contul meu”.
                  </Text>
                  <Pressable onPress={leaveWait} disabled={waitBusy} style={styles.waitLeave}>
                    <Text style={styles.waitLeaveText}>IEȘI DE PE LISTĂ</Text>
                  </Pressable>
                </>
              ) : loggedIn ? (
                <View style={{ marginTop: 12 }}>
                  <NeonButton title="Intră pe lista de așteptare" color={C.neon} disabled={waitBusy} onPress={joinWait} />
                </View>
              ) : (
                <Text style={[text.muted, { marginTop: 6 }]}>
                  Intră în „Contul meu” ca să te pui pe lista de așteptare și să fii anunțat când se eliberează un loc.
                </Text>
              )}
            </Card>
          )}
          {slotsReady && (
            <View style={styles.row}>
              {slots.map((s) => (
                <Chip
                  key={s.toISOString()}
                  active={slot?.getTime() === s.getTime()}
                  label={formatTime(s)}
                  tag={smartOn && isAdjacentStart(s, booked) ? 'RECOMANDAT' : undefined}
                  color={C.lime}
                  onPress={() => setSlot(s)}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {slot && (
        <View onLayout={(e) => { detailsY.current = e.nativeEvent.layout.y; }}>
          <Section color={C.lime}>Datele tale</Section>
          <Input placeholder="Nume" value={name} onChangeText={setName} />
          <Input placeholder="Telefon" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <NeonButton title={saving ? 'Se trimite…' : 'Confirmă programarea'} color={C.lime} onPress={confirm} disabled={saving} />
          <Text style={[text.muted, { textAlign: 'center', marginTop: 10 }]}>Fără plată în aplicație. Plătești la salon.</Text>
          {!loggedIn && (
            <Text style={[text.muted, { textAlign: 'center', marginTop: 6 }]}>
              Programezi ca vizitator. Ca să-ți vezi și să-ți anulezi programările din aplicație, intră în „Contul meu”.
            </Text>
          )}
        </View>
      )}

      <Section>Locație</Section>
      <LocationCard />
      <NeonButton title="Sună · 0745 210 590" color={C.neon} onPress={() => Linking.openURL('tel:+40745210590')} />

      <Section color={C.muted}>Instagram</Section>
      <NeonButton title="Instagram-ul lui Papu" color={C.neon} onPress={() => Linking.openURL(INSTAGRAM_URL)} />
      {posts.length > 0 && (
        <View style={styles.grid}>
          {posts.map((p) => (
            <Pressable key={p.id} onPress={() => Linking.openURL(p.permalink)} style={[styles.tile, glow(C.neon, 4)]}>
              <Image source={{ uri: p.imageUrl }} style={styles.tileImg} />
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingBottom: 60 },
  // Bandă tip știri: neon plin, text negru condensat
  ticker: { backgroundColor: C.neon, borderWidth: 0, borderBottomWidth: 0, paddingVertical: 9, marginHorizontal: -16 },
  tickerText: { color: '#000', fontFamily: F.display, fontSize: 22, letterSpacing: 1.5 },
  heroWrap: { marginHorizontal: -16 },
  hero: { height: 440, overflow: 'hidden', backgroundColor: '#000' },
  heroText: { padding: 20, position: 'absolute', left: 0, right: 0, bottom: 0 },
  heroKicker: { color: C.neon, fontFamily: F.mono, fontSize: 12, letterSpacing: 1, marginBottom: 8 },
  heroTitle: { color: C.text, fontFamily: F.display, fontSize: 58, lineHeight: 56, letterSpacing: 1, textTransform: 'uppercase' },
  heroSub: { color: C.muted, fontFamily: F.body, fontSize: 15, marginTop: 10, marginBottom: 14 },
  head: { marginTop: 18, marginBottom: 14 },
  kicker: { color: C.neon, fontFamily: F.mono, fontSize: 12, letterSpacing: 1.5 },
  title: { color: C.text, fontFamily: F.display, fontSize: 46, lineHeight: 48, letterSpacing: 1.5, textTransform: 'uppercase', marginTop: 6 },
  sub: { color: C.muted, fontFamily: F.body, fontSize: 15, marginTop: 6 },
  center: { flex: 1, padding: 20, justifyContent: 'center', backgroundColor: C.bg },
  bigOk: { color: C.lime, fontFamily: F.display, fontSize: 40, letterSpacing: 2, marginBottom: 6, textTransform: 'uppercase' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  waitLeave: { alignSelf: 'flex-start', paddingVertical: 10, marginTop: 6 },
  waitLeaveText: { color: C.muted, fontFamily: F.semi, fontSize: 13, letterSpacing: 1.5 },
  waitTitle: { color: C.pink, fontFamily: F.display, fontSize: 22, letterSpacing: 1.5, marginBottom: 4 },
  serviceCard: { paddingVertical: 14 },
  serviceImg: { width: '100%', height: 160, borderRadius: 4, marginBottom: 12, backgroundColor: '#111' },
  serviceRow: { flexDirection: 'row', alignItems: 'center' },
  serviceName: { color: C.text, fontFamily: F.semi, fontSize: 24, textTransform: 'uppercase', letterSpacing: 0.5 },
  serviceMeta: { color: C.muted, fontFamily: F.mono, fontSize: 12, letterSpacing: 1, marginTop: 2 },
  price: { color: C.neon, fontFamily: F.display, fontSize: 44, marginLeft: 12 },
  priceCur: { fontFamily: F.mono, fontSize: 13, color: C.muted },
  mapCard: {
    height: 260,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#15181c',
    borderWidth: 1,
    borderColor: C.neon,
    ...glow(C.neon, 6),
  },
  street: { position: 'absolute', left: -40, right: -40, height: 9, backgroundColor: '#23282e' },
  streetV: { position: 'absolute', top: -20, bottom: -20, width: 7, backgroundColor: '#1f2429' },
  pinWrap: { position: 'absolute', top: 50, left: 0, right: 0, alignItems: 'center' },
  pinRing: { position: 'absolute', top: 14, width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: C.neon },
  pin: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: C.neon,
    alignItems: 'center',
    justifyContent: 'center',
    ...glow(C.neon, 14),
  },
  pinIcon: { color: '#000', fontSize: 22 },
  mapInfo: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.78)',
    borderTopWidth: 1,
    borderColor: C.neon,
  },
  mapName: { color: C.neon, fontFamily: F.mono, fontSize: 12, letterSpacing: 2, marginBottom: 4 },
  mapAddr: { color: C.text, fontFamily: F.semi, fontSize: 20, textTransform: 'uppercase', letterSpacing: 0.5 },
  mapCta: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 1, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 10 },
  tile: { width: '32.5%', aspectRatio: 1, marginBottom: 4 },
  tileImg: { width: '100%', height: '100%', borderRadius: 8, backgroundColor: C.surface },
});
