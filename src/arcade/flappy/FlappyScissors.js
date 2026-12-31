// Flappy Scissors: o foarfece zboară printre stâlpii de barbă. Atinge ca să bați din aripi.
// Totul e desenat local (SVG și View), fără imagini din jocul original și fără rețea.
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CG as C, F, FadeIn, NeonButton, glow } from '../../ui';
import { arcadeMyProfile, arcadeSetProfile, flappyLeaderboard, flappySubmit, getSession } from '../../api';
import { newClientId } from '../store';
import { loadSounds, play } from '../sound';
import * as E from './engine';

const BEST_KEY = 'papu-flappy-best-v1';
const PERIODS = [
  { key: 'week', label: 'Săpt.' },
  { key: 'month', label: 'Lună' },
  { key: 'all', label: 'Total' },
];

// Mesajul de sub scor, după trimiterea la clasament
function submitMessage(state) {
  switch (state) {
    case 'checking': return '';
    case 'needName': return '';
    case 'sending': return 'Se trimite scorul…';
    case 'ok': return 'Scor trimis la clasament';
    case 'duplicate': return 'Scorul e deja trimis';
    case 'guest': return 'Conectează-te din Contul meu ca să intri în clasament';
    case 'notopted': return 'Nu ai acceptat clasamentul. Scorul nu a fost trimis.';
    case 'error': return 'Scorul nu a putut fi trimis acum';
    default: return '';
  }
}
const MAX_PARTICLES = 60;

