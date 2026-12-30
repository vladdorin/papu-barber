import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { RevealText } from '../fx';
import { tourRef } from '../tour';
import { C, F, NeonButton } from '../ui';

const GAP = 12;
const CARD_H = 400;
const PAD = 16; // marginea paginii (container-ul din ClientScreen)

// Serviciile ca un carusel: carduri mari cu fotografia ca fundal, glisare stânga-dreapta și săgeți lângă titlu
export default function ServiceCarousel({ services, selectedId, onPick, photoFor, onLayout }) {
  const { width } = useWindowDimensions();
  // cardul ocupă cam 82% din lățime, ca următorul să se vadă pe margine (semn că se poate glisa)
  const cardW = Math.min(Math.round((Math.min(width, 520) - PAD * 2) * 0.82), 340);
  const step = cardW + GAP;
  const ref = useRef(null);
  const [index, setIndex] = useState(0);
  const last = Math.max(0, services.length - 1);

  // Cardul ales rămâne la vedere (ex. după alegerea cont / vizitator, când pagina se reconstruiește)
  useEffect(() => {
    const i = services.findIndex((s) => s.id === selectedId);
    if (i < 0) return undefined;
    const t = setTimeout(() => {
      setIndex(i);
      ref.current?.scrollTo({ x: i * step, animated: false });
    }, 50);
    return () => clearTimeout(t);
  }, [selectedId, services.length, step]);

  function go(i) {
    const t = Math.max(0, Math.min(last, i));
    setIndex(t);
    ref.current?.scrollTo({ x: t * step, animated: true });
  }

  return (
    <View onLayout={onLayout}>
      <View ref={tourRef('services')} style={styles.head}>
        <View style={{ flex: 1 }}>
          <RevealText text="SERVICII" style={styles.title} delay={100} />
        </View>
        <View style={styles.arrows}>
          <Arrow label="←" disabled={index === 0} onPress={() => go(index - 1)} />
          <Arrow label="→" disabled={index >= last} onPress={() => go(index + 1)} />
        </View>
      </View>

      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
        style={{ marginHorizontal: -PAD }}
        contentContainerStyle={{ paddingHorizontal: PAD, gap: GAP }}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const i = Math.max(0, Math.min(last, Math.round(e.nativeEvent.contentOffset.x / step)));
          if (i !== index) setIndex(i);
        }}
      >
        {services.map((s, i) => {
          const on = s.id === selectedId;
          return (
            <Pressable key={s.id} onPress={() => onPick(s)} style={[styles.card, { width: cardW }, on && styles.cardOn]}>
              <FocusImage photo={photoFor(s, i)} width={cardW} height={CARD_H} />
              <LinearGradient
                colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.93)']}
                locations={[0, 0.45, 1]}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.top}>
                <Text style={styles.badge}>{s.duration_min} MIN</Text>
              </View>
              <View style={styles.bottom}>
                <Text style={styles.name} numberOfLines={2}>{s.name}</Text>
                <Text style={styles.price}>
                  {Number(s.price_ron).toFixed(0)}
                  <Text style={styles.cur}> RON</Text>
                </Text>
                <NeonButton title={on ? 'ALES · ALEGE ZIUA ↓' : 'ALEGE  →'} color={C.neon} small onPress={() => onPick(s)} />
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {services.length > 1 && (
        <View style={styles.dots}>
          {services.map((s, i) => (
            <Pressable key={s.id} onPress={() => go(i)} hitSlop={8}>
              <View style={[styles.dot, i === index && styles.dotOn]} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

// Poza umple cardul (ca „cover”), dar fâșia vizibilă e centrată pe subiect (fx), nu pe mijlocul pozei
function FocusImage({ photo, width, height }) {
  if (!photo.ar) return <Image source={photo.src} style={StyleSheet.absoluteFill} resizeMode="cover" />;
  let w = height * photo.ar;
  let h = height;
  if (w < width) {
    // poză mai îngustă decât cardul: umple pe lățime
    w = width;
    h = width / photo.ar;
  }
  const left = Math.min(0, Math.max(width - w, width / 2 - w * (photo.fx ?? 0.5)));
  return <Image source={photo.src} style={{ position: 'absolute', top: (height - h) / 2, left, width: w, height: h }} />;
}

function Arrow({ label, disabled, onPress }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.arrow, disabled && { opacity: 0.25 }]} hitSlop={6}>
      <Text style={styles.arrowText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', marginTop: 18, marginBottom: 14 },
  title: { color: C.text, fontFamily: F.display, fontSize: 46, lineHeight: 48, letterSpacing: 1.5, textTransform: 'uppercase', marginTop: 6 },
  arrows: { flexDirection: 'row', gap: 10 },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: { color: C.text, fontFamily: F.display, fontSize: 20, lineHeight: 22 },
  card: {
    height: CARD_H,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#111',
    borderWidth: 1,
    borderColor: C.border,
  },
  cardOn: { borderColor: C.neon, borderWidth: 2 },
  top: { padding: 16 },
  badge: {
    alignSelf: 'flex-start',
    color: C.bg,
    backgroundColor: C.neon,
    fontFamily: F.display,
    fontSize: 13,
    letterSpacing: 1.5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16 },
  name: { color: C.text, fontFamily: F.display, fontSize: 34, lineHeight: 36, letterSpacing: 0.5, textTransform: 'uppercase' },
  price: { color: C.pink, fontFamily: F.display, fontSize: 40, marginTop: 2, marginBottom: 12 },
  cur: { color: C.muted, fontFamily: F.semi, fontSize: 14, letterSpacing: 1 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.border },
  dotOn: { width: 22, backgroundColor: C.neon },
});
