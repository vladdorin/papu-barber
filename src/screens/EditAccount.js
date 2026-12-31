import React, { useEffect, useState } from 'react';
import { Alert, Switch, Text, View, useWindowDimensions } from 'react-native';
import { supabase } from '../api';
import { formatBirthDate, isUnder, parseBirthDate } from '../dates';
import { normalizePhone } from '../phone';
import { C, Card, F, Input, NeonButton, ss } from '../ui';
import BirthDateField from '../birthdate';

// Contul meu: editarea datelor (nume, telefon, data nașterii, email) și schimbarea parolei
export default function EditAccount({ profile, onSaved }) {
  const [open, setOpen] = useState(null); // 'data' | 'password' | null
  const [email, setEmail] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState('');
  const [birth, setBirth] = useState('');
  const [offers, setOffers] = useState(false);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  // pe ecranele înguste butoanele stau unul sub altul, ca textul să încapă pe un rând
  const narrow = useWindowDimensions().width < 380;

  // La deschidere, formularul pornește de la datele actuale
  useEffect(() => {
    if (open !== 'data') return;
    setFirst(profile?.first_name ?? '');
    setLast(profile?.last_name ?? '');
    setPhone(profile?.phone ?? '');
    setBirth(formatBirthDate(profile?.birth_date));
    setOffers(!!profile?.marketing_consent);
    supabase.auth.getUser().then(({ data }) => setEmail(data?.user?.email ?? ''));
  }, [open]);

  async function saveData() {
    if (!first.trim() || !last.trim()) return Alert.alert('Completează numele și prenumele');
    const ph = normalizePhone(phone);
    if (!ph.ok) return Alert.alert('Telefon invalid', ph.error);
    const bd = parseBirthDate(birth);
    if (!bd.ok) return Alert.alert('Data nașterii', bd.error);
    const newEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return Alert.alert('Email invalid');

    setBusy(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData?.user;
      if (!user) throw new Error('Nu ești conectat.');
      const { error } = await supabase.from('profiles').upsert({
        id: user.id,
        first_name: first.trim(),
        last_name: last.trim(),
        phone: ph.value,
        birth_date: bd.value,
        marketing_consent: offers && !isUnder(16, bd.value), // ofertele, doar de la 16 ani
      });
      if (error) throw error;

      // Emailul se schimbă doar după confirmarea din linkul primit pe adresa nouă
      let emailNote = '';
      if (newEmail !== (user.email ?? '').toLowerCase()) {
        const { error: e2 } = await supabase.auth.updateUser({ email: newEmail });
        if (e2) throw e2;
        emailNote = `\n\nȚi-am trimis un link de confirmare pe ${newEmail}. Emailul se schimbă după ce apeși pe link.`;
      }
      Alert.alert('Datele au fost salvate', emailNote.trim() ? emailNote.trim() : undefined);
      setOpen(null);
      onSaved?.();
    } catch (e) {
      Alert.alert('Eroare', e.message);
    } finally {
      setBusy(false);
    }
  }

  async function savePassword() {
    if (pass.length < 6) return Alert.alert('Parola trebuie să aibă minim 6 caractere.');
    if (pass !== pass2) return Alert.alert('Parolele nu coincid.');
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pass });
      if (error) throw error;
      setPass('');
      setPass2('');
      setOpen(null);
      Alert.alert('Parola a fost schimbată');
    } catch (e) {
      Alert.alert('Eroare', e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <View style={[styles.buttons, narrow && styles.stack]}>
        <View style={!narrow && { flex: 1 }}>
          <NeonButton title="Editează datele" small onPress={() => setOpen('data')} />
        </View>
        <View style={!narrow && { flex: 1 }}>
          <NeonButton title="Schimbă parola" small onPress={() => setOpen('password')} />
        </View>
      </View>
    );
  }

  if (open === 'password') {
    return (
      <Card color={C.neon} style={{ marginBottom: 10 }}>
        <Text style={styles.title}>Parolă nouă</Text>
        <View style={styles.gap}><Input value={pass} onChangeText={setPass} placeholder="Parola nouă (minim 6 caractere)" secureTextEntry /></View>
        <View style={styles.gap}><Input value={pass2} onChangeText={setPass2} placeholder="Repetă parola nouă" secureTextEntry /></View>
        <View style={styles.gap}>
          <NeonButton title={busy ? 'Se salvează…' : 'Salvează parola'} color={C.neon} small onPress={savePassword} disabled={busy} />
        </View>
        <View style={styles.gap}><NeonButton title="Renunță" color={C.muted} small onPress={() => setOpen(null)} /></View>
      </Card>
    );
  }

  return (
    <Card color={C.neon} style={{ marginBottom: 10 }}>
      <Text style={styles.title}>Datele mele</Text>
      <Text style={styles.label}>PRENUME</Text>
      <Input value={first} onChangeText={setFirst} placeholder="Prenume" />
      <Text style={styles.label}>NUME</Text>
      <Input value={last} onChangeText={setLast} placeholder="Nume" />
      <Text style={styles.label}>TELEFON</Text>
      <Input value={phone} onChangeText={setPhone} placeholder="ex: 0745 210 590" keyboardType="phone-pad" />
      <Text style={styles.label}>DATA NAȘTERII (OPȚIONAL)</Text>
      <BirthDateField value={birth} onChange={setBirth} />
      <Text style={styles.label}>EMAIL</Text>
      <Input value={email} onChangeText={setEmail} placeholder="email@exemplu.ro" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <View style={styles.offers}>
        <Switch value={offers} onValueChange={setOffers} trackColor={{ false: C.border, true: C.neon }} thumbColor={C.card} activeThumbColor={C.card} accessibilityLabel="Vreau oferte și promoții" />
        <Text style={styles.offersText}>Vreau oferte (de la 16 ani)</Text>
      </View>
      <View style={styles.gap}>
        <NeonButton title={busy ? 'Se salvează…' : 'Salvează'} color={C.neon} small onPress={saveData} disabled={busy} />
      </View>
      <View style={styles.gap}><NeonButton title="Renunță" color={C.muted} small onPress={() => setOpen(null)} /></View>
    </Card>
  );
}

