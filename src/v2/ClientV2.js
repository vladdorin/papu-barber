// Programare (v2): pagina de start a aplicației, cu designul site-ului nou.
// Logica e aceeași ca în ClientScreen (v1): cont sau vizitator, lista de așteptare, sloturi „smart”,
// mementouri și sincronizarea cu Google Calendar. Se schimbă doar prezentarea.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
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
import { requestReminderPermission, scheduleBookingReminders } from '../reminders';
import { addDays, beyondHorizon, buildSlots, dayString, formatTime, isAdjacentStart, lastBookableDay, monthsUntil } from '../slots';
import { normalizePhone } from '../phone';
import { Calendar } from '../calendar';
import { Confetti, Marquee, RevealText, Slideshow } from '../fx';
import { registerScroller, tourRef } from '../tour';
import { DEMO, V3 } from '../flavor';
import { C, F } from '../theme';
import { Button, Card, Chip, EASE, Eyebrow, Input, SerifTitle, shadow, text } from './kit';
import NavSwipe from './NavSwipe';
import { WX_WORD, WxIcon, loadWeather, weatherAt, wxAdvice, wxKind } from './Weather';

const INSTAGRAM_URL = 'https://www.instagram.com/papu.the.barber/';
const PHONE = '+40745210590';

const PHOTOS = {
  fade: require('../../assets/photos/fade.jpg'),
  fade2: require('../../assets/photos/fade2.jpg'),
  shave: require('../../assets/photos/shave.jpg'),
  pole: require('../../assets/photos/pole.jpg'),
  razor: require('../../assets/photos/razor.jpg'),
  beard: require('../../assets/photos/beard.jpg'),
  clippers: require('../../assets/photos/clippers.jpg'),
  hooks: require('../../assets/photos/hooks.jpg'),
  tuns: require('../../assets/photos/tuns.jpg'),
  barba: require('../../assets/photos/barba.jpg'),
  tunsBarba: require('../../assets/photos/tuns-barba.jpg'),
};
const SVC_INFO = {
  tuns: { desc: 'Fade sau clasic, cum îți stă bine.', img: PHOTOS.tuns },
  'aranjat barbă': { desc: 'Contur cu brici, formă curată și finisaj.', img: PHOTOS.barba },
  barbă: { desc: 'Contur cu brici, formă curată și finisaj.', img: PHOTOS.barba },
  'tuns + barbă': { desc: 'Pachetul complet, într-o singură vizită.', img: PHOTOS.tunsBarba },
};
const FALLBACK = [PHOTOS.fade2, PHOTOS.razor, PHOTOS.clippers, PHOTOS.beard];
const svcInfo = (s, i) => SVC_INFO[(s.name || '').trim().toLowerCase()] || { desc: '', img: FALLBACK[i % FALLBACK.length] };
// Imaginile locale primesc implicit mărimea originală (ex. 1600×1066), care bate absoluteFill:
// în cutie s-ar vedea doar colțul de sus, mărit. Cu lățime/înălțime 100% poza se potrivește în cutie.
const FILL = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' };
// v3: titlurile mari din v1 (condensat, majuscule)
const CONDENSED = 'BarlowCondensed-ExtraBold';
const HERO_PHOTOS = [PHOTOS.fade, PHOTOS.razor, PHOTOS.pole, PHOTOS.shave, PHOTOS.clippers, PHOTOS.beard];
// proporțiile pozelor locale (lățime / înălțime), ca galeria v3 să le arate întregi, fără decupare
const RATIO = new Map([
  [PHOTOS.fade2, 1600 / 1066], [PHOTOS.beard, 1.5], [PHOTOS.razor, 1.5], [PHOTOS.hooks, 1600 / 2397],
  [PHOTOS.clippers, 1.5], [PHOTOS.shave, 2 / 3], [PHOTOS.fade, 1.5], [PHOTOS.pole, 2 / 3],
]);
const GALLERY = [PHOTOS.fade2, PHOTOS.beard, PHOTOS.razor, PHOTOS.hooks, PHOTOS.clippers, PHOTOS.shave, PHOTOS.fade, PHOTOS.pole];
const price = (s) => Number(s.price_ron).toLocaleString('ro-RO', { maximumFractionDigits: 2 });