export default function FlappyScissors({ onExit }) {
  const screen = useWindowDimensions();
  // dimensiunea zonei reale de joc (fără antet), aflată după randare
  const [box, setBox] = useState({ width: 0, height: 0 });
  const width = box.width || screen.width;
  const height = box.height || screen.height;
  const scale = Math.min(width / E.W, height / E.H);
  const gameRef = useRef(null);
  if (!gameRef.current) gameRef.current = E.newGame(Date.now());
  const particles = useRef([]);
  const lastFlap = useRef(-10);
  const clock = useRef(0);
  const bestRef = useRef(0);
  const [, setFrame] = useState(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const runMs = useRef(0); // durata jocului curent, în milisecunde (pentru verificarea scorului)
  const [submitState, setSubmitState] = useState(null); // null | 'checking' | 'needName' | 'sending' | 'ok' | 'duplicate' | 'guest' | 'notopted' | 'error'
  const pending = useRef(null); // scorul așteptat să fie trimis: { score, duration, clientId }
  const [nameInput, setNameInput] = useState('');
  const [nameError, setNameError] = useState('');
  const [board, setBoard] = useState([]);
  const [boardPeriod, setBoardPeriod] = useState('week');
  // bucla de joc ține funcțiile vechi; citim perioada din ref, ca să nu fie învechită
  const periodRef = useRef('week');
  const [boardError, setBoardError] = useState(''); // '' | 'guest' | 'error'

  // sunete (locale) și recordul personal (local, fără internet)
  useEffect(() => {
    loadSounds();
    AsyncStorage.getItem(BEST_KEY)
      .then((v) => {
        bestRef.current = Number(v) || 0;
        setBest(bestRef.current);
      })
      .catch(() => {});
  }, []);

  // bucla de joc: cadre la ritmul ecranului
  useEffect(() => {
    let raf;
    let alive = true;
    let last = Date.now();
    const loop = () => {
      if (!alive) return;
      const now = Date.now();
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      clock.current += dt;
      const g = gameRef.current;
      if (g.status === 'playing') {
        runMs.current += dt * 1000;
        const before = g.score;
        E.step(g, dt);
        if (g.score > before) onScore();
        if (g.status === 'over') onCrash(g);
      }
      updateParticles(particles.current, dt);
      setFrame((f) => (f + 1) % 100000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  // tastatură pentru testare pe desktop (web): spațiu sau săgeată sus = bate din aripi; Enter = reluare
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const onKey = (e) => {
      if (e.target && e.target.tagName === 'INPUT') return; // scrii pseudonimul, nu bați din aripi
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        tap();
      } else if (e.code === 'Enter' && gameRef.current.status === 'over') {
        restart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function onScore() {
    play('good');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    burst(particles.current, E.SCISSORS_X + 20, 8);
  }

  function onCrash(g) {
    play('miss');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    burst(particles.current, E.SCISSORS_X, 16);
    if (g.score > bestRef.current) {
      bestRef.current = g.score;
      setBest(g.score);
      setNewBest(true);
      AsyncStorage.setItem(BEST_KEY, String(g.score)).catch(() => {});
    } else {
      setNewBest(false);
    }
    sendScore(g.score, Math.round(runMs.current));
  }

  // Scorul merge la clasament doar dacă ești conectat. Dacă nu ai încă pseudonim, îl ceri în cardul de final.
  async function sendScore(score, duration) {
    pending.current = { score, duration: Math.max(1000, duration), clientId: newClientId() };
    if (score < 1) {
      setSubmitState(null);
      refreshBoard(periodRef.current);
      return;
    }
    setSubmitState('checking');
    try {
      const session = await getSession();
      if (!session) {
        setSubmitState('guest');
      } else {
        const profile = await arcadeMyProfile();
        if (profile?.opt_in) await submitPending();
        else setSubmitState('needName');
      }
    } catch (e) {
      setSubmitState('error');
    }
    refreshBoard(periodRef.current);
  }

  async function submitPending() {
    const p = pending.current;
    if (!p) return;
    setSubmitState('sending');
    try {
      const res = await flappySubmit({ client_id: p.clientId, score: p.score, duration_ms: p.duration });
      const map = { accepted: 'ok', duplicate: 'duplicate', not_opted_in: 'notopted', auth_required: 'guest', rate_limited: 'error' };
      setSubmitState(map[res?.status] || 'error');
    } catch (e) {
      setSubmitState('error');
    }
    refreshBoard(periodRef.current);
  }

  // Din cardul de final: salvează pseudonimul (și acceptă clasamentul), apoi trimite scorul
  async function saveNameAndSubmit() {
    const nick = nameInput.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) {
      setNameError('Între 3 și 16 caractere: litere, cifre sau _.');
      return;
    }
    setNameError('');
    setSubmitState('sending');
    try {
      await arcadeSetProfile(nick, true);
    } catch (e) {
      setNameError(e.message || 'Nu s-a putut salva pseudonimul.');
      setSubmitState('needName');
      return;
    }
    await submitPending();
  }

  // Clasamentul e doar pentru conectați (ca restul Arcade)
  async function refreshBoard(period) {
    try {
      const session = await getSession();
      if (!session) {
        setBoard([]);
        setBoardError('guest');
        return;
      }
      setBoard(await flappyLeaderboard({ period, limit: 5 }));
      setBoardError('');
    } catch (e) {
      setBoardError('error');
    }
  }

  function tap() {
    const g = gameRef.current;
    if (g.status === 'over') return; // după final, doar butonul de reluare
    E.flap(g);
    lastFlap.current = clock.current;
    play('cut');
    Haptics.selectionAsync().catch(() => {});
    burst(particles.current, E.SCISSORS_X - 12, 4);
  }

  function restart() {
    gameRef.current = E.restart(gameRef.current);
    particles.current = [];
    runMs.current = 0;
    pending.current = null;
    setNewBest(false);
    setSubmitState(null);
    setNameInput('');
    setNameError('');
  }

  function changePeriod(p) {
    periodRef.current = p;
    setBoardPeriod(p);
    refreshBoard(p);
  }

  const g = gameRef.current;
  const worldLeft = (width - E.W) / 2;
  const worldTop = (height - E.H) / 2;
  const open = clock.current - lastFlap.current < 0.22;

  return (
    <View style={styles.root} onLayout={(e) => setBox(e.nativeEvent.layout)}>
      {/* zona de atingere: tot ecranul, ca să bați din aripi oriunde */}
      <Pressable style={StyleSheet.absoluteFill} onPressIn={tap} />

      {/* lumea jocului, scalată la ecran; nu primește atingeri (le primește zona de mai sus) */}
      <View
        pointerEvents="none"
        style={[styles.world, { width: E.W, height: E.H, left: worldLeft, top: worldTop, transform: [{ scale }] }]}
      >
        <Background distance={g.distance} />

        {g.pipes.map((p, i) => (
          <Pipe key={`p${i}`} pipe={p} />
        ))}

        <Ground />

        <Scissors y={g.y} rot={g.rot} open={open} t={clock.current} dead={g.status === 'over'} />

        {particles.current.map((p, i) => (
          <View
            key={`s${i}`}
            style={{
              position: 'absolute',
              left: p.x - 2,
              top: p.y - 2,
              width: 4,
              height: 4,
              borderRadius: 2,
              backgroundColor: C.neon,
              opacity: Math.max(0, p.life),
            }}
          />
        ))}

        <View style={styles.scoreWrap}>
          <Text style={styles.score}>{g.score}</Text>
        </View>

        {g.status === 'ready' && (
          <View style={styles.hint}>
            <Text style={styles.hintTitle}>ATINGE CA SĂ ZBORI</Text>
            <Text style={styles.hintText}>Treci prin deschiderile dintre stâlpi. Fiecare pereche e un punct.</Text>
          </View>
        )}
      </View>

      {g.status === 'over' && (
        <FadeIn style={styles.over}>
          <ScrollView style={styles.overScroll} contentContainerStyle={styles.overInner} keyboardShouldPersistTaps="handled">
            <View style={[styles.overCard, glow(C.neon, 10)]}>
              <Text style={styles.overKicker}>// FINAL</Text>
              <Text style={styles.overScore}>{g.score}</Text>
              <Text style={styles.overBest}>{newBest ? 'RECORD NOU' : `Record personal: ${Math.max(best, g.score)}`}</Text>

              {submitState === 'needName' ? (
                <View style={styles.nameBox}>
                  <Text style={styles.submitText}>Alege un pseudonim ca să intri în clasament</Text>
                  <TextInput
                    value={nameInput}
                    onChangeText={setNameInput}
                    placeholder="3–16 caractere"
                    placeholderTextColor={C.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={16}
                    style={styles.nameInput}
                  />
                  {nameError ? <Text style={styles.errText}>{nameError}</Text> : null}
                  <View style={{ marginTop: 10 }}>
                    <NeonButton title="TRIMITE SCORUL" onPress={saveNameAndSubmit} color={C.neon} />
                  </View>
                </View>
              ) : (
                <Text style={styles.submitText}>{submitMessage(submitState)}</Text>
              )}

              {/* vizitatorul vede doar îndemnul de a se conecta, fără clasament */}
              {submitState !== 'guest' && boardError !== 'guest' && (
              <>
              <View style={styles.periodRow}>
                {PERIODS.map((p) => (
                  <Pressable key={p.key} onPress={() => changePeriod(p.key)} style={[styles.periodTab, boardPeriod === p.key && styles.periodOn]}>
                    <Text style={[styles.periodText, boardPeriod === p.key && { color: C.neon }]}>{p.label}</Text>
                  </Pressable>
                ))}
              </View>
              {boardError === 'error' ? (
                <Text style={styles.submitText}>Clasamentul nu se încarcă acum.</Text>
              ) : board.length === 0 ? (
                <Text style={styles.submitText}>Încă nu e nimeni în clasament.</Text>
              ) : (
                board.map((r) => (
                  <View key={`${r.rnk}-${r.nickname}`} style={styles.boardRow}>
                    <Text style={[styles.boardText, r.is_me && { color: C.neon }]}>{r.rnk}. {r.nickname}</Text>
                    <Text style={[styles.boardText, r.is_me && { color: C.neon }]}>{r.score}</Text>
                  </View>
                ))
              )}
              </>
              )}

              <View style={{ marginTop: 14, alignSelf: 'stretch' }}>
                <NeonButton title="JOACĂ DIN NOU" onPress={restart} color={C.neon} />
              </View>
              {Platform.OS === 'web' ? <Text style={styles.overHint}>Enter = din nou</Text> : null}
            </View>
          </ScrollView>
        </FadeIn>
      )}

      <Pressable style={styles.exit} onPress={onExit} hitSlop={12}>
        <Text style={styles.exitText}>‹ ARCADE</Text>
      </Pressable>
    </View>
  );
}

// fundal: plăci de faianță și elemente de frizerie care se mișcă la viteze diferite (paralaxă)
// Fundalul e desenat o singură dată (memo). Mișcarea e doar o translație a stratului, ca să nu
// se reconstruiască SVG-ul la fiecare cadru (pe telefon, web app, asta făcea jocul să sacadeze).
const BgGridSvg = React.memo(function BgGridSvg() {
  const lines = [];
  for (let x = 0; x <= E.W + 120; x += 60) lines.push(<Line key={`f${x}`} x1={x} y1={0} x2={x} y2={E.H} stroke="#15191d" strokeWidth={1} />);
  for (let y = 0; y < E.H; y += 60) lines.push(<Line key={`h${y}`} x1={0} y1={y} x2={E.W + 120} y2={y} stroke="#15191d" strokeWidth={1} />);
  return <Svg width={E.W + 120} height={E.H}>{lines}</Svg>;
});

const BgMirrorsSvg = React.memo(function BgMirrorsSvg() {
  const mirrors = [];
  for (let x = 0; x <= E.W + 440; x += 220) {
    mirrors.push(
      <G key={`m${x}`}>
        <Rect x={x} y={150} width={90} height={150} rx={6} fill="none" stroke="#1d2328" strokeWidth={2} />
        <Rect x={x + 8} y={158} width={74} height={134} rx={4} fill="#0f1215" />
        <Line x1={x + 18} y1={176} x2={x + 52} y2={250} stroke="#1f272c" strokeWidth={3} />
      </G>
    );
  }
  return <Svg width={E.W + 440} height={E.H}>{mirrors}</Svg>;
});

function Background({ distance }) {
  const far = (distance * 0.15) % 60;
  const mid = (distance * 0.35) % 220;
  return (
    <>
      <View pointerEvents="none" style={[styles.bgLayer, { left: -60, width: E.W + 120, transform: [{ translateX: far }] }]}>
        <BgGridSvg />
      </View>
      <View pointerEvents="none" style={[styles.bgLayer, { left: -220, width: E.W + 440, transform: [{ translateX: mid }] }]}>
        <BgMirrorsSvg />
      </View>
    </>
  );
}

// stâlp de barbă: sus și jos de deschidere
function Pipe({ pipe }) {
  const topH = pipe.gapY - pipe.gap / 2 + 10;
  const botY = pipe.gapY + pipe.gap / 2;
  const botH = E.H - E.GROUND_H - botY + 10;
  return (
    <>
      <StripedPole x={pipe.x} y={-10} h={topH} capAt="bottom" />
      <StripedPole x={pipe.x} y={botY} h={botH} capAt="top" />
    </>
  );
}

// o bucată de stâlp: dungi diagonale neon pe negru. Desenul depinde doar de înălțime, deci e memo:
// la mișcare se schimbă doar poziția (View-ul de afară).
const PoleFace = React.memo(function PoleFace({ w, h, capAt }) {
  const stripes = [];
  for (let k = -h; k < w + h; k += 16) {
    stripes.push(<Line key={`s${k}`} x1={k} y1={0} x2={k + h} y2={h} stroke={C.neon} strokeWidth={7} />);
  }
  const capY = capAt === 'bottom' ? h - 14 : 0;
  return (
    <Svg width={w} height={h}>
      <Rect x={0} y={0} width={w} height={h} fill="#050607" />
      <G>{stripes}</G>
      <Rect x={0} y={0} width={w} height={h} fill="none" stroke={C.neon} strokeWidth={1.5} />
      <Rect x={-6} y={capY} width={w + 12} height={14} rx={4} fill={C.bg} stroke={C.neon} strokeWidth={2} />
    </Svg>
  );
});

function StripedPole({ x, y, h, capAt }) {
  return (
    <View style={{ position: 'absolute', left: x, top: y, width: E.POLE_W, height: h }}>
      <PoleFace w={E.POLE_W} h={h} capAt={capAt} />
    </View>
  );
}

const Ground = React.memo(function Ground() {
  return (
    <View style={styles.ground}>
      <View style={styles.groundLine} />
    </View>
  );
});

// foarfecele: două mânere, două lame care se deschid la fiecare atingere
// Foarfecă clasică, în X: două lame care se încrucișează în șurub, cu mânerele (inelele) jos.
// Geometria e în coordonate locale (șurubul = 34,34). Lama stângă pleacă în sus-stânga, cea dreaptă în sus-dreapta.
function Scissors({ y, rot, open, t, dead }) {
  const idle = 0.14 + 0.06 * Math.sin(t * 14); // lamele se mișcă ușor și când nu bați din aripi
  const a = open ? 0.42 : idle; // deschiderea lamelor (radiani)
  const PIV = 34;
  const DIR = [-19, -24]; // direcția lamei stângi spre vârf
  const LEN = Math.hypot(DIR[0], DIR[1]);
  const NRM = [24 / LEN, -19 / LEN]; // perpendiculară unitară pe lamă
  const RING_C = [-DIR[0] * 0.55, -DIR[1] * 0.55]; // centrul inelului (mâner), în direcția opusă vârfului
  const RING_R = 6.5;

  // Rotește un punct în jurul șurubului; oglindește pentru lama dreaptă
  const place = (x, y, th, mirror) => {
    const u = x * Math.cos(th) - y * Math.sin(th);
    const v = x * Math.sin(th) + y * Math.cos(th);
    return [PIV + (mirror ? -u : u), PIV + v];
  };
  const blade = (th, mirror) => {
    const prof = [ // [parcurs 0..1, semilățime]
      [0, 3.0],
      [0.2, 2.9],
      [0.8, 1.7],
      [1, 0],
    ];
    const left = prof.map(([s, w]) => place(DIR[0] * s + NRM[0] * w, DIR[1] * s + NRM[1] * w, th, mirror));
    const right = prof.map(([s, w]) => place(DIR[0] * s - NRM[0] * w, DIR[1] * s - NRM[1] * w, th, mirror)).reverse();
    return [...left, ...right].map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  };
  const pt = (x, y, th, mirror) => place(x, y, th, mirror);
  const armTheta = -a; // stânga se deschide spre stânga
  const L_ring = pt(RING_C[0], RING_C[1], armTheta, false);
  const R_ring = pt(RING_C[0], RING_C[1], -armTheta, true);
  const L_pivotEnd = pt(-DIR[0] * 0.2, -DIR[1] * 0.2, armTheta, false);
  const R_pivotEnd = pt(-DIR[0] * 0.2, -DIR[1] * 0.2, -armTheta, true);

  return (
    <View style={[styles.sc, { left: E.SCISSORS_X - 34, top: y - 34, transform: [{ rotate: `${rot}deg` }, { scale: 1.3 }] }]}>
      <Svg width={68} height={68}>
        {/* mânerele, sub lame */}
        <Line x1={L_pivotEnd[0]} y1={L_pivotEnd[1]} x2={L_ring[0]} y2={L_ring[1]} stroke={dead ? '#666' : '#9aa3ab'} strokeWidth={2.6} />
        <Line x1={R_pivotEnd[0]} y1={R_pivotEnd[1]} x2={R_ring[0]} y2={R_ring[1]} stroke={dead ? '#777' : '#c3cad0'} strokeWidth={2.6} />
        <Circle cx={L_ring[0]} cy={L_ring[1]} r={RING_R} fill="none" stroke={C.neon} strokeWidth={2.8} />
        <Circle cx={R_ring[0]} cy={R_ring[1]} r={RING_R} fill="none" stroke={C.neon} strokeWidth={2.8} />
        {/* lamele */}
        <Polygon points={blade(armTheta, false)} fill={dead ? '#777' : C.text} />
        <Polygon points={blade(-armTheta, true)} fill={dead ? '#999' : '#f4f6f7'} />
        {/* șurubul */}
        <Circle cx={PIV} cy={PIV} r={3} fill={C.neon} />
      </Svg>
    </View>
  );
}

function burst(list, x, n) {
  for (let i = 0; i < n; i++) {
    list.push({ x, y: E.H * 0.4 + Math.random() * 40, vx: -40 - Math.random() * 80, vy: (Math.random() - 0.5) * 160, life: 1 });
  }
  while (list.length > MAX_PARTICLES) list.shift();
}

function updateParticles(list, dt) {
  for (const p of list) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 300 * dt;
    p.life -= dt * 1.8;
  }
  for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, overflow: 'hidden' },
  world: { position: 'absolute', overflow: 'hidden', backgroundColor: C.bg },
  scoreWrap: { position: 'absolute', top: 30, left: 0, right: 0, alignItems: 'center' },
  score: { color: C.text, fontFamily: F.display, fontSize: 96, lineHeight: 96, textShadowColor: C.neon, textShadowRadius: 10, textShadowOffset: { width: 0, height: 0 } },
  hint: { position: 'absolute', top: E.H * 0.62, left: 24, right: 24, alignItems: 'center' },
  hintTitle: { color: C.neon, fontFamily: F.display, fontSize: 30, letterSpacing: 1.5, textAlign: 'center' },
  hintText: { color: C.muted, fontFamily: F.body, fontSize: 14, marginTop: 6, textAlign: 'center' },
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(5,6,7,0.7)' },
  overScroll: { flex: 1 },
  overInner: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  nameBox: { alignSelf: 'stretch', marginTop: 10 },
  nameInput: { borderWidth: 1, borderColor: C.border, borderRadius: 4, padding: 10, marginTop: 8, color: C.text, fontFamily: F.body, fontSize: 16, backgroundColor: C.surface },
  errText: { color: C.pink, fontFamily: F.body, fontSize: 12, marginTop: 6, textAlign: 'center' },
  overCard: { borderWidth: 1, borderColor: C.neon, borderRadius: 8, padding: 18, backgroundColor: '#0e1210', alignItems: 'center', width: 290 },
  overKicker: { color: C.neon, fontFamily: F.mono, fontSize: 11, letterSpacing: 2 },
  overScore: { color: C.text, fontFamily: F.display, fontSize: 84, lineHeight: 84, marginTop: 6 },
  overBest: { color: C.muted, fontFamily: F.mono, fontSize: 12, letterSpacing: 1, marginTop: 4 },
  overHint: { color: C.muted, fontFamily: F.mono, fontSize: 10, marginTop: 8 },
  submitText: { color: C.muted, fontFamily: F.body, fontSize: 12, marginTop: 8, textAlign: 'center' },
  periodRow: { flexDirection: 'row', marginTop: 12, gap: 6 },
  periodTab: { flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: 4, paddingVertical: 5, alignItems: 'center' },
  periodOn: { borderColor: C.neon },
  periodText: { color: C.muted, fontFamily: F.mono, fontSize: 10, letterSpacing: 1 },
  boardRow: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginTop: 6 },
  boardText: { color: C.text, fontFamily: F.mono, fontSize: 12 },
  ground: { position: 'absolute', left: 0, right: 0, top: E.H - E.GROUND_H, height: E.GROUND_H, backgroundColor: '#0c0e10' },
  groundLine: { height: 2, backgroundColor: C.neon, opacity: 0.8 },
  sc: { position: 'absolute', width: 68, height: 68 },
  bgLayer: { position: 'absolute', top: 0, height: E.H },
  exit: { position: 'absolute', top: 16, left: 14, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: C.border, borderRadius: 6, backgroundColor: 'rgba(10,12,14,0.8)' },
  exitText: { color: C.text, fontFamily: F.mono, fontSize: 11, letterSpacing: 1 },
});