// Deschis din linkul de resetare primit pe email: utilizatorul e deja autentificat temporar, alege parola nouă
export function SetNewPassword({ onDone }) {
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (pass.length < 6) return Alert.alert('Parola trebuie să aibă minim 6 caractere.');
    if (pass !== pass2) return Alert.alert('Parolele nu coincid.');
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pass });
      if (error) throw error;
      Alert.alert('Parola a fost schimbată', 'Ești conectat cu parola nouă.');
      onDone();
    } catch (e) {
      Alert.alert('Eroare', e.message + '\n\nDacă linkul a expirat, cere altul din „Ai uitat parola?”.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.recovery}>
      <Text style={styles.big}>PAROLĂ NOUĂ</Text>
      <View style={styles.gap}><Input value={pass} onChangeText={setPass} placeholder="Parola nouă (minim 6 caractere)" secureTextEntry /></View>
      <View style={styles.gap}><Input value={pass2} onChangeText={setPass2} placeholder="Repetă parola nouă" secureTextEntry /></View>
      <View style={styles.gap}>
        <NeonButton title={busy ? 'Se salvează…' : 'Salvează parola'} color={C.neon} onPress={save} disabled={busy} />
      </View>
      <View style={styles.gap}><NeonButton title="Renunță" color={C.muted} small onPress={onDone} /></View>
    </View>
  );
}

const styles = ss({
  recovery: { flex: 1, justifyContent: 'center', padding: 20 },
  big: { color: C.text, fontFamily: F.display, fontSize: 40, letterSpacing: 1, marginBottom: 10 },
  buttons: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  stack: { flexDirection: 'column' },
  title: { color: C.text, fontFamily: F.display, fontSize: 22, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 },
  label: { color: C.muted, fontFamily: F.display, fontSize: 13, letterSpacing: 1.5, marginTop: 10, marginBottom: 4 },
  gap: { marginTop: 10 },
  offers: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  offersText: { color: C.text, fontFamily: F.body, fontSize: 15, flex: 1 },
});
