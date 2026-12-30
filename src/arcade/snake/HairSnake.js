// Hair Snake: Snake clasic cu tematică de frizerie. Tăietorul strânge smocuri de păr; dâra de păr crește.
// Control: glisare (telefon) sau săgeți / WASD (web). Merge offline; scorul se trimite când revine internetul.
import React, { useEffect, useRef, useState } from 'react';
import { AppState, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CG as C, F, FadeIn, NeonButton, glow } from '../../ui';
import { arcadeMyProfile, arcadeSetProfile, getSession, snakeLeaderboard, snakeSubmit } from '../../api';
import { newClientId } from '../store';
import { loadSounds, play } from '../sound';
import * as E from './engine';
import { addPending, flushPending } from './pending';

const BEST_KEY = 'papu-snake-best-v1';
const PERIODS = [
  { key: 'week', label: 'Săpt.' },
  { key: 'month', label: 'Lună' },
  { key: 'all', label: 'Total' },
];
const HAIR_DARK = '#4a2f1c';
const HAIR = '#7a4d2b';
const HAIR_LIGHT = '#b98552';
const BRASS = C.pink; // alama din paleta aplicației
const GOLD = '#e8c77e';
const SWIPE_MIN = 18;

function submitMessage(state) {
  switch (state) {
    case 'sending': return 'Se trimite scorul…';
    case 'ok': return 'Scor trimis la clasament';
    case 'duplicate': return 'Scorul e deja trimis';
    case 'guest': return 'Conectează-te din Contul meu ca să intri în clasament';
    case 'notopted': return 'Nu ai acceptat clasamentul. Scorul nu a fost trimis.';
    case 'error': return 'Scorul e salvat și se trimite când ai internet';
    default: return '';
  }
}

const tap = (fn) => fn().catch(() => {});

// ── Podeaua: carouri de frizerie, desenate o singură dată pentru o mărime de celulă ──
const Floor = React.memo(function Floor({ cell }) {
  const tiles = [];
  for (let y = 0; y < E.ROWS; y++) {
    for (let x = 0; x < E.COLS; x++) {
      if ((x + y) % 2) tiles.push(<Rect key={`${x}-${y}`} x={x * cell} y={y * cell} width={cell} height={cell} fill="#191c1f" />);
    }
  }
  const w = E.COLS * cell;
  const h = E.ROWS * cell;
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="vig" cx="50%" cy="45%" r="70%">
          <Stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={h} fill="#141618" />
      {tiles}
      <Rect x={0} y={0} width={w} height={h} fill="url(#vig)" />
    </Svg>
  );
});

// Smoc de păr: trei șuvițe curbate care se leagănă
// Fir gros în formă de S, subțiat spre vârf (în unități; baza la y=0.8, vârful la y=-0.9)
const STRAND = 'M-0.24 0.8 C-0.62 0.28 0.42 -0.14 0.04 -0.9 C0.66 -0.14 -0.16 0.34 0.24 0.8 Z';
const SHINE = 'M-0.04 0.62 C-0.3 0.25 0.22 -0.1 0.02 -0.66';

// Un smoc de păr: trei fire ondulate prinse la bază, care se leagănă ușor
function Tuft({ cx, cy, cell, t, color, light, dark, glowColor, scale = 1 }) {
  const r = cell * 0.55 * scale;
  const sway = Math.sin(t * 3.2) * 6;
  const pulse = 0.16 + 0.08 * Math.sin(t * 4);
  return (
    <G transform={`translate(${cx} ${cy})`}>
      <Circle r={r * 1.1} fill={glowColor} opacity={pulse} />
      <G transform={`scale(${r}) rotate(${sway} 0 0.8)`}>
        <Path d={STRAND} fill={dark} transform="rotate(-24 0 0.8) scale(0.86)" />
        <Path d={STRAND} fill={dark} transform="rotate(24 0 0.8) scale(0.84)" />
        <Path d={STRAND} fill={color} />
        <Path d={SHINE} stroke={light} strokeWidth={0.09} strokeLinecap="round" fill="none" />
        <Ellipse cy={0.8} rx={0.26} ry={0.1} fill={dark} />
      </G>
    </G>
  );
}

