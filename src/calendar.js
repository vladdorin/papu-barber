import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F, FadeIn } from './ui';
import { V2 } from './flavor';
import { dayString } from './slots';

// Calendar lunar: săptămânile încep luni. Zilele închise sunt tăiate, cele cu program special au un punct.
const WD = ['Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ', 'Du'];
const MONTHS = [
  'Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie',
  'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie',
];

export function Calendar({
  selected,
  onSelect,
  isBlocked = () => false, // zi închisă (tăiată)
  isMarked = () => false, // zi cu program special (punct verde)
  disableBlocked = true, // false: zilele blocate rămân apăsabile (ca să le poți debloca)
  monthsAhead = 2,
}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const minView = new Date(today.getFullYear(), today.getMonth(), 1);
  const maxView = new Date(today.getFullYear(), today.getMonth() + monthsAhead, 1);

  const [view, setView] = useState(minView);
  const y = view.getFullYear();
  const m = view.getMonth();

  const first = (new Date(y, m, 1).getDay() + 6) % 7; // luni = 0
  const daysIn = new Date(y, m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(null);
  for (let d = 1; d <= daysIn; d++) cells.push(new Date(y, m, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  const canPrev = view.getTime() > minView.getTime();
  const canNext = view.getTime() < maxView.getTime();
  const todayKey = dayString(today);

  return (
    <View>
      <View style={styles.head}>
        <Pressable
          disabled={!canPrev}
          onPress={() => setView(new Date(y, m - 1, 1))}
          style={[styles.nav, !canPrev && { opacity: 0.2 }]}
        >
          <Text style={styles.navText}>‹</Text>
        </Pressable>
        <Text style={styles.month}>{MONTHS[m]} {y}</Text>
        <Pressable
          disabled={!canNext}
          onPress={() => setView(new Date(y, m + 1, 1))}
          style={[styles.nav, !canNext && { opacity: 0.2 }]}
        >
          <Text style={styles.navText}>›</Text>
        </Pressable>
      </View>

      <View style={styles.weekRow}>
        {WD.map((w) => (
          <Text key={w} style={styles.wd}>{w}</Text>
        ))}
      </View>

      {/* Schimbarea lunii animează grila */}
      <FadeIn key={`${y}-${m}`}>
        {rows.map((row, ri) => (
          <View key={ri} style={styles.row}>
            {row.map((date, ci) => {
              if (!date) return <View key={ci} style={styles.cell} />;
              const key = dayString(date);
              const past = date.getTime() < today.getTime();
              const blocked = isBlocked(key);
              const off = past || (blocked && disableBlocked);
              const sel = !!selected && dayString(selected) === key;
              return (
                <Pressable key={ci} disabled={off} onPress={() => onSelect(date)} style={styles.cell}>
                  <View
                    style={[
                      styles.dayBox,
                      key === todayKey && styles.today,
                      blocked && styles.blockedBox,
                      sel && styles.sel,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        sel && styles.selText,
                        off && !blocked && styles.offText,
                        blocked && styles.strike,
                      ]}
                    >
                      {date.getDate()}
                    </Text>
                    {isMarked(key) && !sel && <View style={styles.dot} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </FadeIn>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 10 },
  nav: {
    width: 42,
    height: 38,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  navText: { color: C.neon, fontSize: 24, lineHeight: 26 },
  month: V2
    ? { color: C.text, fontFamily: F.bold, fontSize: 22, letterSpacing: -0.6 }
    : { color: C.text, fontFamily: F.display, fontSize: 28, letterSpacing: 1, textTransform: 'uppercase' },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  wd: { flex: 1, textAlign: 'center', color: C.muted, fontFamily: F.display, fontSize: 16 },
  row: { flexDirection: 'row' },
  cell: { flex: 1, height: 56, padding: 3 },
  dayBox: {
    flex: 1,
    borderRadius: V2 ? 14 : 4,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.card,
  },
  today: { borderColor: C.neon },
  blockedBox: { backgroundColor: V2 ? 'transparent' : '#0a0a0a' },
  sel: { backgroundColor: C.neon, borderColor: C.neon },
  dayText: { color: C.text, fontFamily: F.display, fontSize: 22 },
  selText: { color: V2 ? C.bg : '#000' },
  offText: { color: V2 ? '#cdc5ba' : '#3a3f44' },
  strike: { color: C.danger, textDecorationLine: 'line-through' },
  dot: { position: 'absolute', bottom: 5, width: 4, height: 4, borderRadius: 2, backgroundColor: C.neon },
});
