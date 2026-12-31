// Cadrul aplicației: fundal cald, bara de sus ca o pastilă de sticlă, tab-urile jos ca o pastilă plutitoare.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, glass } from './theme';
import { blur, shadow } from './kit';

export const TOP_H = 54;
export const TAB_H = 64;
// cât spațiu lasă ecranele sus și jos ca să nu intre sub bare
export function useChrome() {
  const insets = useSafeAreaInsets();
  return { top: insets.top + 8 + TOP_H + 10, bottom: insets.bottom + 12 + TAB_H + 14, insets };
}

export function Ambient() {
  return (
    // overflow hidden: petele ies din ecran, iar pe web ar lăți pagina (s-ar putea trage în lateral)
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} pointerEvents="none">
      <LinearGradient colors={['#f8f4ef', '#f3eee7', '#ede5da']} style={StyleSheet.absoluteFill} />
      {Platform.OS === 'web' && (
        <>
          <View style={[st.blob, { width: 520, height: 520, left: -200, top: -160, backgroundColor: '#ffffff', opacity: 0.9 }]} />
          <View style={[st.blob, { width: 480, height: 480, right: -220, top: 260, backgroundColor: '#ead6ba', opacity: 0.55 }]} />
        </>
      )}
    </View>
  );
}

export function TopBar({ onBook, showBook = true }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[st.top, { top: insets.top + 8 }, shadow(10), blur(20)]}>
      <Text style={st.logo}>
        PAPU<Text style={st.logoSub}> the barber</Text>
      </Text>
      {showBook && (
        <Pressable onPress={onBook} style={({ pressed }) => [st.book, pressed && { transform: [{ scale: 0.96 }] }]}>
          <LinearGradient colors={['#34302c', '#161412']} style={StyleSheet.absoluteFill} />
          <Text style={st.bookText}>Programează-te</Text>
        </Pressable>
      )}
    </View>
  );
}

const S = { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' };
function Icon({ name, color }) {
  const p = { ...S, stroke: color };
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      {name === 'client' && (
        <>
          <Circle cx={6} cy={6.5} r={2.6} {...p} />
          <Circle cx={6} cy={17.5} r={2.6} {...p} />
          <Line x1={8.2} y1={8} x2={20} y2={16.5} {...p} />
          <Line x1={8.2} y1={16} x2={20} y2={7.5} {...p} />
        </>
      )}
      {name === 'account' && (
        <>
          <Circle cx={12} cy={8.5} r={3.6} {...p} />
          <Path d="M4.8 20c1.2-3.6 4-5.4 7.2-5.4s6 1.8 7.2 5.4" {...p} />
        </>
      )}
      {name === 'game' && (
        <>
          <Rect x={2.8} y={7} width={18.4} height={11} rx={5.5} {...p} />
          <Line x1={7.5} y1={10.5} x2={7.5} y2={14.5} {...p} />
          <Line x1={5.5} y1={12.5} x2={9.5} y2={12.5} {...p} />
          <Circle cx={15.5} cy={11.5} r={0.6} {...p} />
          <Circle cx={17.5} cy={13.5} r={0.6} {...p} />
        </>
      )}
      {name === 'admin' && (
        <>
          <Line x1={4} y1={7} x2={20} y2={7} {...p} />
          <Line x1={4} y1={17} x2={20} y2={17} {...p} />
          <Circle cx={9} cy={7} r={2.2} {...p} fill="#ffffff" />
          <Circle cx={15} cy={17} r={2.2} {...p} fill="#ffffff" />
        </>
      )}
    </Svg>
  );
}

// Tab-urile de jos: pastila neagră alunecă sub tab-ul activ
export function TabBar({ tabs, value, onChange, innerRef }) {
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const idx = Math.max(0, tabs.findIndex(([k]) => k === value));
  const pos = useRef(new Animated.Value(idx)).current;
  useEffect(() => {
    Animated.spring(pos, { toValue: idx, useNativeDriver: true, friction: 10, tension: 120 }).start();
  }, [idx]);
  const PAD = 6;
  const tabW = w > 0 ? (w - PAD * 2) / tabs.length : 0;
  return (
    <View ref={innerRef} collapsable={false} style={[st.bar, { bottom: insets.bottom + 12 }, shadow(16), blur(22)]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Animated.View
          style={[st.thumb, { width: tabW, transform: [{ translateX: pos.interpolate({ inputRange: tabs.map((_, i) => i), outputRange: tabs.map((_, i) => PAD + i * tabW) }) }] }]}
        >
          <LinearGradient colors={['#34302c', '#161412']} style={StyleSheet.absoluteFill} />
        </Animated.View>
      )}
      {tabs.map(([k, label]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} style={st.tab} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Icon name={k} color={on ? '#fbf8f3' : C.ink2} />
            <Text style={[st.tabText, on && { color: '#fbf8f3' }]} numberOfLines={1}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  blob: { position: 'absolute', borderRadius: 999, filter: 'blur(70px)' },
  top: {
    position: 'absolute', zIndex: 20, left: 12, right: 12, height: TOP_H, borderRadius: 999,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 7,
    backgroundColor: Platform.OS === 'web' ? 'rgba(250,247,242,0.86)' : '#f9f6f1', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)',
  },
  logo: { fontFamily: F.display, fontSize: 20, letterSpacing: -1, color: C.text },
  logoSub: { fontFamily: F.serif, fontSize: 17, letterSpacing: 0, color: C.muted },
  book: { height: 40, borderRadius: 999, overflow: 'hidden', paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  bookText: { fontFamily: F.semi, fontSize: 14, color: '#fbf8f3', letterSpacing: -0.2 },
  bar: {
    position: 'absolute', zIndex: 20, left: 14, right: 14, height: TAB_H, borderRadius: 999, flexDirection: 'row', padding: 6,
    backgroundColor: glass(0.86), borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)',
  },
  thumb: { position: 'absolute', top: 6, bottom: 6, left: 0, borderRadius: 999, overflow: 'hidden' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabText: { fontFamily: F.semi, fontSize: 11, color: C.ink2, letterSpacing: -0.1 },
});
