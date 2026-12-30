import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop, Circle, Text as SvgText } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { C, Card, F, FadeIn, NeonButton, PageHead, glow } from '../ui';
import { Confetti } from '../fx';
import { arcadeMyProfile, arcadeMyRank, getSession } from '../api';
import { contourFor, dailyChallenge, PRACTICE, RANKED, scoreSession, SAMPLE_MS, MIN_SESSION_MS, MAX_SESSION_MS } from './perfectLine/engine';
import { GAME_ID, enqueueScore, loadQueue, loadRecords, loadSettings, saveRecord, saveSettings, summarize, syncQueue } from './store';
import { loadSounds, play as playSound, setSoundEnabled, unloadSounds } from './sound';

// Perfect Line: stai cu mașinuța pe linia bărbiei. Lama e deasupra degetului, ca să vezi linia.
// Scorul se calculează în perfectLine/engine.js (la fel ca pe server). Aici doar desenăm și colectăm traseul.

const VB_W = 300;
const VB_H = 380;
const CELL = 4; // mărimea unei celule de păr, în unități de desen
const CUT_R = 9; // raza lamei
const OFFSET_PX = 46; // lama stă deasupra degetului cu atâtea pixeli
const COMBO_SOUND = [25, 50, 100];

const HEAD =
  'M 150 28 C 222 24 268 80 262 150 L 266 184 L 282 214 L 268 222 L 270 234 L 276 250 L 268 258 ' +
  'L 272 268 C 278 292 262 318 236 322 C 214 326 200 330 186 344 L 182 380 L 40 380 ' +
  'C 30 330 26 262 28 196 C 28 92 80 32 150 28 Z';
const EAR = 'M 176 178 C 196 172 206 190 202 210 C 198 226 180 226 172 214 C 166 204 168 184 176 178 Z';

const SHADES = ['#4b535c', '#363c44', '#60696f'];

function inHair(x, y) {
  if (((x - 146) / 120) ** 2 + ((y - 150) / 132) ** 2 > 1) return false;
  if (x > 228 && y > 100) return false;
  if (x > 205 && y > 150) return false;
  return true;
}

// Celulele de păr, o singură dată, la încărcarea modulului
const CELLS = (() => {
  const xs = [];
  const ys = [];
  const shade = [];
  for (let y = CELL / 2; y < VB_H; y += CELL) {
    for (let x = CELL / 2; x < VB_W; x += CELL) {
      if (!inHair(x, y)) continue;
      xs.push(x);
      ys.push(y);
      shade.push((Math.round(x) * 31 + Math.round(y) * 17) % 3);
    }
  }
  return { x: Float32Array.from(xs), y: Float32Array.from(ys), shade: Uint8Array.from(shade), n: xs.length };
})();

function hairPaths(present) {
  const out = ['', '', ''];
  for (let i = 0; i < CELLS.n; i++) {
    if (!present[i]) continue;
    const x = CELLS.x[i] - CELL / 2;
    const y = CELLS.y[i] - CELL / 2;
    out[CELLS.shade[i]] += `M${x} ${y}h${CELL}v${CELL}h${-CELL}z`;
  }
  return out;
}

const round1 = (v) => Math.round(v * 10) / 10;

function recordId(kind, cfg) {
  if (kind === 'practice') return `practice:${cfg.id}`;
  if (kind === 'ranked') return 'ranked';
  return `daily:${cfg.dateKey}`;
}

function fmtTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function PerfectLine({ onExit, onOpenLeaderboard }) {
  const { width } = useWindowDimensions();
  const W = Math.min(width - 32, 320);
  const SC = W / VB_W;
  const H = VB_H * SC;
  const offsetU = OFFSET_PX / SC;

  // ── Stare vizibilă ──
  const [stage, setStage] = useState('menu'); // menu | count | play | paused | done
  const [cfg, setCfg] = useState(PRACTICE[0]);
  const [kind, setKind] = useState('practice'); // practice | ranked | daily
  const [count, setCount] = useState(3);
  const [rev, setRev] = useState(0); // schimbat la fiecare mișcare, ca să redesenăm
  const [hairRev, setHairRev] = useState(0);
  const [particles, setParticles] = useState([]);
  const [pops, setPops] = useState([]);
  const [live, setLive] = useState({ elapsed: 0, completion: 0, accuracy: 100, combo: 0, mistakes: 0 });
  const [result, setResult] = useState(null);
  const [persist, setPersist] = useState(null);
  const [settings, setSettingsState] = useState({ sound: true, haptics: true });
  const [records, setRecords] = useState({});
  const [canRank, setCanRank] = useState(false);
  const [queueSummary, setQueueSummary] = useState(null);

  // ── Stare citită de gesturi și de cronometru (fără valori vechi) ──
  const stageRef = useRef('menu');
  const cfgRef = useRef(PRACTICE[0]);
  const kindRef = useRef('practice');
  const settingsRef = useRef(settings);
  const contourRef = useRef([]);
  const coveredRef = useRef(new Uint8Array(0));
  const coveredCountRef = useRef(0);
  const presentRef = useRef(new Uint8Array(CELLS.n).fill(1));
  const samplesRef = useRef([]);
  const bladeRef = useRef(null);
  const lastSampleRef = useRef(null);
  const startedAtRef = useRef(0);
  const pausedMsRef = useRef(0);
  const pauseStartRef = useRef(0);
  const wasInRef = useRef(true);
  const comboRef = useRef(0);
  const maxComboRef = useRef(0);
  const mistakesRef = useRef(0);
  const trailRef = useRef([]);
  const particlesRef = useRef([]);
  const popId = useRef(0);
  const boardRef = useRef(null);
  const originRef = useRef({ x: 0, y: 0 });
  const lastCutHaptic = useRef(0);
  const lastCutSound = useRef(0);
  const scaleRef = useRef(SC);
  scaleRef.current = SC;

  function go(s) {
    stageRef.current = s;
    setStage(s);
  }

  function measure() {
    boardRef.current?.measureInWindow((x, y) => {
      originRef.current = { x, y };
    });
  }

  // Încărcăm setările, recordurile și starea contului; trimitem scorurile rămase
  useEffect(() => {
    loadSettings().then((s) => {
      setSettingsState(s);
      settingsRef.current = s;
      setSoundEnabled(s.sound);
    });
    loadRecords().then(setRecords);
    loadSounds();
    getSession().then((session) => {
      if (!session) return setCanRank(false);
      arcadeMyProfile()
        .then((p) => setCanRank(!!p?.opt_in))
        .catch(() => setCanRank(false));
    });
    syncQueue().then(() => refreshQueue());
    return () => unloadSounds();
  }, []);

  useEffect(() => {
    measure();
  }, [stage, W]);

  // Dacă aplicația trece în fundal în timpul unei sesiuni, punem jocul pe pauză
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && stageRef.current === 'play') pause();
    });
    return () => sub.remove();
  }, []);

  async function refreshQueue() {
    const session = await getSession();
    if (!session) return;
    setQueueSummary(summarize(await loadQueue(), session.user.id));
  }

  function setSettings(next) {
    settingsRef.current = next;
    setSettingsState(next);
    setSoundEnabled(next.sound);
    saveSettings(next);
  }

  function haptic(kindName) {
    if (!settingsRef.current.haptics) return;
    if (kindName === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (kindName === 'warn') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    if (kindName === 'ok') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }

  function pushPop(txt, x, y, color) {
    const id = ++popId.current;
    setPops((p) => [...p.slice(-3), { id, txt, x, y, color }]);
    setTimeout(() => setPops((p) => p.filter((q) => q.id !== id)), 700);
  }

  // ── Pornirea unei sesiuni ──

  function beginSession(config, k) {
    cfgRef.current = config;
    kindRef.current = k;
    setCfg(config);
    setKind(k);
    contourRef.current = contourFor(config);
    coveredRef.current = new Uint8Array(contourRef.current.length);
    coveredCountRef.current = 0;
    presentRef.current = new Uint8Array(CELLS.n).fill(1);
    samplesRef.current = [];
    bladeRef.current = null;
    lastSampleRef.current = null;
    wasInRef.current = true;
    comboRef.current = 0;
    maxComboRef.current = 0;
    mistakesRef.current = 0;
    trailRef.current = [];
    particlesRef.current = [];
    pausedMsRef.current = 0;
    setParticles([]);
    setPops([]);
    setResult(null);
    setPersist(null);
    setHairRev((r) => r + 1);
    setLive({ elapsed: 0, completion: 0, accuracy: 100, combo: 0, mistakes: 0 });
    setCount(3);
    go('count');
  }

  // Numărătoare 3, 2, 1, start
  useEffect(() => {
    if (stage !== 'count') return;
    const t = setTimeout(() => {
      if (count > 0) setCount(count - 1);
      else {
        startedAtRef.current = Date.now();
        go('play');
      }
    }, count > 0 ? 650 : 450);
    return () => clearTimeout(t);
  }, [stage, count]);

  // ── Cronometrul și eșantionarea traseului (la fiecare 50 ms) ──

  function elapsedNow() {
    return Date.now() - startedAtRef.current - pausedMsRef.current;
  }

  function tick() {
    const config = cfgRef.current;
    const elapsed = elapsedNow();
    if (elapsed >= config.capMs) return finish();
    if (samplesRef.current.length / 3 >= MAX_SESSION_MS / SAMPLE_MS) return finish();

    const b = bladeRef.current;
    if (!b) return; // degetul n-a atins încă ecranul

    const prev = lastSampleRef.current;
    const contour = contourRef.current;
    const covered = coveredRef.current;
    const tol2 = config.tol * config.tol;
    let moved = false;
    if (prev && Math.hypot(b.x - prev.x, b.y - prev.y) >= 0.05) moved = true;

    if (moved) {
      let nearest = Infinity;
      for (let j = 0; j < contour.length; j++) {
        const q = contour[j];
        const d2 = (q.x - b.x) ** 2 + (q.y - b.y) ** 2;
        if (d2 < nearest) nearest = d2;
        if (d2 <= tol2 && !covered[j]) {
          covered[j] = 1;
          coveredCountRef.current++;
        }
      }
      const ok = nearest <= tol2;
      if (ok) {
        comboRef.current++;
        if (comboRef.current > maxComboRef.current) maxComboRef.current = comboRef.current;
        if (COMBO_SOUND.includes(comboRef.current)) {
          playSound('combo');
          pushPop(`COMBO ${comboRef.current}`, b.x, b.y - 14, C.neon);
        }
      } else {
        comboRef.current = 0;
        if (wasInRef.current) {
          mistakesRef.current++;
          playSound('miss');
          haptic('warn');
          pushPop('AFARĂ', b.x, b.y - 14, C.danger);
        }
      }
      wasInRef.current = ok;
      trailRef.current = [...trailRef.current.slice(-40), { x: b.x, y: b.y, ok }];
    }

    samplesRef.current.push(Math.round(elapsed), round1(b.x), round1(b.y));
    lastSampleRef.current = { x: b.x, y: b.y };

    const completion = coveredCountRef.current / contour.length;
    setRev((r) => r + 1);
    setLive((prevLive) => ({
      elapsed,
      completion: Math.round(completion * 100),
      accuracy: prevLive.accuracy,
      combo: comboRef.current,
      mistakes: mistakesRef.current,
    }));

    if (completion >= 0.98 && elapsed >= MIN_SESSION_MS) finish();
  }

  useEffect(() => {
    if (stage !== 'play') return;
    const iv = setInterval(tick, SAMPLE_MS);
    return () => clearInterval(iv);
  }, [stage]);

  // Particulele căzătoare: se mișcă la 30 de cadre pe secundă, doar când există
  useEffect(() => {
    if (stage !== 'play' && stage !== 'paused') return;
    const iv = setInterval(() => {
      if (particlesRef.current.length === 0) return;
      particlesRef.current = particlesRef.current
        .map((p) => ({ ...p, x: p.x + p.vx, y: p.y + p.vy, vy: p.vy + 0.35, life: p.life - 33 }))
        .filter((p) => p.life > 0);
      setParticles(particlesRef.current);
    }, 33);
    return () => clearInterval(iv);
  }, [stage]);

  // ── Lama: gesturile și scoaterea firelor ──

  function handleAt(ax, ay) {
    if (stageRef.current !== 'play') return;
    const SCnow = scaleRef.current;
    const finger = { x: (ax - originRef.current.x) / SCnow, y: (ay - originRef.current.y) / SCnow };
    if (finger.x < -10 || finger.x > VB_W + 10 || finger.y < -10 || finger.y > VB_H + 10) return;
    // lama stă deasupra degetului
    const b = { x: finger.x, y: finger.y - offsetU };
    bladeRef.current = b;

    // firele de sub lamă dispar
    const present = presentRef.current;
    let removed = 0;
    for (let i = 0; i < CELLS.n; i++) {
      if (!present[i]) continue;
      const dx = CELLS.x[i] - b.x;
      const dy = CELLS.y[i] - b.y;
      if (dx * dx + dy * dy <= CUT_R * CUT_R) {
        present[i] = 0;
        removed++;
        if (particlesRef.current.length < 60 && Math.random() < 0.35) {
          particlesRef.current.push({
            x: CELLS.x[i],
            y: CELLS.y[i],
            vx: (Math.random() - 0.5) * 1.2,
            vy: -0.4 - Math.random() * 0.8,
            life: 600,
            color: SHADES[CELLS.shade[i]],
          });
        }
      }
    }
    if (removed > 0) {
      setHairRev((r) => r + 1);
      const now = Date.now();
      if (now - lastCutSound.current > 110) {
        lastCutSound.current = now;
        playSound('cut');
      }
      if (now - lastCutHaptic.current > 160) {
        lastCutHaptic.current = now;
        haptic('light');
      }
    }
    setRev((r) => r + 1);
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
    })
  ).current;

  // ── Pauză și reluare ──

  function pause() {
    if (stageRef.current !== 'play') return;
    pauseStartRef.current = Date.now();
    go('paused');
  }

  function resume() {
    if (stageRef.current !== 'paused') return;
    pausedMsRef.current += Date.now() - pauseStartRef.current;
    lastSampleRef.current = null; // nu legăm mișcarea de dinainte de pauză
    go('play');
  }

  // Abandon: ieșim fără scor și fără trimitere
  function abandon() {
    samplesRef.current = [];
    go('menu');
    loadRecords().then(setRecords);
  }

  // ── Sfârșitul sesiunii ──

  function finish() {
    if (stageRef.current !== 'play' && stageRef.current !== 'paused') return;
    go('done');
    const config = cfgRef.current;
    const k = kindRef.current;
    const flat = samplesRef.current.slice();
    const res = scoreSession(config, flat);
    setResult(res);
    haptic(res.score >= 500 ? 'ok' : 'warn');
    if (res.score >= 700) playSound('good');
    persistResult(res, flat, config, k);
  }

  async function persistResult(res, flat, config, k) {
    const id = recordId(k, config);
    const { best, isNewBest } = await saveRecord(id, res);
    setRecords((r) => ({ ...r, [id]: best }));
    const out = { best, isNewBest, rank: null, itemStatus: null };
    setPersist(out);
    if (k === 'practice') return;

    const session = await getSession();
    if (!session) return setPersist({ ...out, itemStatus: 'login' });

    const clientId = await enqueueScore({
      userId: session.user.id,
      mode: k,
      challengeDate: k === 'daily' ? config.dateKey : null,
      result: res,
      samples: flat,
    });
    await syncQueue();
    const q = await loadQueue();
    const summary = summarize(q, session.user.id);
    setQueueSummary(summary);
    out.itemStatus = q.find((i) => i.clientId === clientId)?.status ?? 'pending';
    try {
      const rank = await arcadeMyRank({
        game: GAME_ID,
        mode: k,
        period: k === 'daily' ? 'day' : 'all',
        date: k === 'daily' ? config.dateKey : null,
      });
      out.rank = rank?.rank ?? null;
    } catch (e) {
      // fără net: locul apare la următoarea deschidere
    }
    setPersist({ ...out });
  }

  function startRanked() {
    if (!canRank) return;
    beginSession(RANKED, 'ranked');
  }

  function startDaily() {
    if (!canRank) return;
    const key = todayKey();
    beginSession({ ...dailyChallenge(key), dateKey: key }, 'daily');
  }

  // ── Desenul ──

  const hair = useMemo(() => hairPaths(presentRef.current), [hairRev]);
  const contour = contourRef.current;
  const coveredNow = coveredRef.current;

  const guideD = useMemo(() => {
    if (!contour.length) return '';
    return contour.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
  }, [cfg.id, cfg.dx, cfg.dy, stage]);

  const coveredD = useMemo(() => {
    let d = '';
    let open = false;
    for (let i = 0; i < contour.length; i++) {
      if (coveredNow[i]) {
        const p = contour[i];
        d += `${open ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
        open = true;
      } else {
        open = false;
      }
    }
    return d;
  }, [rev]);

  const trailOk = useMemo(() => {
    const pts = trailRef.current;
    let d = '';
    for (let i = 1; i < pts.length; i++) {
      if (!pts[i].ok) continue;
      d += `M${pts[i - 1].x.toFixed(1)} ${pts[i - 1].y.toFixed(1)}L${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
    }
    return d;
  }, [rev]);

  const trailBad = useMemo(() => {
    const pts = trailRef.current;
    let d = '';
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].ok) continue;
      d += `M${pts[i - 1].x.toFixed(1)} ${pts[i - 1].y.toFixed(1)}L${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
    }
    return d;
  }, [rev]);

  const blade = bladeRef.current;

  // ——— Meniul ———
  if (stage === 'menu') {
    const rec = (id) => records[id];
    const starsOf = (id) => (rec(id) ? `Record ${rec(id).score}` : 'Încă nejucat');
    const todayId = `daily:${todayKey()}`;
    return (
      <ScrollView contentContainerStyle={styles.pad}>
        <Pressable onPress={onExit} style={styles.back}>
          <Text style={styles.backText}>← ARCADE</Text>
        </Pressable>
        <PageHead kicker="// PERFECT LINE" title="Alege" />
        <Text style={styles.intro}>
          Stai cu lama pe linia bărbiei. Lama e deasupra degetului, ca să vezi unde tai.
        </Text>

        <Text style={styles.section}>// EXERSARE · fără clasament</Text>
        {PRACTICE.map((p, i) => (
          <FadeIn key={p.id} delay={i * 80}>
            <Pressable onPress={() => beginSession(p, 'practice')}>
              <Card color={C.neon}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{p.title}</Text>
                    <Text style={styles.cardDesc}>{p.blurb}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.recordText}>{starsOf(`practice:${p.id}`)}</Text>
                    <Text style={styles.hint}>JOACĂ →</Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          </FadeIn>
        ))}

        <Text style={styles.section}>// STANDARD · clasament</Text>
        <FadeIn delay={260}>
          <Card color={canRank ? C.neon : C.muted}>
            <Text style={styles.cardTitle}>Standard</Text>
            <Text style={styles.cardDesc}>Același traseu pentru toți. Scorul intră în clasamentul general.</Text>
            {canRank ? (
              <NeonButton title="Începe standardul" color={C.neon} onPress={startRanked} />
            ) : (
              <>
                <Text style={styles.warn}>Intră în clasament ca să joci standardul.</Text>
                <NeonButton title="Clasament și profil" color={C.neon} onPress={onOpenLeaderboard} />
              </>
            )}
          </Card>
        </FadeIn>

        <Text style={styles.section}>// PROVOCAREA ZILEI</Text>
        <FadeIn delay={340}>
          <Card color={canRank ? C.neon : C.muted}>
            <Text style={styles.cardTitle}>Provocarea zilei</Text>
            <Text style={styles.cardDesc}>
              {`Aceeași linie pentru toți, azi (${todayKey()}). Clasamentul se resetează în fiecare zi.`}
            </Text>
            {canRank ? (
              <NeonButton title="Joacă provocarea" color={C.neon} onPress={startDaily} />
            ) : (
              <Text style={styles.warn}>Disponibilă după ce intri în clasament.</Text>
            )}
            {!!rec(todayId) && <Text style={styles.cardDesc}>Ultimul tău scor azi: {rec(todayId).score}</Text>}
          </Card>
        </FadeIn>

        <Text style={styles.section}>// SUNET ȘI VIBRAȚII</Text>
        <Card>
          <View style={styles.switchRow}>
            <Pressable onPress={() => setSettings({ ...settings, sound: !settings.sound })} style={styles.toggle}>
              <Text style={[styles.toggleText, settings.sound && { color: C.neon }]}>
                SUNET {settings.sound ? 'PORNIT' : 'OPRIT'}
              </Text>
            </Pressable>
            <Pressable onPress={() => setSettings({ ...settings, haptics: !settings.haptics })} style={styles.toggle}>
              <Text style={[styles.toggleText, settings.haptics && { color: C.neon }]}>
                VIBRAȚII {settings.haptics ? 'PORNITE' : 'OPRITE'}
              </Text>
            </Pressable>
          </View>
          <Text style={styles.cardDesc}>Pe iPhone, sunetul nu se aude în modul silențios.</Text>
        </Card>
      </ScrollView>
    );
  }

  // ——— Rezultatul ———
  if (stage === 'done' && result) {
    return (
      <Results
        result={result}
        cfg={cfg}
        kind={kind}
        persist={persist}
        queueSummary={queueSummary}
        onAgain={() => beginSession(cfg, kind)}
        onMenu={() => {
          go('menu');
          loadRecords().then(setRecords);
        }}
      />
    );
  }

  // ——— Runda (inclusiv pauza) ———
  const remaining = cfg.capMs - live.elapsed;
  const isPaused = stage === 'paused';

  return (
    <View style={styles.pad}>
      <View style={styles.hud}>
        <Text style={styles.hudTitle}>{cfg.title}</Text>
        <Text style={styles.hudTime}>{stage === 'count' ? '' : fmtTime(remaining)}</Text>
      </View>
      <Text style={styles.hudDesc}>{kind === 'practice' ? cfg.blurb : kind === 'daily' ? 'Provocarea zilei' : 'Standard'}</Text>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.min(100, live.completion)}%` }]} />
      </View>

      <View
        ref={boardRef}
        onLayout={measure}
        style={[styles.board, { width: W, height: H }, glow(C.neon, 6)]}
        {...pan.panHandlers}
      >
        <Svg width={W} height={H} viewBox={`0 0 ${VB_W} ${VB_H}`}>
          <Defs>
            <ClipPath id="pl-head">
              <Path d={HEAD} />
            </ClipPath>
            <LinearGradient id="pl-blade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#f2f5f8" />
              <Stop offset="1" stopColor="#7d858e" />
            </LinearGradient>
          </Defs>

          <Path d={HEAD} fill="#101316" />
          <G clipPath="url(#pl-head)">
            {hair.map((d, i) => (d ? <Path key={i} d={d} fill={SHADES[i]} /> : null))}
          </G>
          <Path d={HEAD} fill="none" stroke={C.neon} strokeWidth={1.1} strokeOpacity={0.7} />
          <Path d={EAR} fill="#14171a" stroke={C.border} strokeWidth={1} />

          {/* Linia ideală, și partea deja acoperită */}
          <Path d={guideD} fill="none" stroke={C.neon} strokeOpacity={0.35} strokeWidth={1} strokeDasharray="4 4" />
          <Path d={coveredD} fill="none" stroke={C.neon} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />

          {/* Urma: neon când ești în bandă, roșu când ieși */}
          <Path d={trailOk} fill="none" stroke={C.neon} strokeOpacity={0.55} strokeWidth={2} strokeLinecap="round" />
          <Path d={trailBad} fill="none" stroke={C.danger} strokeOpacity={0.8} strokeWidth={2} strokeLinecap="round" />

          {particles.map((p, i) => (
            <Circle key={i} cx={p.x} cy={p.y} r={1.3} fill={p.color} opacity={Math.max(0, p.life / 600)} />
          ))}

          {/* Lama: stă deasupra degetului */}
          {blade && stage !== 'count' && (
            <G transform={`translate(${blade.x} ${blade.y}) rotate(-58)`}>
              <Rect x={-16} y={-2.5} width={34} height={5} fill="url(#pl-blade)" />
              <Rect x={18} y={-6} width={26} height={12} rx={3} fill="#1a1d21" stroke="#8a9096" strokeWidth={0.8} />
              <Circle cx={0} cy={0} r={CUT_R} fill="none" stroke={C.neon} strokeWidth={1} strokeOpacity={0.6} />
            </G>
          )}

          {pops.map((p) => (
            <SvgText key={p.id} x={p.x} y={p.y} fill={p.color} fontSize={13} fontFamily={F.display} textAnchor="middle">
              {p.txt}
            </SvgText>
          ))}
        </Svg>

        {stage === 'count' && (
          <View style={styles.countWrap} pointerEvents="none">
            <FadeIn key={count}>
              <Text style={styles.countText}>{count > 0 ? count : 'TRASEAZĂ'}</Text>
            </FadeIn>
          </View>
        )}

        {isPaused && (
          <View style={styles.pauseWrap}>
            <Text style={styles.pauseTitle}>PAUZĂ</Text>
            <NeonButton title="Continuă" color={C.neon} onPress={resume} />
            <NeonButton title="Încheie și vezi scorul" color={C.muted} onPress={finish} />
          </View>
        )}
      </View>

      <View style={styles.statsRow}>
        <Text style={styles.statText}>Combo {live.combo}</Text>
        <Text style={styles.statText}>Acoperire {live.completion}%</Text>
        <Text style={[styles.statText, live.mistakes > 0 && { color: C.danger }]}>Greșeli {live.mistakes}</Text>
      </View>

      {!isPaused && (
        <View style={styles.footRow}>
          <Pressable onPress={pause} style={styles.toggle}>
            <Text style={styles.toggleText}>PAUZĂ</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setSettings({ ...settings, sound: !settings.sound });
            }}
            style={styles.toggle}
          >
            <Text style={styles.toggleText}>SUNET {settings.sound ? 'ON' : 'OFF'}</Text>
          </Pressable>
          <Pressable onPress={abandon} style={styles.toggle}>
            <Text style={styles.toggleText}>ABANDONEAZĂ</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

