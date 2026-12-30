import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { C, F, glow } from './ui';
import { V2 } from './flavor';

const { width: W, height: H } = Dimensions.get('window');

// Loader: o foarfecă se deschide și se închide și taie ecranul pe orizontală, lăsând o linie neon.
// Apoi logo-ul se desparte în două jumătăți, ca o tăietură, și se reunește.
export function BarberLoader() {
  const snip = useRef(new Animated.Value(0)).current; // deschis / închis
  const p = useRef(new Animated.Value(0)).current; // foarfeca traversează ecranul
  const sep = useRef(new Animated.Value(0)).current; // cele două jumătăți se despart

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(snip, { toValue: 1, duration: 170, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(snip, { toValue: 0, duration: 170, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    ).start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(p, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
        Animated.timing(sep, { toValue: 1, duration: 480, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }),
        Animated.delay(520),
        Animated.timing(sep, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.timing(p, { toValue: 0, duration: 0, useNativeDriver: false }),
        Animated.delay(200),
      ])
    ).start();
  }, []);

  const angA = snip.interpolate({ inputRange: [0, 1], outputRange: ['24deg', '5deg'] });
  const angB = snip.interpolate({ inputRange: [0, 1], outputRange: ['-24deg', '-5deg'] });
  const scissorsX = p.interpolate({ inputRange: [0, 1], outputRange: [-W / 2 - 90, W / 2 + 90] });
  const lineW = p.interpolate({ inputRange: [0, 1], outputRange: [0, W] });
  const topY = sep.interpolate({ inputRange: [0, 1], outputRange: [0, -34] });
  const botY = sep.interpolate({ inputRange: [0, 1], outputRange: [0, 34] });
  const glowOp = sep.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });

  const logo = (
    <View style={cut.logoBox}>
      <Text style={cut.logo}>PAPU</Text>
      <View style={cut.tag}><Text style={cut.sub}>THE BARBER</Text></View>
    </View>
  );

  return (
    <View style={[styles.loaderWrap, { overflow: 'hidden' }]}>
      {/* jumătatea de sus a logo-ului */}
      <Animated.View style={[cut.half, { top: 0, transform: [{ translateY: topY }] }]}>
        <View style={cut.fullInner}>{logo}</View>
      </Animated.View>
      {/* jumătatea de jos */}
      <Animated.View style={[cut.half, { top: H / 2, transform: [{ translateY: botY }] }]}>
        <View style={[cut.fullInner, { top: -H / 2 }]}>{logo}</View>
      </Animated.View>

      {/* linia tăiată, crește odată cu foarfeca */}
      <Animated.View style={[cut.line, { width: lineW, opacity: glowOp }]} />

      {/* foarfeca: două lame în X, care se deschid și se închid */}
      <Animated.View style={[cut.scissors, { transform: [{ translateX: scissorsX }] }]}>
        <Animated.View style={[cut.blade, { transform: [{ rotate: angA }] }]}>
          <View style={cut.bladeBar} />
          <View style={cut.ringEnd} />
        </Animated.View>
        <Animated.View style={[cut.blade, { transform: [{ rotate: angB }] }]}>
          <View style={cut.bladeBar} />
          <View style={cut.ringEnd} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const cut = StyleSheet.create({
  half: { position: 'absolute', left: 0, right: 0, height: H / 2, overflow: 'hidden' },
  fullInner: { position: 'absolute', left: 0, right: 0, top: 0, height: H, alignItems: 'center', justifyContent: 'center' },
  logoBox: { alignItems: 'center' },
  logo: { color: C.text, fontFamily: F.display, fontSize: 80, lineHeight: 84, letterSpacing: 10, marginRight: -10 },
  tag: { marginTop: 6, backgroundColor: C.neon, paddingHorizontal: 12, paddingVertical: 4 },
  sub: { color: C.bg, fontFamily: F.display, fontSize: 15, letterSpacing: 5, marginRight: -5 },
  line: { position: 'absolute', left: 0, top: H / 2 - 1, height: 2, backgroundColor: C.neon, shadowColor: C.neon, shadowOpacity: 1, shadowRadius: 8 },
  scissors: { position: 'absolute', left: W / 2 - 90, top: H / 2 - 90, width: 180, height: 180 },
  blade: { position: 'absolute', left: 0, top: 0, width: 180, height: 180, alignItems: 'center', justifyContent: 'center' },
  bladeBar: { position: 'absolute', left: 6, top: 87, width: 168, height: 6, borderRadius: 3, backgroundColor: C.neon, shadowColor: C.neon, shadowOpacity: 1, shadowRadius: 6 },
  ringEnd: { position: 'absolute', left: 2, top: 77, width: 26, height: 26, borderRadius: 13, borderWidth: 3, borderColor: C.neon, backgroundColor: 'transparent' },
});

// Confetti verde-alb care cade din partea de sus, la confirmarea programării
export function Confetti({ count = 36 }) {
  const [pieces] = useState(() =>
    Array.from({ length: count }, () => ({
      x: Math.random() * W,
      delay: Math.random() * 350,
      dur: 1300 + Math.random() * 900,
      spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 720),
      drift: (Math.random() - 0.5) * 140,
      color: Math.random() > 0.3 ? C.neon : V2 ? C.brass2 : '#ffffff',
      w: 6 + Math.random() * 6,
      h: 3 + Math.random() * 4,
      v: new Animated.Value(0),
    }))
  );

  useEffect(() => {
    Animated.parallel(
      pieces.map((p) =>
        Animated.timing(p.v, {
          toValue: 1,
          duration: p.dur,
          delay: p.delay,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        })
      )
    ).start();
  }, []);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: p.x,
            top: -20,
            width: p.w,
            height: p.h,
            backgroundColor: p.color,
            borderRadius: 1,
            opacity: p.v.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, H * 0.75] }) },
              { translateX: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
              { rotate: p.v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

// Diapozitive: imaginea nouă intră cu fade rapid peste cea veche, care rămâne vizibilă dedesubt
// (deci nu există un moment negru între imagini). Fiecare imagine are un zoom lent (ken burns). images: uri sau require().
// v2/v3: poza umple cutia (fără lățime/înălțime explicite, pozele locale ar apărea la mărimea originală).
// v1 rămâne exact cum era.
const IMG_FILL = V2 ? { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } : StyleSheet.absoluteFill;

export function Slideshow({ images, height = 420, interval = 5000, children }) {
  const [i, setI] = useState(0);
  const [prev, setPrev] = useState(null); // indexul imaginii de sub cea care se estompează
  const fade = useRef(new Animated.Value(1)).current;
  const zoom = useRef(new Animated.Value(0)).current;
  const lastRef = useRef(null);
  const n = images.length;

  useEffect(() => {
    if (n < 2) return undefined;
    const t = setInterval(() => setI((x) => (x + 1) % n), interval);
    return () => clearInterval(t);
  }, [n, interval]);

  useEffect(() => {
    setPrev(lastRef.current);
    lastRef.current = i;
    fade.setValue(0);
    zoom.setValue(0);
    const f = Animated.timing(fade, { toValue: 1, duration: 900, useNativeDriver: true });
    f.start(({ finished }) => {
      if (finished) setPrev(null);
    });
    Animated.timing(zoom, { toValue: 1, duration: interval + 1500, easing: Easing.linear, useNativeDriver: true }).start();
    return () => f.stop();
  }, [i]);

  const src = (k) => (typeof images[k] === 'string' ? { uri: images[k] } : images[k]);
  const scale = zoom.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] });

  return (
    <View style={{ height, overflow: 'hidden', backgroundColor: '#000' }}>
      {prev !== null && images[prev] !== undefined && (
        <Animated.Image source={src(prev)} style={IMG_FILL} resizeMode="cover" />
      )}
      {images[i] !== undefined && (
        <Animated.Image
          source={src(i)}
          style={[IMG_FILL, { opacity: fade, transform: [{ scale }] }]}
          resizeMode="cover"
        />
      )}
      {children}
    </View>
  );
}

