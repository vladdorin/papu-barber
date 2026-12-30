import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

// Culorile și fonturile vin din theme.js (v1 întunecat sau v2 luminos, ales la build).
import { C, CG, F, sentence, ss } from './theme';
import { V2 } from './flavor';
import * as K from './v2/kit';
export { C, CG, F, sentence, ss };

// Umbră discretă în culoarea accentului (pe iOS din shadow*, pe Android din elevation)
export function glow(color, strength = 12) {
  if (V2) return K.shadow(strength);
  return {
    shadowColor: color,
    shadowOpacity: 0.35,
    shadowRadius: strength,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  };
}

// Curba de mișcare „premium”: pornește repede, se așază lin
export const PREMIUM = Easing.bezier(0.16, 1, 0.3, 1);

// Apare cu fade și alunecare de jos în sus. delay în ms, pentru apariții eșalonate.
export function FadeIn({ children, delay = 0, style }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 560,
      delay,
      easing: PREMIUM,
      useNativeDriver: true,
    }).start();
  }, []);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// Scalare elastică la apăsare, folosită de butoane și chip-uri
function usePressScale() {
  const scale = useRef(new Animated.Value(1)).current;
  const onPressIn = () =>
    Animated.spring(scale, { toValue: 0.95, useNativeDriver: true, speed: 50, bounciness: 0 }).start();
  const onPressOut = () =>
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 3, tension: 180 }).start();
  return { scale, onPressIn, onPressOut };
}

export function NeonButton(props) {
  return V2 ? <K.Button {...props} /> : <NeonButton1 {...props} />;
}
function NeonButton1({ title, onPress, disabled, color = C.cyan, small }) {
  const { scale, onPressIn, onPressOut } = usePressScale();
  // accentul principal: buton plin, text închis (ca un panou metalic luminat); restul: contur
  const solid = color === C.neon;
  return (
    <Pressable onPress={onPress} disabled={disabled} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View
        style={[
          s.btn,
          small && s.btnSmall,
          solid
            ? { backgroundColor: color, borderColor: color }
            : { borderColor: color, backgroundColor: color + '14' },
          { opacity: disabled ? 0.4 : 1, transform: [{ scale }] },
          solid && glow(color, 6),
        ]}
      >
        <Text style={[s.btnText, { color: solid ? C.bg : color }]}>{title}</Text>
      </Animated.View>
    </Pressable>
  );
}

export function Card(props) {
  return V2 ? <K.Card {...props} /> : <Card1 {...props} />;
}
function Card1({ children, color, style }) {
  return (
    <View style={[s.card, style]}>
      {/* nituri în colțuri, ca o placă de metal */}
      <View style={[s.rivet, { top: 7, left: 7 }]} />
      <View style={[s.rivet, { top: 7, right: 7 }]} />
      <View style={[s.rivet, { bottom: 7, left: 7 }]} />
      <View style={[s.rivet, { bottom: 7, right: 7 }]} />
      {/* colțul de accent din stânga sus, pentru cardurile evidențiate */}
      {color && <View style={[s.bracket, { borderColor: color }]} />}
      {children}
    </View>
  );
}

export function Chip(props) {
  return V2 ? <K.Chip {...props} /> : <Chip1 {...props} />;
}
function Chip1({ label, active, onPress, disabled, color = C.cyan, tag }) {
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} disabled={disabled} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View
        style={[
          s.chip,
          active && { borderColor: color, backgroundColor: color + '1A' },
          active && glow(color, 6),
          disabled && { opacity: 0.25 },
          { transform: [{ scale }] },
        ]}
      >
        <Text style={[s.chipText, active && { color }]}>{label}</Text>
        {tag ? <Text style={[s.chipTag, { color }]}>{tag}</Text> : null}
      </Animated.View>
    </Pressable>
  );
}

export function Input(props) {
  if (V2) return <K.Input {...props} />;
  return <TextInput placeholderTextColor={C.muted} style={s.input} {...props} />;
}

export function Title({ children }) {
  if (V2) return <K.Title>{children}</K.Title>;
  return <Text style={s.title}>{children}</Text>;
}

// Etichetă tip terminal: // TITLU
export function Section({ children, color = C.cyan }) {
  if (V2) return <K.Section>{children}</K.Section>;
  return (
    <View style={s.sectionRow}>
      <Text style={[s.section, { color }]}>
        {'// '}
        {children}
      </Text>
      <View style={s.sectionLine} />
    </View>
  );
}

export const text = V2 ? K.text : StyleSheet.create({
  body: { color: C.text, fontFamily: F.body, fontSize: 15, marginVertical: 2 },
  muted: { color: C.muted, fontFamily: F.body, fontSize: 15, marginVertical: 2 },
  danger: { color: C.text, fontFamily: F.bodySemi, marginTop: 8 },
  strong: { color: C.text, fontFamily: F.semi, fontSize: 19, letterSpacing: 0.5, marginBottom: 2 },
});

