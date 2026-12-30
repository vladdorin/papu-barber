import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { C, Card, Chip, F, FadeIn, NeonButton, PageHead, glow } from '../ui';
import { Confetti } from '../fx';
import { clamp01, loadBest, saveBest, starsFor, starStr } from './common';

// Fade Master: mașina are 4 gărzi (lungimi). Treci peste păr, iar firele se scurtează până la garda aleasă.
// Firele deja mai scurte rămân așa. Scopul e să obții lungimile din ghid, de jos în sus.
const VB_W = 300;
const VB_H = 380;
const CELL = 5; // mărimea unei celule de păr
const CUT_R = 18; // raza mașinuței
const NICK_GAP = 350; // ms între două atingeri greșite pe față

const GUARDS = [
  { label: '#1', len: 0.1 },
  { label: '#2', len: 0.3 },
  { label: '#3', len: 0.5 },
  { label: '#4', len: 0.75 },
];

// Profilul capului, fața spre dreapta
const HEAD =
  'M 150 28 C 222 24 268 80 262 150 L 266 184 L 282 214 L 268 222 L 270 234 L 276 250 L 268 258 ' +
  'L 272 268 C 278 292 262 318 236 322 C 214 326 200 330 186 344 L 182 380 L 40 380 ' +
  'C 30 330 26 262 28 196 C 28 92 80 32 150 28 Z';
const EAR = 'M 176 178 C 196 172 206 190 202 210 C 198 226 180 226 172 214 C 166 204 168 184 176 178 Z';

// Zona părului: elipsă, fără fruntea și fața
function inHair(x, y) {
  if (((x - 146) / 120) ** 2 + ((y - 150) / 132) ** 2 > 1) return false;
  if (x > 228 && y > 100) return false;
  if (x > 205 && y > 150) return false;
  return true;
}

// Fața, unde o atingere e greșeală
function inFace(x, y) {
  if (x > 205 && y > 150 && y < 330) return true;
  if (y > 336 && x > 40 && x < 185) return true;
  return false;
}

// Celulele de păr: un grid de pătrate, centrate
const CELLS = (() => {
  const out = [];
  for (let y = CELL / 2; y < VB_H; y += CELL) {
    for (let x = CELL / 2; x < VB_W; x += CELL) {
      if (inHair(x, y)) out.push({ id: out.length, x, y });
    }
  }
  return out;
})();

const LEVELS = {
  fade: {
    title: 'Fade',
    desc: 'Scurt jos, lung sus. Urci cu garda, de la #1 la #4.',
    time: 45,
    target: (c) => 0.08 + 0.92 * clamp01((250 - c.y) / 140),
  },
  buzz: {
    title: 'Buzz',
    desc: 'Garda #1 peste tot. Uniform și scurt.',
    time: 30,
    target: () => 0.1,
  },
  mohawk: {
    title: 'Mohawk',
    desc: 'Banda din mijloc rămâne înaltă. Restul, aproape ras.',
    time: 35,
    target: (c) => (c.x >= 118 && c.x <= 170 ? 0.75 : 0.08),
  },
};
const LEVEL_KEYS = ['fade', 'buzz', 'mohawk'];

const TARGETS = Object.fromEntries(LEVEL_KEYS.map((k) => [k, Float32Array.from(CELLS, (c) => LEVELS[k].target(c))]));

// Scor: cât de departe e fiecare celulă de lungimea țintă, minus nick-urile
function scoreOf(lens, key, nicks) {
  const tg = TARGETS[key];
  let sum = 0;
  for (let i = 0; i < lens.length; i++) sum += Math.abs(lens[i] - tg[i]);
  const mean = sum / lens.length;
  return Math.max(0, Math.min(100, Math.round(100 - mean * 200 - nicks * 4)));
}

// Opt nuanțe de păr, de la ras (închis) la lung (deschis)
const BUCKETS = 8;
const hex = (n) => n.toString(16).padStart(2, '0');
const LO = [27, 31, 36];
const HI = [163, 172, 182];
const SHADE = Array.from({ length: BUCKETS }, (_, i) =>
  '#' + LO.map((v, k) => hex(Math.round(v + ((HI[k] - v) * i) / (BUCKETS - 1)))).join('')
);

