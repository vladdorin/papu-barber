// Tutorial la prima deschidere: merge prin aplicație, derulează pagina, schimbă tab-urile
// și „vorbește” cu un text care apare treptat, ca într-un dialog.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { C, F, NeonButton, glow, ss } from './ui';
import { V2 } from './flavor';
import { measureTarget, scrollTour } from './tour';

const ROUND_HOLE = V2 && Platform.OS === 'web';

const TAB_ORDER = ['client', 'account', 'game', 'admin']; // ordinea tab-urilor de sus
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const STEPS = [
  {
    mode: 'client',
    target: 'cta',
    title: 'Începe aici',
    text: 'Salut, sunt Papu. Hai să vezi rapid cum merge aplicația.',
  },
  {
    mode: 'client',
    scrollTo: 'services',
    target: 'services',
    title: 'Serviciul și ziua',
    text: 'Întâi alegi serviciul din listă. Apoi alegi ziua și ora din calendar. Plătești direct la salon.',
  },
  {
    mode: 'account',
    target: 'account',
    title: 'Contul tău',
    text: 'Aici îți vezi programarea, o poți anula și activezi notificările. Tot aici apare lista de așteptare.',
  },
  {
    mode: 'game',
    target: 'arcade',
    title: 'Arcade',
    text: 'Între timp poți juca. Scorurile intră în clasamentul săptămânii.',
  },
  {
    mode: 'client',
    target: null,
    title: 'Gata',
    text: 'Ai văzut tot. Tab-urile de sus te duc oricând înapoi.',
  },
];

const PAD = 8;
const TYPE_MS = 32; // viteza de scriere a textului