// ——— Ecranul de rezultat ———

function Results({ result, cfg, kind, persist, queueSummary, onAgain, onMenu }) {
  const stars = result.score >= 900 ? 3 : result.score >= 700 ? 2 : result.score >= 450 ? 1 : 0;
  // Starea acestui scor, nu a întregii cozi
  const statusText = (() => {
    if (kind === 'practice') return null;
    const s = persist?.itemStatus;
    if (!s) return 'Se trimite scorul…';
    if (s === 'login') return 'Conectează-te ca să trimiți scorul în clasament.';
    if (s === 'blocked') return 'Nu ești în clasament, așa că scorul nu se trimite. Intră din nou din meniul Clasament.';
    if (s === 'accepted') return 'Scor verificat și în clasament.';
    if (s === 'unverified') return 'Scor trimis. Se verifică.';
    return 'Scor salvat pe telefon. Se trimite când ai internet.';
  })();

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      {result.score >= 700 && <Confetti />}
      <PageHead kicker={`// ${cfg.title.toUpperCase()}`} title="Gata" />
      <FadeIn>
        <Card color={C.neon}>
          <Text style={styles.score}>{result.score}</Text>
          <Text style={styles.recordText}>{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</Text>
          <View style={styles.grid}>
            <Metric label="Precizie" value={`${result.accuracy}%`} />
            <Metric label="Acoperire" value={`${result.completion}%`} />
            <Metric label="Timp" value={fmtTime(result.timeMs)} />
            <Metric label="Combo max" value={`${result.maxCombo}`} />
            <Metric label="Greșeli" value={`${result.mistakes}`} color={result.mistakes ? C.danger : undefined} />
            <Metric label="Viteză" value={`${result.speed}%`} />
          </View>
        </Card>
      </FadeIn>

      <Card style={{ marginTop: 12 }}>
        <Text style={styles.cardDesc}>
          Record personal: {persist?.best ? persist.best.score : result.score}
          {persist?.isNewBest ? '  · record nou' : ''}
        </Text>
        {kind !== 'practice' && (
          <Text style={styles.cardDesc}>
            Loc în clasament: {persist?.rank ? `#${persist.rank}` : 'în așteptare'}
          </Text>
        )}
        {!!statusText && <Text style={styles.cardDesc}>{statusText}</Text>}
        {!!queueSummary && kind !== 'practice' && (
          <Text style={styles.cardDesc}>
            Pe telefon: {queueSummary.pending} de trimis · {queueSummary.unverified} în verificare · {queueSummary.accepted} verificate
          </Text>
        )}
      </Card>

      <NeonButton title="Joacă din nou" color={C.neon} onPress={onAgain} />
      <NeonButton title="Meniu" color={C.muted} onPress={onMenu} />
    </ScrollView>
  );
}

