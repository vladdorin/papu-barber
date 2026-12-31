import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CG as C, F, FadeIn, NeonButton, glow } from '../../ui';
import { arcadeMyProfile, arcadeSetProfile, getSession, runLeaderboard, runSubmit } from '../../api';
import { newClientId } from '../store';
import { loadSounds, play } from '../sound';
import * as E from './engine';
import { addPending, flushPending } from './pending';

const BEST_KEY = 'papu-run-best-v1';
const PERIODS = [
  { key: 'week', label: 'Săpt.' },
  { key: 'month', label: 'Lună' },
  { key: 'all', label: 'Total' },
];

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

// ── Fundal: straturi cu paralaxă. Fiecare strat e desenat o singură dată; mișcarea e o translație. ──
const WALL_W = E.W + 240;
const BgWall = React.memo(function BgWall() {
  const lines = [];
  for (let x = 0; x <= WALL_W; x += 36) lines.push(<Line key={`v${x}`} x1={x} y1={0} x2={x} y2={E.GROUND_Y} stroke="#15191d" strokeWidth={1} />);
  for (let y = 0; y < E.GROUND_Y; y += 36) lines.push(<Line key={`h${y}`} x1={0} y1={y} x2={WALL_W} y2={y} stroke="#15191d" strokeWidth={1} />);
  const mirrors = [];
  for (let x = 0; x <= WALL_W; x += 180) {
    mirrors.push(<Rect key={`m${x}`} x={x + 30} y={120} width={100} height={150} rx={6} fill="#0f1215" stroke="#1d2328" strokeWidth={2} />);
  }
  return <Svg width={WALL_W} height={E.GROUND_Y}>{lines}{mirrors}</Svg>;
});

const BgFloor = React.memo(function BgFloor() {
  const cells = [];
  for (let x = 0; x <= E.W + 96; x += 48) {
    for (let y = 0; y < E.H - E.GROUND_Y; y += 24) {
      const dark = ((x / 48) + (y / 24)) % 2 === 0;
      cells.push(<Rect key={`c${x}-${y}`} x={x} y={y} width={48} height={24} fill={dark ? '#0b0d0f' : '#0e1114'} />);
    }
  }
  return <Svg width={E.W + 96} height={E.H - E.GROUND_Y}>{cells}</Svg>;
});

const LINES_P = 300; // perioada liniilor de viteză
const SpeedLines = React.memo(function SpeedLines() {
  const ls = [];
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 14; i++) {
      const y = 40 + ((i * 97) % (E.GROUND_Y - 60));
      const x = (i * 53) % LINES_P + j * LINES_P;
      ls.push(<Line key={`l${j}-${i}`} x1={x} y1={y} x2={x + 46} y2={y} stroke="#3a434c" strokeWidth={1.2} />);
    }
  }
  return <Svg width={LINES_P * 2 + E.W} height={E.GROUND_Y}>{ls}</Svg>;
});

function Background({ dist, speed, intensity }) {
  const wall = -((dist * 0.12) % 180);
  const floor = -((dist) % 96);
  const lineShift = -((dist * 1.2) % LINES_P);
  return (
    <>
      <View pointerEvents="none" style={[styles.layer, { left: 0, top: 0, width: WALL_W, transform: [{ translateX: wall }] }]}>
        <BgWall />
      </View>
      <View pointerEvents="none" style={[styles.layer, { left: 0, top: E.GROUND_Y, width: E.W + 96, height: E.H - E.GROUND_Y, transform: [{ translateX: floor }] }]}>
        <BgFloor />
      </View>
      {speed > 330 && (
        <View pointerEvents="none" style={[styles.layer, { left: 0, top: 0, width: LINES_P * 2 + E.W, height: E.GROUND_Y, opacity: Math.min(0.35, (speed - 330) / 100), transform: [{ translateX: lineShift }] }]}>
          <SpeedLines />
        </View>
      )}
      {/* intensitatea crește cu scorul: un strat de neon peste fundal */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: C.neon, opacity: 0.02 + 0.07 * intensity }]} />
    </>
  );
}

