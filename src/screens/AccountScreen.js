import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import {
  PRIVACY_URL,
  cancelMyBooking,
  deleteMyAccount,
  fetchMyBookings,
  fetchMyProfile,
  fetchMyWaitlist,
  leaveWaitlist,
  sendPasswordReset,
  signIn,
  signOut,
  signUpClient,
  supabase,
} from '../api';
import { formatTime } from '../slots';
import { normalizePhone } from '../phone';
import { formatBirthDate, isUnder, parseBirthDate } from '../dates';
import EditAccount from './EditAccount';
import BirthDateField from '../birthdate';
import { tourRef } from '../tour';
import { MAPS_URL } from '../NavSwipe';
import { registerClientPush } from '../push';
import { cancelBookingReminders, getReminderPermission, requestReminderPermission, syncReminders } from '../reminders';
import { C, Card, F, FadeIn, Input, NeonButton, PageHead, SlideTabs, glow, text, ss } from '../ui';

const BENEFITS = [
  'Istoricul tuturor programărilor',
  'Notificări despre programările tale',
  'Oferte și reducere de ziua ta',
];

// Un singur formular pentru clienți și pentru Papu (admin): după login, app-ul verifică rolul
// pick: serviciul apăsat în Programare (dacă există, arătăm mai întâi alegerea cont / vizitator)
// onGuest: continuă ca vizitator
export function AuthScreen({ message, pick = null, onGuest = null }) {
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [step, setStep] = useState(pick ? 'choose' : 'form'); // 'choose' | 'form'
  const [form, setForm] = useState({
    firstName: '', lastName: '', phone: '', birthDate: '', email: '', password: '', marketingConsent: false,
  });
  const [busy, setBusy] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const isSignup = mode === 'signup';

  async function forgot() {
    const email = form.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      Alert.alert('Scrie emailul', 'Completează mai sus emailul contului, apoi apasă din nou.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email);
      Alert.alert('Verifică emailul', `Dacă există un cont pe ${email}, ți-am trimis un link. Apasă pe el și alege parola nouă.`);
    } catch (e) {
      Alert.alert('Eroare', e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    try {
      if (!isSignup) {
        await signIn(form.email.trim(), form.password);
        return;
      }
      if (!form.firstName.trim() || !form.lastName.trim()) throw new Error('Completează numele și prenumele.');
      const phone = normalizePhone(form.phone);
      if (!phone.ok) throw new Error(phone.error);
      const birth = parseBirthDate(form.birthDate);
      if (!birth.ok) throw new Error('Data nașterii: ' + birth.error);
      if (isUnder(14, birth.value) && !(await parentAgrees())) return;
      if (form.password.length < 6) throw new Error('Parola trebuie să aibă minim 6 caractere.');
      await signUpClient({
        email: form.email.trim(),
        password: form.password,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: phone.value,
        birthDate: birth.value || '',
        marketingConsent: form.marketingConsent && !isUnder(16, birth.value), // ofertele, doar de la 16 ani
      });
      Alert.alert('Cont creat', 'Dacă ți se cere, confirmă emailul și apoi intră în cont.');
      setMode('signin');
    } catch (e) {
      Alert.alert('Eroare', e.message);
    } finally {
      setBusy(false);
    }
  }

  if (step === 'choose') {
    return (
      <ScrollView contentContainerStyle={styles.pad}>
        <View ref={tourRef('account')}><PageHead kicker="// PROGRAMARE" title="Cont sau vizitator" /></View>
        {!!pick && <Text style={styles.picked}>SERVICIU ALES · {pick.name.toUpperCase()}</Text>}
        <Text style={styles.lead}>
          Cu un cont ai istoricul tuturor programărilor, notificări despre cele viitoare și oferte, plus o reducere de ziua ta.
        </Text>
        <Card color={C.neon} style={{ marginTop: 6 }}>
          {BENEFITS.map((b) => (
            <Text key={b} style={styles.benefit}>
              <Text style={{ color: C.neon }}>+ </Text>
              {b}
            </Text>
          ))}
        </Card>
        <NeonButton title="Fă-ți cont" color={C.neon} onPress={() => { setMode('signup'); setStep('form'); }} />
        <NeonButton title="Continuă ca vizitator" color={C.lime} onPress={onGuest} />
        <Text style={[text.muted, { textAlign: 'center', marginTop: 12 }]}>
          Ca vizitator programezi la fel, dar nu vezi istoricul în aplicație.
        </Text>
        <Pressable onPress={() => { setMode('signin'); setStep('form'); }} style={styles.linkBtn}>
          <Text style={styles.linkText}>AM DEJA CONT · INTRĂ</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <View ref={tourRef('account')}><PageHead kicker="// CONT" title={isSignup ? 'Cont nou' : 'Intră'} /></View>
      {!!pick && (
        <Pressable onPress={() => setStep('choose')} style={styles.linkBtn}>
          <Text style={styles.linkText}>← ÎNAPOI</Text>
        </Pressable>
      )}
      {!!message && <Text style={[text.muted, { marginBottom: 10 }]}>{message}</Text>}

      <SlideTabs
        tabs={[['signin', 'Intră', C.neon], ['signup', 'Cont nou', C.neon]]}
        value={mode}
        onChange={setMode}
      />

      {isSignup && (
        <>
          <Input placeholder="Prenume" value={form.firstName} onChangeText={(v) => set('firstName', v)} />
          <Input placeholder="Nume" value={form.lastName} onChangeText={(v) => set('lastName', v)} />
          <Input placeholder="Telefon" keyboardType="phone-pad" value={form.phone} onChangeText={(v) => set('phone', v)} />
          <BirthDateField value={form.birthDate} onChange={(v) => set('birthDate', v)} />
        </>
      )}
      <Input placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={form.email} onChangeText={(v) => set('email', v)} />
      <Input placeholder="Parolă" secureTextEntry value={form.password} onChangeText={(v) => set('password', v)} />

      {isSignup && (
        <>
          <Card color={C.neon} style={{ marginTop: 10 }}>
            {BENEFITS.map((b) => (
              <Text key={b} style={styles.benefit}>
                <Text style={{ color: C.neon }}>+ </Text>
                {b}
              </Text>
            ))}
          </Card>
          <View style={styles.switchRow}>
            <Switch
              value={form.marketingConsent}
              onValueChange={(v) => set('marketingConsent', v)}
              trackColor={{ false: C.border, true: C.neon }}
              thumbColor={C.card} activeThumbColor={C.card}
            />
            <Text style={[text.muted, { flex: 1, marginLeft: 10 }]}>
              Am cel puțin 16 ani și vreau oferte. Poți schimba oricând din „Detalii cont”.
            </Text>
          </View>
          <Text style={text.muted}>
            Prin crearea contului confirmi că ai citit{' '}
            <Text style={{ color: C.brass, textDecorationLine: 'underline' }} onPress={() => Linking.openURL(PRIVACY_URL)}>politica de confidențialitate</Text>.
          </Text>
        </>
      )}

      <NeonButton title={isSignup ? 'Creează cont' : 'Intră în cont'} onPress={submit} disabled={busy} color={C.neon} />
      {!isSignup && (
        <Pressable onPress={forgot} style={styles.linkBtn} disabled={busy}>
          <Text style={styles.linkText}>AI UITAT PAROLA?</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

// Sub 14 ani: contul se face cu acordul unui părinte
const parentAgrees = () =>
  new Promise((resolve) => {
    Alert.alert('Ai sub 14 ani', 'Îți poți face cont dacă un părinte e de acord. Întreabă-l întâi.', [
      { text: 'Renunță', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Părintele e de acord', onPress: () => resolve(true) },
    ]);
  });

// Contul clientului: date, programările mele, anulare, deconectare. Papu (admin) vede și eticheta de admin.
// Pentru conturile fără profil: cere numele și telefonul, ca să se completeze programările
function CompleteProfile({ onDone }) {
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!first.trim() || !last.trim()) return Alert.alert('Completează numele și prenumele');
    const ph = normalizePhone(phone);
    if (!ph.ok) return Alert.alert('Telefon invalid', ph.error);
    setBusy(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData?.user?.id;
      if (!uid) throw new Error('Nu ești conectat.');
      const { error } = await supabase.from('profiles').upsert({
        id: uid,
        first_name: first.trim(),
        last_name: last.trim(),
        phone: ph.value,
      });
      if (error) throw error;
      onDone();
    } catch (e) {
      Alert.alert('Eroare', e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card color={C.neon} style={{ marginBottom: 10 }}>
      <Text style={text.body}>Completează-ți datele, ca să se completeze automat la programări.</Text>
      <View style={{ marginTop: 10 }}><Input value={first} onChangeText={setFirst} placeholder="Prenume" /></View>
      <View style={{ marginTop: 8 }}><Input value={last} onChangeText={setLast} placeholder="Nume" /></View>
      <View style={{ marginTop: 8 }}><Input value={phone} onChangeText={setPhone} placeholder="Telefon, ex: 0745 210 590" keyboardType="phone-pad" /></View>
      <View style={{ marginTop: 10 }}>
        <NeonButton title={busy ? 'SE SALVEAZĂ…' : 'SALVEAZĂ'} color={C.neon} small onPress={save} disabled={busy} />
      </View>
    </Card>
  );
}

// Card: activează notificările din cont (programări și alte anunțuri), fără să aștepți prima programare
function RemindersCard({ granted, setGranted }) {
  async function enable() {
    const ok = await requestReminderPermission().catch(() => false);
    setGranted(ok);
    if (ok) registerClientPush().catch(() => {});
    if (!ok) {
      Alert.alert(
        'Notificările sunt oprite',
        'Le poți activa din Setările telefonului, la Papu the Barber → Notificări.',
        [{ text: 'Nu' }, { text: 'Deschide Setările', onPress: () => Linking.openSettings() }]
      );
    }
  }

  return (
    <Card color={granted ? C.neon : C.muted}>
      <Text style={text.body}>
        {granted === null ? '' : granted ? 'Notificările sunt activate. Primești un anunț cu o zi și cu o oră înainte de programare.' : 'Activează notificările ca să primești anunțuri despre programările tale.'}
      </Text>
      {granted === false && (
        <View style={{ marginTop: 10 }}>
          <NeonButton title="Activează notificările" color={C.neon} small onPress={enable} />
        </View>
      )}
    </Card>
  );
}

// Secțiune care se deschide și se închide apăsând pe titlu; în dreapta, un scurt rezumat
function Fold({ title, summary, open, onToggle, accent, children }) {
  const turn = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  return (
    <View style={styles.fold}>
      <Pressable
        onPress={onToggle}
        style={({ pressed }) => [styles.foldHead, open && styles.foldHeadOpen, pressed && { opacity: 0.75 }]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.foldTitle} numberOfLines={1}>{title}</Text>
        {summary ? (
          <Text style={[styles.foldSummary, accent && { color: C.pink }]} numberOfLines={1}>{summary}</Text>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <Animated.Text style={[styles.foldChevron, { transform: [{ rotate }] }]}>›</Animated.Text>
      </Pressable>
      {open && <FadeIn style={styles.foldBody}>{children}</FadeIn>}
    </View>
  );
}

// „azi”, „mâine”, „peste 3 zile”
function relativeDay(date) {
  const a = new Date();
  a.setHours(0, 0, 0, 0);
  const b = new Date(date);
  b.setHours(0, 0, 0, 0);
  const n = Math.round((b - a) / 86400000);
  if (n <= 0) return 'AZI';
  if (n === 1) return 'MÂINE';
  return `PESTE ${n} ZILE`;
}

// Programarea viitoare, cu toate detaliile (ca o chitanță): data, serviciul, totalul, salonul
function BookingCard({ b, onCancel, onNew }) {
  const start = new Date(b.starts_at);
  const mins = Math.round((new Date(b.ends_at) - start) / 60000);
  const full = Number(b.services?.price_ron ?? 0).toFixed(0);
  const price = b.price_ron == null ? full : Number(b.price_ron).toFixed(0); // prețul cu promoția, fixat la programare
  const date = start.toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' });
  const waiting = b.status === 'pending';
  return (
    <Card color={C.neon} style={styles.bk}>
      <View style={styles.bkTop}>
        <View style={[styles.bkBadge, waiting && { backgroundColor: C.brass }]}>
          <Text style={styles.bkBadgeText}>{waiting ? 'AȘTEAPTĂ APROBAREA' : '✓ CONFIRMATĂ'}</Text>
        </View>
        <Text style={styles.bkWhen}>{relativeDay(start)}</Text>
      </View>
      <Text style={styles.bkDate}>{date}</Text>
      <Text style={styles.bkTime}>{formatTime(start)}</Text>
      {b.for_other && <Text style={text.body}>Pentru {b.client_name}</Text>}
      {waiting && <Text style={text.muted}>Papu trebuie s-o aprobe. Până atunci, ora nu e rezervată.</Text>}

      <View style={styles.bkRule} />
      <View style={styles.bkLine}>
        <View style={{ flex: 1 }}>
          <Text style={styles.bkService}>{b.services?.name}</Text>
          <Text style={text.muted}>Papu · {mins} min</Text>
        </View>
        <Text style={styles.bkPrice}>{full} RON</Text>
      </View>
      {!!b.promo_label && <Text style={[text.body, { color: C.brass }]}>{b.promo_label}</Text>}
      <View style={styles.bkRule} />
      <View style={styles.bkLine}>
        <Text style={styles.bkTotalLabel}>TOTAL</Text>
        <Text style={styles.bkTotal}>{price} RON</Text>
      </View>
      <Text style={text.muted}>Plătești direct la salon.</Text>

      {onNew && (
        <View style={{ marginTop: 16 }}>
          <NeonButton title="Programare nouă" color={C.neon} onPress={onNew} />
        </View>
      )}
      <Pressable onPress={onCancel} style={styles.bkCancelBtn}>
        <Text style={styles.bkCancel}>{waiting ? 'RETRAGE CEREREA' : 'ANULEAZĂ PROGRAMAREA'}</Text>
      </Pressable>

      <View style={styles.bkRule} />
      <Text style={styles.bkSalon}>PAPU THE BARBER</Text>
      <Pressable style={styles.bkContact} onPress={() => Linking.openURL('tel:+40745210590')}>
        <Text style={styles.bkContactLabel}>TELEFON</Text>
        <Text style={styles.bkContactValue}>0745 210 590</Text>
        <Text style={styles.bkArrow}>→</Text>
      </Pressable>
      <Pressable style={styles.bkContact} onPress={() => Linking.openURL(MAPS_URL)}>
        <Text style={styles.bkContactLabel}>ADRESA</Text>
        <Text style={styles.bkContactValue}>Strada Tulnicului nr. 16, Alba Iulia</Text>
        <Text style={styles.bkArrow}>→</Text>
      </Pressable>
    </Card>
  );
}

// Zilele pline pe care clientul așteaptă un loc. Dacă s-a eliberat unul, apare evidențiat.
function WaitlistCard({ entries, onLeave, onBook }) {
  if (!entries.length) return null;
  return (
    <>
      <Text style={styles.subhead}>LISTĂ DE AȘTEPTARE</Text>
      {entries.map((w) => {
        const d = new Date(`${w.day}T12:00:00`).toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' });
        return (
          <Card key={w.id} color={w.freed_at ? C.pink : undefined}>
            {w.freed_at ? <Text style={styles.freed}>S-A ELIBERAT UN LOC</Text> : <Text style={styles.waiting}>AȘTEPȚI UN LOC</Text>}
            <Text style={styles.waitDay}>{d}</Text>
            {!!w.services?.name && <Text style={text.muted}>{w.services.name}</Text>}
            {w.freed_at && onBook && (
              <View style={{ marginTop: 12 }}>
                <NeonButton title="Programează-te" color={C.neon} onPress={onBook} />
              </View>
            )}
            <Pressable onPress={() => onLeave(w)} style={styles.waitLeave}>
              <Text style={styles.waitLeaveText}>IEȘI DE PE LISTĂ</Text>
            </Pressable>
          </Card>
        );
      })}
    </>
  );
}

export function AccountScreen({ admin = false, onReplayTour = null, onBook = null }) {
  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [waitlist, setWaitlist] = useState([]);
  const [open, setOpen] = useState({ bookings: true });
  const [notif, setNotif] = useState(null);
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  useEffect(() => {
    if (Platform.OS === 'web') return;
    getReminderPermission().then(setNotif).catch(() => setNotif(false));
  }, []);

  async function load() {
    try {
      setProfile(await fetchMyProfile());
      const list = await fetchMyBookings();
      setBookings(list);
      syncReminders(list).catch((e) => console.warn('Reminders sync:', e.message));
      setWaitlist(await fetchMyWaitlist().catch(() => []));
      // dacă notificările sunt deja permise, ținem la zi adresa telefonului (pentru anunțul de loc liber)
      if (!admin) registerClientPush().catch(() => {});
    } catch (e) {
      Alert.alert('Eroare', e.message);
    }
  }
  useEffect(() => { load(); }, []);

  function cancel(b) {
    Alert.alert('Anulezi programarea?', '', [
      { text: 'Nu' },
      {
        text: 'Da',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelMyBooking(b.id);
            cancelBookingReminders(b.id).catch(() => {});
            load();
          } catch (e) {
            Alert.alert('Eroare', e.message);
          }
        },
      },
    ]);
  }

  // Întrebăm o singură dată, dar spunem clar ce se pierde
  function removeAccount() {
    Alert.alert(
      'Ștergi contul definitiv?',
      `${upcoming.length ? 'Programările viitoare se anulează. ' : ''}Datele tale, istoricul și scorurile din Arcade se șterg și nu mai pot fi recuperate.`,
      [
        { text: 'Renunță', style: 'cancel' },
        {
          text: 'Șterge contul',
          style: 'destructive',
          onPress: async () => {
            const ids = upcoming.map((b) => b.id);
            try {
              await deleteMyAccount(ids);
              ids.forEach((id) => cancelBookingReminders(id).catch(() => {}));
              Alert.alert('Contul a fost șters');
            } catch (e) {
              Alert.alert('Contul nu s-a șters', e.message);
            }
          },
        },
      ]
    );
  }

  async function leaveWait(w) {
    try {
      await leaveWaitlist(w.id);
      setWaitlist((l) => l.filter((x) => x.id !== w.id));
    } catch (e) {
      Alert.alert('Eroare', e.message);
    }
  }

  const upcoming = bookings.filter((b) => b.status !== 'cancelled' && new Date(b.starts_at) > new Date());
  const past = bookings.filter((b) => !upcoming.includes(b));
  const freed = waitlist.filter((w) => w.freed_at).length;
  const initials = profile
    ? `${profile.first_name?.[0] ?? ''}${profile.last_name?.[0] ?? ''}`.toUpperCase()
    : '';

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <View ref={tourRef('account')}><PageHead kicker={admin ? '// ADMINISTRATOR' : '// CONTUL MEU'} title={profile ? profile.first_name : 'Salut'} /></View>

      {!admin && profile === null && <CompleteProfile onDone={load} />}

      {/* și admin-ul își poate face programări din contul lui, deci le vede aici */}
      {(profile || admin) && (
        <Fold
          title="Programări"
          summary={[
            upcoming.length ? `${upcoming.length} viitoare` : 'niciuna',
            freed ? 'loc liber!' : waitlist.length ? `${waitlist.length} în așteptare` : '',
          ].filter(Boolean).join(' · ')}
          accent={freed > 0}
          open={!!open.bookings}
          onToggle={() => toggle('bookings')}
        >
          {upcoming.length === 0 && (
            <Card>
              <Text style={text.body}>Nu ai programări viitoare.</Text>
              {onBook && (
                <View style={{ marginTop: 12 }}>
                  <NeonButton title="Fă o programare" color={C.neon} onPress={onBook} />
                </View>
              )}
            </Card>
          )}
          {upcoming.map((b, i) => (
            <FadeIn key={b.id} delay={i * 90}>
              <BookingCard b={b} onCancel={() => cancel(b)} onNew={i === 0 ? onBook : null} />
            </FadeIn>
          ))}
          <WaitlistCard entries={waitlist} onLeave={leaveWait} onBook={onBook} />
        </Fold>
      )}

      {(profile || admin) && (
        <Fold title="Istoric" summary={past.length ? `${past.length} ${past.length === 1 ? 'programare' : 'programări'}` : 'gol'} open={!!open.history} onToggle={() => toggle('history')}>
          {past.length === 0 && <Text style={[text.muted, { paddingVertical: 6 }]}>Programările trecute și cele anulate apar aici.</Text>}
          {past.map((b) => (
            <View key={b.id} style={styles.histRow}>
              <Text style={styles.histDate}>
                {new Date(b.starts_at).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' })}
              </Text>
              <Text style={[text.body, { flex: 1 }]} numberOfLines={1}>{b.services?.name}{b.for_other ? ` · ${b.client_name}` : ''}</Text>
              {b.status === 'cancelled' && <Text style={styles.cancelled}>ANULATĂ</Text>}
              {b.status === 'pending' && <Text style={styles.cancelled}>NEAPROBATĂ</Text>}
            </View>
          ))}
        </Fold>
      )}

      {(profile || admin) && (
        <Fold title="Detalii cont" summary={profile?.phone || ''} open={!!open.details} onToggle={() => toggle('details')}>
          {profile && (
            <Card>
              <View style={styles.profile}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initials || '?'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{profile.first_name} {profile.last_name}</Text>
                  <Text style={text.body}>{profile.phone}</Text>
                  {!!profile.birth_date && <Text style={text.muted}>Zi de naștere · {formatBirthDate(profile.birth_date)}</Text>}
                </View>
              </View>
            </Card>
          )}
          <EditAccount profile={profile} onSaved={load} />
        </Fold>
      )}

      <Fold
        title={onReplayTour ? 'Notificări și tutorial' : 'Notificări'}
        summary={Platform.OS === 'web' ? '' : notif === null ? '' : notif ? 'activate' : 'oprite'}
        open={!!open.more}
        onToggle={() => toggle('more')}
      >
        {/* pe web notificările nu există; explicăm unde le găsește */}
        {Platform.OS !== 'web' ? (
          <RemindersCard granted={notif} setGranted={setNotif} />
        ) : (
          <Card>
            <Text style={text.body}>Notificările (cu o zi și cu o oră înainte de programare) merg în aplicația de pe telefon.</Text>
          </Card>
        )}
        {onReplayTour && (
          <View style={{ marginTop: 4 }}>
            <NeonButton title="Vezi tutorialul din nou" small onPress={onReplayTour} />
          </View>
        )}
      </Fold>

      <Pressable onPress={signOut} style={styles.logout}>
        <Text style={styles.logoutText}>DECONECTARE</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} style={styles.linkBtn}>
        <Text style={styles.linkText}>POLITICA DE CONFIDENȚIALITATE</Text>
      </Pressable>
      {!admin && (
        <Pressable onPress={removeAccount} style={styles.linkBtn}>
          <Text style={[styles.linkText, { color: C.danger }]}>ȘTERGE CONTUL</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = ss({
  pad: { padding: 16, paddingBottom: 60 },
  picked: { color: C.neon, fontFamily: F.mono, fontSize: 12, letterSpacing: 1.5, marginBottom: 10 },
  lead: { color: C.text, fontFamily: F.body, fontSize: 16, lineHeight: 23 },
  linkBtn: { alignSelf: 'center', marginTop: 16, paddingVertical: 8 },
  linkText: { color: C.muted, fontFamily: F.mono, fontSize: 12, letterSpacing: 1.5 },
  benefit: { color: C.text, fontFamily: F.bodySemi, fontSize: 15, marginVertical: 3 },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 14 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 64,
    height: 64,
    borderWidth: 1.5,
    borderColor: C.neon,
    borderRadius: 4,
    backgroundColor: C.neon + '14',
    alignItems: 'center',
    justifyContent: 'center',
    ...glow(C.neon, 8),
  },
  avatarText: { color: C.neon, fontFamily: F.display, fontSize: 28 },
  name: { color: C.text, fontFamily: F.semi, fontSize: 22, letterSpacing: 0.5 },
  fold: { marginTop: 12 },
  foldHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 6,
    backgroundColor: C.surface,
  },
  foldHeadOpen: { borderColor: C.neon + '55', backgroundColor: C.card },
  foldTitle: { flexShrink: 1, color: C.text, fontFamily: F.display, fontSize: 19, letterSpacing: 1.2, textTransform: 'uppercase' },
  foldSummary: { flex: 1, textAlign: 'right', color: C.muted, fontFamily: F.semi, fontSize: 13, letterSpacing: 0.8 },
  foldChevron: { width: 18, textAlign: 'center', color: C.pink, fontFamily: F.semi, fontSize: 24, lineHeight: 28 },
  foldBody: { paddingTop: 10 },
  subhead: { color: C.pink, fontFamily: F.semi, fontSize: 13, letterSpacing: 1.8, marginTop: 8, marginBottom: 8 },
  when: { color: C.text, fontFamily: F.display, fontSize: 26, letterSpacing: 1, textTransform: 'uppercase' },
  whenTime: { color: C.neon, fontFamily: F.display, fontSize: 26 },
  service: { color: C.neon, fontFamily: F.bodySemi, fontSize: 16, marginTop: 4 },
  histRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  histDate: { color: C.muted, fontFamily: F.mono, fontSize: 12, width: 84 },
  cancelled: { color: C.danger, fontFamily: F.mono, fontSize: 11, letterSpacing: 1 },
  bk: { paddingVertical: 20 },
  bkTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  bkBadge: { backgroundColor: C.neon, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 2 },
  bkBadgeText: { color: C.bg, fontFamily: F.display, fontSize: 12, letterSpacing: 1.5 },
  bkWhen: { color: C.pink, fontFamily: F.semi, fontSize: 14, letterSpacing: 1.5 },
  bkDate: { color: C.text, fontFamily: F.display, fontSize: 30, letterSpacing: 0.5, textTransform: 'uppercase', lineHeight: 36 },
  bkTime: { color: C.pink, fontFamily: F.display, fontSize: 46, lineHeight: 54 },
  bkRule: { height: 1, backgroundColor: C.border, marginVertical: 14 },
  bkLine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bkService: { color: C.text, fontFamily: F.bodySemi, fontSize: 17 },
  bkPrice: { color: C.text, fontFamily: F.semi, fontSize: 18 },
  bkTotalLabel: { flex: 1, color: C.muted, fontFamily: F.semi, fontSize: 15, letterSpacing: 2 },
  bkTotal: { color: C.pink, fontFamily: F.display, fontSize: 28 },
  bkCancelBtn: { alignSelf: 'center', paddingVertical: 12, marginTop: 4 },
  bkCancel: { color: C.danger, fontFamily: F.semi, fontSize: 13, letterSpacing: 1.5 },
  bkSalon: { color: C.text, fontFamily: F.display, fontSize: 18, letterSpacing: 1.5, marginBottom: 6 },
  bkContact: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  bkContactLabel: { color: C.muted, fontFamily: F.semi, fontSize: 12, letterSpacing: 1.5, width: 64 },
  bkContactValue: { flex: 1, color: C.text, fontFamily: F.body, fontSize: 15 },
  bkArrow: { color: C.pink, fontFamily: F.semi, fontSize: 16 },
  freed: { color: C.pink, fontFamily: F.display, fontSize: 14, letterSpacing: 1.5 },
  waiting: { color: C.muted, fontFamily: F.semi, fontSize: 12, letterSpacing: 1.5 },
  waitDay: { color: C.text, fontFamily: F.display, fontSize: 22, textTransform: 'uppercase', marginTop: 2 },
  waitLeave: { alignSelf: 'flex-start', paddingVertical: 10, marginTop: 4 },
  waitLeaveText: { color: C.muted, fontFamily: F.semi, fontSize: 13, letterSpacing: 1.5 },
  replay: { color: C.neon, fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5, textAlign: 'center' },
  logout: {
    marginTop: 26,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 4,
    paddingVertical: 13,
    alignItems: 'center',
  },
  logoutText: { color: C.danger, fontFamily: F.mono, letterSpacing: 2, fontSize: 13 },
});