// Tăietorul de păr, desenat cu lama în sus; se rotește după direcție
function Clipper({ cx, cy, cell, angle, buzz }) {
  const c = cell * 1.05;
  const jit = buzz ? Math.sin(buzz * 90) * cell * 0.03 : 0;
  const teeth = [];
  for (let i = 0; i < 7; i++) {
    const x = -c * 0.33 + (i * c * 0.66) / 6;
    teeth.push(<Line key={i} x1={x} y1={-c * 0.46} x2={x} y2={-c * 0.56} stroke="#ece7dd" strokeWidth={Math.max(1, c * 0.045)} strokeLinecap="round" />);
  }
  return (
    <G transform={`translate(${cx + jit} ${cy}) rotate(${angle})`}>
      <Rect x={-c * 0.29} y={-c * 0.08} width={c * 0.68} height={c * 0.72} rx={c * 0.2} fill="#000" opacity={0.35} />
      <Rect x={-c * 0.34} y={-c * 0.2} width={c * 0.68} height={c * 0.72} rx={c * 0.2} fill="#24292e" stroke="#3b444c" strokeWidth={Math.max(1, c * 0.04)} />
      <Rect x={-c * 0.22} y={-c * 0.05} width={c * 0.1} height={c * 0.45} rx={c * 0.05} fill="#30383f" />
      <Rect x={-c * 0.4} y={-c * 0.48} width={c * 0.8} height={c * 0.3} rx={c * 0.07} fill={BRASS} stroke="#a8844a" strokeWidth={Math.max(1, c * 0.03)} />
      <Rect x={-c * 0.36} y={-c * 0.44} width={c * 0.72} height={c * 0.06} rx={c * 0.03} fill="#f0dcb0" opacity={0.7} />
      {teeth}
      <Circle cx={0} cy={c * 0.24} r={c * 0.07} fill={C.neon} opacity={0.95} />
    </G>
  );
}

// Particule: fire de păr tăiat care cad, sau scântei aurii
function burst(list, x, y, n, kind) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 60 + Math.random() * 160;
    list.push({
      kind,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 60,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 12,
      len: 4 + Math.random() * 7,
      life: 1,
      color: kind === 'gold' ? (Math.random() < 0.5 ? GOLD : '#fff3d1') : Math.random() < 0.5 ? HAIR : HAIR_LIGHT,
    });
  }
  while (list.length > 120) list.shift();
}

function updateParticles(list, dt) {
  for (const p of list) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 520 * dt;
    p.vx *= 0.985;
    p.rot += p.vr * dt;
    p.life -= dt * (p.kind === 'gold' ? 1.4 : 1.1);
  }
  for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);
}

const ANGLE = { up: 0, right: 90, down: 180, left: 270 };