// ── Personajul: Papu, desen animat după poza lui. Aleargă cu tăietorul în mână. ──
const SKIN = '#c99a72';
const SKIN_DARK = '#8a6247';
const HAIR = '#4b3121';
const BEARD = '#3a2716';
const SHIRT = '#101315';

function PapuHead({ cx, cy, r, blink }) {
  return (
    <G>
      <Circle cx={cx} cy={cy} r={r} fill={SKIN} stroke={SKIN_DARK} strokeWidth={1} />
      {/* păr șaten, ondulat, pe frunte */}
      <Circle cx={cx - 5} cy={cy - 6} r={3.2} fill={HAIR} />
      <Circle cx={cx} cy={cy - 8} r={3.4} fill={HAIR} />
      <Circle cx={cx + 5} cy={cy - 6} r={3.2} fill={HAIR} />
      {/* barbă scurtă */}
      <Path d={`M${cx - 7} ${cy + 2} Q${cx} ${cy + 13} ${cx + 7} ${cy + 2} Q${cx + 4} ${cy + 6} ${cx} ${cy + 6} Q${cx - 4} ${cy + 6} ${cx - 7} ${cy + 2} Z`} fill={BEARD} opacity={0.9} />
      {/* ochelari cu ramă metalică */}
      <Rect x={cx - 8} y={cy - 3} width={7} height={5} rx={2.5} fill="none" stroke="#c9ced6" strokeWidth={1.2} />
      <Rect x={cx + 1} y={cy - 3} width={7} height={5} rx={2.5} fill="none" stroke="#c9ced6" strokeWidth={1.2} />
      <Line x1={cx - 1} y1={cy - 1} x2={cx + 1} y2={cy - 1} stroke="#c9ced6" strokeWidth={1.2} />
      {/* ochi, care clipesc */}
      <Rect x={cx - 5.5} y={blink ? cy - 0.6 : cy - 1.8} width={2} height={blink ? 1 : 2.6} rx={1} fill="#111" />
      <Rect x={cx + 3.5} y={blink ? cy - 0.6 : cy - 1.8} width={2} height={blink ? 1 : 2.6} rx={1} fill="#111" />
      <Line x1={cx - 3} y1={cy + 6} x2={cx + 3} y2={cy + 6} stroke={BEARD} strokeWidth={1.2} strokeLinecap="round" />
    </G>
  );
}

function Runner({ s, box, t }) {
  const sliding = s.sliding > 0;
  const airborne = s.lift > 0;
  const blink = t % 3.2 < 0.12;
  const phase = s.dist / 42;
  const f = airborne ? 0 : Math.sin(phase) * 7;
  const arm = airborne ? 0 : Math.cos(phase) * 4;
  if (sliding) {
    return (
      <View style={{ position: 'absolute', left: box.x - 6, top: box.y - 6 }} pointerEvents="none">
        <Svg width={50} height={30}>
          <Line x1={12} y1={22} x2={8 + f * 0.3} y2={28} stroke={SHIRT} strokeWidth={4} strokeLinecap="round" />
          <Line x1={22} y1={22} x2={26 - f * 0.3} y2={28} stroke={SHIRT} strokeWidth={4} strokeLinecap="round" />
          <Rect x={2} y={11} width={28} height={13} rx={6} fill={SHIRT} stroke={C.neon} strokeWidth={1.4} />
          <PapuHead cx={36} cy={12} r={8} blink={blink} />
          <Rect x={44} y={14} width={5} height={4} fill={C.text} />
          <Rect x={45} y={16} width={6} height={2} rx={1} fill={C.neon} />
        </Svg>
      </View>
    );
  }
  return (
    <View style={{ position: 'absolute', left: box.x - 6, top: box.y - 4 }} pointerEvents="none">
      <Svg width={50} height={56}>
        {/* picioare */}
        <Line x1={18} y1={40} x2={18 + f} y2={airborne ? 46 : 52} stroke={C.text} strokeWidth={3.5} strokeLinecap="round" />
        <Line x1={24} y1={40} x2={24 - f} y2={airborne ? 42 : 52} stroke={C.text} strokeWidth={3.5} strokeLinecap="round" />
        {/* brațul din spate */}
        <Line x1={12} y1={26} x2={6 - arm} y2={34} stroke={SHIRT} strokeWidth={4} strokeLinecap="round" />
        {/* trunchiul: tricou negru cu contur neon */}
        <Rect x={9} y={22} width={22} height={19} rx={6} fill={SHIRT} stroke={C.neon} strokeWidth={1.4} />
        {/* brațul din față, cu tăietorul */}
        <Line x1={28} y1={26} x2={36 + arm} y2={31} stroke={SHIRT} strokeWidth={4} strokeLinecap="round" />
        <Rect x={34 + arm} y={28} width={10} height={6} rx={2} fill="#1d2328" stroke={C.neon} strokeWidth={1} />
        <Rect x={43 + arm} y={29} width={4} height={4} fill={C.neon} />
        <PapuHead cx={20} cy={12} r={9} blink={blink} />
      </Svg>
    </View>
  );
}

