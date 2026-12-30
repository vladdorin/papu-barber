import React, { useEffect, useState } from 'react';
import { DialogHost } from './src/dialog'; // mesaje și confirmări în tema aplicației (telefon și web)
import { Animated, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import ClientScreen from './src/screens/ClientScreen';
import AdminScreen from './src/screens/AdminScreen';
import { AccountScreen, AuthScreen } from './src/screens/AccountScreen';
import { useFonts } from 'expo-font';
import { OPENED_FROM_RECOVERY, getSession, isAdmin, supabase } from './src/api';
import { SetNewPassword } from './src/screens/EditAccount';
import { C, F, PREMIUM, SlideTabs } from './src/ui';
import { BarberLoader } from './src/fx';
import Onboarding from './src/Onboarding';
import { tourRef } from './src/tour';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ArcadeScreen from './src/screens/ArcadeScreen';
import { flushAllScores, startScoreSync } from './src/arcade/sync';
import { DEMO, V2 } from './src/flavor';
import ClientV2 from './src/v2/ClientV2';
import LoaderV2 from './src/v2/Loader';
import { Ambient, TabBar, TopBar, useChrome } from './src/v2/Shell';
import { demoAuth } from './src/v2/demo';

// Fonturile fiecărei variante (condiția e scrisă direct pe variabila de build, ca bundle-ul v1 să nu le ia pe cele v2)
const FONTS =
  process.env.EXPO_PUBLIC_UI === 'v2' || process.env.EXPO_PUBLIC_UI === 'v3'
    ? {
        ...(process.env.EXPO_PUBLIC_UI === 'v3' ? { 'BarlowCondensed-ExtraBold': require('./assets/fonts/BarlowCondensed-ExtraBold.ttf') } : {}),
        'Inter-Regular': require('./assets/fonts/v2/Inter-Regular.ttf'),
        'Inter-Medium': require('./assets/fonts/v2/Inter-Medium.ttf'),
        'Inter-SemiBold': require('./assets/fonts/v2/Inter-SemiBold.ttf'),
        'Inter-Bold': require('./assets/fonts/v2/Inter-Bold.ttf'),
        'Inter-ExtraBold': require('./assets/fonts/v2/Inter-ExtraBold.ttf'),
        'Inter-Light': require('./assets/fonts/v2/Inter-Light.ttf'),
        'Inter-ExtraLight': require('./assets/fonts/v2/Inter-ExtraLight.ttf'),
        'InstrumentSerif-Italic': require('./assets/fonts/v2/InstrumentSerif-Italic.ttf'),
      }
    : {
        'BarlowCondensed-ExtraBold': require('./assets/fonts/BarlowCondensed-ExtraBold.ttf'),
        'BarlowCondensed-SemiBold': require('./assets/fonts/BarlowCondensed-SemiBold.ttf'),
        'Barlow-Regular': require('./assets/fonts/Barlow-Regular.ttf'),
        'Barlow-SemiBold': require('./assets/fonts/Barlow-SemiBold.ttf'),
      };

const BASE_TABS = [
  ['client', 'Servicii', C.neon],
  ['account', 'Contul meu', C.neon],
  ['game', 'Arcade', C.neon],
];
// Tab-ul de admin apare doar dacă baza de date confirmă că ești admin
const ADMIN_TAB = ['admin', 'Admin', C.neon];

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

// v2 pe web: fundalul paginii din spatele aplicației e cel luminos (șablonul web e comun cu v1)
if (V2 && typeof document !== 'undefined') {
  document.documentElement.style.backgroundColor = C.bg;
  document.body.style.backgroundColor = C.bg;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', C.bg);
}

function AppInner() {
  const insets = useSafeAreaInsets();
  const [fontsLoaded] = useFonts(FONTS);
  const chrome = useChrome();
  const [introDone, setIntroDone] = useState(!V2); // v2: loaderul nou rămâne peste aplicație până se ridică
  const [bookNonce, setBookNonce] = useState(0); // v2: „Programează-te” din bara de sus
  const [barH, setBarH] = useState(0); // înălțimea barei de sus, măsurată
  const [scrolledDown, setScrolledDown] = useState(false); // bara de sus devine opacă doar după ce dai scroll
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
  if (!ready && !V2) return <BarberLoader />;

  // Din linkul de resetare: întâi parola nouă, apoi aplicația normală
  if (recovery) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style={V2 ? 'dark' : 'light'} />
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
  const tabs = admin ? [...BASE_TABS.map((t) => (t[0] === 'account' ? [t[0], 'Cont', t[2]] : t)), ADMIN_TAB] : BASE_TABS;


  if (V2) {
    const v2Tabs = tabs.map(([k, label]) => [k, k === 'client' ? 'Programare' : k === 'account' ? (admin ? 'Cont' : 'Contul meu') : label]);
    return (
      <View style={styles.root}>
        <StatusBar style="dark" />
        <Ambient />
        {ready && (
          <>
            {/* Programarea e pe tot ecranul (sub bare); celelalte ecrane lasă loc barelor de sus și de jos */}
            <TabFade key={`${mode}-${session ? 1 : 0}-${admin ? 1 : 0}`} style={[{ flex: 1 }, mode !== 'client' && { paddingTop: chrome.top - 6, paddingBottom: chrome.bottom - 8 }]}>
              {mode === 'client' && (
                <ClientV2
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
            <TabBar tabs={v2Tabs} value={mode} onChange={setMode} innerRef={tourRef('tabs')} />
          </>
        )}
        {!introDone && <LoaderV2 ready={ready} onDone={() => setIntroDone(true)} />}
        {ready && introDone && showTour && <Onboarding onDone={finishTour} onGoTo={setMode} tabCount={tabs.length} />}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      {/* Titlul și tab-urile: același loc în arbore pe toate tab-urile, ca glisorul să se animeze la fiecare schimbare.
          Pe Programare plutesc peste imaginea de sus. */}
      <View onLayout={(e) => setBarH(e.nativeEvent.layout.height)} style={mode === 'client' ? [styles.topFloat, { paddingTop: insets.top, backgroundColor: scrolledDown ? C.bg : 'transparent' }] : null} pointerEvents={mode === 'client' ? 'box-none' : 'auto'}>
        <View style={styles.header}>
          <Text style={styles.logo}>PAPU</Text>
          <View style={styles.tag}>
            <Text style={styles.sub}>THE BARBER</Text>
          </View>
        </View>

        <View ref={tourRef('tabs')}>
          <SlideTabs tabs={tabs} value={mode} onChange={setMode} style={styles.tabs} />
        </View>
      </View>

      {/* Schimbarea tab-ului sau a stării de login rerulează animația de apariție */}
      <TabFade key={`${mode}-${session ? 1 : 0}-${admin ? 1 : 0}`} style={{ flex: 1 }}>
        {/* Programarea e deschisă și pentru vizitatori, fără cont */}
        {mode === 'client' && (
          <ClientScreen
            canBook={!!session || guestOk}
            onScrolledChange={setScrolledDown}
            headerH={barH}
            initialService={initialService}
            onNeedChoice={(s) => {
              setPick(s);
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
      {ready && showTour && <Onboarding onDone={finishTour} onGoTo={setMode} tabCount={tabs.length} />}
    </SafeAreaView>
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
  topFloat: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
  header: { alignItems: 'center', paddingTop: 14, paddingBottom: 10 },
  logo: {
    color: C.text,
    fontFamily: F.display,
    fontSize: 46,
    lineHeight: 50,
    letterSpacing: 10,
    marginRight: -10, // compensează spațiul de după ultima literă
  },
  // Etichetă solidă, ca o ștampilă de barbershop
  tag: {
    marginTop: 4,
    backgroundColor: C.neon,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  sub: {
    color: C.bg,
    fontFamily: F.display,
    fontSize: 13,
    letterSpacing: 4,
    marginRight: -4,
  },
  tabs: { marginHorizontal: 10, marginTop: 6 },
});
