import React, { useEffect, useState } from 'react';
import { DialogHost } from './src/dialog'; // mesaje și confirmări în tema aplicației (telefon și web)
import { Animated, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import ClientScreen from './src/screens/ClientScreen';
import AdminScreen from './src/screens/AdminScreen';
import { AccountScreen, AuthScreen } from './src/screens/AccountScreen';
import { useFonts } from 'expo-font';
import { OPENED_FROM_RECOVERY, fetchMyBookings, getSession, isAdmin, supabase } from './src/api';
import { SetNewPassword } from './src/screens/EditAccount';
import { C, PREMIUM } from './src/ui';
import Onboarding from './src/Onboarding';
import { tourRef } from './src/tour';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ArcadeScreen from './src/screens/ArcadeScreen';
import { flushAllScores, startScoreSync } from './src/arcade/sync';
import Loader from './src/Loader';
import { Ambient, TabBar, TopBar, useChrome } from './src/Shell';
import { DEMO, demoAuth } from './src/demo';
import { watchReminders } from './src/reminders';

const FONTS = {
  'BarlowCondensed-ExtraBold': require('./assets/fonts/BarlowCondensed-ExtraBold.ttf'),
  'Inter-Regular': require('./assets/fonts/Inter-Regular.ttf'),
  'Inter-Medium': require('./assets/fonts/Inter-Medium.ttf'),
  'Inter-SemiBold': require('./assets/fonts/Inter-SemiBold.ttf'),
  'Inter-Bold': require('./assets/fonts/Inter-Bold.ttf'),
  'Inter-ExtraBold': require('./assets/fonts/Inter-ExtraBold.ttf'),
  'Inter-Light': require('./assets/fonts/Inter-Light.ttf'),
  'Inter-ExtraLight': require('./assets/fonts/Inter-ExtraLight.ttf'),
  'InstrumentSerif-Italic': require('./assets/fonts/InstrumentSerif-Italic.ttf'),
};

const BASE_TABS = [
  ['client', 'Programare'],
  ['account', 'Contul meu'],
  ['game', 'Arcade'],
];
// Tab-ul de admin apare doar dacă baza de date confirmă că ești admin
const ADMIN_TAB = ['admin', 'Admin'];

// Schimbarea de tab: fade cu o alunecare scurtă, la fel pentru toate tab-urile
function TabFade({ children, style }) {
  const v = React.useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 340, easing: PREMIUM, useNativeDriver: true }).start();
  }, []);
  return (
    <Animated.View
      style={[
        style,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// Pe web: fundalul paginii din spatele aplicației și culoarea barei browserului sunt cele ale temei
if (typeof document !== 'undefined') {
  document.documentElement.style.backgroundColor = C.bg;
  document.body.style.backgroundColor = C.bg;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', C.bg);
}

function AppInner() {
  const [fontsLoaded] = useFonts(FONTS);
  const chrome = useChrome();
  const [introDone, setIntroDone] = useState(false); // loaderul rămâne peste aplicație până se ridică
  const [bookNonce, setBookNonce] = useState(0); // „Programează-te” din bara de sus
  const [mode, setMode] = useState('client');
  const [session, setSession] = useState(null);
  const [admin, setAdmin] = useState(false);
  const [ready, setReady] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [recovery, setRecovery] = useState(OPENED_FROM_RECOVERY); // deschis din linkul de resetare a parolei
  useEffect(() => {
    AsyncStorage.getItem('papu-tour-v1').then((v) => setShowTour(!v)).catch(() => {});
  }, []);
  // scorurile din Arcade salvate fără internet pleacă singure când revine conexiunea
  useEffect(() => startScoreSync(), []);
  useEffect(() => {
    if (session) flushAllScores(); // după conectare, trimite ce s-a jucat între timp
  }, [session]);
  const uid = session?.user?.id;
  useEffect(() => {
    if (!uid || DEMO) return undefined;
    return watchReminders(async () => {
      // fără internet nu știm ce programări mai sunt, deci lăsăm mementourile neatinse
      const { data } = await supabase.auth.getUser();
      return data?.user ? fetchMyBookings() : null;
    });
  }, [uid]);
  function finishTour() {
    setShowTour(false);
    AsyncStorage.setItem('papu-tour-v1', '1').catch(() => {});
  }
  // Serviciul apăsat din Programare, în așteptarea alegerii „cont sau vizitator”
  const [pick, setPick] = useState(null);
  const [guestOk, setGuestOk] = useState(false);
  const [initialService, setInitialService] = useState(null);

  useEffect(() => {
    (async () => {
      const s = await getSession();
      setSession(s);
      if (s) setAdmin(await isAdmin().catch(() => false));
      setReady(true);
    })();
    // DEMO: autentificare falsă (intră / ieși fără server)
    if (DEMO) {
      return demoAuth.onChange(async (event, s) => {
        setSession(s);
        setAdmin(s ? await isAdmin().catch(() => false) : false);
      });
    }
    const { data } = supabase.auth.onAuthStateChange(async (event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      setSession(s);
      setAdmin(s ? await isAdmin().catch(() => false) : false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Dacă admin-ul se deconectează cât ești în tab-ul lui, revenim în contul tău
  useEffect(() => {
    if (!admin && mode === 'admin') setMode('account');
  }, [admin, mode]);

  // Clientul tocmai a intrat în cont după ce apăsase „Programează-te”: îl ducem înapoi la programare
  useEffect(() => {
    if (session && pick) {
      setInitialService(pick);
      setPick(null);
      setMode('client');
    }
  }, [session, pick]);

  // Până se încarcă fonturile: doar fundalul (altfel logo-ul apare întâi cu fontul implicit și apoi se schimbă)
  if (!fontsLoaded) return <View style={styles.root} />;

  // Din linkul de resetare: întâi parola nouă, apoi aplicația normală
  if (recovery) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="dark" />
        <SetNewPassword
          onDone={() => {
            setRecovery(false);
            setMode('account');
          }}
        />
      </SafeAreaView>
    );
  }

  // cu 4 taburi, „Contul meu” nu încape pe telefoanele înguste: pentru admin devine „Cont”
  const tabs = admin ? [...BASE_TABS.map((t) => (t[0] === 'account' ? [t[0], 'Cont'] : t)), ADMIN_TAB] : BASE_TABS;

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <Ambient />
      {ready && (
        <>
          {/* Programarea e pe tot ecranul (sub bare); celelalte ecrane lasă loc barelor de sus și de jos */}
          <TabFade key={`${mode}-${session ? 1 : 0}-${admin ? 1 : 0}`} style={[{ flex: 1 }, mode !== 'client' && { paddingTop: chrome.top - 6, paddingBottom: chrome.bottom - 8 }]}>
            {mode === 'client' && (
              <ClientScreen
                canBook={!!session || guestOk}
                initialService={initialService}
                bookNonce={bookNonce}
                topPad={chrome.top - 10}
                bottomPad={chrome.bottom}
                onNeedChoice={(sv) => {
                  setPick(sv);
                  setMode('account');
                }}
              />
            )}
            {mode === 'game' && <ArcadeScreen />}
            {mode === 'account' &&
              (session ? (
                <AccountScreen admin={admin} onReplayTour={() => setShowTour(true)} onBook={() => setMode('client')} />
              ) : (
                <AuthScreen
                  key={pick?.id ?? 'none'}
                  message="Intră în cont ca să vezi programările tale."
                  pick={pick}
                  onGuest={() => {
                    setGuestOk(true);
                    setInitialService(pick);
                    setPick(null);
                    setMode('client');
                  }}
                />
              ))}
            {mode === 'admin' && admin && <AdminScreen />}
          </TabFade>
          <TopBar
            onBook={() => {
              setMode('client');
              setBookNonce((n) => n + 1);
            }}
          />
          <TabBar tabs={tabs} value={mode} onChange={setMode} innerRef={tourRef('tabs')} />
        </>
      )}
      {!introDone && <Loader ready={ready} onDone={() => setIntroDone(true)} />}
      {ready && introDone && showTour && <Onboarding onDone={finishTour} onGoTo={setMode} tabCount={tabs.length} />}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppInner />
      <DialogHost />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
});
