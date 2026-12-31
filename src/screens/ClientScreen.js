// Programare: pagina de start a aplicației (hero, servicii, rezervare, galerie, locație).
// Cont sau vizitator, lista de așteptare, sloturi „smart”, mementouri și sincronizarea cu Google Calendar.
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
  fetchMyBookings,
  fetchMyProfile,
  fetchMyPromos,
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
import { isBirthday } from '../dates';
import { normalizePhone } from '../phone';
import { coversService, dealFor, isOpenToAll, limitsText, periodText, rewardTag, rewardText, servicesText } from '../promo';
import { Calendar } from '../calendar';
import { Confetti, Marquee, RevealText, Slideshow } from '../fx';
import { registerScroller, tourRef } from '../tour';
import { DEMO } from '../demo';
import { C, F, glass } from '../theme';
import { Button, Card, Chip, EASE, Input, SerifTitle, shadow, text } from '../kit';
import NavSwipe from '../NavSwipe';
import { PHOTOS, svcInfo } from '../photos';
import { WX_WORD, WxIcon, loadWeather, weatherAt, wxAdvice, wxKind } from '../Weather';

const INSTAGRAM_URL = 'https://www.instagram.com/papu.the.barber/';
const PHONE = '+40745210590';
// Imaginile locale primesc implicit mărimea originală (ex. 1600×1066), care bate absoluteFill:
// în cutie s-ar vedea doar colțul de sus, mărit. Cu lățime/înălțime 100% poza se potrivește în cutie.
const FILL = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' };
// Titlurile mari (condensat, majuscule)
const CONDENSED = 'BarlowCondensed-ExtraBold';
const HERO_PHOTOS = [PHOTOS.fade, PHOTOS.razor, PHOTOS.pole, PHOTOS.shave, PHOTOS.clippers, PHOTOS.beard];
// proporțiile pozelor locale (lățime / înălțime), ca galeria să le arate întregi, fără decupare
const RATIO = new Map([
  [PHOTOS.fade2, 1600 / 1066], [PHOTOS.beard, 1.5], [PHOTOS.razor, 1.5], [PHOTOS.hooks, 1600 / 2397],
  [PHOTOS.clippers, 1.5], [PHOTOS.shave, 2 / 3], [PHOTOS.fade, 1.5], [PHOTOS.pole, 2 / 3],
]);
// Poze ilustrative (nu sunt lucrările lui Papu), până se leagă Instagramul lui
const GALLERY = [PHOTOS.tuns, PHOTOS.fade, PHOTOS.tunsBarba, PHOTOS.fade2, PHOTOS.beard, PHOTOS.razor, PHOTOS.shave, PHOTOS.clippers];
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
    comp.current = function Reveal({ id, delay = 0, children, style }) {
      let it = items.current.find((x) => x.key === id);
      if (!it) {
        it = { key: id, v: new Animated.Value(0), y: null, delay };
        items.current.push(it);
      }
      return (
        <Animated.View
          onLayout={(e) => {
            it.y = e.nativeEvent.layout.y;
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
  const [forOther, setForOther] = useState(false); // programare din contul meu, pentru altă persoană
  const [others, setOthers] = useState([]); // pe cine am mai programat: [{ name, phone }]
  const [promos, setPromos] = useState([]);
  const [doneDeal, setDoneDeal] = useState(null); // promoția programării abia făcute
  const mine = useRef({ name: '', phone: '' });
  const [birthdayName, setBirthdayName] = useState(null); // prenumele, doar dacă azi e ziua lui
  const [pendingWhy, setPendingWhy] = useState(null); // 'day' | 'week': cererea așteaptă aprobarea lui Papu
  const [posts, setPosts] = useState([]);
  const [loggedIn, setLoggedIn] = useState(false);
  const [waitDays, setWaitDays] = useState({});
  const [waitBusy, setWaitBusy] = useState(false);
  const [slotsReady, setSlotsReady] = useState(false);
  const [showCal, setShowCal] = useState(false);
  const [wx, setWx] = useState(null); // prognoza pe ore
  const [nextFree, setNextFree] = useState(undefined); // undefined = se caută, null = nimic
  const [lightbox, setLightbox] = useState(null); // indexul din galerie

  // reperele pentru derulări. Le măsurăm în momentul derulării: pe web, onLayout nu anunță când
  // un bloc e doar împins mai jos (de lista de ore, de promoții), deci o poziție ținută minte e veche.
  const marks = useRef({});
  const mark = (k) => (el) => { marks.current[k] = el; };

  useEffect(() => {
    if (!loggedIn) return;
    fetchMyWaitlist()
      .then((list) => setWaitDays(Object.fromEntries(list.map((w) => [w.day, w.id]))))
      .catch((e) => console.warn('Waitlist:', e.message));
  }, [loggedIn]);

  // poziția la care reperul ajunge chiar sub bara de sus
  function targetOf(k, cb) {
    marks.current.top?.measureInWindow((x0, y0) => marks.current[k]?.measureInWindow((x, y) => cb(Math.max(0, y - y0 - topPad - 8))));
  }
  const scrollToMark = (k) => targetOf(k, (y) => scrollRef.current?.scrollTo({ y, animated: true }));
  const scrollToBooking = () => scrollToMark('booker');

  // tutorialul derulează până la servicii
  useEffect(
    () =>
      registerScroller('client', (to, ms = 1100) => {
        const run = (target) => {
          const from = offsetRef.current;
          const t0 = Date.now();
          const id = setInterval(() => {
            const k = Math.min(1, (Date.now() - t0) / ms);
            const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
            scrollRef.current?.scrollTo({ y: from + (target - from) * e, animated: false });
            if (k >= 1) clearInterval(id);
          }, 16);
        };
        if (to === 'services') targetOf('services', run);
        else run(to);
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
        setBirthdayName(isBirthday(p.birth_date) ? (p.first_name ?? '').trim() : null);
        mine.current = { name: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim(), phone: p.phone || '' };
        setName((n) => n || `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim());
        setPhone((ph) => ph || p.phone || '');
      })
      .catch(() => {});
  }
  useEffect(() => { prefillFromProfile(); }, []);
  const loadPromos = () => fetchMyPromos().then(setPromos).catch((e) => console.warn('Promoții:', e.message));
  useEffect(() => { loadPromos(); }, []);
  useEffect(() => {
    if (!loggedIn) return;
    fetchMyBookings()
      .then((list) => {
        const seen = new Map();
        for (const b of list) if (b.for_other && !seen.has(b.client_name)) seen.set(b.client_name, { name: b.client_name, phone: b.client_phone });
        setOthers([...seen.values()].slice(0, 4));
      })
      .catch(() => {});
  }, [loggedIn, done]);
  function chooseWho(other) {
    setForOther(other);
    setName(other ? '' : mine.current.name);
    setPhone(mine.current.phone);
  }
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
    const t = setTimeout(() => scrollToMark('day'), 700);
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
    setTimeout(() => scrollToMark('day'), 250);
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
      const booking = await createBooking({ serviceId: service.id, startsAt: slot.toISOString(), endsAt: endsAt.toISOString(), clientName: name.trim(), clientPhone: phoneRes.value, forOther });
      const waiting = booking.status === 'pending';
      setPendingWhy(waiting ? booking.reason : null);
      // o cerere neaprobată nu intră în calendar și nu are mementouri
      if (!waiting) calendar('create', { bookingId: booking.id }).catch((e) => console.warn('Calendar sync:', e.message));
      if (!DEMO && !waiting) {
        requestReminderPermission()
          .then((ok) => ok && scheduleBookingReminders({ id: booking.id, starts_at: slot.toISOString(), serviceName: service.name, guest: !loggedIn, forName: forOther ? name.trim() : null }))
          .catch((e) => console.warn('Reminders:', e.message));
      }
      setDoneDeal(deal);
      setDone(true);
      loadPromos(); // una „o singură dată” tocmai s-a folosit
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
  // other = imediat după, pentru altă persoană: păstrăm ziua, ca să vină împreună
  function reset(other = false) {
    setDone(false);
    setPendingWhy(null);
    setService(null);
    setDay((d) => (other && d ? new Date(d) : null));
    setSlot(null);
    chooseWho(other);
    if (!other) prefillFromProfile();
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
  // în ziua lui, oferta de ziua lui stă în cardul cu urarea, nu și în lista de oferte
  const todayKey = dayString(new Date());
  const bdayPromo = birthdayName === null ? null : promos.find((p) => p.audience === 'birthday' && p.from_day <= todayKey && p.to_day >= todayKey);
  const otherPromos = promos.filter((p) => p !== bdayPromo);
  const usable = forOther ? promos.filter(isOpenToAll) : promos;
  const deal = dealFor(usable, service, slot);
  const lei = (v) => price({ price_ron: v });
  const kind = w ? wxKind(w.code, w.day) : null;
  // cu destule postări de pe Instagram arătăm doar lucrările lui Papu; altfel, pozele din aplicație
  const realWork = posts.length >= 4;
  const gallery = realWork ? posts.slice(0, 10).map((p) => ({ uri: p.imageUrl, link: p.permalink })) : GALLERY.map((src) => ({ src }));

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
        <View ref={mark('top')} collapsable={false} pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: 1, height: 1 }} />
        <Hero
            images={[...posts.slice(0, 4).map((x) => x.imageUrl), ...HERO_PHOTOS]}
            height={topPad + Math.min(500, Math.max(430, H * 0.6))}
            W={W}
            scrollY={scrollY}
            nextFree={nextFree}
            onCta={() => scrollToMark('services')}
          />

        {birthdayName !== null && <Birthday name={birthdayName} promo={bdayPromo} services={services} onBook={() => scrollToMark('services')} />}

        <Marquee items={['PROGRAMEAZĂ-TE ONLINE', 'PAPU THE BARBER', 'BARBERSHOP ALBA IULIA']} speed={35} style={[st.marquee, { marginTop: 14 }]} textStyle={st.marqueeText} />

        {/* ---------------- SERVICII */}
        <View ref={mark('services')} collapsable={false} style={{ marginTop: 26 }} />
        <Reveal id="svc-rail">
            {otherPromos.length > 0 && <Offers promos={otherPromos} services={services} />}
            <ServiceRail promos={promos} services={services} selectedId={service?.id} onPick={pickService} W={W} />
          </Reveal>

        {/* ---------------- PROGRAMARE */}
        <Reveal id="book-head" style={[st.pad, st.section]}>
          <Head3 title="Programare" sub="Orele de mai jos sunt cele libere acum, direct din agenda lui Papu." />
        </Reveal>
        <View ref={mark('booker')} collapsable={false} style={{ marginTop: 22 }} />
        <Reveal id="booker" style={st.pad}>
          <Card strong style={{ padding: 8 }}>
            {done ? (
              <View style={st.done}>
                {!pendingWhy && <CheckMark />}
                <SerifTitle text={pendingWhy ? 'Cererea a ajuns la Papu.' : forOther ? 'Programarea e făcută.' : 'Te așteptăm pe scaun.'} size={30} center style={{ marginTop: 14 }} />
                <Text style={[text.body, { textAlign: 'center', marginTop: 10 }]}>
                  {longDate(day)}, la {formatTime(slot)}.{'\n'}{service.name}, {service.duration_min} min, {doneDeal ? lei(doneDeal.price) : price(service)} lei.
                </Text>
                {doneDeal && <Text style={[text.body, { textAlign: 'center', color: C.brass }]}>{doneDeal.label}</Text>}
                {forOther && <Text style={[text.body, { textAlign: 'center' }]}>Pentru {name.trim()}.</Text>}
                {pendingWhy && (
                  <Text style={[text.body, { textAlign: 'center', marginTop: 8 }]}>
                    Ai deja {pendingWhy === 'day' ? 'două programări în ziua asta' : 'patru programări în săptămâna asta'}, așa că Papu trebuie s-o aprobe. Până atunci, ora nu e rezervată.
                  </Text>
                )}
                <Text style={[text.muted, { textAlign: 'center' }]}>Plata la salon. Pentru modificări sună la 0745 210 590.</Text>
                {loggedIn && <Text style={[text.muted, { textAlign: 'center', marginTop: 4 }]}>O găsești oricând în „Cont”.</Text>}
                {DEMO && <Text style={st.demoNote}>Versiune de test: programarea nu a fost trimisă în agenda lui Papu.</Text>}
                <View style={{ alignSelf: 'stretch', marginTop: 16 }}><NavSwipe /></View>
                <Button title="Programare nouă" onPress={() => reset()} />
                {loggedIn && <Button title="Programează și pe altcineva" color={C.muted} onPress={() => reset(true)} />}
              </View>
            ) : (
              <>
                <View style={st.stepBox}>
                  <StepLabel n={1} label="Serviciul" />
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
                            <PromoTag promo={usable.find((p) => coversService(p, s.id))} />
                            <Text style={st.optPrice}>{price(s)}<Text style={st.optLei}> lei</Text></Text>
                          </Pressable>
                        );
                      })}
                    </View>
                </View>

                <View ref={mark('day')} collapsable={false} style={[st.stepBox, !service && st.stepOff]} pointerEvents={service ? 'auto' : 'none'}>
                  <StepLabel n={2} label="Ziua" hint={cap(MONTHS[(day || today0()).getMonth()])} />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4, paddingRight: 8 }}>
                    {strip.map((d, i) => {
                      const k = dayString(d);
                      const closed = isClosed(k);
                      const on = day && dayString(day) === k;
                      return (
                        <Pressable key={k} disabled={closed} onPress={() => { setDay(d); setSlot(null); setTimeout(() => scrollToMark('time'), 350); }} style={[st.day, on && [st.dayOn, shadow(8)], closed && st.dayOff]}>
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
                    <Calendar selected={day} onSelect={(d) => { setDay(d); setSlot(null); setShowCal(false); setTimeout(() => scrollToMark('time'), 350); }} isBlocked={isClosed} isMarked={isSpecial} monthsAhead={monthsUntil(lastDay, 2)} />
                  )}
                </View>

                <View ref={mark('time')} collapsable={false} style={[st.stepBox, !(service && day) && st.stepOff]}>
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
                        <Chip key={t.toISOString()} active={slot?.getTime() === t.getTime()} label={formatTime(t)} tag={smartOn && isAdjacentStart(t, booked) ? 'recomandat' : undefined} onPress={() => { setSlot(t); setTimeout(() => scrollToMark('bigTime'), 250); }} />
                      ))}
                    </View>
                  )}
                </View>

                {/* biletul: ora mare, data, detaliile, datele tale, apoi drumul (jos, ca numele și telefonul să se vadă imediat) */}
                <View style={[st.ticket, shadow(6)]}>
                  <View ref={mark('bigTime')} collapsable={false} style={st.tTop}>
                    <BigTime value={slot ? formatTime(slot) : '--:--'} />
                    {w && (
                      <View style={st.wx}>
                        <WxIcon kind={kind} size={W < 385 ? 32 : 44} />
                        <View>
                          <Text style={st.wxTemp}>{Math.round(w.t)}°</Text>
                          <Text style={st.wxFeels}>Resimțit {Math.round(w.a)}°{'\n'}{WX_WORD[kind]}</Text>
                        </View>
                      </View>
                    )}
                  </View>
                  <Text style={st.tDate}>{day ? longDate(day) : 'Alege ziua'}</Text>
                  <Row k="Serviciu" v={service ? `${service.name} · ${service.duration_min} min` : '–'} />
                  <Row k="Preț" v={!service ? '–' : deal && deal.price < deal.base ? <><Text style={st.oldPrice}>{price(service)}</Text>{`  ${lei(deal.price)} lei`}</> : `${price(service)} lei`} />
                  {deal && <Row k="Promoție" v={deal.label} />}
                  <Row k="Vremea" v={!slot ? 'Alege ora' : w ? wxAdvice(w, kind) : wx ? 'Prognoza apare cu ~2 săptămâni înainte' : 'Se încarcă…'} />
                  <View style={{ marginTop: 14 }}>
                    {loggedIn && (
                      <View style={st.who}>
                        <Chip label="Pentru mine" active={!forOther} onPress={() => forOther && chooseWho(false)} />
                        <Chip label="Pentru altcineva" active={forOther} onPress={() => !forOther && chooseWho(true)} />
                      </View>
                    )}
                    {forOther && others.length > 0 && (
                      <View style={st.who}>
                        {others.map((o) => <Chip key={o.name} label={o.name} active={name === o.name} onPress={() => { setName(o.name); setPhone(o.phone || mine.current.phone); }} />)}
                      </View>
                    )}
                    <Input placeholder={forOther ? 'Numele persoanei care vine' : 'Numele tău'} value={name} onChangeText={setName} autoComplete="name" />
                    <Input placeholder="Telefon" keyboardType="phone-pad" value={phone} onChangeText={setPhone} autoComplete="tel" />
                    {forOther && <Text style={[text.muted, { fontSize: 13, marginBottom: 4 }]}>E numărul tău. Schimbă-l dacă Papu trebuie să sune direct persoana.</Text>}
                    <Button title={saving ? 'Se trimite…' : 'Confirmă programarea'} onPress={confirm} disabled={saving || !slot} />
                    <Text style={[text.muted, { textAlign: 'center', marginTop: 10, fontSize: 13 }]}>Fără plată în aplicație. Plătești la salon.</Text>
                    {!loggedIn && <Text style={[text.muted, { textAlign: 'center', fontSize: 13 }]}>Programezi ca vizitator. Ca să-ți vezi și să-ți anulezi programările, intră în „Cont”.</Text>}
                  </View>
                  <View style={{ marginTop: 8 }}><Row k="Unde" v="Strada Tulnicului 16, Alba Iulia" /></View>
                  <View style={{ marginTop: 12 }}><NavSwipe /></View>
                </View>
              </>
            )}
          </Card>
        </Reveal>

        {/* ---------------- GALERIE */}
        <Reveal id="gal-head" style={[st.pad, st.section]}>
          <Head3 title={realWork ? 'Tunsori' : 'Idei de tunsori'} sub={`${realWork ? 'Făcute de Papu.' : 'Pentru data viitoare când vii.'} Atinge o poză ca s-o vezi mare.`} />
        </Reveal>
        <Reveal id="gallery3" style={[st.pad, { marginTop: 22 }]}>
            <JustifiedGallery items={gallery} width={W - 32} onOpen={setLightbox} />
          </Reveal>
        <View style={[st.pad, { alignItems: 'center' }]}>
          <Button title="Vezi mai multe pe Instagram" color={C.muted} full={false} onPress={() => Linking.openURL(INSTAGRAM_URL)} />
        </View>

        {/* ---------------- CONTACT */}
        <Reveal id="ct-head" style={[st.pad, st.section]}>
          <Head3 title="Locație" sub="Program, adresă și drumul până la scaun." />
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
        </Reveal>
      </Animated.ScrollView>

      {done && !pendingWhy && <Confetti />}
      {birthdayName !== null && <Confetti count={60} />}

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

// ---------------------------------------------------------------- piesele paginii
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

// Hero: fotografii care se schimbă singure, titlul mare „PROGRAMEAZĂ-TE ACUM”, butonul spre servicii
function Hero({ images, height, W, scrollY, nextFree, onCta }) {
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

// Serviciile: carusel cu glisare, săgeți și puncte, poza centrată
// „La mulți ani”, chiar în ziua clientului, cu oferta lui dacă are una
function Birthday({ name, promo, services, onBook }) {
  const until = promo && promo.to_day > dayString(new Date()) ? `Valabil până pe ${Number(promo.to_day.slice(8))} ${MONTHS[Number(promo.to_day.slice(5, 7)) - 1]}` : 'Valabil doar azi';
  return (
    <View style={[st.pad, { marginTop: 16 }]}>
      <View style={[st.bday, shadow(12)]}>
        <LinearGradient colors={['#fffdf9', '#f1dcb8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={FILL} />
        <SerifTitle text={name ? `La mulți ani, ${name}!` : 'La mulți ani!'} size={36} />
        <Text style={[text.body, { marginTop: 8 }]}>Papu îți urează o zi frumoasă și un an cu tunsori reușite.</Text>
        {promo && (
          <View style={st.bdayGift}>
            <Text style={st.bdayLabel}>Cadoul tău</Text>
            <Text style={st.offerTitle}>{rewardText(promo)}</Text>
            <Text style={st.offerSub}>{[until, servicesText(promo, services), limitsText(promo)].filter(Boolean).join(' · ')}</Text>
          </View>
        )}
        <Button title={promo ? 'Folosește cadoul' : 'Programează-te'} onPress={onBook} />
      </View>
    </View>
  );
}

// Promoțiile valabile acum, deasupra serviciilor
function Offers({ promos, services }) {
  return (
    <View style={[st.pad, { gap: 8, marginBottom: 26 }]}>
      {promos.slice(0, 3).map((p) => (
        <View key={`${p.id}-${p.from_day}`} style={st.offer}>
          <Text style={st.offerTitle}>{rewardText(p)}{p.audience === 'birthday' ? ' de ziua ta' : p.audience === 'new' ? ' la prima programare' : ''}</Text>
          <Text style={st.offerSub}>{cap([periodText(p.from_day, p.to_day), servicesText(p, services), limitsText(p)].filter(Boolean).join(' · '))}</Text>
        </View>
      ))}
    </View>
  );
}
function PromoTag({ promo }) {
  return promo ? <View style={st.promoTag}><Text style={st.promoTagText}>{rewardTag(promo)}</Text></View> : null;
}

function ServiceRail({ promos = [], services, selectedId, onPick, W }) {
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
                  <View style={{ position: 'absolute', top: 10, right: 10 }}><PromoTag promo={promos.find((p) => coversService(p, s.id))} /></View>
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

// Galeria: pozele întregi, în proporția lor, așezate pe rânduri care umplu lățimea (fără zoom / decupare)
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
  section: { marginTop: 76 },
  pulseDot: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  pulseRing: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  marquee: { backgroundColor: 'transparent', borderWidth: 0, borderTopWidth: 0, borderBottomWidth: 0, paddingVertical: 14, marginTop: 6 },
  skel: { backgroundColor: 'rgba(255,255,255,0.55)', borderRadius: 26 },
  svcOn: { borderWidth: 1.5, borderColor: C.text },
  svcDur: { position: 'absolute', left: 10, top: 10, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.82)' },
  svcDurText: { fontFamily: F.semi, fontSize: 12.5, color: C.text },
  svcName: { fontFamily: F.bold, fontSize: 26, letterSpacing: -1, color: C.text },
  svcFoot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 18 },
  svcPrice: { fontFamily: F.light, fontSize: 44, lineHeight: 46, letterSpacing: -2, color: C.text },
  svcLei: { fontFamily: F.serif, fontSize: 22, letterSpacing: 0, color: C.muted },
  stepBox: { paddingHorizontal: 10, paddingTop: 14, paddingBottom: 10 },
  stepOff: { opacity: 0.4 },
  stepLabel: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  stepN: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center' },
  stepNText: { color: C.bg, fontFamily: F.bold, fontSize: 11 },
  stepText: { fontFamily: F.semi, fontSize: 15, letterSpacing: 0.8, textTransform: 'uppercase', color: C.text },
  stepHint: { marginLeft: 'auto', fontFamily: F.medium, fontSize: 13, color: C.muted },
  day: { width: 58, paddingTop: 10, paddingBottom: 12, borderRadius: 20, alignItems: 'center', gap: 3, backgroundColor: glass(0.75), borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)' },
  dayOn: { backgroundColor: C.text, borderColor: C.text },
  dayOff: { opacity: 0.38, backgroundColor: 'transparent', borderWidth: 1, borderColor: C.line },
  dayWd: { fontFamily: F.semi, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: C.muted },
  dayNum: { fontFamily: F.medium, fontSize: 22, letterSpacing: -0.8, color: C.text },
  dayDot: { position: 'absolute', bottom: 5, width: 4, height: 4, borderRadius: 2, backgroundColor: C.brass },
  link: { fontFamily: F.semi, fontSize: 13.5, color: C.brass },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wait: { padding: 16, borderRadius: 20, backgroundColor: 'rgba(216,180,124,0.14)' },
  waitTitle: { fontFamily: F.bold, fontSize: 18, letterSpacing: -0.5, color: C.text, marginBottom: 4 },
  ticket: { margin: 6, marginTop: 10, padding: 16, borderRadius: 26, backgroundColor: glass(0.85) },
  tDate: { fontFamily: F.semi, fontSize: 15, color: C.ink2, marginBottom: 10 },
  tTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  bigTime: { fontFamily: F.thin, fontSize: 68, lineHeight: 76, letterSpacing: -4, color: C.text, fontVariant: ['tabular-nums'] },
  wx: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  wxTemp: { fontFamily: F.light, fontSize: 32, lineHeight: 34, letterSpacing: -1.5, color: C.text },
  wxFeels: { fontFamily: F.body, fontSize: 11.5, lineHeight: 15, color: C.muted },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(26,24,22,0.14)' },
  rowK: { fontFamily: F.body, fontSize: 14.5, color: C.muted },
  rowV: { fontFamily: F.semi, fontSize: 14.5, color: C.text, flexShrink: 1, textAlign: 'right' },
  done: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 34 },
  demoNote: { marginTop: 12, fontFamily: F.medium, fontSize: 13, color: C.brass, backgroundColor: 'rgba(216,180,124,0.16)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, overflow: 'hidden', textAlign: 'center' },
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
  lb: { flex: 1, backgroundColor: 'rgba(243,239,233,0.94)', alignItems: 'center', justifyContent: 'center' },
  lbNav: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  lbBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  lbBtnText: { fontSize: 26, color: C.text, marginTop: -2 },
  lbPill: { height: 48, borderRadius: 24, paddingHorizontal: 18, backgroundColor: '#ffffff', justifyContent: 'center' },
  lbPillText: { fontFamily: F.semi, fontSize: 14, color: C.text },
  h3: { fontFamily: CONDENSED, fontSize: 48, lineHeight: 50, letterSpacing: 0.6, textTransform: 'uppercase', color: C.text },
  hero3: { overflow: 'hidden', borderBottomLeftRadius: 34, borderBottomRightRadius: 34, backgroundColor: '#1a1612' },
  hero3Text: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingBottom: 24 },
  hero3Chip: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', marginBottom: 14, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' },
  hero3ChipText: { fontFamily: F.medium, fontSize: 13, color: 'rgba(255,255,255,0.82)' },
  hero3Title: { fontFamily: CONDENSED, color: '#ffffff', letterSpacing: 0.5, textTransform: 'uppercase' },
  hero3Sub: { fontFamily: F.body, fontSize: 15.5, lineHeight: 22, color: 'rgba(255,255,255,0.78)', marginTop: 10, marginBottom: 18 },
  hero3Btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56, paddingHorizontal: 24, borderRadius: 999, backgroundColor: '#ffffff' },
  hero3BtnText: { fontFamily: F.bold, fontSize: 16, color: C.text, letterSpacing: -0.2 },
  marqueeText: { fontFamily: CONDENSED, fontSize: 24, color: C.text, letterSpacing: 0.8, textTransform: 'uppercase' },
  rail: { borderRadius: 28, padding: 8, backgroundColor: glass(0.82), borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)' },
  railPhoto: { aspectRatio: 1.6, borderRadius: 20, overflow: 'hidden', backgroundColor: '#2a241e' },
  arrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontFamily: F.semi, fontSize: 18, color: C.text, marginTop: -2 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(26,24,22,0.18)' },
  dotOn: { width: 22, backgroundColor: C.text },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16, borderRadius: 20, backgroundColor: glass(0.7), borderWidth: 1, borderColor: 'rgba(26,24,22,0.1)' },
  optOn: { backgroundColor: '#ffffff', borderColor: C.text, borderWidth: 1.5 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: 'rgba(26,24,22,0.3)', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.text },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.text },
  optName: { fontFamily: F.bold, fontSize: 19, letterSpacing: -0.5, color: C.text },
  optMeta: { fontFamily: F.body, fontSize: 14, color: C.muted, marginTop: 2 },
  who: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  bday: { borderRadius: 30, padding: 22, overflow: 'hidden', backgroundColor: '#fffdf9' },
  bdayGift: { borderRadius: 22, paddingVertical: 14, paddingHorizontal: 18, backgroundColor: C.text, marginTop: 14 },
  bdayLabel: { fontFamily: F.medium, fontSize: 13, color: C.brass2, marginBottom: 2 },
  offer: { borderRadius: 24, paddingVertical: 16, paddingHorizontal: 18, backgroundColor: C.text },
  offerTitle: { fontFamily: F.bold, fontSize: 20, letterSpacing: -0.5, color: C.bg },
  offerSub: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: 'rgba(243,239,233,0.72)', marginTop: 2 },
  promoTag: { backgroundColor: C.brass, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  promoTagText: { color: '#ffffff', fontFamily: F.bold, fontSize: 13 },
  oldPrice: { color: C.muted, textDecorationLine: 'line-through', fontFamily: F.body },
  optPrice: { fontFamily: F.semi, fontSize: 20, letterSpacing: -0.6, color: C.text },
  optLei: { fontFamily: F.serif, fontSize: 17, letterSpacing: 0, color: C.muted },
});
