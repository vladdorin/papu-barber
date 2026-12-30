// Ferestre de mesaj și de confirmare în tema aplicației (în locul celor ale sistemului / browserului).
// Alert.alert este înlocuit global, deci toate apelurile existente arată la fel, pe telefon și pe web.
// Butoane: ultimul e acțiunea principală; cel cu style 'cancel' (sau primul, dacă sunt mai multe) e „renunță”.
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F, NeonButton, glow } from './ui';
import { V2 } from './flavor';

let push = null;
const pending = [];

export function showDialog(dialog) {
  if (push) push(dialog);
  else pending.push(dialog);
}

Alert.alert = (title, message, buttons) => {
  showDialog({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] });
};

export function DialogHost() {
  const [queue, setQueue] = useState([]);
  const appear = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    push = (d) => setQueue((q) => [...q, d]);
    if (pending.length) setQueue((q) => [...q, ...pending.splice(0)]);
    return () => {
      push = null;
    };
  }, []);

  const d = queue[0];
  useEffect(() => {
    if (!d) return;
    appear.setValue(0);
    Animated.timing(appear, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [d]);

  if (!d) return null;

  const buttons = d.buttons;
  const main = buttons[buttons.length - 1];
  const others = buttons.slice(0, -1);
  const cancelBtn = buttons.find((b) => b.style === 'cancel') ?? (buttons.length > 1 ? buttons[0] : main);

  // închide fereastra, apoi rulează acțiunea butonului (care poate deschide altă fereastră)
  function choose(btn) {
    setQueue((q) => q.slice(1));
    setTimeout(() => btn?.onPress?.(), 0);
  }

  const single = buttons.length === 1;
  const danger = main.style === 'destructive';

  return (
    <Modal transparent visible animationType="none" onRequestClose={() => choose(cancelBtn)} statusBarTranslucent>
      <Animated.View style={[styles.backdrop, { opacity: appear }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => single && choose(main)} />
        <Animated.View
          style={[
            styles.box,
            danger && { borderColor: C.danger },
            { transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] },
          ]}
        >
          <View style={[styles.bar, danger && { backgroundColor: C.danger }]} />
          {!!d.title && <Text style={styles.title}>{d.title}</Text>}
          {!!d.message && <Text style={styles.message}>{d.message}</Text>}
          <View style={{ marginTop: 6 }}>
            <NeonButton
              title={single && main.text === 'OK' ? 'Am înțeles' : main.text}
              color={danger ? C.danger : C.neon}
              onPress={() => choose(main)}
            />
          </View>
          {others.map((b, i) => (
            <Pressable key={i} onPress={() => choose(b)} style={styles.secondary}>
              <Text style={styles.secondaryText}>{b.text}</Text>
            </Pressable>
          ))}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: C.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  box: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: V2 ? 28 : 6,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 14,
    overflow: 'hidden',
    ...glow('#000000', 12),
  },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, height: 3, backgroundColor: C.pink },
  title: V2
    ? { color: C.text, fontFamily: F.bold, fontSize: 24, lineHeight: 29, letterSpacing: -0.8 }
    : { color: C.text, fontFamily: F.display, fontSize: 26, lineHeight: 31, letterSpacing: 1, textTransform: 'uppercase' },
  message: { color: C.muted, fontFamily: F.body, fontSize: 15, lineHeight: 22, marginTop: 8 },
  secondary: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 20, marginTop: 2 },
  secondaryText: { color: C.muted, fontFamily: F.semi, fontSize: 14, letterSpacing: 2, textTransform: 'uppercase' },
});
