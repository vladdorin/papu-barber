// Data nașterii aleasă din listă (zi / lună / an), în tema aplicației. Opțională.
// value / onChange folosesc formatul ZZ.LL.AAAA (același ca parseBirthDate) sau '' dacă nu e completată.
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, F, NeonButton, ss } from './ui';

const MONTHS = ['Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie', 'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'];
const ROW = 44;
const pad = (n) => String(n).padStart(2, '0');
const daysIn = (m, y) => new Date(y, m, 0).getDate(); // m: 1..12

function parse(v) {
  const m = String(v || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m ? { d: Number(m[1]), m: Number(m[2]), y: Number(m[3]) } : null;
}

// O coloană derulabilă; elementul ales e evidențiat și adus în vedere la deschidere
function Column({ items, value, onPick, width }) {
  const ref = useRef(null);
  useEffect(() => {
    const i = Math.max(0, items.findIndex((x) => x.value === value));
    const t = setTimeout(() => ref.current?.scrollTo({ y: Math.max(0, (i - 2) * ROW), animated: false }), 30);
    return () => clearTimeout(t);
  }, []);
  return (
    <ScrollView ref={ref} style={[styles.col, { width }]} showsVerticalScrollIndicator={false}>
      {items.map((x) => {
        const on = x.value === value;
        return (
          <Pressable key={x.value} onPress={() => onPick(x.value)} style={[styles.item, on && styles.itemOn]}>
            <Text style={[styles.itemText, on && styles.itemTextOn]} numberOfLines={1}>{x.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export default function BirthDateField({ value, onChange }) {
  const now = new Date();
  const maxY = now.getFullYear() - 10;
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState({ d: 1, m: 1, y: 1995 });

  function show() {
    setSel(parse(value) ?? { d: 1, m: 1, y: 1995 });
    setOpen(true);
  }
  function pick(part, v) {
    setSel((s) => {
      const next = { ...s, [part]: v };
      next.d = Math.min(next.d, daysIn(next.m, next.y)); // ex. 31 februarie -> 28/29
      return next;
    });
  }
  function confirm() {
    onChange(`${pad(sel.d)}.${pad(sel.m)}.${sel.y}`);
    setOpen(false);
  }

  const days = Array.from({ length: daysIn(sel.m, sel.y) }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
  const months = MONTHS.map((label, i) => ({ value: i + 1, label }));
  const years = Array.from({ length: maxY - 1920 + 1 }, (_, i) => ({ value: maxY - i, label: String(maxY - i) }));
  const shown = parse(value);

  return (
    <View>
      <Pressable onPress={show} style={styles.field}>
        <Text style={[styles.fieldText, !shown && { color: C.muted }]}>
          {shown ? `${shown.d} ${MONTHS[shown.m - 1].toLowerCase()} ${shown.y}` : 'Data nașterii (opțional)'}
        </Text>
        <Text style={styles.fieldIcon}>▾</Text>
      </Pressable>
      <Text style={styles.hint}>Completeaz-o dacă vrei reducere de ziua ta.</Text>

      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.box}>
            <View style={styles.bar} />
            <Text style={styles.title}>Data nașterii</Text>
            <Text style={styles.sub}>Îți trimitem o reducere de ziua ta.</Text>
            <View style={styles.cols}>
              <Column items={days} value={sel.d} onPick={(v) => pick('d', v)} width="22%" />
              <Column items={months} value={sel.m} onPick={(v) => pick('m', v)} width="46%" />
              <Column items={years} value={sel.y} onPick={(v) => pick('y', v)} width="28%" />
            </View>
            <NeonButton title="Alege" color={C.neon} onPress={confirm} />
            <View style={styles.links}>
              {!!value && (
                <Pressable onPress={() => { onChange(''); setOpen(false); }} style={styles.link}>
                  <Text style={styles.linkText}>ȘTERGE DATA</Text>
                </Pressable>
              )}
              <Pressable onPress={() => setOpen(false)} style={styles.link}>
                <Text style={styles.linkText}>RENUNȚĂ</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = ss({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 4,
    padding: 12,
    marginVertical: 5,
  },
  fieldText: { flex: 1, color: C.text, fontFamily: F.body, fontSize: 16 },
  fieldIcon: { color: C.muted, fontSize: 14 },
  hint: { color: C.pink, fontFamily: F.body, fontSize: 13, marginBottom: 6 },
  backdrop: { flex: 1, backgroundColor: C.overlay, alignItems: 'center', justifyContent: 'center', padding: 16 },
  box: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 6,
    padding: 18,
    paddingTop: 22,
    overflow: 'hidden',
  },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, height: 3, backgroundColor: C.pink },
  title: { color: C.text, fontFamily: F.display, fontSize: 26, letterSpacing: 1, textTransform: 'uppercase' },
  sub: { color: C.muted, fontFamily: F.body, fontSize: 14, marginTop: 4, marginBottom: 12 },
  cols: { flexDirection: 'row', justifyContent: 'space-between', height: ROW * 5, marginBottom: 6 },
  col: { borderWidth: 1, borderColor: C.border, borderRadius: 4 },
  item: { height: ROW, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  itemOn: { backgroundColor: C.neon },
  itemText: { color: C.text, fontFamily: F.semi, fontSize: 17 },
  itemTextOn: { color: C.bg },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 18 },
  link: { paddingVertical: 12, paddingHorizontal: 6 },
  linkText: { color: C.muted, fontFamily: F.semi, fontSize: 14, letterSpacing: 2 },
});