function buildBuckets(lens) {
  const out = Array.from({ length: BUCKETS }, () => '');
  for (const c of CELLS) {
    const b = Math.round(lens[c.id] * (BUCKETS - 1));
    out[b] += `M${c.x - CELL / 2} ${c.y - CELL / 2}h${CELL}v${CELL}h${-CELL}z`;
  }
  return out;
}

export default function FadeMaster({ onExit }) {
  const { width } = useWindowDimensions();
  const W = Math.min(width - 32, 320);
  const SC = W / VB_W;
  const H = VB_H * SC;

  const [stage, setStage] = useState('pick'); // pick | count | play | done
  const [levelKey, setLevelKey] = useState('fade');
  const [guard, setGuard] = useState(0);
  const [count, setCount] = useState(3);
  const [left, setLeft] = useState(0);
  const [tick, setTick] = useState(0);
  const [clip, setClip] = useState(null);
  const [pops, setPops] = useState([]);
  const [live, setLive] = useState({ pct: 0, nicks: 0 });
  const [result, setResult] = useState(null);
  const [best, setBest] = useState({});

  const stageRef = useRef('pick');
  const levelRef = useRef('fade');
  const guardRef = useRef(0);
  const lensRef = useRef(new Float32Array(CELLS.length).fill(1));
  const statsRef = useRef({ nicks: 0, lastNick: 0 });
  const boardRef = useRef(null);
  const originRef = useRef({ x: 0, y: 0 });
  const popId = useRef(0);

  useEffect(() => {
    loadBest().then(setBest);
  }, []);

  function measure() {
    boardRef.current?.measureInWindow((x, y) => {
      originRef.current = { x, y };
    });
  }

  useEffect(() => { measure(); }, [stage, W]);

  const buckets = useMemo(() => buildBuckets(lensRef.current), [tick]);

  function go(s) {
    stageRef.current = s;
    setStage(s);
  }

  function pushPop(txt, x, y, color) {
    const id = ++popId.current;
    setPops((p) => [...p.slice(-4), { id, txt, x, y, color }]);
    setTimeout(() => setPops((p) => p.filter((q) => q.id !== id)), 650);
  }

  function finish() {
    if (stageRef.current !== 'play') return;
    go('done');
    const key = levelRef.current;
    const nicks = statsRef.current.nicks;
    const pct = scoreOf(lensRef.current, key, nicks);
    const stars = starsFor(pct);
    setResult({ pct, stars, nicks });
    saveBest(`fade-${key}`, stars).then(setBest);
    if (stars > 0) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  function start(key) {
    levelRef.current = key;
    lensRef.current = new Float32Array(CELLS.length).fill(1);
    statsRef.current = { nicks: 0, lastNick: 0 };
    setLevelKey(key);
    setTick((t) => t + 1);
    setClip(null);
    setLive({ pct: 0, nicks: 0 });
    setResult(null);
    setLeft(LEVELS[key].time);
    setCount(3);
    go('count');
  }

  // Numărătoare 3, 2, 1, start
  useEffect(() => {
    if (stage !== 'count') return;
    const t = setTimeout(() => {
      if (count > 0) setCount(count - 1);
      else go('play');
    }, count > 0 ? 650 : 450);
    return () => clearTimeout(t);
  }, [stage, count]);

  // Timerul rundei
  useEffect(() => {
    if (stage !== 'play') return;
    const started = Date.now();
    const total = LEVELS[levelRef.current].time * 1000;
    const iv = setInterval(() => {
      const rest = total - (Date.now() - started);
      if (rest <= 0) {
        clearInterval(iv);
        setLeft(0);
        finish();
      } else {
        setLeft(Math.ceil(rest / 1000));
      }
    }, 100);
    return () => clearInterval(iv);
  }, [stage]);

  function handleAt(ax, ay) {
    if (stageRef.current !== 'play') return;
    const sx = (ax - originRef.current.x) / SC;
    const sy = (ay - originRef.current.y) / SC;
    if (sx < -10 || sx > VB_W + 10 || sy < -10 || sy > VB_H + 10) return;

    const cap = GUARDS[guardRef.current].len;
    const lens = lensRef.current;
    const st = statsRef.current;
    const now = Date.now();
    let changed = false;

    for (const c of CELLS) {
      const dx = c.x - sx;
      const dy = c.y - sy;
      if (dx * dx + dy * dy > CUT_R * CUT_R) continue;
      if (lens[c.id] > cap) {
        lens[c.id] = cap;
        changed = true;
      }
    }

    if (inFace(sx, sy) && now - st.lastNick > NICK_GAP) {
      st.lastNick = now;
      st.nicks++;
      pushPop('NICK −4', sx, sy, C.danger);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      changed = true;
    }

    if (changed) {
      setTick((t) => t + 1);
      setLive({ pct: scoreOf(lens, levelRef.current, st.nicks), nicks: st.nicks });
      Haptics.selectionAsync();
    }
    setClip({ x: sx, y: sy });
  }

  const handlerRef = useRef(handleAt);
  handlerRef.current = handleAt;
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (_e, g) => {
        measure();
        handlerRef.current(g.x0, g.y0);
      },
      onPanResponderMove: (_e, g) => handlerRef.current(g.moveX, g.moveY),
      onPanResponderRelease: () => setClip(null),
      onPanResponderTerminate: () => setClip(null),
    })
  ).current;

  function chooseGuard(i) {
    guardRef.current = i;
    setGuard(i);
  }

  // ——— Alegerea nivelului ———
  if (stage === 'pick') {
    return (
      <ScrollView contentContainerStyle={styles.pad}>
        <Pressable onPress={onExit} style={styles.back}>
          <Text style={styles.backText}>← ARCADE</Text>
        </Pressable>
        <PageHead kicker="// FADE MASTER" title="Alege" />
        <Text style={styles.intro}>
          Garda #1 e cea mai scurtă, #4 cea mai lungă. Treci de jos în sus, cu garda potrivită fiecărei zone.
        </Text>
        {LEVEL_KEYS.map((k, i) => (
          <FadeIn key={k} delay={i * 100}>
            <Pressable onPress={() => start(k)}>
              <Card color={C.neon}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{LEVELS[k].title}</Text>
                    <Text style={styles.cardDesc}>{LEVELS[k].desc}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.stars}>{starStr(best[`fade-${k}`] || 0)}</Text>
                    <Text style={styles.hint}>JOACĂ →</Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          </FadeIn>
        ))}
      </ScrollView>
    );
  }

  // ——— Rezultatul ———
  if (stage === 'done' && result) {
    return (
      <ScrollView contentContainerStyle={styles.pad}>
        {result.stars === 3 && <Confetti />}
        <PageHead kicker={`// ${LEVELS[levelKey].title.toUpperCase()}`} title="Gata" />
        <FadeIn>
          <Card color={C.neon}>
            <Text style={styles.score}>{result.pct}%</Text>
            <Text style={styles.stars}>{starStr(result.stars)}</Text>
            <Text style={styles.cardDesc}>
              {result.nicks === 0 ? 'Fără nick-uri pe față.' : `${result.nicks} nick-uri pe față.`}
            </Text>
          </Card>
        </FadeIn>
        <NeonButton title="Din nou" color={C.neon} onPress={() => start(levelKey)} />
        <NeonButton title="Alt nivel" color={C.muted} onPress={() => go('pick')} />
      </ScrollView>
    );
  }

  // ——— Runda ———
  const timeFrac = stage === 'play' ? left / LEVELS[levelKey].time : 1;

  return (
    <View style={styles.pad}>
      <View style={styles.hud}>
        <Text style={styles.hudTitle}>{LEVELS[levelKey].title}</Text>
        <Text style={styles.hudTime}>{String(Math.max(0, left)).padStart(2, '0')}s</Text>
      </View>
      <Text style={styles.hudDesc}>{LEVELS[levelKey].desc}</Text>
      <View style={styles.timeTrack}>
        <View style={[styles.timeFill, { width: `${timeFrac * 100}%` }]} />
      </View>

      <View
        ref={boardRef}
        onLayout={measure}
        style={[styles.board, { width: W, height: H }, glow(C.neon, 6)]}
        {...pan.panHandlers}
      >
        <Svg width={W} height={H} viewBox={`0 0 ${VB_W} ${VB_H}`}>
          <Defs>
            <ClipPath id="fm-head">
              <Path d={HEAD} />
            </ClipPath>
          </Defs>

          <Path d={HEAD} fill="#101316" />
          <G clipPath="url(#fm-head)">
            {buckets.map((d, i) => (d ? <Path key={i} d={d} fill={SHADE[i]} /> : null))}
          </G>
          <Path d={HEAD} fill="none" stroke={C.neon} strokeWidth={1.2} strokeOpacity={0.8} />
          <Path d={EAR} fill="#14171a" stroke={C.border} strokeWidth={1} />

          {levelKey === 'fade' && (
            <>
              <Line x1={20} y1={250} x2={290} y2={250} stroke={C.neon} strokeOpacity={0.6} strokeDasharray="6 4" strokeWidth={1} />
              <SvgText x={24} y={244} fill={C.neon} fontSize={10} fontFamily={F.mono}>ZONA SCURTĂ ↓</SvgText>
            </>
          )}
          {levelKey === 'buzz' && (
            <Ellipse cx={146} cy={150} rx={120} ry={132} fill="none" stroke={C.neon} strokeOpacity={0.4} strokeDasharray="5 5" />
          )}
          {levelKey === 'mohawk' && (
            <Rect x={118} y={0} width={52} height={VB_H} fill={C.neon} fillOpacity={0.05} stroke={C.neon} strokeOpacity={0.5} strokeDasharray="5 5" />
          )}

          {clip && stage === 'play' && (
            <>
              <Circle cx={clip.x} cy={clip.y} r={CUT_R} fill="none" stroke={C.neon} strokeWidth={1.6} />
              <Circle cx={clip.x} cy={clip.y} r={3} fill={C.neon} />
            </>
          )}

          {pops.map((p) => (
            <SvgText key={p.id} x={p.x} y={p.y - 22} fill={p.color} fontSize={14} fontFamily={F.display} textAnchor="middle">
              {p.txt}
            </SvgText>
          ))}
        </Svg>

        {stage === 'count' && (
          <View style={styles.countWrap} pointerEvents="none">
            <FadeIn key={count}>
              <Text style={styles.countText}>{count > 0 ? count : 'TUNDE'}</Text>
            </FadeIn>
          </View>
        )}
      </View>

      <View style={styles.guardRow}>
        {GUARDS.map((g, i) => (
          <Chip key={g.label} label={`GARDĂ ${g.label}`} active={guard === i} onPress={() => chooseGuard(i)} />
        ))}
      </View>

      <View style={styles.statsRow}>
        <Text style={styles.statText}>Precizie {live.pct}%</Text>
        <Text style={[styles.statText, live.nicks > 0 && { color: C.danger }]}>Nick-uri {live.nicks}</Text>
      </View>

      <NeonButton title="Gata · vezi scorul" color={C.neon} onPress={finish} disabled={stage !== 'play'} />
      <Pressable onPress={() => go('pick')} style={styles.quit}>
        <Text style={styles.quitText}>ABANDONEAZĂ</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, paddingBottom: 60 },
  back: { alignSelf: 'flex-start', paddingVertical: 6, marginBottom: 4 },
  backText: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 2 },
  intro: { color: C.muted, fontFamily: F.body, fontSize: 14, lineHeight: 20, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { color: C.text, fontFamily: F.display, fontSize: 28, letterSpacing: 1.5, textTransform: 'uppercase' },
  cardDesc: { color: C.muted, fontFamily: F.body, fontSize: 14, marginTop: 2 },
  hint: { color: C.neon, fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5, marginTop: 6 },
  stars: { color: C.neon, fontSize: 18, letterSpacing: 2 },
  score: { color: C.neon, fontFamily: F.display, fontSize: 64, lineHeight: 66 },
  hud: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 10 },
  hudTitle: { color: C.text, fontFamily: F.display, fontSize: 26, letterSpacing: 1.5, textTransform: 'uppercase' },
  hudTime: { color: C.neon, fontFamily: F.display, fontSize: 34 },
  hudDesc: { color: C.muted, fontFamily: F.body, fontSize: 13, marginTop: 2 },
  timeTrack: { height: 3, backgroundColor: C.border, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  timeFill: { height: 3, backgroundColor: C.neon },
  board: { alignSelf: 'center', marginTop: 14, backgroundColor: C.surface, borderRadius: 6, borderWidth: 1, borderColor: C.neon, overflow: 'hidden' },
  countWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  countText: { color: C.neon, fontFamily: F.display, fontSize: 96, textShadowColor: C.neon, textShadowRadius: 18, textShadowOffset: { width: 0, height: 0 } },
  guardRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, marginBottom: 4 },
  statText: { color: C.text, fontFamily: F.mono, fontSize: 13, letterSpacing: 1 },
  quit: { alignSelf: 'center', marginTop: 14, padding: 8 },
  quitText: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 2 },
});