function ObstacleArt({ o, box }) {
  const style = { position: 'absolute', left: box.x, top: box.y };
  if (o.type === 'comb') {
    return (
      <View style={style} pointerEvents="none">
        <Svg width={22} height={30}>
          <Rect x={1} y={1} width={20} height={16} rx={3} fill="#0b0d0f" stroke={C.neon} strokeWidth={1.6} />
          {[3, 7, 11, 15, 19].map((x) => <Line key={x} x1={x} y1={17} x2={x} y2={29} stroke={C.neon} strokeWidth={2} />)}
        </Svg>
      </View>
    );
  }
  if (o.type === 'shampoo') {
    return (
      <View style={style} pointerEvents="none">
        <Svg width={24} height={44}>
          <Rect x={3} y={12} width={18} height={32} rx={5} fill="#0b0d0f" stroke={C.neon} strokeWidth={1.6} />
          <Rect x={7} y={4} width={10} height={8} rx={2} fill={C.text} />
          <Rect x={6} y={22} width={12} height={10} fill={C.neon} opacity={0.8} />
        </Svg>
      </View>
    );
  }
  if (o.type === 'product') {
    return (
      <View style={style} pointerEvents="none">
        <Svg width={28} height={36}>
          <Rect x={2} y={10} width={24} height={26} rx={4} fill="#0b0d0f" stroke={C.neon} strokeWidth={1.6} />
          <Rect x={0} y={4} width={28} height={7} rx={2} fill="#cfd6dc" />
          <Line x1={6} y1={22} x2={22} y2={22} stroke={C.neon} strokeWidth={2} />
        </Svg>
      </View>
    );
  }
  if (o.type === 'dryer') {
    return (
      <View style={style} pointerEvents="none">
        <Svg width={30} height={34}>
          <Rect x={0} y={4} width={20} height={20} rx={9} fill="#0b0d0f" stroke={C.neon} strokeWidth={1.6} />
          <Rect x={18} y={12} width={12} height={8} rx={2} fill="#1d2328" stroke={C.neon} strokeWidth={1.4} />
          <Rect x={8} y={24} width={6} height={10} rx={2} fill={C.text} />
        </Svg>
      </View>
    );
  }
  if (o.type === 'spray') {
    return (
      <View style={style} pointerEvents="none">
        <Svg width={20} height={58}>
          <Rect x={4} y={18} width={12} height={38} rx={3} fill="#0b0d0f" stroke={C.neon} strokeWidth={1.6} />
          <Rect x={6} y={10} width={8} height={8} fill={C.text} />
          <Rect x={7} y={0} width={6} height={10} rx={2} fill="#cfd6dc" />
          <Line x1={4} y1={32} x2={16} y2={32} stroke={C.neon} strokeWidth={2} />
        </Svg>
      </View>
    );
  }
  if (o.type === 'bowl') {
    return (
      <View style={style} pointerEvents="none">
        <Svg width={36} height={22}>
          <Path d="M2 2 H34 Q34 20 18 20 Q2 20 2 2 Z" fill="#0b0d0f" stroke={C.neon} strokeWidth={1.6} />
          <Rect x={8} y={6} width={20} height={4} rx={2} fill={C.neon} opacity={0.8} />
        </Svg>
      </View>
    );
  }
  if (o.type === 'chair') {
    return (
      <View style={style} pointerEvents="none">
        <Svg width={56} height={40}>
          <Rect x={30} y={0} width={10} height={30} rx={4} fill="#0b0d0f" stroke={C.neon} strokeWidth={1.6} />
          <Rect x={0} y={22} width={40} height={10} rx={4} fill="#0b0d0f" stroke={C.neon} strokeWidth={1.6} />
          <Rect x={18} y={32} width={6} height={8} fill="#1d2328" />
          <Line x1={6} y1={38} x2={48} y2={38} stroke={C.neon} strokeWidth={3} />
          <Circle cx={12} cy={37} r={2.5} fill={C.text} />
        </Svg>
      </View>
    );
  }
  // raft suspendat: se alunecă pe sub el
  return (
    <View style={style} pointerEvents="none">
      <Svg width={64} height={90}>
        <Line x1={12} y1={0} x2={12} y2={4} stroke={C.muted} strokeWidth={2} />
        <Line x1={52} y1={0} x2={52} y2={4} stroke={C.muted} strokeWidth={2} />
        <Rect x={1} y={4} width={62} height={84} rx={4} fill="#0b0d0f" stroke={C.neon} strokeWidth={2} />
        <Line x1={4} y1={30} x2={60} y2={30} stroke={C.neon} strokeWidth={1.5} />
        <Line x1={4} y1={60} x2={60} y2={60} stroke={C.neon} strokeWidth={1.5} />
        <Rect x={8} y={12} width={10} height={14} rx={2} fill={C.text} />
        <Rect x={26} y={14} width={10} height={12} rx={2} fill={C.neon} opacity={0.8} />
        <Rect x={44} y={10} width={12} height={16} rx={3} fill="#cfd6dc" />
        <Rect x={8} y={38} width={48} height={14} rx={2} fill="#1d2328" />
        <Rect x={10} y={68} width={12} height={14} rx={2} fill={C.text} />
        <Rect x={30} y={70} width={24} height={12} rx={2} fill={C.neon} opacity={0.7} />
      </Svg>
    </View>
  );
}

