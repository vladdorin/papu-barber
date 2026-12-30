// Componentele de bază ale variantei v2 (lumină caldă, sticlă mată, pastile).
// Au aceleași props ca cele din ui.js, ca ecranele existente să meargă neschimbate.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, sentence } from '../theme';

export const EASE = Easing.bezier(0.16, 1, 0.3, 1);

// Umbră caldă, moale (aceeași indiferent de culoarea cerută)
export function shadow(strength = 12) {
  return {
    shadowColor: '#46321a',
    shadowOpacity: 0.16,
    shadowRadius: strength * 1.6,
    shadowOffset: { width: 0, height: Math.round(strength * 0.7) },
    elevation: Math.max(2, Math.round(strength / 3)),
  };
}

// Pe web adăugăm blur real în spatele sticlei; pe telefon, alb translucid
export const blur = (px = 20) => (Platform.OS === 'web' ? { backdropFilter: `blur(${px}px) saturate(1.5)`, WebkitBackdropFilter: `blur(${px}px) saturate(1.5)` } : {});

function usePressScale(to = 0.96) {
  const scale = useRef(new Animated.Value(1)).current;
  return {
    scale,
    onPressIn: () => Animated.spring(scale, { toValue: to, useNativeDriver: true, speed: 50, bounciness: 0 }).start(),
    onPressOut: () => Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 4, tension: 160 }).start(),
  };
}

// Reflexul care trece prin butoanele negre din când în când
function Shine() {
  const x = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(2600),
        Animated.timing(x, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: w * 0.5, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.6, w * 1.1] }) }] }}>
          <LinearGradient colors={['rgba(255,233,196,0)', 'rgba(255,233,196,0.28)', 'rgba(255,233,196,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      )}
    </View>
  );
}