function Metric({ label, value, color }) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, color && { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16, paddingBottom: 60 },
  back: { alignSelf: 'flex-start', paddingVertical: 6, marginBottom: 4 },
  backText: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 2 },
  intro: { color: C.muted, fontFamily: F.body, fontSize: 14, lineHeight: 20, marginBottom: 6 },
  section: { color: C.neon, fontFamily: F.mono, fontSize: 12, letterSpacing: 1, marginTop: 18, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { color: C.text, fontFamily: F.display, fontSize: 26, letterSpacing: 1.5, textTransform: 'uppercase' },
  cardDesc: { color: C.muted, fontFamily: F.body, fontSize: 14, marginTop: 4, lineHeight: 19 },
  warn: { color: C.text, fontFamily: F.bodySemi, fontSize: 14, marginTop: 6 },
  hint: { color: C.neon, fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5, marginTop: 6 },
  recordText: { color: C.neon, fontFamily: F.mono, fontSize: 12, letterSpacing: 1 },
  switchRow: { flexDirection: 'row', gap: 10 },
  toggle: { borderWidth: 1, borderColor: C.border, borderRadius: 4, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: C.surface, flex: 1, alignItems: 'center' },
  toggleText: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 1 },
  score: { color: C.neon, fontFamily: F.display, fontSize: 72, lineHeight: 74 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, gap: 8 },
  metric: { width: '31%', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 4, padding: 8 },
  metricValue: { color: C.text, fontFamily: F.display, fontSize: 22 },
  metricLabel: { color: C.muted, fontFamily: F.mono, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase' },
  hud: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 10 },
  hudTitle: { color: C.text, fontFamily: F.display, fontSize: 26, letterSpacing: 1.5, textTransform: 'uppercase' },
  hudTime: { color: C.neon, fontFamily: F.display, fontSize: 30 },
  hudDesc: { color: C.muted, fontFamily: F.body, fontSize: 13, marginTop: 2 },
  progressTrack: { height: 3, backgroundColor: C.border, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: 3, backgroundColor: C.neon },
  board: { alignSelf: 'center', marginTop: 12, backgroundColor: C.surface, borderRadius: 6, borderWidth: 1, borderColor: C.neon, overflow: 'hidden' },
  countWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  countText: { color: C.neon, fontFamily: F.display, fontSize: 56, textShadowColor: C.neon, textShadowRadius: 18, textShadowOffset: { width: 0, height: 0 } },
  pauseWrap: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  pauseTitle: { color: C.neon, fontFamily: F.display, fontSize: 44, marginBottom: 8 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  statText: { color: C.text, fontFamily: F.mono, fontSize: 12, letterSpacing: 1 },
  footRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
});