// Monedă aurie, mai mare și cu un halou, ca să se vadă clar pe telefon
function CoinArt({ x, y }) {
  return (
    <View style={{ position: 'absolute', left: x - 12, top: y - 12 }} pointerEvents="none">
      <Svg width={24} height={24}>
        <Circle cx={12} cy={12} r={11.5} fill="#f5c542" opacity={0.25} />
        <Circle cx={12} cy={12} r={9} fill="#f5c542" stroke="#fff4b0" strokeWidth={2} />
        <Circle cx={12} cy={12} r={4} fill="#fff2c2" />
      </Svg>
    </View>
  );
}

function burst(list, x, y, n) {
  for (let i = 0; i < n; i++) list.push({ x, y, vx: -30 - Math.random() * 90, vy: -Math.random() * 120, life: 1 });
  while (list.length > 80) list.shift();
}

function updateParticles(list, dt) {
  for (const p of list) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 300 * dt;
    p.life -= dt * 2;
  }
  for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);
}

// ── Ecranul jocului ──
export default function PapuRun({ onExit }) {
  const screen = useWindowDimensions();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const width = box.width || screen.width;
  const height = box.height || screen.height;
  const scale = Math.min(width / E.W, height / E.H);
  const gameRef = useRef(null);
  if (!gameRef.current) gameRef.current = E.newRun(Date.now());
  const particles = useRef([]);
  const clock = useRef(0);
  const dustAt = useRef(0);
  const milestone = useRef(0);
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
    flushPending(runSubmit).catch(() => {});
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
        const coinsBefore = g.coinsTaken;
        E.step(g, dt);
        if (g.coinsTaken > coinsBefore) onCoin(g);
        const m = Math.floor(g.dist / 500);
        if (m > milestone.current) {
          milestone.current = m;
          play('combo');
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
        if (g.status === 'over') onCrash(g);
        else if (g.lift === 0 && clock.current - dustAt.current > 0.07) {
          dustAt.current = clock.current;
          burst(particles.current, E.RUN_X + 8, E.GROUND_Y, 1 + Math.floor(Math.min(1, g.dist / 6000) * 2));
        }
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

  // taste pe web (pentru test pe desktop)
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const onKey = (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); tap(); }
      else if (e.code === 'ArrowDown') { e.preventDefault(); slideAction(); }
      else if (e.code === 'Enter' && gameRef.current.status === 'over') restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // atingere: tap = sari; swipe în jos = alunecă
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 28 && gs.dy > Math.abs(gs.dx)) slideAction();
        else if (gs.dy < -18 && Math.abs(gs.dy) > Math.abs(gs.dx)) tap();
        else if (Math.abs(gs.dx) < 14 && Math.abs(gs.dy) < 14) tap();
      },
    })
  ).current;

  function tap() {
    const g = gameRef.current;
    if (g.status === 'over' || Date.now() - lastRestart.current < 300) return;
    if (E.jump(g)) {
      play('cut');
      Haptics.selectionAsync().catch(() => {});
      burst(particles.current, E.RUN_X + 10, E.GROUND_Y - 4, 4);
    }
  }

  function slideAction() {
    const g = gameRef.current;
    if (g.status === 'over' || Date.now() - lastRestart.current < 300) return;
    E.slide(g);
  }

  function onCoin(g) {
    play('good');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    burst(particles.current, E.RUN_X + 14, E.GROUND_Y - 40, 6);
  }

  function onCrash(g) {
    play('miss');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    burst(particles.current, E.RUN_X + 20, E.GROUND_Y - 26, 18);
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

  // Scorul merge la clasament dacă ești conectat și ai acceptat clasamentul. Dacă ai pierdut conexiunea, rămâne salvat.
  async function sendScore(sc, g) {
    pending.current = {
      client_id: newClientId(),
      score: sc,
      distance_m: Math.floor(g.dist / 10),
      coins: g.coinsTaken,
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
      setSubmitState('error');
    }
    refreshBoard(periodRef.current);
  }

  async function submitPending() {
    const p = pending.current;
    if (!p) return;
    setSubmitState('sending');
    try {
      const res = await runSubmit(p);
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
      setBoard(await runLeaderboard({ period, limit: 5 }));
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
    gameRef.current = E.restart(gameRef.current.seed);
    particles.current = [];
    milestone.current = 0;
    pending.current = null;
    lastRestart.current = Date.now();
    setNewBest(false);
    setSubmitState(null);
    setNameInput('');
    setNameError('');
  }

  const g = gameRef.current;
  const worldLeft = (width - E.W) / 2;
  const worldTop = (height - E.H) / 2;
  const speed = E.speedAt(g.dist);
  const intensity = Math.min(1, g.dist / 6000);
  const runBox = E.runnerBox(g);

  return (
    <View style={styles.root} onLayout={(e) => setBox(e.nativeEvent.layout)} {...pan.panHandlers}>
      <View
        pointerEvents="none"
        style={[styles.world, { left: worldLeft, top: worldTop, width: E.W, height: E.H, transform: [{ scale }] }]}
      >
        <View style={styles.sky} />
        <Background dist={g.dist} speed={speed} intensity={intensity} />

        {g.obstacles.map((o, i) => (
          <ObstacleArt key={`o${i}`} o={o} box={E.obstacleBox(g, o)} />
        ))}
        {g.coins.filter((c) => !c.taken).map((c, i) => (
          <CoinArt key={`c${i}`} x={E.screenX(g, c.tx)} y={E.GROUND_Y - c.cy} />
        ))}

        <View style={styles.ground}>
          <View style={styles.groundLine} />
        </View>

        <Runner s={g} box={runBox} t={clock.current} />

        {particles.current.map((p, i) => (
          <View
            key={`s${i}`}
            style={{ position: 'absolute', left: p.x - 2, top: p.y - 2, width: 4, height: 4, borderRadius: 2, backgroundColor: C.neon, opacity: Math.max(0, p.life) }}
          />
        ))}

        <View style={styles.hud}>
          <Text style={styles.score}>{String(Math.floor(g.dist / 10)).padStart(5, '0')}<Text style={styles.unit}> m</Text></Text>
          <Text style={styles.coinHud}>● {g.coinsTaken}</Text>
        </View>

        {g.status === 'ready' && (
          <View style={styles.hint}>
            <Text style={styles.hintTitle}>ATINGE CA SĂ SARI</Text>
            <Text style={styles.hintText}>Atinge ca să sari, din nou în aer ca să sari a doua oară. Trage în jos ca să aluneci pe sub rafturi.</Text>
          </View>
        )}
      </View>

      {g.status === 'over' && (
        <FadeIn style={styles.over}>
          <ScrollView style={styles.overScroll} contentContainerStyle={styles.overInner} keyboardShouldPersistTaps="handled">
            <View style={[styles.overCard, glow(C.neon, 10)]}>
              <Text style={styles.overKicker}>// FINAL</Text>
              <Text style={styles.overScore}>{E.score(g)}</Text>
              <Text style={styles.overBest}>
                {g.coinsTaken} monede · {Math.floor(g.dist / 10)} m
              </Text>
              <Text style={styles.overBest}>{newBest ? 'RECORD NOU' : `Record personal: ${Math.max(best, E.score(g))}`}</Text>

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
              {Platform.OS === 'web' ? <Text style={styles.overHint}>Enter = din nou · ↓ = alunecă · Space = sari</Text> : null}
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, overflow: 'hidden' },
  world: { position: 'absolute', overflow: 'hidden', backgroundColor: C.bg },
  sky: { ...StyleSheet.absoluteFillObject, backgroundColor: C.bg },
  layer: { position: 'absolute', top: 0 },
  ground: { position: 'absolute', left: 0, right: 0, top: E.GROUND_Y, height: E.H - E.GROUND_Y, backgroundColor: '#070809' },
  groundLine: { height: 2, backgroundColor: C.neon, opacity: 0.85 },
  hud: { position: 'absolute', top: 56, left: 0, right: 0, alignItems: 'center' },
  score: { color: C.text, fontFamily: F.display, fontSize: 64, lineHeight: 64, textShadowColor: C.neon, textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
  unit: { fontSize: 22, color: C.muted, fontFamily: F.mono },
  coinHud: { color: '#f5c542', fontFamily: F.mono, fontSize: 13, letterSpacing: 1, marginTop: 4 },
  hint: { position: 'absolute', top: E.H * 0.4, left: 24, right: 24, alignItems: 'center' },
  hintTitle: { color: C.neon, fontFamily: F.display, fontSize: 30, letterSpacing: 1.5, textAlign: 'center' },
  hintText: { color: C.muted, fontFamily: F.body, fontSize: 14, marginTop: 6, textAlign: 'center' },
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(5,6,7,0.7)' },
  overScroll: { flex: 1 },
  overInner: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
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
  exit: { position: 'absolute', top: 16, left: 14, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: C.border, borderRadius: 6, backgroundColor: 'rgba(10,12,14,0.8)' },
  exitText: { color: C.text, fontFamily: F.mono, fontSize: 11, letterSpacing: 1 },
});