const WD_SHORT = ['Du', 'Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ'];
const WD_FULL = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
const WD_LIST = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const MON_SHORT = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const hm = (t) => (t ? t.slice(0, 5) : '');
const today0 = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const longDate = (d) => `${cap(WD_FULL[d.getDay()])}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
function relDay(d) {
  const diff = Math.round((d - today0()) / 864e5);
  if (diff === 0) return 'azi';
  if (diff === 1) return 'mâine';
  if (diff < 7) return WD_FULL[d.getDay()];
  return `${d.getDate()} ${MON_SHORT[d.getMonth()]}`;
}
const STRIP_DAYS = 21;

// ---------------------------------------------------------------- mici piese vizuale
function Pulse({ off }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (off) return undefined;
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 2000, easing: EASE, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [off]);
  const color = off ? '#c0694f' : '#3f9b5b';
  return (
    <View style={{ width: 8, height: 8 }}>
      {!off && <Animated.View style={[st.pulseRing, { backgroundColor: color, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 3.2] }) }] }]} />}
      <View style={[st.pulseDot, { backgroundColor: color }]} />
    </View>
  );
}

// Apariție la scroll: blocul urcă și apare când intră în ecran (o singură dată).
// Componenta Reveal are aceeași identitate la fiecare randare: altfel s-ar remonta la fiecare
// actualizare a ecranului, iar animația pornită s-ar opri la jumătate (blocul ar rămâne invizibil).
function useReveal(scrollY, viewH) {
  const items = useRef([]);
  const fired = useRef(new Set());
  const vh = useRef(viewH);
  vh.current = viewH;
  useEffect(() => {
    const check = ({ value }) => {
      items.current.forEach((it) => {
        if (fired.current.has(it.key) || it.y == null) return;
        if (value + vh.current * 0.92 > it.y) {
          fired.current.add(it.key);
          Animated.timing(it.v, { toValue: 1, duration: 900, delay: it.delay, easing: EASE, useNativeDriver: true }).start();
        }
      });
    };
    const id = scrollY.addListener(check);
    const t = setTimeout(() => check({ value: 0 }), 250); // ce e deja în ecran la pornire
    return () => { scrollY.removeListener(id); clearTimeout(t); };
  }, [viewH]);
  const comp = useRef(null);
  if (!comp.current) {
    comp.current = function Reveal({ id, delay = 0, children, style, onY }) {
      let it = items.current.find((x) => x.key === id);
      if (!it) {
        it = { key: id, v: new Animated.Value(0), y: null, delay };
        items.current.push(it);
      }
      return (
        <Animated.View
          onLayout={(e) => {
            it.y = e.nativeEvent.layout.y;
            onY?.(it.y);
            if (!fired.current.has(id) && it.y < vh.current * 0.9) {
              fired.current.add(id);
              Animated.timing(it.v, { toValue: 1, duration: 900, delay: it.delay + 150, easing: EASE, useNativeDriver: true }).start();
            }
          }}
          style={[style, { opacity: it.v, transform: [{ translateY: it.v.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) }, { scale: it.v.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1] }) }] }]}
        >
          {children}
        </Animated.View>
      );
    };
  }
  return comp.current;
}

function CheckMark() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 900, easing: EASE, useNativeDriver: false }).start();
  }, []);
  const AnimatedCircle = useMemo(() => Animated.createAnimatedComponent(Circle), []);
  const AnimatedPath = useMemo(() => Animated.createAnimatedComponent(Path), []);
  return (
    <Svg width={76} height={76} viewBox="0 0 52 52">
      <AnimatedCircle cx={26} cy={26} r={24} fill="none" stroke={C.text} strokeWidth={2} strokeDasharray="151" strokeDashoffset={v.interpolate({ inputRange: [0, 0.7], outputRange: [151, 0], extrapolate: 'clamp' })} />
      <AnimatedPath d="M15 27l7 7 15-16" fill="none" stroke={C.text} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="36" strokeDashoffset={v.interpolate({ inputRange: [0.45, 1], outputRange: [36, 0], extrapolate: 'clamp' })} />
    </Svg>
  );
}

// Cifrele orei: alunecă la schimbare
function BigTime({ value }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 550, easing: EASE, useNativeDriver: true }).start();
  }, [value]);
  return (
    <Animated.Text style={[st.bigTime, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>{value}</Animated.Text>
  );
}

// ---------------------------------------------------------------- ecranul
export default function ClientV2({ canBook = false, onNeedChoice = () => {}, initialService = null, bookNonce = 0, topPad = 0, bottomPad = 0 }) {
  const { width: W, height: H } = useWindowDimensions();
  const scrollY = useRef(new Animated.Value(0)).current;
  const Reveal = useReveal(scrollY, H);
  const scrollRef = useRef(null);
  const offsetRef = useRef(0);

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
  const [waitDays, setWaitDays] = useState({});
  const [waitBusy, setWaitBusy] = useState(false);
  const [slotsReady, setSlotsReady] = useState(false);
  const [showCal, setShowCal] = useState(false);
  const [wx, setWx] = useState(null); // prognoza pe ore
  const [nextFree, setNextFree] = useState(undefined); // undefined = se caută, null = nimic
  const [lightbox, setLightbox] = useState(null); // indexul din galerie

  // pozițiile secțiunilor, pentru derulări
  const pos = useRef({ services: 0, booker: 0, steps: {} });

  useEffect(() => {
    if (!loggedIn) return;
    fetchMyWaitlist()
      .then((list) => setWaitDays(Object.fromEntries(list.map((w) => [w.day, w.id]))))
      .catch((e) => console.warn('Waitlist:', e.message));
  }, [loggedIn]);

  function scrollTo(y) {
    scrollRef.current?.scrollTo({ y: Math.max(0, y - topPad - 8), animated: true });
  }
  const scrollToBooking = () => scrollTo(pos.current.booker);
  const scrollToStep = (k) => scrollTo(pos.current.booker + (pos.current.steps[k] || 0));

  // tutorialul derulează până la servicii
  useEffect(
    () =>
      registerScroller('client', (to, ms = 1100) => {
        const target = to === 'services' ? Math.max(0, pos.current.services - topPad - 8) : to;
        const from = offsetRef.current;
        const t0 = Date.now();
        const id = setInterval(() => {
          const k = Math.min(1, (Date.now() - t0) / ms);
          const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
          scrollRef.current?.scrollTo({ y: from + (target - from) * e, animated: false });
          if (k >= 1) clearInterval(id);
        }, 16);
      }),
    [topPad]
  );

  // butonul „Programează-te” din bara de sus
  useEffect(() => {
    if (bookNonce) setTimeout(scrollToBooking, 120);
  }, [bookNonce]);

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
  useEffect(() => { prefillFromProfile(); }, []);
  useEffect(() => { fetchInstagramPosts().then(setPosts).catch(() => setPosts([])); }, []);
  useEffect(() => { loadWeather().then(setWx).catch(() => setWx(new Map())); }, []);

  useEffect(() => {
    (async () => {
      setServices(await fetchServices());
      setWeeklyHours(await fetchWeeklyHours());
      fetchSmartEnabled().then(setSmartOn).catch(() => setSmartOn(false));
      fetchBookingHorizon().then(setHorizon).catch(() => setHorizon(null));
      const today = new Date();
      setDayHours(await fetchDayHours(dayString(today), dayString(addDays(today, 95))));
      const bd = await fetchBlockedDays();
      setBlocked(new Set(bd.map((b) => b.day)));
    })().catch((e) => Alert.alert('Eroare', e.message));
  }, []);

  // serviciul ales înainte (după alegerea „cont sau vizitator”)
  useEffect(() => {
    if (!initialService) return undefined;
    setService(initialService);
    setSlot(null);
    setDay(null);
    const t = setTimeout(() => scrollToStep('day'), 700);
    return () => clearTimeout(t);
  }, [initialService]);

  function hoursOf(k) {
    if (blocked.has(k)) return null;
    const [y, m, d] = k.split('-').map(Number);
    const weekday = new Date(y, m - 1, d).getDay();
    const h = dayHours.find((x) => x.day === k) ?? weeklyHours.find((x) => x.weekday === weekday);
    return !h || h.closed || !h.open_time || !h.close_time ? null : h;
  }
  // închisă sau după limita de săptămâni în avans aleasă de Papu (programul salonului nu se schimbă)
  const isClosed = (k) => !hoursOf(k) || beyondHorizon(k, horizon);
  function isSpecial(k) {
    const o = dayHours.find((h) => h.day === k);
    if (!o || o.closed) return false;
    const [y, m, d] = k.split('-').map(Number);
    const w = weeklyHours.find((h) => h.weekday === new Date(y, m - 1, d).getDay());
    if (!w || w.closed) return true;
    return o.open_time?.slice(0, 5) !== w.open_time?.slice(0, 5) || o.close_time?.slice(0, 5) !== w.close_time?.slice(0, 5);
  }
  const minServiceMin = services.length ? Math.min(...services.map((x) => x.duration_min)) : 15;

  async function rangesFor(d) {
    const from = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const to = new Date(from.getTime() + 864e5);
    const [ours, theirs] = await Promise.all([
      fetchBookedRanges(from.toISOString(), to.toISOString()),
      fetchCalendarBusy(from.toISOString(), to.toISOString()).catch(() => []),
    ]);
    return [...ours, ...theirs];
  }

  // Prima oră liberă (pentru „Tuns” sau primul serviciu), afișată sus
  useEffect(() => {
    if (!services.length || !weeklyHours.length) return undefined;
    let alive = true;
    const svc = services.find((s) => s.name.trim().toLowerCase() === 'tuns') || services[0];
    (async () => {
      for (let i = 0; i < 14 && alive; i++) {
        const d = addDays(today0(), i);
        if (isClosed(dayString(d))) continue;
        const list = buildSlots({ dateStr: dayString(d), durationMin: svc.duration_min, weeklyHours, dayHours, blockedDays: blocked, bookedRanges: await rangesFor(d), smart: smartOn, minServiceMin });
        if (list.length) { if (alive) setNextFree(list[0]); return; }
      }
      if (alive) setNextFree(null);
    })().catch(() => alive && setNextFree(null));
    return () => { alive = false; };
  }, [services, weeklyHours, dayHours, blocked, smartOn, horizon]);

  function pickService(s) {
    if (!canBook) {
      onNeedChoice(s);
      return;
    }
    setService(s);
    setSlot(null);
    if (day && isClosed(dayString(day))) setDay(null);
    setTimeout(() => scrollToStep('day'), 250);
  }

  // ocupările zilei alese
  useEffect(() => {
    if (!day) return undefined;
    let alive = true;
    setBooked([]);
    setSlotsReady(false);
    rangesFor(day)
      .then((r) => alive && setBooked(r))
      .catch((e) => alive && Alert.alert('Eroare', e.message))
      .finally(() => alive && setSlotsReady(true));
    return () => { alive = false; };
  }, [day]);

  const slots = useMemo(() => {
    if (!day || !service) return [];
    return buildSlots({ dateStr: dayString(day), durationMin: service.duration_min, weeklyHours, dayHours, blockedDays: blocked, bookedRanges: booked, smart: smartOn, minServiceMin });
  }, [day, service, services, weeklyHours, dayHours, blocked, booked, smartOn]);

  const dayFull = !!day && slotsReady && slots.length === 0 && booked.length > 0;
  const waitId = day ? waitDays[dayString(day)] : null;

  async function joinWait() {
    setWaitBusy(true);
    try {
      await joinWaitlist(dayString(day), service.id);
      const list = await fetchMyWaitlist();
      setWaitDays(Object.fromEntries(list.map((w) => [w.day, w.id])));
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
      setWaitDays((m) => { const next = { ...m }; delete next[dayString(day)]; return next; });
    } catch (e) {
      Alert.alert('Nu s-a putut', e.message);
    } finally {
      setWaitBusy(false);
    }
  }

  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  async function confirm() {
    if (savingRef.current) return;
    if (!name.trim()) return Alert.alert('Completează numele');
    const phoneRes = normalizePhone(phone);
    if (!phoneRes.ok) return Alert.alert('Telefon invalid', phoneRes.error);
    const endsAt = new Date(slot.getTime() + service.duration_min * 60 * 1000);
    savingRef.current = true;
    setSaving(true);
    try {
      const booking = await createBooking({ serviceId: service.id, startsAt: slot.toISOString(), endsAt: endsAt.toISOString(), clientName: name.trim(), clientPhone: phoneRes.value });
      calendar('create', { bookingId: booking.id }).catch((e) => console.warn('Calendar sync:', e.message));
      if (!DEMO) {
        requestReminderPermission()
          .then((ok) => ok && scheduleBookingReminders({ id: booking.id, starts_at: slot.toISOString(), serviceName: service.name, guest: !loggedIn }))
          .catch((e) => console.warn('Reminders:', e.message));
      }
      setDone(true);
      setTimeout(scrollToBooking, 80);
    } catch (e) {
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
    prefillFromProfile();
  }

  // ---- program și stare „deschis acum”
  const status = useMemo(() => {
    if (!weeklyHours.length) return null;
    const now = new Date();
    const toMin = (t) => { const [a, b] = hm(t).split(':').map(Number); return a * 60 + b; };
    const mins = now.getHours() * 60 + now.getMinutes();
    const h = hoursOf(dayString(now));
    if (h && mins >= toMin(h.open_time) && mins < toMin(h.close_time)) return { open: true, text: `Deschis acum · până la ${hm(h.close_time)}` };
    if (h && mins < toMin(h.open_time)) return { open: false, text: `Închis acum · deschide azi la ${hm(h.open_time)}` };
    for (let i = 1; i < 14; i++) {
      const d = addDays(today0(), i);
      const nh = hoursOf(dayString(d));
      if (nh) return { open: false, text: `Închis acum · deschide ${relDay(d)} la ${hm(nh.open_time)}` };
    }
    return { open: false, text: 'Închis acum' };
  }, [weeklyHours, dayHours, blocked]);

  const strip = useMemo(() => Array.from({ length: STRIP_DAYS }, (_, i) => addDays(today0(), i)), []);
  const w = slot ? weatherAt(wx, slot) : null;
  const kind = w ? wxKind(w.code, w.day) : null;
  const gallery = [...posts.slice(0, 6).map((p) => ({ uri: p.imageUrl, link: p.permalink })), ...GALLERY.map((src) => ({ src }))].slice(0, 10);
  const heroSize = Math.min(64, Math.round(W * 0.135));

  // ---- hero: trei fotografii care se desfac la scroll
  const p = scrollY.interpolate({ inputRange: [0, 320], outputRange: [0, 1], extrapolate: 'clamp' });
  const sideW = Math.min(230, W * 0.44);
  const midW = Math.min(270, W * 0.52);
  const fan = (side) => ({
    transform: [
      { translateX: p.interpolate({ inputRange: [0, 1], outputRange: [side * W * 0.25, side * W * 0.31] }) },
      { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [34, 10] }) },
      { rotate: p.interpolate({ inputRange: [0, 1], outputRange: [`${side * 10}deg`, `${side * 4}deg`] }) },
    ],
  });

  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        ref={scrollRef}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: (e) => { offsetRef.current = e.nativeEvent.contentOffset.y; },
        })}
        contentContainerStyle={{ paddingBottom: bottomPad + 20 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* ---------------- HERO */}
        {V3 ? (
          <HeroV3
            images={[...posts.slice(0, 4).map((x) => x.imageUrl), ...HERO_PHOTOS]}
            height={topPad + Math.min(500, Math.max(430, H * 0.6))}
            W={W}
            scrollY={scrollY}
            nextFree={nextFree}
            onCta={() => scrollTo(pos.current.services)}
          />
        ) : (
        <View style={[st.hero, { paddingTop: topPad + 26 }]}>
          <Animated.View style={{ alignItems: 'center', paddingHorizontal: 20, opacity: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0.25] }), transform: [{ translateY: scrollY.interpolate({ inputRange: [-100, 0, 400], outputRange: [0, 0, 90] }) }] }}>
            <Eyebrow center>Alba Iulia · Strada Tulnicului 16</Eyebrow>
            <Text style={[st.heroTitle, { fontSize: heroSize, lineHeight: heroSize * 0.98, letterSpacing: -heroSize * 0.06 }]}>
              Tunsoarea ta,{'\n'}
              <Text style={{ fontFamily: F.serif, fontSize: heroSize * 1.08, letterSpacing: -heroSize * 0.02 }}>fără grabă.</Text>
            </Text>
            <Text style={st.heroSub}>Fade-uri curate, barbă conturată cu brici și o oră în care nu se grăbește nimeni.</Text>
            <View ref={tourRef('cta')} collapsable={false} style={st.heroCta}>
              <Button title="Programează-te" full={false} onPress={scrollToBooking} />
              <Button title="Vezi serviciile" color={C.muted} full={false} onPress={() => scrollTo(pos.current.services)} />
            </View>
            {nextFree !== null && (
              <Pressable onPress={scrollToBooking} style={[st.liveChip, shadow(4)]}>
                <Pulse />
                <Text style={st.liveText}>
                  {nextFree === undefined ? 'Caut prima oră liberă…' : 'Prima oră liberă: '}
                  {nextFree ? <Text style={{ fontFamily: F.bold, color: C.text }}>{`${relDay(new Date(nextFree.getFullYear(), nextFree.getMonth(), nextFree.getDate()))}, ${formatTime(nextFree)}`}</Text> : null}
                </Text>
              </Pressable>
            )}
          </Animated.View>
          <View style={[st.fanBox, { height: midW * 1.12 }]} pointerEvents="none">
            <Animated.View style={[st.fanCard, { width: sideW, marginLeft: -sideW / 2 }, fan(-1)]}><Image source={PHOTOS.shave} style={st.fanImg} /></Animated.View>
            <Animated.View style={[st.fanCard, { width: sideW, marginLeft: -sideW / 2 }, fan(1)]}><Image source={PHOTOS.pole} style={st.fanImg} /></Animated.View>
            <Animated.View style={[st.fanCard, st.fanMid, { width: midW, marginLeft: -midW / 2, transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [0, -24] }) }] }]}><Image source={PHOTOS.fade} style={st.fanImg} /></Animated.View>
            <LinearGradient colors={['rgba(243,239,233,0)', C.bg]} style={st.fanFade} />
          </View>
        </View>
        )}

        {V3 ? (
          <Marquee items={['PROGRAMEAZĂ-TE ONLINE', 'PAPU THE BARBER', 'BARBERSHOP ALBA IULIA']} speed={45} style={[st.marquee, { marginTop: 14 }]} textStyle={st.marqueeV3} />
        ) : (
          <Marquee items={['Fade', 'Tuns clasic', 'Barbă cu brici', 'Contur', 'Styling']} speed={40} style={st.marquee} textStyle={st.marqueeText} />
        )}

        {/* ---------------- SERVICII */}
        {V3 ? (
          <Reveal id="svc-rail" style={{ marginTop: 26 }} onY={(y) => { pos.current.services = y; }}>
            <ServiceRail services={services} selectedId={service?.id} onPick={pickService} W={W} />
          </Reveal>
        ) : (
        <>
        <Reveal id="svc-head" style={st.pad} onY={(y) => { pos.current.services = y; }}>
          <View ref={tourRef('services')} collapsable={false}>
            <Eyebrow>Servicii</Eyebrow>
            <SerifTitle text="Ce facem cel mai bine." size={40} />
            <Text style={[text.muted, { marginTop: 10 }]}>Prețuri finale, plata la salon.</Text>
          </View>
        </Reveal>
        {services.length === 0 && <View style={[st.pad, { marginTop: 22 }]}><View style={[st.skel, { height: 320 }]} /></View>}
        {services.map((s, i) => {
          const info = svcInfo(s, i);
          const on = service?.id === s.id;
          return (
            <Reveal key={s.id} id={`svc-${s.id}`} delay={i * 70} style={[st.pad, { marginTop: i === 0 ? 24 : 0 }]}>
              <Card style={[st.svc, on && st.svcOn]}>
                <View style={st.svcPhoto}>
                  <Image source={info.img} style={FILL} resizeMode="cover" />
                  <View style={st.svcDur}><Text style={st.svcDurText}>{s.duration_min} min</Text></View>
                </View>
                <View style={{ padding: 8, paddingTop: 16 }}>
                  <Text style={st.svcName}>{s.name}</Text>
                  {info.desc ? <Text style={[text.muted, { marginTop: 4 }]}>{info.desc}</Text> : null}
                  <View style={st.svcFoot}>
                    <Text style={st.svcPrice}>{price(s)}<Text style={st.svcLei}> lei</Text></Text>
                    <Button title={on ? 'Ales ✓' : 'Alege'} small full={false} color={on ? C.muted : C.neon} onPress={() => pickService(s)} style={{ marginTop: 0 }} />
                  </View>
                </View>
              </Card>
            </Reveal>
          );
        })}
        </>
        )}

        {/* ---------------- PROGRAMARE */}
        <Reveal id="book-head" style={[st.pad, st.section]}>
          {V3 ? (
            <Head3 title="Programare" sub="Orele de mai jos sunt cele libere acum, direct din agenda lui Papu." />
          ) : (
            <>
              <Eyebrow center>Programare</Eyebrow>
              <SerifTitle text="Rezervă-ți ora." size={40} center />
              <Text style={[text.muted, { textAlign: 'center', marginTop: 10 }]}>Orele de mai jos sunt cele libere acum, direct din agenda lui Papu.</Text>
            </>
          )}
        </Reveal>
        <Reveal id="booker" style={[st.pad, { marginTop: 22 }]} onY={(y) => { pos.current.booker = y + 8; }}>
          <Card strong style={{ padding: 8 }}>
            {done ? (
              <View style={st.done}>
                <CheckMark />
                <SerifTitle text="Te așteptăm pe scaun." size={30} center style={{ marginTop: 14 }} />
                <Text style={[text.body, { textAlign: 'center', marginTop: 10 }]}>
                  {longDate(day)}, la {formatTime(slot)}.{'\n'}{service.name}, {service.duration_min} min, {price(service)} lei.
                </Text>
                <Text style={[text.muted, { textAlign: 'center' }]}>Plata la salon. Pentru modificări sună la 0745 210 590.</Text>
                {loggedIn && <Text style={[text.muted, { textAlign: 'center', marginTop: 4 }]}>O găsești oricând în „Cont”.</Text>}
                {DEMO && <Text style={st.demoNote}>Versiune de test: programarea nu a fost trimisă în agenda lui Papu.</Text>}
                <View style={{ alignSelf: 'stretch', marginTop: 16 }}><NavSwipe /></View>
                <Button title="Programare nouă" onPress={reset} />
              </View>
            ) : (
              <>
                <View style={st.stepBox} onLayout={(e) => { pos.current.steps.service = e.nativeEvent.layout.y; }}>
                  <StepLabel n={1} label="Serviciul" />
                  {V3 ? (
                    <View style={{ gap: 8 }}>
                      {services.map((s) => {
                        const on = service?.id === s.id;
                        return (
                          <Pressable key={s.id} onPress={() => pickService(s)} style={[st.opt, on && [st.optOn, shadow(6)]]}>
                            <View style={[st.radio, on && st.radioOn]}>{on && <View style={st.radioDot} />}</View>
                            <View style={{ flex: 1 }}>
                              <Text style={st.optName}>{s.name}</Text>
                              <Text style={st.optMeta}>{s.duration_min} min</Text>
                            </View>
                            <Text style={st.optPrice}>{price(s)}<Text style={st.optLei}> lei</Text></Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : (
                  <View style={st.seg}>
                    {services.map((s) => {
                      const on = service?.id === s.id;
                      return (
                        <Pressable key={s.id} onPress={() => pickService(s)} style={[st.segBtn, on && [st.segOn, shadow(5)]]}>
                          <Text style={[st.segText, on && { color: C.text }]}>{s.name} <Text style={st.segPrice}>{price(s)} lei</Text></Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  )}
                </View>

                <View style={[st.stepBox, !service && st.stepOff]} onLayout={(e) => { pos.current.steps.day = e.nativeEvent.layout.y; }} pointerEvents={service ? 'auto' : 'none'}>
                  <StepLabel n={2} label="Ziua" hint={cap(MONTHS[(day || today0()).getMonth()])} />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4, paddingRight: 8 }}>
                    {strip.map((d, i) => {
                      const k = dayString(d);
                      const closed = isClosed(k);
                      const on = day && dayString(day) === k;
                      return (
                        <Pressable key={k} disabled={closed} onPress={() => { setDay(d); setSlot(null); setTimeout(() => scrollToStep('time'), 350); }} style={[st.day, on && [st.dayOn, shadow(8)], closed && st.dayOff]}>
                          <Text style={[st.dayWd, on && { color: 'rgba(243,239,233,0.6)' }]}>{i === 0 ? 'Azi' : WD_SHORT[d.getDay()]}</Text>
                          <Text style={[st.dayNum, on && { color: C.bg }, closed && { textDecorationLine: 'line-through' }]}>{d.getDate()}</Text>
                          {isSpecial(k) && <View style={st.dayDot} />}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  <Pressable onPress={() => setShowCal((v) => !v)} style={{ alignSelf: 'flex-start', paddingVertical: 8 }}>
                    <Text style={st.link}>{showCal ? 'Ascunde calendarul' : 'Altă dată? Vezi calendarul →'}</Text>
                  </Pressable>
                  {lastDay && <Text style={[text.muted, { fontSize: 13, marginBottom: 6 }]}>Programările sunt deschise până {WD_FULL[lastDay.getDay()]}, {lastDay.getDate()} {MONTHS[lastDay.getMonth()]}.</Text>}
                  {showCal && (
                    <Calendar selected={day} onSelect={(d) => { setDay(d); setSlot(null); setShowCal(false); setTimeout(() => scrollToStep('time'), 350); }} isBlocked={isClosed} isMarked={isSpecial} monthsAhead={monthsUntil(lastDay, 2)} />
                  )}
                </View>

                <View style={[st.stepBox, !(service && day) && st.stepOff]} onLayout={(e) => { pos.current.steps.time = e.nativeEvent.layout.y; }}>
                  <StepLabel n={3} label="Ora" hint={day && slotsReady && slots.length ? `${slots.length} ${slots.length === 1 ? 'oră liberă' : 'ore libere'}` : ''} />
                  {!service || !day ? (
                    <Text style={text.muted}>{!service ? 'Alege întâi serviciul.' : 'Alege ziua.'}</Text>
                  ) : !slotsReady ? (
                    <View style={st.slotGrid}>{Array.from({ length: 6 }).map((_, i) => <View key={i} style={[st.skel, { width: 84, height: 46, borderRadius: 16 }]} />)}</View>
                  ) : dayFull ? (
                    <View style={st.wait}>
                      <Text style={st.waitTitle}>Ziua e plină</Text>
                      <Text style={text.body}>Papu nu mai are locuri libere în această zi.</Text>
                      {waitId ? (
                        <>
                          <Text style={[text.muted, { marginTop: 6 }]}>Ești pe lista de așteptare. Dacă se eliberează un loc, primești notificare și îl vezi în „Cont”.</Text>
                          <Pressable onPress={leaveWait} disabled={waitBusy} style={{ paddingVertical: 10 }}><Text style={st.link}>Ieși de pe listă</Text></Pressable>
                        </>
                      ) : loggedIn ? (
                        <Button title="Intră pe lista de așteptare" disabled={waitBusy} onPress={joinWait} />
                      ) : (
                        <Text style={[text.muted, { marginTop: 6 }]}>Intră în „Cont” ca să te pui pe lista de așteptare și să fii anunțat când se eliberează un loc.</Text>
                      )}
                    </View>
                  ) : slots.length === 0 ? (
                    <View style={st.wait}><Text style={st.waitTitle}>{dayString(day) === dayString(new Date()) ? 'Nu mai sunt ore azi' : 'Nicio oră liberă'}</Text><Text style={text.muted}>Încearcă altă zi din listă.</Text></View>
                  ) : (
                    <View style={st.slotGrid}>
                      {slots.map((t) => (
                        <Chip key={t.toISOString()} active={slot?.getTime() === t.getTime()} label={formatTime(t)} tag={smartOn && isAdjacentStart(t, booked) ? 'recomandat' : undefined} onPress={() => { setSlot(t); setTimeout(() => scrollToStep('ticket'), 250); }} />
                      ))}
                    </View>
                  )}
                </View>

                {/* biletul: data, ora mare, vremea, drumul, datele tale */}
                <View style={[st.ticket, shadow(6)]} onLayout={(e) => { pos.current.steps.ticket = e.nativeEvent.layout.y; }}>
                  <Text style={st.tDate}>{day ? longDate(day) : 'Alege ziua'}</Text>
                  <View style={st.tTop}>
                    <BigTime value={slot ? formatTime(slot) : '--:--'} />
                    {w && (
                      <View style={st.wx}>
                        <WxIcon kind={kind} size={54} />
                        <View>
                          <Text style={st.wxTemp}>{Math.round(w.t)}°</Text>
                          <Text style={st.wxFeels}>Resimțit {Math.round(w.a)}°{'\n'}{WX_WORD[kind]}</Text>
                        </View>
                      </View>
                    )}
                  </View>
                  <Row k="Serviciu" v={service?.name || '–'} />
                  <Row k="Durată" v={service ? `${service.duration_min} min` : '–'} />
                  <Row k="Preț" v={service ? `${price(service)} lei` : '–'} />
                  <Row k="Unde" v="Strada Tulnicului 16, Alba Iulia" />
                  <Row k="Vremea" v={!slot ? 'Alege ora' : w ? wxAdvice(w, kind) : wx ? 'Prognoza apare cu ~2 săptămâni înainte' : 'Se încarcă…'} />
                  <View style={{ marginTop: 12 }}><NavSwipe /></View>
                  <View style={{ marginTop: 14 }}>
                    <Input placeholder="Numele tău" value={name} onChangeText={setName} autoComplete="name" />
                    <Input placeholder="Telefon" keyboardType="phone-pad" value={phone} onChangeText={setPhone} autoComplete="tel" />
                    <Button title={saving ? 'Se trimite…' : 'Confirmă programarea'} onPress={confirm} disabled={saving || !slot} />
                    <Text style={[text.muted, { textAlign: 'center', marginTop: 10, fontSize: 13 }]}>Fără plată în aplicație. Plătești la salon.</Text>
                    {!loggedIn && <Text style={[text.muted, { textAlign: 'center', fontSize: 13 }]}>Programezi ca vizitator. Ca să-ți vezi și să-ți anulezi programările, intră în „Cont”.</Text>}
                  </View>
                </View>
              </>
            )}
          </Card>
        </Reveal>

        {/* ---------------- GALERIE */}
        <Reveal id="gal-head" style={[st.pad, st.section]}>
          {V3 ? (
            <Head3 title="Instagram" sub="Lucrări recente. Atinge o fotografie ca s-o vezi mare." />
          ) : (
            <>
              <Eyebrow>Galerie</Eyebrow>
              <SerifTitle text="Lucrări recente." size={40} />
              <Text style={[text.muted, { marginTop: 10 }]}>Atinge o fotografie ca s-o vezi mare.</Text>
            </>
          )}
        </Reveal>
        {V3 ? (
          <Reveal id="gallery3" style={[st.pad, { marginTop: 22 }]}>
            <JustifiedGallery items={gallery} width={W - 32} onOpen={setLightbox} />
          </Reveal>
        ) : (
        <Reveal id="gallery" style={[st.pad, st.gallery]}>
          {[0, 1].map((col) => (
            <View key={col} style={{ flex: 1, gap: 10, marginTop: col ? 28 : 0 }}>
              {gallery.map((g, i) => (i % 2 === col ? (
                <Pressable key={i} onPress={() => setLightbox(i)} style={[st.gItem, shadow(6), { aspectRatio: [0.8, 1, 0.75, 1.1][(i >> 1) % 4] }]}>
                  <Image source={g.src || { uri: g.uri }} style={FILL} resizeMode="cover" />
                </Pressable>
              ) : null))}
            </View>
          ))}
        </Reveal>
        )}
        <View style={[st.pad, { alignItems: 'center' }]}>
          <Button title="Mai multe pe Instagram" color={C.muted} full={false} onPress={() => Linking.openURL(INSTAGRAM_URL)} />
        </View>

        {/* ---------------- CONTACT */}
        <Reveal id="ct-head" style={[st.pad, st.section]}>
          {V3 ? (
            <Head3 title="Locație" sub="Program, adresă și drumul până la scaun." />
          ) : (
            <>
              <Eyebrow>Program și locație</Eyebrow>
              <SerifTitle text="Te așteptăm pe Tulnicului." size={40} />
            </>
          )}
        </Reveal>
        <Reveal id="hours" style={[st.pad, { marginTop: 22 }]}>
          <Card>
            {status && (
              <View style={st.hoursTop}><Pulse off={!status.open} /><Text style={st.hoursStatus}>{status.text}</Text></View>
            )}
            {[1, 2, 3, 4, 5, 6, 0].map((wd) => {
              const h = weeklyHours.find((x) => x.weekday === wd);
              const closed = !h || h.closed || !h.open_time;
              const today = wd === new Date().getDay();
              return (
                <View key={wd} style={st.hoursRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[st.hoursDay, today && { fontFamily: F.bold, color: C.text }]}>{WD_LIST[wd]}</Text>
                    {today && <View style={st.todayTag}><Text style={st.todayText}>azi</Text></View>}
                  </View>
                  <Text style={[st.hoursDay, today && { fontFamily: F.bold, color: C.text }, closed && { color: C.muted }]}>{closed ? 'Închis' : `${hm(h.open_time)} – ${hm(h.close_time)}`}</Text>
                </View>
              );
            })}
          </Card>
        </Reveal>
        <Reveal id="map" style={st.pad}>
          <Card>
            <Text style={st.mapTitle}>Strada Tulnicului nr. 16</Text>
            <Text style={[text.muted, { marginBottom: 14 }]}>Cetate, Alba Iulia</Text>
            <NavSwipe big />
          </Card>
        </Reveal>
        <Reveal id="call" style={st.pad}>
          <Card>
            <Text style={text.muted}>Ai o întrebare?</Text>
            <Text style={st.callNum}>0745 210 590</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Sună" small full={false} onPress={() => Linking.openURL(`tel:${PHONE}`)} />
              <Button title="Instagram" small full={false} color={C.muted} onPress={() => Linking.openURL(INSTAGRAM_URL)} />
            </View>
          </Card>
        </Reveal>

        {/* ---------------- FINAL */}
        <Reveal id="final" style={st.final}>
          <SerifTitle text="Ne vedem pe scaun." size={Math.min(60, W * 0.13)} center />
          {!V3 && <Button title="Alege ora" full={false} onPress={scrollToBooking} style={{ marginTop: 22 }} />}
        </Reveal>
        {!V3 && (
          <View style={st.foot}>
            <Text style={st.footText}>© {new Date().getFullYear()} Papu the Barber · Alba Iulia</Text>
            <Text style={[st.footText, { color: C.brass }]}>Varianta v2{DEMO ? ' · demo' : ''}</Text>
          </View>
        )}
      </Animated.ScrollView>

      {done && <Confetti />}

      {/* fotografia mare */}
      <Modal visible={lightbox != null} transparent animationType="fade" onRequestClose={() => setLightbox(null)}>
        <Pressable style={st.lb} onPress={() => setLightbox(null)}>
          {lightbox != null && (
            <Image source={gallery[lightbox].src || { uri: gallery[lightbox].uri }} style={{ width: W - 32, height: H * 0.62, borderRadius: 26 }} resizeMode="contain" />
          )}
          <View style={st.lbNav}>
            <Pressable onPress={() => setLightbox((i) => (i - 1 + gallery.length) % gallery.length)} style={[st.lbBtn, shadow(6)]}><Text style={st.lbBtnText}>‹</Text></Pressable>
            {lightbox != null && gallery[lightbox].link ? (
              <Pressable onPress={() => Linking.openURL(gallery[lightbox].link)} style={[st.lbPill, shadow(6)]}><Text style={st.lbPillText}>Vezi pe Instagram</Text></Pressable>
            ) : null}
            <Pressable onPress={() => setLightbox((i) => (i + 1) % gallery.length)} style={[st.lbBtn, shadow(6)]}><Text style={st.lbBtnText}>›</Text></Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

// ---------------------------------------------------------------- v3: piese din v1, în stilul v2
function Head3({ title, sub, right }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={[st.h3, { flex: 1 }]}>{title}</Text>
        {right}
      </View>
      {sub ? <Text style={[text.muted, { marginTop: 4 }]}>{sub}</Text> : null}
    </View>
  );
}

// Hero ca în v1: fotografii care se schimbă singure, titlul mare „PROGRAMEAZĂ-TE ACUM”, butonul spre servicii
function HeroV3({ images, height, W, scrollY, nextFree, onCta }) {
  const titleSize = Math.min(64, Math.floor((Math.min(W, 560) - 36) / 6.6));
  return (
    <View style={[st.hero3, { height }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: scrollY.interpolate({ inputRange: [-200, 0, 600], outputRange: [0, 0, 220] }) }] }]}>
        <Slideshow images={images} height={height} interval={5000}>
          <LinearGradient colors={['rgba(20,16,12,0.35)', 'rgba(20,16,12,0.05)', 'rgba(20,16,12,0.55)', 'rgba(20,16,12,0.94)']} locations={[0, 0.25, 0.62, 1]} style={StyleSheet.absoluteFill} />
        </Slideshow>
      </Animated.View>
      <View style={st.hero3Text}>
        {nextFree ? (
          <View style={st.hero3Chip}>
            <Pulse />
            <Text style={st.hero3ChipText}>
              Prima oră liberă: <Text style={{ fontFamily: F.bold, color: '#fff' }}>{`${relDay(new Date(nextFree.getFullYear(), nextFree.getMonth(), nextFree.getDate()))}, ${formatTime(nextFree)}`}</Text>
            </Text>
          </View>
        ) : null}
        <RevealText text="PROGRAMEAZĂ-TE ACUM" style={[st.hero3Title, { fontSize: titleSize, lineHeight: Math.round(titleSize * 0.95) }]} delay={350} />
        <Text style={st.hero3Sub}>Tuns și barbă, făcute cu atenție. Garanție până la ușă.</Text>
        <Pressable ref={tourRef('cta')} collapsable={false} onPress={onCta} style={({ pressed }) => [st.hero3Btn, pressed && { transform: [{ scale: 0.98 }] }]}>
          <Text style={st.hero3BtnText}>Alege serviciul dorit</Text>
          <Text style={[st.hero3BtnText, { fontSize: 18 }]}>→</Text>
        </Pressable>
      </View>
    </View>
  );
}

// Serviciile ca în v1: carusel cu glisare, săgeți și puncte; cardurile în stilul v2, poza centrată
function ServiceRail({ services, selectedId, onPick, W }) {
  const cardW = Math.min(Math.round((Math.min(W, 560) - 32) * 0.84), 360);
  const GAP = 12;
  const step = cardW + GAP;
  const ref = useRef(null);
  const [index, setIndex] = useState(0);
  const last = Math.max(0, services.length - 1);
  function go(i) {
    const t = Math.max(0, Math.min(last, i));
    setIndex(t);
    ref.current?.scrollTo({ x: t * step, animated: true });
  }
  return (
    <View>
      <View ref={tourRef('services')} collapsable={false} style={st.pad}>
        <Head3
          title="Servicii"
          sub="Prețuri finale, plata la salon."
          right={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <RailArrow label="←" disabled={index === 0} onPress={() => go(index - 1)} />
              <RailArrow label="→" disabled={index >= last} onPress={() => go(index + 1)} />
            </View>
          }
        />
      </View>
      {services.length === 0 ? (
        <View style={[st.pad, { marginTop: 18 }]}><View style={[st.skel, { height: 340, width: cardW }]} /></View>
      ) : (
        <ScrollView
          ref={ref}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          contentContainerStyle={{ paddingHorizontal: 16, gap: GAP, paddingTop: 18, paddingBottom: 22 }}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const i = Math.max(0, Math.min(last, Math.round(e.nativeEvent.contentOffset.x / step)));
            if (i !== index) setIndex(i);
          }}
        >
          {services.map((s, i) => {
            const info = svcInfo(s, i);
            const on = s.id === selectedId;
            return (
              <Pressable key={s.id} onPress={() => onPick(s)} style={[st.rail, shadow(10), { width: cardW }, on && st.svcOn]}>
                <View style={st.railPhoto}>
                  <Image source={info.img} style={FILL} resizeMode="cover" />
                  <View style={st.svcDur}><Text style={st.svcDurText}>{s.duration_min} min</Text></View>
                </View>
                <View style={{ padding: 8, paddingTop: 14 }}>
                  <Text style={st.svcName} numberOfLines={1}>{s.name}</Text>
                  {info.desc ? <Text style={[text.muted, { marginTop: 4 }]} numberOfLines={2}>{info.desc}</Text> : null}
                  <View style={st.svcFoot}>
                    <Text style={st.svcPrice}>{price(s)}<Text style={st.svcLei}> lei</Text></Text>
                    <Button title={on ? 'Ales ✓' : 'Alege'} small full={false} color={on ? C.muted : C.neon} onPress={() => onPick(s)} style={{ marginTop: 0 }} />
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {services.length > 1 && (
        <View style={st.dots}>
          {services.map((s, i) => (
            <Pressable key={s.id} onPress={() => go(i)} hitSlop={8}>
              <View style={[st.dot, i === index && st.dotOn]} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
function RailArrow({ label, disabled, onPress }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} style={[st.arrow, shadow(4), disabled && { opacity: 0.3 }]}>
      <Text style={st.arrowText}>{label}</Text>
    </Pressable>
  );
}

// Galeria v3: pozele întregi, în proporția lor, așezate pe rânduri care umplu lățimea (fără zoom / decupare)
function JustifiedGallery({ items, width, onOpen }) {
  const GAP = 10;
  const [remote, setRemote] = useState({});
  useEffect(() => {
    items.forEach((g) => {
      if (!g.uri || remote[g.uri]) return;
      Image.getSize(g.uri, (w, h) => setRemote((m) => ({ ...m, [g.uri]: w / h })), () => setRemote((m) => ({ ...m, [g.uri]: 0.8 })));
    });
  }, [items.length]);
  const ratio = (g) => (g.src ? RATIO.get(g.src) || 1 : remote[g.uri] || 0.8);
  const rows = [];
  for (let i = 0; i < items.length; ) {
    const a = items[i];
    const b = items[i + 1];
    const ra = ratio(a);
    // două poze late una lângă alta ar ieși prea mici: o poză lată stă singură pe rând
    if (!b || (ra >= 1.15 && ratio(b) >= 1.15)) { rows.push([i]); i += 1; } else { rows.push([i, i + 1]); i += 2; }
  }
  return (
    <View style={{ gap: GAP }}>
      {rows.map((r) => {
        const sum = r.reduce((acc, k) => acc + ratio(items[k]), 0);
        let h = (width - GAP * (r.length - 1)) / sum;
        if (r.length === 1) h = Math.min(h, 440);
        return (
          <View key={r.join('-')} style={{ flexDirection: 'row', gap: GAP, justifyContent: 'center' }}>
            {r.map((k) => (
              <Pressable key={k} onPress={() => onOpen(k)} style={[st.gItem, shadow(6), { width: h * ratio(items[k]), height: h }]}>
                <Image source={items[k].src || { uri: items[k].uri }} style={FILL} resizeMode="cover" />
              </Pressable>
            ))}
          </View>
        );
      })}
    </View>
  );
}

function StepLabel({ n, label, hint }) {
  return (
    <View style={st.stepLabel}>
      <View style={st.stepN}><Text style={st.stepNText}>{n}</Text></View>
      <Text style={st.stepText}>{label}</Text>
      {hint ? <Text style={st.stepHint}>{hint}</Text> : null}
    </View>
  );
}
function Row({ k, v }) {
  return (
    <View style={st.row}>
      <Text style={st.rowK}>{k}</Text>
      <Text style={st.rowV}>{v}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  pad: { paddingHorizontal: 16 },
  section: { marginTop: V3 ? 76 : 96 },
  hero: { alignItems: 'center', overflow: 'hidden' },
  heroTitle: { fontFamily: F.display, color: C.text, textAlign: 'center' },
  heroSub: { fontFamily: F.body, fontSize: 16, lineHeight: 24, color: C.ink2, textAlign: 'center', marginTop: 18, maxWidth: 340 },
  heroCta: { flexDirection: 'row', gap: 10, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' },
  liveChip: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, paddingVertical: 9, paddingHorizontal: 15, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.7)' },
  liveText: { fontFamily: F.medium, fontSize: 13.5, color: C.ink2 },
  pulseDot: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  pulseRing: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  fanBox: { width: '100%', marginTop: 30 },
  fanCard: { position: 'absolute', left: '50%', top: 0, aspectRatio: 3 / 4, borderRadius: 28, overflow: 'hidden', backgroundColor: '#2a241e', ...shadow(18) },
  fanMid: { zIndex: 2 },
  fanImg: { width: '100%', height: '100%' },
  fanFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 120, zIndex: 3 },
  marquee: { backgroundColor: 'transparent', borderWidth: 0, borderTopWidth: 0, borderBottomWidth: 0, paddingVertical: 14, marginTop: 6 },
  marqueeText: { fontFamily: F.serif, fontSize: 54, color: C.text, letterSpacing: -0.5 },
  skel: { backgroundColor: 'rgba(255,255,255,0.55)', borderRadius: 26 },
  svc: { padding: 8 },
  svcOn: { borderWidth: 1.5, borderColor: C.text },
  svcPhoto: { aspectRatio: 5 / 4, borderRadius: 20, overflow: 'hidden', backgroundColor: '#2a241e' },
  svcDur: { position: 'absolute', left: 10, top: 10, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.82)' },
  svcDurText: { fontFamily: F.semi, fontSize: 12.5, color: C.text },
  svcName: { fontFamily: F.bold, fontSize: 26, letterSpacing: -1, color: C.text },
  svcFoot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 18 },
  svcPrice: { fontFamily: F.light, fontSize: 44, lineHeight: 46, letterSpacing: -2, color: C.text },
  svcLei: { fontFamily: F.serif, fontSize: 22, letterSpacing: 0, color: C.muted },
  stepBox: { paddingHorizontal: 10, paddingTop: 14, paddingBottom: 10 },
  stepOff: { opacity: 0.4 },
  stepLabel: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  stepN: { width: V3 ? 26 : 22, height: V3 ? 26 : 22, borderRadius: 13, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center' },
  stepNText: { color: C.bg, fontFamily: F.bold, fontSize: 11 },
  stepText: { fontFamily: F.semi, fontSize: V3 ? 15 : 13, letterSpacing: 0.8, textTransform: 'uppercase', color: V3 ? C.text : C.ink2 },
  stepHint: { marginLeft: 'auto', fontFamily: F.medium, fontSize: 13, color: C.muted },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: 24, backgroundColor: 'rgba(26,24,22,0.06)' },
  segBtn: { flexGrow: 1, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 20, alignItems: 'center' },
  segOn: { backgroundColor: '#ffffff' },
  segText: { fontFamily: F.semi, fontSize: 14.5, color: C.ink2 },
  segPrice: { fontFamily: F.medium, color: C.muted, fontSize: 13 },
  day: { width: 58, paddingTop: 10, paddingBottom: 12, borderRadius: 20, alignItems: 'center', gap: 3, backgroundColor: 'rgba(255,255,255,0.75)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)' },
  dayOn: { backgroundColor: C.text, borderColor: C.text },
  dayOff: { opacity: 0.38, backgroundColor: 'transparent', borderWidth: 1, borderColor: C.line },
  dayWd: { fontFamily: F.semi, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: C.muted },
  dayNum: { fontFamily: F.medium, fontSize: 22, letterSpacing: -0.8, color: C.text },
  dayDot: { position: 'absolute', bottom: 5, width: 4, height: 4, borderRadius: 2, backgroundColor: C.brass },
  link: { fontFamily: F.semi, fontSize: 13.5, color: C.brass },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wait: { padding: 16, borderRadius: 20, backgroundColor: 'rgba(216,180,124,0.14)' },
  waitTitle: { fontFamily: F.bold, fontSize: 18, letterSpacing: -0.5, color: C.text, marginBottom: 4 },
  ticket: { margin: 6, marginTop: 10, padding: 16, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.85)' },
  tDate: { fontFamily: F.semi, fontSize: 15, color: C.ink2 },
  tTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: 10 },
  bigTime: { fontFamily: F.thin, fontSize: 68, lineHeight: 76, letterSpacing: -4, color: C.text, fontVariant: ['tabular-nums'] },
  wx: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  wxTemp: { fontFamily: F.light, fontSize: 32, lineHeight: 34, letterSpacing: -1.5, color: C.text },
  wxFeels: { fontFamily: F.body, fontSize: 11.5, lineHeight: 15, color: C.muted },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(26,24,22,0.14)' },
  rowK: { fontFamily: F.body, fontSize: 14.5, color: C.muted },
  rowV: { fontFamily: F.semi, fontSize: 14.5, color: C.text, flexShrink: 1, textAlign: 'right' },
  done: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 34 },
  demoNote: { marginTop: 12, fontFamily: F.medium, fontSize: 13, color: C.brass, backgroundColor: 'rgba(216,180,124,0.16)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, overflow: 'hidden', textAlign: 'center' },
  gallery: { flexDirection: 'row', gap: 10, marginTop: 22 },
  gItem: { borderRadius: 22, overflow: 'hidden', backgroundColor: '#2a241e' },
  hoursTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  hoursStatus: { fontFamily: F.semi, fontSize: 15, color: C.text },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(26,24,22,0.14)' },
  hoursDay: { fontFamily: F.body, fontSize: 15, color: C.ink2, fontVariant: ['tabular-nums'] },
  todayTag: { backgroundColor: C.text, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  todayText: { color: C.bg, fontFamily: F.semi, fontSize: 11 },
  mapTitle: { fontFamily: F.bold, fontSize: 21, letterSpacing: -0.6, color: C.text },
  callNum: { fontFamily: F.light, fontSize: 40, letterSpacing: -2, color: C.text, marginTop: 2 },
  final: { alignItems: 'center', paddingHorizontal: 20, paddingTop: 110, paddingBottom: 70 },
  foot: { marginHorizontal: 16, paddingTop: 20, paddingBottom: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(26,24,22,0.14)', gap: 4 },
  footText: { fontFamily: F.body, fontSize: 12.5, color: C.muted },
  lb: { flex: 1, backgroundColor: 'rgba(243,239,233,0.94)', alignItems: 'center', justifyContent: 'center' },
  lbNav: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  lbBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  lbBtnText: { fontSize: 26, color: C.text, marginTop: -2 },
  lbPill: { height: 48, borderRadius: 24, paddingHorizontal: 18, backgroundColor: '#ffffff', justifyContent: 'center' },
  lbPillText: { fontFamily: F.semi, fontSize: 14, color: C.text },
  // ---- v3
  h3: { fontFamily: CONDENSED, fontSize: 48, lineHeight: 50, letterSpacing: 0.6, textTransform: 'uppercase', color: C.text },
  hero3: { overflow: 'hidden', borderBottomLeftRadius: 34, borderBottomRightRadius: 34, backgroundColor: '#1a1612' },
  hero3Text: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingBottom: 24 },
  hero3Chip: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', marginBottom: 14, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' },
  hero3ChipText: { fontFamily: F.medium, fontSize: 13, color: 'rgba(255,255,255,0.82)' },
  hero3Title: { fontFamily: CONDENSED, color: '#ffffff', letterSpacing: 0.5, textTransform: 'uppercase' },
  hero3Sub: { fontFamily: F.body, fontSize: 15.5, lineHeight: 22, color: 'rgba(255,255,255,0.78)', marginTop: 10, marginBottom: 18 },
  hero3Btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56, paddingHorizontal: 24, borderRadius: 999, backgroundColor: '#ffffff' },
  hero3BtnText: { fontFamily: F.bold, fontSize: 16, color: C.text, letterSpacing: -0.2 },
  marqueeV3: { fontFamily: CONDENSED, fontSize: 46, color: C.text, letterSpacing: 0.8, textTransform: 'uppercase' },
  rail: { borderRadius: 28, padding: 8, backgroundColor: 'rgba(255,255,255,0.82)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)' },
  railPhoto: { aspectRatio: 1.6, borderRadius: 20, overflow: 'hidden', backgroundColor: '#2a241e' },
  arrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontFamily: F.semi, fontSize: 18, color: C.text, marginTop: -2 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(26,24,22,0.18)' },
  dotOn: { width: 22, backgroundColor: C.text },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: 'rgba(26,24,22,0.1)' },
  optOn: { backgroundColor: '#ffffff', borderColor: C.text, borderWidth: 1.5 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: 'rgba(26,24,22,0.3)', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.text },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.text },
  optName: { fontFamily: F.bold, fontSize: 19, letterSpacing: -0.5, color: C.text },
  optMeta: { fontFamily: F.body, fontSize: 14, color: C.muted, marginTop: 2 },
  optPrice: { fontFamily: F.semi, fontSize: 20, letterSpacing: -0.6, color: C.text },
  optLei: { fontFamily: F.serif, fontSize: 17, letterSpacing: 0, color: C.muted },
});
