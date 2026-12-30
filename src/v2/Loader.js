// Loader v2: literele PAPU urcă din spatele unei măști, o linie de alamă arată încărcarea,
// apoi ecranul alunecă în sus și lasă aplicația dedesubt.
import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme';
import { EASE } from './kit';

const { height: H } = Dimensions.get('window');
const LETTERS = ['P', 'A', 'P', 'U'];
const MIN_MS = 1100; // cât să se vadă literele, chiar dacă datele vin instant

export default function LoaderV2({ ready, onDone }) {
  const letters = useRef(LETTERS.map(() => new Animated.Value(0))).current;
  const sub = useRef(new Animated.Value(0)).current;
  const bar = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(0)).current;
  const t0 = useRef(Date.now()).current;
  const leaving = useRef(false);

  useEffect(() => {
    Animated.stagger(
      55,
      letters.map((v) => Animated.timing(v, { toValue: 1, duration: 800, easing: EASE, useNativeDriver: true }))
    ).start();
    Animated.timing(sub, { toValue: 1, duration: 700, delay: 350, easing: EASE, useNativeDriver: true }).start();
    // progres „de așteptare”: urcă repede până la 70%, apoi încet
    Animated.sequence([
      Animated.timing(bar, { toValue: 0.7, duration: 900, easing: EASE, useNativeDriver: true }),
      Animated.timing(bar, { toValue: 0.9, duration: 4000, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, []);

  useEffect(() => {
    if (!ready || leaving.current) return undefined;
    const wait = Math.max(0, MIN_MS - (Date.now() - t0));
    const id = setTimeout(() => {
      leaving.current = true;
      bar.stopAnimation();
      Animated.sequence([
        Animated.timing(bar, { toValue: 1, duration: 280, easing: EASE, useNativeDriver: true }),
        Animated.parallel([
          ...letters.map((v, i) => Animated.timing(v, { toValue: 2, duration: 520, delay: i * 30, easing: Easing.inOut(Easing.cubic), useNativeDriver: true })),
          Animated.timing(out, { toValue: 1, duration: 850, delay: 120, easing: Easing.bezier(0.65, 0, 0.35, 1), useNativeDriver: true }),
        ]),
      ]).start(() => onDone?.());
    }, wait);
    return () => clearTimeout(id);
  }, [ready]);

  return (
    <Animated.View style={[st.wrap, { transform: [{ translateY: out.interpolate({ inputRange: [0, 1], outputRange: [0, -H - 40] }) }] }]} pointerEvents={ready ? 'none' : 'auto'}>
      <View style={st.word}>
        {LETTERS.map((ch, i) => (
          <View key={i} style={st.mask}>
            <Animated.Text style={[st.letter, { transform: [{ translateY: letters[i].interpolate({ inputRange: [0, 1, 2], outputRange: [96, 0, -96] }) }] }]}>{ch}</Animated.Text>
          </View>
        ))}
      </View>
      <Animated.Text style={[st.sub, { opacity: sub, transform: [{ translateY: sub.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>the barber</Animated.Text>
      <Animated.View style={[st.track, { opacity: sub }]}>
        <Animated.View style={[st.fill, { transform: [{ scaleX: bar }] }]} />
      </Animated.View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, zIndex: 100, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  word: { flexDirection: 'row' },
  mask: { overflow: 'hidden', height: 98, justifyContent: 'flex-end' },
  letter: { fontFamily: F.display, fontSize: 88, lineHeight: 96, letterSpacing: -4, color: C.text },
  sub: { fontFamily: F.serif, fontSize: 24, color: C.muted, marginTop: 2 },
  track: { width: 132, height: 2, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(26,24,22,0.08)', marginTop: 22 },
  // scaleX pornește din centru în RN, deci lățimea dublă + translație = creștere de la stânga
  fill: { width: 132, height: 2, backgroundColor: C.brass, transformOrigin: 'left' },
});