// Buton: negru plin (accentul principal), sticlă (secundar), contur roșu (pericol), contur alamă
export function Button({ title, onPress, disabled, color = C.neon, small, style, full = true }) {
  const { scale, onPressIn, onPressOut } = usePressScale();
  const kind = color === C.neon ? 'ink' : color === C.danger ? 'danger' : color === C.brass ? 'brass' : 'glass';
  const h = small ? 42 : 52;
  const label = sentence(title);
  return (
    <Pressable onPress={onPress} disabled={disabled} onPressIn={onPressIn} onPressOut={onPressOut} style={[{ marginTop: small ? 8 : 12, alignSelf: full ? 'stretch' : 'flex-start' }, style]}>
      <Animated.View style={[k.btn, { height: h, opacity: disabled ? 0.38 : 1, transform: [{ scale }] }, kind === 'ink' ? shadow(10) : kind === 'glass' ? shadow(6) : null, kind === 'glass' && k.btnGlass, kind === 'danger' && k.btnDanger, kind === 'brass' && k.btnBrass, kind === 'glass' && blur(14)]}>
        {kind === 'ink' && <LinearGradient colors={['#34302c', '#161412']} style={StyleSheet.absoluteFill} />}
        {kind === 'ink' && !disabled && !small && <Shine />}
        <Text style={[k.btnText, small && { fontSize: 14 }, { color: kind === 'ink' ? '#fbf8f3' : kind === 'danger' ? C.danger : kind === 'brass' ? C.brass : C.text }]} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export function Card({ children, style, strong }) {
  return <View style={[k.card, strong && k.cardStrong, shadow(14), blur(22), style]}>{children}</View>;
}

export function Chip({ label, active, onPress, disabled, tag }) {
  const { scale, onPressIn, onPressOut } = usePressScale(0.94);
  return (
    <Pressable onPress={onPress} disabled={disabled} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View style={[k.chip, active ? [k.chipOn, shadow(8)] : shadow(3), disabled && { opacity: 0.3 }, { transform: [{ scale }] }]}>
        <Text style={[k.chipText, active && { color: C.bg }]}>{label}</Text>
        {tag ? (
          <View style={k.chipTagRow}>
            <View style={k.chipDot} />
            <Text style={[k.chipTag, active && { color: C.brass2 }]}>{sentence(tag)}</Text>
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

export function Input({ style, onFocus, onBlur, ...props }) {
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      placeholderTextColor="#b9b0a4"
      style={[k.input, focus && k.inputFocus, style]}
      onFocus={(e) => { setFocus(true); onFocus?.(e); }}
      onBlur={(e) => { setFocus(false); onBlur?.(e); }}
      {...props}
    />
  );
}

export function Title({ children }) {
  return <Text style={k.title}>{sentence(children)}</Text>;
}

// Subtitlu de secțiune: punct de alamă + etichetă + linie fină
export function Section({ children }) {
  return (
    <View style={k.sectionRow}>
      <View style={k.sectionDot} />
      <Text style={k.section}>{typeof children === 'string' ? children.replace(/^\/\/\s*/, '') : children}</Text>
      <View style={k.sectionLine} />
    </View>
  );
}

export const text = StyleSheet.create({
  body: { color: C.text, fontFamily: F.body, fontSize: 15, lineHeight: 22, marginVertical: 2 },
  muted: { color: C.muted, fontFamily: F.body, fontSize: 14.5, lineHeight: 21, marginVertical: 2 },
  danger: { color: C.danger, fontFamily: F.bodySemi, marginTop: 8 },
  strong: { color: C.text, fontFamily: F.bold, fontSize: 19, letterSpacing: -0.4, marginBottom: 2 },
});

// Titlu cu ultimul cuvânt în serif italic: „Cont sau vizitator” → „Cont sau *vizitator*”
export function SerifTitle({ text: t, size = 44, style, center, color = C.text }) {
  const s = sentence(String(t ?? ''));
  const words = s.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : null;
  const lh = Math.round(size * 1.04);
  return (
    <Text style={[{ fontFamily: F.display, fontSize: size, lineHeight: lh, letterSpacing: -size * 0.045, color }, center && { textAlign: 'center' }, style]}>
      {words.join(' ')}
      {last ? (
        <Text style={{ fontFamily: F.serif, fontSize: size * 1.1, letterSpacing: -size * 0.01 }}>{' ' + last}</Text>
      ) : null}
    </Text>
  );
}

export function Eyebrow({ children, style, center }) {
  return <Text style={[k.eyebrow, center && { textAlign: 'center' }, style]}>{String(children).replace(/^\/\/\s*/, '').toUpperCase()}</Text>;
}

export function PageHead({ kicker, title }) {
  return (
    <View style={k.head}>
      {kicker ? <Eyebrow>{kicker}</Eyebrow> : null}
      <SerifTitle text={title} size={44} />
    </View>
  );
}

export function Stat({ value, label }) {
  return (
    <View style={[k.stat, shadow(8)]}>
      <Text style={k.statValue}>{value}</Text>
      <Text style={k.statLabel}>{label}</Text>
    </View>
  );
}

// Tab-uri: pastilă albă care alunecă pe o șină gri
export function SlideTabs({ tabs, value, onChange, style }) {
  const [w, setW] = useState(0);
  const n = tabs.length;
  const idx = Math.max(0, tabs.findIndex(([key]) => key === value));
  const PAD = 4;
  const tabW = w > 0 ? (w - PAD * 2) / n : 0;
  const pos = useRef(new Animated.Value(idx)).current;
  useEffect(() => {
    Animated.spring(pos, { toValue: idx, useNativeDriver: true, friction: 10, tension: 110 }).start();
  }, [idx]);
  return (
    <View style={[k.track, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Animated.View
          style={[k.thumb, shadow(6), { width: tabW, transform: [{ translateX: pos.interpolate({ inputRange: tabs.map((_, i) => i), outputRange: tabs.map((_, i) => PAD + i * tabW) }) }] }]}
        />
      )}
      {tabs.map(([key, label]) => (
        <Pressable key={key} onPress={() => onChange(key)} style={k.tab}>
          <Text style={[k.tabText, key === value && { color: C.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {sentence(label)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const k = StyleSheet.create({
  btn: { borderRadius: 999, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  btnGlass: { backgroundColor: 'rgba(255,255,255,0.78)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)' },
  btnDanger: { borderWidth: 1, borderColor: 'rgba(181,84,60,0.45)', backgroundColor: 'rgba(181,84,60,0.06)' },
  btnBrass: { borderWidth: 1, borderColor: 'rgba(168,123,68,0.5)', backgroundColor: 'rgba(216,180,124,0.12)' },
  btnText: { fontFamily: F.semi, fontSize: 15.5, letterSpacing: -0.2 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.66)',
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.95)',
    padding: 18,
    marginBottom: 12,
  },
  cardStrong: { backgroundColor: 'rgba(255,255,255,0.82)', borderRadius: 32 },
  chip: { minWidth: 76, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.74)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)', marginBottom: 2 },
  chipOn: { backgroundColor: C.text, borderColor: C.text },
  chipText: { color: C.text, fontFamily: F.semi, fontSize: 16, letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  chipTagRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  chipDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.brass },
  chipTag: { color: C.brass, fontFamily: F.medium, fontSize: 10.5 },
  input: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginVertical: 5,
    color: C.text,
    fontFamily: F.medium,
    fontSize: 16,
  },
  inputFocus: { borderColor: C.text, borderWidth: 1.5 },
  title: { fontFamily: F.bold, fontSize: 30, color: C.text, marginTop: 18, marginBottom: 10, letterSpacing: -1.2 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 26, marginBottom: 12 },
  sectionDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.brass },
  section: { fontFamily: F.semi, fontSize: 13, letterSpacing: 1.6, textTransform: 'uppercase', color: C.ink2 },
  sectionLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(26,24,22,0.16)' },
  eyebrow: { fontFamily: F.semi, fontSize: 12, letterSpacing: 2.2, color: C.brass, marginBottom: 10 },
  head: { marginTop: 18, marginBottom: 18 },
  stat: { flex: 1, backgroundColor: 'rgba(255,255,255,0.72)', borderRadius: 22, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)' },
  statValue: { fontFamily: F.light, fontSize: 38, lineHeight: 42, letterSpacing: -1.6, color: C.text },
  statLabel: { color: C.muted, fontFamily: F.medium, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', marginTop: 2 },
  track: { flexDirection: 'row', padding: 4, borderRadius: 999, backgroundColor: 'rgba(26,24,22,0.06)' },
  thumb: { position: 'absolute', top: 4, bottom: 4, left: 0, borderRadius: 999, backgroundColor: '#ffffff' },
  tab: { flex: 1, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  tabText: { color: C.ink2, fontFamily: F.semi, fontSize: 14.5, letterSpacing: -0.2 },
});