export default function Onboarding({ onDone, onGoTo, tabCount = 3 }) {
  const { width: W, height: H } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState(null);
  const [shown, setShown] = useState('');
  const s = STEPS[step];
  const last = step === STEPS.length - 1;

  // „Degetul” care apasă: se mută până la buton, face o apăsare vizibilă și apoi se ascunde
  const fx = useRef(new Animated.Value(W / 2)).current;
  const fy = useRef(new Animated.Value(H / 2)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const pressScale = useRef(new Animated.Value(1)).current;
  const [finger, setFinger] = useState(false);

  function moveFinger(r) {
    setFinger(true);
    const mv = { duration: 650, easing: Easing.inOut(Easing.cubic), useNativeDriver: true };
    return new Promise((res) =>
      Animated.parallel([
        Animated.timing(fx, { toValue: r.x + r.w / 2 - 17, ...mv }),
        Animated.timing(fy, { toValue: r.y + r.h / 2 - 17, ...mv }),
      ]).start(() => res())
    );
  }
  // apăsarea: degetul se strânge puțin, iar în jurul lui apare un cerc care se lărgește
  function tap() {
    ripple.setValue(0);
    Animated.sequence([
      Animated.timing(pressScale, { toValue: 0.72, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(pressScale, { toValue: 1, friction: 4, tension: 180, useNativeDriver: true }),
    ]).start();
    return new Promise((res) =>
      Animated.timing(ripple, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => res())
    );
  }

  // Un pas „plimbă” prin aplicație: deget pe tab, schimbare de ecran, derulare, deget pe element
  useEffect(() => {
    let alive = true;
    setRect(null);
    (async () => {
      const prev = step > 0 ? STEPS[step - 1].mode : null;
      if (step > 0 && s.mode && s.mode !== prev) {
        const tr = await measureTarget('tabs');
        const i = Math.max(0, TAB_ORDER.indexOf(s.mode));
        if (tr && alive) {
          const seg = { x: tr.x + (i * tr.w) / tabCount, y: tr.y, w: tr.w / tabCount, h: tr.h };
          await moveFinger(seg);
          await tap();
        }
      }
      if (!alive) return;
      if (s.mode) onGoTo(s.mode);
      await sleep(400);
      if (s.scrollTo != null && alive) {
        scrollTour('client', s.scrollTo);
        await sleep(1200); // derularea lină durează ~1,1 s
      }
      await sleep(200);
      const r = s.target ? await measureTarget(s.target) : null;
      if (!alive) return;
      setRect(r);
      if (r) {
        await moveFinger(r);
        if (alive) await tap();
      }
    })();
    return () => {
      alive = false;
    };
  }, [step]);

  // Textul apare treptat, ca un dialog
  useEffect(() => {
    setShown('');
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setShown(s.text.slice(0, i));
      if (i >= s.text.length) clearInterval(id);
    }, TYPE_MS);
    return () => clearInterval(id);
  }, [step]);

  const box = rect
    ? {
        x: Math.max(0, rect.x - PAD),
        y: Math.max(0, rect.y - PAD),
        w: Math.min(W, rect.w + PAD * 2),
        h: rect.h + PAD * 2,
      }
    : null;

  // Cardul de dialog: sub țintă dacă ținta e în sus, altfel deasupra ei
  // dedesubt dacă are loc (cardul are ~320 px), altfel deasupra, unde e mai mult spațiu
  const CARD_H = 320;
  const spaceBelow = box ? H - (box.y + box.h) - 14 : 0;
  const cardAbove = box ? spaceBelow < CARD_H && box.y > spaceBelow : false;
  const cardStyle = box
    ? cardAbove
      ? { bottom: H - box.y + 14 }
      : { top: box.y + box.h + 14 }
    : { top: H / 2 - 120 };

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 200, elevation: 200 }]} pointerEvents="box-none">
      {/* întunecă ecranul, cu o decupare în jurul țintei */}
      {box ? (
        <>
          <View style={[styles.dim, ROUND_HOLE && styles.dimClear, { top: 0, left: 0, right: 0, height: box.y }]} />
          <View style={[styles.dim, ROUND_HOLE && styles.dimClear, { top: box.y + box.h, left: 0, right: 0, bottom: 0 }]} />
          <View style={[styles.dim, ROUND_HOLE && styles.dimClear, { top: box.y, left: 0, width: box.x, height: box.h }]} />
          <View style={[styles.dim, ROUND_HOLE && styles.dimClear, { top: box.y, left: box.x + box.w, right: 0, height: box.h }]} />
          <View style={[styles.frame, ROUND_HOLE && styles.frameRound, { top: box.y, left: box.x, width: box.w, height: box.h }]} pointerEvents="none" />
        </>
      ) : (
        <View style={[styles.dim, StyleSheet.absoluteFill]} />
      )}

      {finger && (
        <Animated.View pointerEvents="none" style={[styles.finger, { transform: [{ translateX: fx }, { translateY: fy }] }]}>
          <Animated.View
            style={[
              styles.ripple,
              {
                opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
                transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.6, 2.2] }) }],
              },
            ]}
          />
          <Animated.View style={[styles.fingerDot, { transform: [{ scale: pressScale }] }]} />
        </Animated.View>
      )}

      <View style={[styles.card, cardStyle]}>
        <View style={styles.speaker}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>P</Text>
          </View>
          <Text style={styles.kicker}>PAPU · PAS {step + 1} DIN {STEPS.length}</Text>
        </View>
        <Text style={styles.title}>{s.title}</Text>
        <Text style={styles.text}>{shown}</Text>

        <View style={styles.dots}>
          {STEPS.map((_, i) => (
            <View key={i} style={[styles.pip, i === step && styles.pipOn]} />
          ))}
        </View>

        <NeonButton title={last ? 'ÎNCEPE' : 'URMĂTORUL →'} color={C.neon} onPress={() => (last ? onDone() : setStep(step + 1))} />
        {!last && (
          <Pressable onPress={onDone} style={styles.skip}>
            <Text style={styles.skipText}>SARI PESTE</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = ss({
  dimClear: { backgroundColor: 'transparent' },
  // v2 pe web: decupare rotunjită, cu umbra întinsă peste tot ecranul
  frameRound: { borderRadius: 26, borderWidth: 1.5, borderColor: C.brass, boxShadow: '0 0 0 9999px rgba(40,32,24,0.55)' },
  dim: { position: 'absolute', backgroundColor: V2 ? 'rgba(40,32,24,0.55)' : 'rgba(5,6,7,0.8)' },
  finger: { position: 'absolute', left: 0, top: 0, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  fingerDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: C.neon, borderWidth: 2, borderColor: C.bg },
  ripple: { position: 'absolute', width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: C.neon },
  frame: { position: 'absolute', borderWidth: 2, borderColor: C.neon, borderRadius: 8, ...glow(C.neon, 8) },
  card: {
    position: 'absolute',
    left: 20,
    right: 20,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.neon,
    borderRadius: 10,
    padding: 18,
    ...glow(C.neon, 8),
  },
  speaker: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: C.neon, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: C.neon, fontFamily: F.display, fontSize: 16 },
  kicker: { color: C.neon, fontFamily: F.mono, fontSize: 10, letterSpacing: 1.5 },
  title: { color: C.text, fontFamily: F.display, fontSize: 26, letterSpacing: 1, marginTop: 10 },
  text: { color: C.muted, fontFamily: F.body, fontSize: 15, lineHeight: 21, marginTop: 6, marginBottom: 14, minHeight: 64 },
  dots: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  pip: { width: 18, height: 4, borderRadius: 2, backgroundColor: C.border },
  pipOn: { backgroundColor: C.neon, width: 30 },
  skip: { alignSelf: 'center', marginTop: 12, paddingVertical: 6 },
  skipText: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5 },
});