// Tab-uri cu indicator care alunecă spre tab-ul activ, cu arc elastic (meniu principal și admin)
export function SlideTabs(props) {
  return V2 ? <K.SlideTabs {...props} /> : <SlideTabs1 {...props} />;
}
function SlideTabs1({ tabs, value, onChange, style }) {
  const [w, setW] = useState(0);
  const n = tabs.length;
  const idx = Math.max(0, tabs.findIndex(([k]) => k === value));
  const PAD = 4;
  const GAP = 4;
  const tabW = w > 0 ? (w - PAD * 2 - GAP * (n - 1)) / n : 0;
  const step = tabW + GAP;
  const pos = useRef(new Animated.Value(idx)).current;

  useEffect(() => {
    Animated.spring(pos, { toValue: idx, useNativeDriver: true, friction: 9, tension: 90 }).start();
  }, [idx]);

  const color = tabs[idx][2];
  // mărimea textului după lățimea unui tab (și pe web, unde adjustsFontSizeToFit nu există):
  // o literă din fontul condensat are ~0,52 din mărimea fontului, plus spațierea
  const longest = Math.max(...tabs.map(([, l]) => l.length));
  const fontSize = tabW > 0 ? Math.max(11, Math.min(18, Math.floor((tabW - 10) / (longest * 0.57)))) : 18;
  return (
    <View style={[st.track, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Animated.View
          style={[
            st.thumb,
            glow(color, 8),
            {
              width: tabW,
              borderColor: color,
              backgroundColor: color + '1A',
              transform: [
                {
                  translateX: pos.interpolate({
                    inputRange: tabs.map((_, i) => i),
                    outputRange: tabs.map((_, i) => PAD + i * step),
                  }),
                },
              ],
            },
          ]}
        />
      )}
      {tabs.map(([k, label, c]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} style={st.tab}>
            <Text style={[st.tabText, { fontSize }, on && { color: c }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Titlu mare de pagină, cu etichetă mono și linie neon
export function PageHead({ kicker, title, color = C.neon }) {
  if (V2) return <K.PageHead kicker={kicker} title={title} />;
  return (
    <View style={st.head}>
      <Text style={[st.kicker, { color }]}>{kicker}</Text>
      <Text style={st.headTitle}>{title}</Text>
      <View style={st.headRule}>
        <View style={[st.headLine, { backgroundColor: color }]} />
        {Array.from({ length: 18 }).map((_, i) => (
          <View key={i} style={[st.tick, i % 3 === 0 && st.tickBig]} />
        ))}
      </View>
    </View>
  );
}

// Cifră mare cu etichetă, pentru rezumate
export function Stat({ value, label, color = C.neon }) {
  if (V2) return <K.Stat value={value} label={label} />;
  return (
    <View style={st.stat}>
      <Text style={[st.statValue, { color }]}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  track: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 8,
    backgroundColor: C.surface,
  },
  thumb: { position: 'absolute', top: 4, bottom: 4, left: 0, borderWidth: 1, borderRadius: 6 },
  tab: { flex: 1, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  tabText: { color: C.muted, fontFamily: F.display, fontSize: 18, letterSpacing: 0.8, textTransform: 'uppercase' },
  head: { marginTop: 18, marginBottom: 16 },
  kicker: { fontFamily: F.display, fontSize: 16, letterSpacing: 2 },
  headTitle: {
    fontFamily: F.display,
    fontSize: 46,
    lineHeight: 48,
    color: C.text,
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  headLine: { width: 56, height: 3, marginTop: 8 },
  headRule: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  tick: { width: 1, height: 5, backgroundColor: C.border, marginTop: 8 },
  tickBig: { height: 9, backgroundColor: C.muted },
  stat: {
    flex: 1,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 6,
    padding: 12,
  },
  statValue: { fontFamily: F.display, fontSize: 38, lineHeight: 40 },
  statLabel: { color: C.muted, fontFamily: F.display, fontSize: 14, letterSpacing: 1, textTransform: 'uppercase', marginTop: 2 },
});

const s = StyleSheet.create({
  btn: {
    borderWidth: 1.5,
    borderRadius: 4,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 12,
  },
  btnSmall: { paddingVertical: 8, marginTop: 8 },
  btnText: { fontFamily: F.display, fontSize: 18, letterSpacing: 2.5, textTransform: 'uppercase' },
  card: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 6,
    padding: 14,
    marginBottom: 12,
    overflow: 'hidden',
  },
  rivet: { position: 'absolute', width: 4, height: 4, borderRadius: 2, backgroundColor: '#4a5057' },
  bracket: { position: 'absolute', top: -1, left: -1, width: 16, height: 16, borderTopWidth: 2, borderLeftWidth: 2 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 22, marginBottom: 8 },
  sectionLine: { flex: 1, height: 1, backgroundColor: C.border },
  chip: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 4,
    paddingVertical: 11,
    paddingHorizontal: 16,
    backgroundColor: C.surface,
    marginBottom: 6,
  },
  chipText: { color: C.muted, fontFamily: F.display, fontSize: 18, letterSpacing: 0.5 },
  chipTag: { fontFamily: F.display, fontSize: 11, letterSpacing: 1.5, textAlign: 'center', marginTop: -2 },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 4,
    padding: 12,
    marginVertical: 5,
    color: C.text,
    fontFamily: F.body,
    fontSize: 16,
  },
  title: {
    fontFamily: F.display,
    fontSize: 30,
    color: C.text,
    marginTop: 18,
    marginBottom: 10,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  section: {
    fontFamily: F.display,
    fontSize: 22,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
});