// Bandă de știri, în stil ticker: fraze și foarfeci una după alta, care intră din dreapta și ies în stânga.
// Fiecare bucată e un Text separat, pe o singură linie (pe telefon, un Text lung se rupea în rânduri).
// Lățimea unei unități = suma lățimilor bucăților, măsurate pe ecran cu același stil.
// Mișcarea e exact lungimea unei unități, deci saltul de la sfârșitul buclei nu se vede.
// Foarfeca dintre fraze, desenată în SVG: are aceeași culoare și înălțime ca textul, pe orice telefon.
function ScissorsSep({ size, color }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={6} cy={18} r={3} fill="none" stroke={color} strokeWidth={2} />
      <Circle cx={18} cy={18} r={3} fill="none" stroke={color} strokeWidth={2} />
      <Line x1={8.1} y1={15.1} x2={20} y2={3} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={15.9} y1={15.1} x2={4} y2={3} stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function Marquee({ items, speed = 60, style, textStyle }) {
  const flat = StyleSheet.flatten(textStyle) || {};
  const sepSize = Math.round((flat.fontSize || 14) * 1.1);
  const sepColor = flat.color || C.neon;
  const x = useRef(new Animated.Value(0)).current;
  const [segW, setSegW] = useState([]);
  const winW = Dimensions.get('window').width;
  const segments = items.flatMap((t) => [t, null]); // null = foarfeca
  const measured = segW.length === segments.length && segW.every((w) => w > 0);
  const unitW = measured ? segW.reduce((a, b) => a + b, 0) : 0;
  const copies = unitW ? Math.ceil(winW / unitW) + 2 : 1;

  useEffect(() => {
    if (!unitW) return undefined;
    x.setValue(0);
    const loop = Animated.loop(
      Animated.timing(x, { toValue: -unitW, duration: (unitW / speed) * 1000, easing: Easing.linear, useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [unitW]);

  const segStyle = () => [styles.marqueeText, textStyle, { flexShrink: 0 }];
  const renderSeg = (t, i, key, onLayout) =>
    t === null ? (
      <View key={key} onLayout={onLayout} style={{ paddingHorizontal: 22, justifyContent: 'center' }}>
        <ScissorsSep size={sepSize} color={sepColor} />
      </View>
    ) : (
      <Text key={key} numberOfLines={1} onLayout={onLayout} style={segStyle()}>
        {t}
      </Text>
    );
  const renderUnit = (prefix) => segments.map((t, i) => renderSeg(t, i, `${prefix}${i}`));

  return (
    <View style={[styles.marqueeWrap, style]}>
      <Animated.View style={{ flexDirection: 'row', transform: [{ translateX: x }] }}>
        {Array.from({ length: copies }).map((_, c) => (
          <View key={`c${c}`} style={{ flexDirection: 'row' }}>
            {renderUnit(`c${c}-`)}
          </View>
        ))}
      </Animated.View>
      {/* măsurătoare ascunsă: lățimea fiecărei bucăți, o singură dată */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, opacity: 0, flexDirection: 'row' }}>
        {segments.map((t, i) =>
          renderSeg(t, i, `m${i}`, (e) => {
            const w = e.nativeEvent.layout.width;
            setSegW((prev) => {
              if (prev[i] === w) return prev;
              const next = prev.slice();
              next[i] = w;
              return next;
            });
          })
        )}
      </View>
    </View>
  );
}

// Titlu care apare literă cu literă, cu un ușor arc
export function RevealText({ text, style, delay = 0, stagger = 45 }) {
  const words = text.split(' ');
  const chars = text.replace(/ /g, '').split('');
  const vals = useRef(chars.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.stagger(
      stagger,
      vals.map((v) =>
        Animated.timing(v, { toValue: 1, duration: 520, delay, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true })
      )
    ).start();
  }, []);

  // Diacriticele (Ă, Â, Î) urcă peste rând. Pe iOS, un lineHeight mai mic decât fontul taie chiar textul,
  // așa că dăm textului un rând suficient de înalt și compensăm diferența cu margini negative,
  // ca titlul să rămână la fel de compact.
  const flat = StyleSheet.flatten(style) || {};
  const size = flat.fontSize ?? 40;
  const wanted = flat.lineHeight ?? Math.round(size * 1.2);
  const safe = Math.max(wanted, Math.round(size * 1.2));
  const extra = safe - wanted;

  let k = 0;
  return (
    <View style={styles.revealRow}>
      {words.map((word, wi) => (
        <View key={wi} style={[styles.revealWord, { marginTop: -extra / 2, marginBottom: -extra / 2 }]}>
          {word.split('').map((c) => {
            const idx = k++;
            return (
              <Animated.Text
                key={idx}
                style={[
                  style,
                  {
                    lineHeight: safe,
                    opacity: vals[idx],
                    transform: [{ translateY: vals[idx].interpolate({ inputRange: [0, 1], outputRange: [46, 0] }) }],
                  },
                ]}
              >
                {c}
              </Animated.Text>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  marqueeWrap: {
    overflow: 'hidden',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#1f2328',
    backgroundColor: '#000',
    paddingVertical: 10,
  },
  marqueeText: { color: C.neon, fontFamily: 'BarlowCondensed-ExtraBold', fontSize: 16, letterSpacing: 2 },
  revealRow: { flexDirection: 'row', flexWrap: 'wrap' },
  revealWord: { flexDirection: 'row', overflow: 'hidden', marginRight: 14 },
  loaderWrap: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 1.5,
    borderColor: C.neon,
    ...glow(C.neon, 18),
  },
  snipWrap: { width: 90, height: 90, alignItems: 'center', justifyContent: 'center' },
  snip: {
    fontSize: 64,
    color: C.neon,
    textShadowColor: C.neon,
    textShadowRadius: 16,
    textShadowOffset: { width: 0, height: 0 },
  },
  loaderTitle: {
    marginTop: 36,
    color: C.text,
    letterSpacing: 6,
    fontSize: 13,
    fontFamily: 'BarlowCondensed-ExtraBold',
  },
});
