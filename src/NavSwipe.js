// Drumul până la salon: hartă mică (OpenStreetMap) și un buton pe care îl tragi spre dreapta.
// La capăt apar aplicațiile de navigație: Waze, Google Maps și, pe iPhone, Hărți.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Linking, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, glass } from './theme';
import { EASE, shadow } from './kit';
import { SALON } from './Weather';

const ADDRESS = 'Strada Tulnicului nr. 16, Alba Iulia';
const LINKS = {
  waze: `https://waze.com/ul?ll=${SALON.lat},${SALON.lon}&navigate=yes`,
  gmaps: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ADDRESS)}`,
  apple: `https://maps.apple.com/?daddr=${encodeURIComponent(ADDRESS)}&dirflg=d`,
};
export const MAPS_URL = LINKS.gmaps;
const KNOB = 56;

// Dale de 256 px afișate la 128: clare pe ecrane dense. Grila e centrată pe salon.
function Tiles({ n = 5, z = 16 }) {
  const T = 128;
  const k = 2 ** z;
  const rad = (SALON.lat * Math.PI) / 180;
  const fx = ((SALON.lon + 180) / 360) * k;
  const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * k;
  const x0 = Math.floor(fx) - Math.floor(n / 2);
  const y0 = Math.floor(fy) - Math.floor(n / 2);
  const [box, setBox] = useState(null);
  const tiles = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) tiles.push([x, y]);
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setBox(e.nativeEvent.layout)}>
      {box &&
        tiles.map(([x, y]) => (
          <Image
            key={`${x}-${y}`}
            source={{ uri: `https://tile.openstreetmap.org/${z}/${x0 + x}/${y0 + y}.png` }}
            style={{ position: 'absolute', width: T, height: T, left: box.width / 2 - (fx - x0) * T + x * T, top: box.height / 2 - (fy - y0) * T + y * T }}
          />
        ))}
      {/* ton cald peste hartă, ca să se lege de restul paginii */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(235,222,204,0.32)' }]} />
    </View>
  );
}

function Pin() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 2200, easing: EASE, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <View style={st.pinWrap} pointerEvents="none">
      <Animated.View style={[st.pinRing, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 3] }) }] }]} />
      <View style={st.pin} />
    </View>
  );
}

export default function NavSwipe({ big = false, label = 'Tulnicului 16' }) {
  const [trackW, setTrackW] = useState(0);
  const [open, setOpen] = useState(false);
  const x = useRef(new Animated.Value(0)).current;
  const max = Math.max(0, trackW - KNOB - 8);
  const maxRef = useRef(0);
  maxRef.current = max;

  function complete() {
    Animated.timing(x, { toValue: maxRef.current, duration: 260, easing: EASE, useNativeDriver: false }).start(() => setOpen(true));
  }
  function reset() {
    setOpen(false);
    Animated.spring(x, { toValue: 0, useNativeDriver: false, friction: 8 }).start();
  }

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => x.setValue(Math.max(0, Math.min(maxRef.current, g.dx))),
        onPanResponderRelease: (_, g) => {
          // o atingere simplă merge și ea
          if (Math.abs(g.dx) < 5 || g.dx > maxRef.current * 0.7) complete();
          else Animated.spring(x, { toValue: 0, useNativeDriver: false, friction: 7 }).start();
        },
      }),
    []
  );

  const fillW = Animated.add(x, KNOB + 6);
  const labelOp = x.interpolate({ inputRange: [0, Math.max(1, max * 0.7)], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <View style={[st.wrap, big && st.wrapBig, shadow(8)]}>
      <View style={[st.map, big ? st.mapBig : null]}>
        <Tiles n={big ? 7 : 5} />
        <Pin />
        <Text style={st.attr}>© OpenStreetMap</Text>
      </View>
      <View style={st.track} onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}>
        <Animated.View style={[st.fill, { width: fillW }]}>
          <LinearGradient colors={['rgba(216,180,124,0.18)', 'rgba(216,180,124,0.45)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
        {!open && (
          <>
            <Animated.View style={[st.label, { opacity: labelOp }]} pointerEvents="none">
              <Text style={st.labelText} numberOfLines={1}>{big ? 'Glisează spre drum' : label}</Text>
              <Text style={st.chev}>›››</Text>
            </Animated.View>
            <Animated.View {...pan.panHandlers} style={[st.knob, shadow(8), { transform: [{ translateX: x }] }]} accessibilityRole="button" accessibilityLabel="Glisează ca să pornești navigarea spre salon">
              <Text style={st.knobText}>›</Text>
            </Animated.View>
          </>
        )}
        {open && (
          <View style={st.apps}>
            <App label="Waze" dot="#33ccff" url={LINKS.waze} />
            <App label="Google Maps" dot="#4285f4" url={LINKS.gmaps} />
            {Platform.OS === 'ios' && <App label="Hărți" dot="#34c759" url={LINKS.apple} />}
            <Pressable onPress={reset} style={st.close} accessibilityLabel="Înapoi">
              <Text style={st.closeText}>×</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

function App({ label, dot, url }) {
  return (
    <Pressable onPress={() => Linking.openURL(url)} style={({ pressed }) => [st.app, shadow(5), pressed && { transform: [{ scale: 0.97 }] }]}>
      <View style={[st.dot, { backgroundColor: dot }]} />
      <Text style={st.appText} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  wrap: { gap: 6, padding: 6, borderRadius: 30, backgroundColor: glass(0.78), borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.95)' },
  wrapBig: { padding: 8 },
  map: { height: 96, borderRadius: 24, overflow: 'hidden', backgroundColor: '#e9e2d7' },
  mapBig: { height: 200 },
  attr: { position: 'absolute', left: 8, bottom: 5, fontSize: 9, color: 'rgba(26,24,22,0.6)', backgroundColor: 'rgba(255,255,255,0.7)', paddingHorizontal: 4, borderRadius: 4, overflow: 'hidden' },
  pinWrap: { position: 'absolute', left: '50%', top: '50%', width: 16, height: 16, marginLeft: -8, marginTop: -8, alignItems: 'center', justifyContent: 'center' },
  pinRing: { position: 'absolute', width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: C.text },
  pin: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.text, borderWidth: 3, borderColor: '#ffffff' },
  track: { height: 64, borderRadius: 24, justifyContent: 'center', overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 24, overflow: 'hidden' },
  label: { position: 'absolute', left: KNOB + 20, right: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  labelText: { fontFamily: F.semi, fontSize: 15, color: C.text, letterSpacing: -0.3, flexShrink: 1 },
  chev: { fontFamily: F.bold, fontSize: 14, color: 'rgba(26,24,22,0.3)', letterSpacing: -2 },
  knob: { position: 'absolute', left: 4, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  knobText: { fontFamily: F.medium, fontSize: 26, lineHeight: 30, color: C.text, marginLeft: 2 },
  apps: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  app: { flex: 1, height: 54, borderRadius: 20, backgroundColor: '#ffffff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  appText: { fontFamily: F.semi, fontSize: 14, color: C.text, flexShrink: 1 },
  close: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 22, color: C.muted },
});