export default function HairSnake({ onExit }) {
  const screen = useWindowDimensions();
  const [area, setArea] = useState({ width: 0, height: 0 });
  const aw = area.width || screen.width;
  const ah = area.height || screen.height - 140;
  const cell = Math.max(12, Math.floor(Math.min((aw - 20) / E.COLS, (ah - 16) / E.ROWS)));
  const boardW = cell * E.COLS;
  const boardH = cell * E.ROWS;
  const cellRef = useRef(cell);
  cellRef.current = cell; // bucla de joc citește mereu mărimea curentă

  const gameRef = useRef(null);
  if (!gameRef.current) gameRef.current = E.newGame(Date.now());
  const particles = useRef([]);
  const clock = useRef(0);
  const angle = useRef(0);
  const shake = useRef(0);
  const flash = useRef(0);
  const bump = useRef(0);
  const toast = useRef({ text: '', life: 0 });
  const bestRef = useRef(0);
  const pending = useRef(null);
  const periodRef = useRef('week');
  const lastRestart = useRef(0);
  const [, setFrame] = useState(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [submitState, setSubmitState] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [nameError, setNameError] = useState('');
  const [board, setBoard] = useState([]);
  const [boardPeriod, setBoardPeriod] = useState('week');
  const [boardError, setBoardError] = useState('');

  useEffect(() => {
    loadSounds();
    AsyncStorage.getItem(BEST_KEY).then((v) => { bestRef.current = Number(v) || 0; setBest(bestRef.current); }).catch(() => {});
    flushPending(snakeSubmit).catch(() => {});
  }, []);

  // ieșirea din aplicație (apel, notificare) pune jocul pe pauză
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') E.pause(gameRef.current);
    });
    return () => sub.remove();
  }, []);

  // bucla de joc, la ritmul ecranului
  useEffect(() => {
    let raf;
    let alive = true;
    let last = Date.now();
    const loop = () => {
      if (!alive) return;
      const now = Date.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock.current += dt;
      const g = gameRef.current;
      const events = E.step(g, dt);
      for (const ev of events) onEvent(ev, g);
      updateParticles(particles.current, dt);
      // rotirea tăietorului spre direcția curentă, lin (pe drumul cel mai scurt)
      const target = ANGLE[g.dir];
      let diff = ((target - angle.current + 540) % 360) - 180;
      angle.current += diff * Math.min(1, dt * 18);
      shake.current = Math.max(0, shake.current - dt);
      flash.current = Math.max(0, flash.current - dt * 2.5);
      bump.current = Math.max(0, bump.current - dt * 4);
      toast.current.life = Math.max(0, toast.current.life - dt);
      const animating = g.status === 'playing' || g.status === 'ready' || particles.current.length || shake.current || flash.current || toast.current.life;
      if (animating) setFrame((f) => (f + 1) % 100000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, []);

  // taste pe web: săgeți / WASD, Space sau P = pauză, Enter = din nou
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
    const onKey = (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      const g = gameRef.current;
      if (keys[e.code]) {
        e.preventDefault();
        doTurn(keys[e.code]);
      } else if (e.code === 'Space' || e.code === 'KeyP') {
        e.preventDefault();
        togglePause();
      } else if (e.code === 'Enter' && g.status === 'over') restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // glisare: fiecare 18 px într-o direcție = o întoarcere; poți face mai multe întoarceri într-un singur gest
  const origin = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        origin.current = { x: 0, y: 0 };
        moved.current = false;
      },
      onPanResponderMove: (_, gs) => {
        const dx = gs.dx - origin.current.x;
        const dy = gs.dy - origin.current.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
        const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        doTurn(d);
        moved.current = true;
        origin.current = { x: gs.dx, y: gs.dy };
      },
      onPanResponderRelease: () => {
        // atingere fără glisare la început: pornește în direcția curentă
        if (!moved.current && gameRef.current.status === 'ready' && Date.now() - lastRestart.current > 250) {
          E.start(gameRef.current);
          tap(() => Haptics.selectionAsync());
        }
      },
    })
  ).current;

  function doTurn(d) {
    const g = gameRef.current;
    if (Date.now() - lastRestart.current < 250) return;
    if (E.turn(g, d)) tap(() => Haptics.selectionAsync());
  }

  function togglePause() {
    const g = gameRef.current;
    if (g.status === 'playing') {
      E.pause(g);
      tap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    } else if (g.status === 'paused') {
      E.resume(g);
    }
    setFrame((f) => f + 1);
  }

  function headPx(g) {
    const c = cellRef.current;
    const q = E.segmentAt(g, 0, E.progress(g));
    return { x: (q.x + 0.5) * c, y: (q.y + 0.5) * c };
  }

  function onEvent(ev, g) {
    if (ev === 'eat') {
      play('cut');
      tap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      const h = headPx(g);
      burst(particles.current, h.x, h.y, 14, 'hair');
      bump.current = 1;
    } else if (ev === 'gold') {
      play('combo');
      tap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
      const h = headPx(g);
      burst(particles.current, h.x, h.y, 26, 'gold');
      bump.current = 1;
      toast.current = { text: `+${E.GOLD_POINTS} SMOC AURIU`, life: 1.1 };
    } else if (ev === 'faster') {
      play('good');
      toast.current = { text: 'MAI REPEDE', life: 1 };
      tap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    } else if (ev === 'die' || ev === 'win') {
      if (ev === 'die') {
        play('miss');
        tap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
        shake.current = 0.4;
        flash.current = 1;
        const h = headPx(g);
        burst(particles.current, h.x, h.y, 30, 'hair');
      } else {
        play('combo');
        tap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
      }
      finish(g);
    }
  }

  function finish(g) {
    const sc = E.score(g);
    if (sc > bestRef.current) {
      bestRef.current = sc;
      setBest(sc);
      setNewBest(true);
      AsyncStorage.setItem(BEST_KEY, String(sc)).catch(() => {});
    } else {
      setNewBest(false);
    }
    sendScore(sc, g);
  }

  // Scorul merge la clasament dacă ești conectat și ai acceptat clasamentul. Fără internet, rămâne salvat.
  async function sendScore(sc, g) {
    pending.current = {
      client_id: newClientId(),
      score: sc,
      tufts: g.tufts,
      golden: g.golden,
      duration_ms: Math.max(1000, Math.round(g.t * 1000)),
    };
    if (sc < 1) {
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
      // fără internet: îl păstrăm pentru mai târziu (se trimite doar dacă ești conectat și în clasament)
      await addPending(pending.current).catch(() => {});
      setSubmitState('error');
    }
    refreshBoard(periodRef.current);
  }

  async function submitPending() {
    const p = pending.current;
    if (!p) return;
    setSubmitState('sending');
    try {
      const res = await snakeSubmit(p);
      const map = { accepted: 'ok', duplicate: 'duplicate', not_opted_in: 'notopted', auth_required: 'guest', rate_limited: 'error' };
      setSubmitState(map[res?.status] || 'error');
      if (res?.status === 'rate_limited') await addPending(p);
    } catch (e) {
      setSubmitState('error');
      if (e?.code !== '22023') await addPending(p);
    }
    refreshBoard(periodRef.current);
  }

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

  async function refreshBoard(period) {
    try {
      const session = await getSession();
      if (!session) {
        setBoard([]);
        setBoardError('guest');
        return;
      }
      setBoard(await snakeLeaderboard({ period, limit: 5 }));
      setBoardError('');
    } catch (e) {
      setBoardError('error');
    }
  }

  function changePeriod(p) {
    periodRef.current = p;
    setBoardPeriod(p);
    refreshBoard(p);
  }

  function restart() {
    gameRef.current = E.restart(gameRef.current);
    particles.current = [];
    angle.current = 0;
    shake.current = 0;
    flash.current = 0;
    pending.current = null;
    lastRestart.current = Date.now();
    setNewBest(false);
    setSubmitState(null);
    setNameInput('');
    setNameError('');
    setFrame((f) => f + 1);
  }

  const g = gameRef.current;
  const t = clock.current;
  const p = E.progress(g);

  // dâra de păr: de la coadă la cap, prin pozițiile interpolate
  let d = '';
  for (let i = g.snake.length - 1; i >= 0; i--) {
    const s = E.segmentAt(g, i, p);
    d += `${i === g.snake.length - 1 ? 'M' : 'L'}${((s.x + 0.5) * cell).toFixed(1)} ${((s.y + 0.5) * cell).toFixed(1)} `;
  }
  const head = headPx(g);
  const flow = -((g.tufts * 3 + g.t * 6) % 10) * cell * 0.06;
  const shakeX = shake.current ? (Math.random() - 0.5) * 10 * shake.current : 0;
  const shakeY = shake.current ? (Math.random() - 0.5) * 10 * shake.current : 0;
  const level = Math.round((E.STEP_START - E.stepFor(g.tufts)) / E.STEP_DROP / 5) + 1;
  const sc = E.score(g);

  return (
    <View style={styles.root}>
      {/* bara de sus: ieșire, scor, pauză */}
      <View style={styles.top}>
        <Pressable style={styles.btn} onPress={onExit} hitSlop={10}>
          <Text style={styles.btnText}>‹ ARCADE</Text>
        </Pressable>
        <View style={styles.scoreBox} pointerEvents="none">
          <Text style={[styles.score, { transform: [{ scale: 1 + bump.current * 0.18 }] }]}>{sc}</Text>
          <Text style={styles.sub}>RECORD {Math.max(best, sc)} · VITEZA {level}</Text>
        </View>
        <Pressable
          style={[styles.btn, styles.pauseBtn, g.status !== 'playing' && g.status !== 'paused' && { opacity: 0.35 }]}
          onPress={togglePause}
          disabled={g.status !== 'playing' && g.status !== 'paused'}
          hitSlop={10}
        >
          <Text style={styles.btnText}>{g.status === 'paused' ? '▶' : 'II'}</Text>
        </Pressable>
      </View>

      <View style={styles.area} onLayout={(e) => setArea(e.nativeEvent.layout)} {...pan.panHandlers}>
        <View style={[styles.board, { width: boardW + 4, height: boardH + 4, transform: [{ translateX: shakeX }, { translateY: shakeY }] }, glow(BRASS, 8)]}>
          <View style={{ width: boardW, height: boardH }}>
            <Floor cell={cell} />
            <Svg width={boardW} height={boardH} style={StyleSheet.absoluteFill}>
              {g.food && <Tuft cx={(g.food.x + 0.5) * cell} cy={(g.food.y + 0.5) * cell} cell={cell} t={t} color="#b07a43" light="#e0b07a" dark={HAIR} glowColor={HAIR_LIGHT} />}
              {g.gold && (
                <G>
                  <Circle
                    cx={(g.gold.x + 0.5) * cell}
                    cy={(g.gold.y + 0.5) * cell}
                    r={cell * 0.78}
                    stroke={GOLD}
                    strokeWidth={2}
                    fill="none"
                    strokeDasharray={`${(2 * Math.PI * cell * 0.78 * Math.max(0, g.gold.ttl)) / E.GOLD_TTL} 999`}
                    transform={`rotate(-90 ${(g.gold.x + 0.5) * cell} ${(g.gold.y + 0.5) * cell})`}
                    opacity={g.gold.ttl < 1.5 ? 0.4 + 0.6 * Math.abs(Math.sin(t * 10)) : 0.9}
                  />
                  <Tuft cx={(g.gold.x + 0.5) * cell} cy={(g.gold.y + 0.5) * cell} cell={cell} t={t + 1} color="#dcb45e" light="#fff0bf" dark="#9a7428" glowColor={GOLD} scale={1.15} />
                </G>
              )}

              {/* umbra, apoi șuvița de păr în trei tonuri, cu fire care „curg” */}
              <G transform="translate(1.5 2.5)">
                <Path d={d} stroke="#000" strokeOpacity={0.35} strokeWidth={cell * 0.74} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </G>
              <Path d={d} stroke={HAIR_DARK} strokeWidth={cell * 0.72} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d={d} stroke={HAIR} strokeWidth={cell * 0.48} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path
                d={d}
                stroke={HAIR_LIGHT}
                strokeWidth={Math.max(1, cell * 0.08)}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={`${cell * 0.28} ${cell * 0.32}`}
                strokeDashoffset={flow}
                fill="none"
                opacity={0.9}
              />

              <Clipper cx={head.x} cy={head.y} cell={cell} angle={angle.current} buzz={g.status === 'playing' ? t : 0} />

              {particles.current.map((q, i) =>
                q.kind === 'gold' ? (
                  <Circle key={i} cx={q.x} cy={q.y} r={1.2 + q.life * 2} fill={q.color} opacity={Math.max(0, q.life)} />
                ) : (
                  <Line
                    key={i}
                    x1={q.x - Math.cos(q.rot) * q.len * 0.5}
                    y1={q.y - Math.sin(q.rot) * q.len * 0.5}
                    x2={q.x + Math.cos(q.rot) * q.len * 0.5}
                    y2={q.y + Math.sin(q.rot) * q.len * 0.5}
                    stroke={q.color}
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    opacity={Math.max(0, q.life)}
                  />
                )
              )}
            </Svg>

            {flash.current > 0 && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: C.danger, opacity: flash.current * 0.35 }]} />}

            {toast.current.life > 0 && (
              <View pointerEvents="none" style={[styles.toast, { opacity: Math.min(1, toast.current.life * 2), transform: [{ translateY: -(1 - toast.current.life) * 18 }] }]}>
                <Text style={styles.toastText}>{toast.current.text}</Text>
              </View>
            )}

            {g.status === 'ready' && (
              <View pointerEvents="none" style={styles.hint}>
                <Text style={styles.hintTitle}>GLISEAZĂ CA SĂ PORNEȘTI</Text>
                <Text style={styles.hintText}>Strânge smocurile de păr. Nu atinge marginile și nici dâra din spate.</Text>
                {Platform.OS === 'web' && <Text style={styles.hintKeys}>Săgeți sau WASD · Space = pauză</Text>}
              </View>
            )}
          </View>
        </View>
      </View>

      {g.status === 'paused' && (
        <FadeIn style={styles.over}>
          <View style={styles.overInner}>
            <View style={[styles.overCard, glow(C.neon, 10)]}>
              <Text style={styles.overKicker}>// PAUZĂ</Text>
              <Text style={styles.overScore}>{sc}</Text>
              <Text style={styles.overBest}>{g.tufts} smocuri · {g.golden} aurii</Text>
              <View style={{ marginTop: 14, alignSelf: 'stretch' }}>
                <NeonButton title="CONTINUĂ" onPress={togglePause} color={C.neon} />
              </View>
              <View style={{ marginTop: 8, alignSelf: 'stretch' }}>
                <NeonButton title="DE LA ÎNCEPUT" onPress={restart} color={C.muted} />
              </View>
              <Pressable onPress={onExit} style={styles.linkBtn}>
                <Text style={styles.linkText}>IEȘI DIN JOC</Text>
              </Pressable>
            </View>
          </View>
        </FadeIn>
      )}

      {g.status === 'over' && (
        <FadeIn style={styles.over}>
          <ScrollView style={styles.overScroll} contentContainerStyle={styles.overInner} keyboardShouldPersistTaps="handled">
            <View style={[styles.overCard, glow(C.neon, 10)]}>
              <Text style={styles.overKicker}>{g.win ? '// TABLĂ PLINĂ' : '// FINAL'}</Text>
              <Text style={styles.overScore}>{sc}</Text>
              <Text style={styles.overBest}>{g.tufts} smocuri · {g.golden} aurii</Text>
              <Text style={styles.overBest}>{newBest ? 'RECORD NOU' : `Record personal: ${Math.max(best, sc)}`}</Text>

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
                    {PERIODS.map((x) => (
                      <Pressable key={x.key} onPress={() => changePeriod(x.key)} style={[styles.periodTab, boardPeriod === x.key && styles.periodOn]}>
                        <Text style={[styles.periodText, boardPeriod === x.key && { color: C.neon }]}>{x.label}</Text>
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
              <Pressable onPress={onExit} style={styles.linkBtn}>
                <Text style={styles.linkText}>ÎNAPOI LA ARCADE</Text>
              </Pressable>
              {Platform.OS === 'web' ? <Text style={styles.overHint}>Enter = din nou</Text> : null}
            </View>
          </ScrollView>
        </FadeIn>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 },
  btn: { minWidth: 44, height: 34, paddingHorizontal: 10, borderWidth: 1, borderColor: C.border, borderRadius: 6, backgroundColor: 'rgba(10,12,14,0.8)', alignItems: 'center', justifyContent: 'center' },
  pauseBtn: { minWidth: 80 },
  btnText: { color: C.text, fontFamily: F.mono, fontSize: 12, letterSpacing: 1 },
  scoreBox: { alignItems: 'center', flex: 1 },
  score: { color: C.text, fontFamily: F.display, fontSize: 40, lineHeight: 44, textShadowColor: BRASS, textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
  sub: { color: C.muted, fontFamily: F.mono, fontSize: 10, letterSpacing: 1.2 },
  area: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 8 },
  board: { borderWidth: 2, borderColor: BRASS, borderRadius: 6, overflow: 'hidden', backgroundColor: '#141618' },
  toast: { position: 'absolute', top: '38%', left: 0, right: 0, alignItems: 'center' },
  toastText: { color: GOLD, fontFamily: F.display, fontSize: 26, letterSpacing: 2, textShadowColor: '#000', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  hint: { position: 'absolute', top: '22%', left: 18, right: 18, alignItems: 'center', backgroundColor: 'rgba(10,12,14,0.72)', borderRadius: 8, borderWidth: 1, borderColor: C.border, paddingVertical: 14, paddingHorizontal: 12 },
  hintTitle: { color: C.neon, fontFamily: F.display, fontSize: 24, letterSpacing: 1.5, textAlign: 'center' },
  hintText: { color: C.muted, fontFamily: F.body, fontSize: 14, marginTop: 6, textAlign: 'center', lineHeight: 20 },
  hintKeys: { color: BRASS, fontFamily: F.mono, fontSize: 11, marginTop: 8, letterSpacing: 1 },
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(5,6,7,0.72)' },
  overScroll: { flex: 1 },
  overInner: { flexGrow: 1, flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  overCard: { borderWidth: 1, borderColor: C.neon, borderRadius: 8, padding: 18, backgroundColor: '#0e1210', alignItems: 'center', width: 290 },
  overKicker: { color: C.neon, fontFamily: F.mono, fontSize: 11, letterSpacing: 2 },
  overScore: { color: C.text, fontFamily: F.display, fontSize: 84, lineHeight: 84, marginTop: 6 },
  overBest: { color: C.muted, fontFamily: F.mono, fontSize: 12, letterSpacing: 1, marginTop: 4 },
  overHint: { color: C.muted, fontFamily: F.mono, fontSize: 10, marginTop: 8 },
  submitText: { color: C.muted, fontFamily: F.body, fontSize: 12, marginTop: 8, textAlign: 'center' },
  nameBox: { alignSelf: 'stretch', marginTop: 10 },
  nameInput: { borderWidth: 1, borderColor: C.border, borderRadius: 4, padding: 10, marginTop: 8, color: C.text, fontFamily: F.body, fontSize: 16, backgroundColor: C.surface },
  errText: { color: C.pink, fontFamily: F.body, fontSize: 12, marginTop: 6, textAlign: 'center' },
  periodRow: { flexDirection: 'row', marginTop: 12, gap: 6 },
  periodTab: { flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: 4, paddingVertical: 5, alignItems: 'center' },
  periodOn: { borderColor: C.neon },
  periodText: { color: C.muted, fontFamily: F.mono, fontSize: 10, letterSpacing: 1 },
  boardRow: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginTop: 6 },
  boardText: { color: C.text, fontFamily: F.mono, fontSize: 12 },
  linkBtn: { paddingVertical: 10, marginTop: 4 },
  linkText: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5 },
});
