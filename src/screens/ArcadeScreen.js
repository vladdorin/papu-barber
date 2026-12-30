import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C, CG, F, FadeIn, PageHead, glow, ss } from '../ui';
import { V2 } from '../flavor';

// Scenele din carduri: în v2 sunt mici ecrane de consolă, pe întuneric, ca jocurile
const SC = V2 ? CG : C;
import Leaderboard from '../arcade/Leaderboard';
import FlappyScissors from '../arcade/flappy/FlappyScissors';
import PapuRun from '../arcade/run/PapuRun';
import HairSnake from '../arcade/snake/HairSnake';
import { tourRef } from '../tour';

// Mișcare fină: toate animațiile sunt ciclice fără salturi, cu curbe netede și doar transformări (driver nativ).
// pingPong: merge 0→1→0 cu o curbă sinusoidală, deci nu are capăt brusc.
function usePingPong(duration, delay = 0) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const half = duration / 2;
    const l = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: half, delay, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    l.start();
    return () => l.stop();
  }, []);
  return v;
}

// linear: 0→1 și din nou de la 0, fără salt: lungimea scenei e un multiplu al pasului, deci se repetă invizibil
function useLinear(duration) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const l = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }));
    l.start();
    return () => l.stop();
  }, []);
  return v;
}

// Arcul unui salt, ca o parabolă netedă: 0 la sol, vârf în mijloc, 0 la sol
function arc(height, steps = 12) {
  const input = [];
  const output = [];
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    input.push(p);
    output.push(-4 * height * p * (1 - p));
  }
  return { input, output };
}
const JUMP = arc(46);

// Scena din Papu Run: tăietorul sare peste un obstacol, pe un sol cu liniuțe care se mișcă continuu
function RunScene() {
  const cycle = useLinear(2400); // o rundă: obstacolul trece, tăietorul sare
  const floor = useLinear(1400);
  const breathe = usePingPong(1600);

  // obstacolul vine din dreapta și trece prin dreptul tăietorului (x ≈ 60) la ~64% din rundă
  const obstacleX = cycle.interpolate({ inputRange: [0, 1], outputRange: [240, -40] });
  // saltul e o parabolă netedă, centrată pe momentul în care obstacolul trece
  const hop = cycle.interpolate({
    inputRange: JUMP.input.map((p) => 0.42 + p * 0.44),
    outputRange: JUMP.output,
    extrapolate: 'clamp',
  });
  const dashX = floor.interpolate({ inputRange: [0, 1], outputRange: [0, -40] });
  const bob = breathe.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });

  return (
    <View style={styles.scene}>
      <View style={styles.sceneGround} />
      <Animated.View style={[styles.stripes, { transform: [{ translateX: dashX }] }]}>
        {Array.from({ length: 14 }).map((_, i) => <View key={i} style={styles.stripe} />)}
      </Animated.View>
      <Animated.View style={[styles.runnerBox, { transform: [{ translateY: Animated.add(hop, bob) }] }]} />
      <Animated.View style={[styles.obstacle, { transform: [{ translateX: obstacleX }] }]} />
      <Shine />
    </View>
  );
}

// Scena din Flappy Scissors: pasărea plutește lin, stâlpii trec în buclă
function FlappyScene() {
  const float = usePingPong(2000);
  const pipes = useLinear(2600);
  const birdY = float.interpolate({ inputRange: [0, 1], outputRange: [-18, 18] });
  const tilt = float.interpolate({ inputRange: [0, 1], outputRange: ['-6deg', '6deg'] });
  // două perechi de stâlpi la 150 px, deci bucla e invizibilă
  const pipeX = pipes.interpolate({ inputRange: [0, 1], outputRange: [0, -150] });
  return (
    <View style={styles.scene}>
      {[0, 150, 300].map((off) => (
        <Animated.View key={off} style={[styles.pairWrap, { transform: [{ translateX: Animated.add(pipeX, off) }] }]}>
          <View style={[styles.pipe, styles.pipeTop]} />
          <View style={[styles.pipe, styles.pipeBottom]} />
        </Animated.View>
      ))}
      <Animated.View style={[styles.bird, { transform: [{ translateY: birdY }, { rotate: tilt }] }]} />
      <Shine />
    </View>
  );
}

// Scena din Hair Snake: dâra de păr șerpuiește spre un smoc care pulsează
function SnakeScene() {
  const move = useLinear(2600);
  const pulse = usePingPong(1200);
  const x = move.interpolate({ inputRange: [0, 1], outputRange: [-150, 260] });
  const wave = usePingPong(900);
  const y = wave.interpolate({ inputRange: [0, 1], outputRange: [-6, 6] });
  const tuftScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.15] });
  return (
    <View style={styles.scene}>
      <View style={styles.snakeFloor} />
      <Animated.View style={[styles.snakeTrail, { transform: [{ translateX: x }, { translateY: y }] }]}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[styles.snakeSeg, { opacity: 0.45 + i * 0.1 }]} />
        ))}
        <View style={styles.snakeHead}>
          <View style={styles.snakeBlade} />
        </View>
      </Animated.View>
      <Animated.View style={[styles.snakeTuft, { transform: [{ scale: tuftScale }] }]} />
      <Shine />
    </View>
  );
}

// Strălucire care trece peste card, din când în când
function Shine() {
  const v = useLinear(3800);
  const x = v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [-220, 260, 260] });
  return (
    <Animated.View pointerEvents="none" style={[styles.shine, { transform: [{ translateX: x }, { skewX: '-20deg' }] }]}>
      <LinearGradient colors={['transparent', 'rgba(255,255,255,0.10)', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

// Card de joc: scenă animată deasupra, apăsare cu scalare
function GameCard({ title, desc, cta, scene, color = C.neon, delay = 0, onPress }) {
  const press = useRef(new Animated.Value(1)).current;
  const pressIn = () => Animated.spring(press, { toValue: 0.97, useNativeDriver: true, friction: 6 }).start();
  const pressOut = () => Animated.spring(press, { toValue: 1, useNativeDriver: true, friction: 5 }).start();
  return (
    <FadeIn delay={delay}>
      <Pressable onPress={onPress} onPressIn={pressIn} onPressOut={pressOut}>
        <Animated.View style={[styles.gameCard, { borderColor: V2 ? 'rgba(255,255,255,0.95)' : color, transform: [{ scale: press }] }, glow(color, 6)]}>
          {scene}
          <View style={styles.gameBody}>
            <Text style={styles.gameTitle}>{title}</Text>
            <Text style={styles.gameDesc}>{desc}</Text>
            <Text style={[styles.play, { color }]}>{cta}</Text>
          </View>
        </Animated.View>
      </Pressable>
    </FadeIn>
  );
}

// Clasamentul: card diferit, cu un podium care crește
function BoardCard({ onPress }) {
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(grow, { toValue: 1, duration: 900, delay: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, []);
  const h1 = grow.interpolate({ inputRange: [0, 1], outputRange: [0, 60] });
  const h2 = grow.interpolate({ inputRange: [0, 1], outputRange: [0, 46] });
  const h3 = grow.interpolate({ inputRange: [0, 1], outputRange: [0, 34] });
  return (
    <FadeIn delay={240}>
      <Pressable onPress={onPress}>
        <View style={styles.boardCard}>
          <View style={styles.podium}>
            <Animated.View style={[styles.bar, styles.barSilver, { height: h2 }]}><Text style={styles.barNum}>2</Text></Animated.View>
            <Animated.View style={[styles.bar, styles.barGold, { height: h1 }]}><Text style={styles.barNum}>1</Text></Animated.View>
            <Animated.View style={[styles.bar, styles.barBronze, { height: h3 }]}><Text style={styles.barNum}>3</Text></Animated.View>
          </View>
          <View style={styles.boardBody}>
            <Text style={styles.gameTitle}>Clasament</Text>
            <Text style={styles.gameDesc}>Săptămâna, luna, total.</Text>
            <Text style={[styles.play, { color: C.lime }]}>DESCHIDE →</Text>
          </View>
        </View>
      </Pressable>
    </FadeIn>
  );
}

// Ecranul Arcade: meniu (home), jocurile sau clasamentul. Doar jocurile lansate apar aici.
export default function ArcadeScreen() {
  const [view, setView] = useState('home'); // home | flappy | run | board

  if (view === 'flappy') return <FlappyScissors onExit={() => setView('home')} />;
  if (view === 'run') return <PapuRun onExit={() => setView('home')} />;
  if (view === 'snake') return <HairSnake onExit={() => setView('home')} />;
  if (view === 'board') return <Leaderboard onBack={() => setView('home')} />;

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <View ref={tourRef('arcade')}>
        <PageHead kicker="" title="PAPU ARCADE" />
      </View>

      <GameCard
        title="PAPU RUN"
        desc="Sari, alunecă, strânge monedele."
        cta="JOACĂ ACUM →"
        scene={<RunScene />}
        onPress={() => setView('run')}
      />
      <View style={{ height: 14 }} />
      <GameCard
        title="FLAPPY SCISSORS"
        desc="Zboară printre stâlpi. Fiecare pereche e un punct."
        cta="JOACĂ ACUM →"
        scene={<FlappyScene />}
        delay={120}
        onPress={() => setView('flappy')}
      />
      <View style={{ height: 14 }} />
      <GameCard
        title="HAIR SNAKE"
        desc="Strânge smocurile cu tăietorul. Dâra de păr crește, viteza la fel."
        cta="JOACĂ ACUM →"
        scene={<SnakeScene />}
        delay={180}
        onPress={() => setView('snake')}
      />
      <View style={{ height: 16 }} />
      <BoardCard onPress={() => setView('board')} />
    </ScrollView>
  );
}

const styles = ss({
  pad: { padding: 16, paddingBottom: 60 },
  intro: { color: C.muted, fontFamily: F.mono, fontSize: 12, letterSpacing: 0.5, marginBottom: 14 },
  gameCard: { borderWidth: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: C.card },
  gameBody: { padding: 14 },
  gameTitle: { color: C.text, fontFamily: F.display, fontSize: 22, letterSpacing: 1.5 },
  gameDesc: { color: C.muted, fontFamily: F.body, fontSize: 14, marginTop: 4, lineHeight: 20 },
  play: { fontFamily: F.mono, fontSize: 11, letterSpacing: 1.5, marginTop: 10 },
  scene: { height: 110, backgroundColor: SC.surface, overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: SC.border },
  sceneGround: { position: 'absolute', bottom: 22, left: 0, right: 0, height: 2, backgroundColor: SC.neon + '66' },
  stripes: { position: 'absolute', bottom: 8, left: 0, flexDirection: 'row', width: 520 },
  stripe: { width: 20, height: 8, marginRight: 20, backgroundColor: SC.border },
  runnerBox: { position: 'absolute', left: 60, bottom: 24, width: 22, height: 26, borderRadius: 4, backgroundColor: SC.neon },
  obstacle: { position: 'absolute', right: 0, bottom: 24, width: 18, height: 34, borderRadius: 3, backgroundColor: SC.pink },
  pairWrap: { position: 'absolute', left: 200, top: 0, bottom: 0, width: 26 },
  pipe: { position: 'absolute', left: 0, width: 26, backgroundColor: SC.neon + '55', borderWidth: 1, borderColor: SC.neon, borderRadius: 0 },
  pipeTop: { top: 0, height: 34 },
  pipeBottom: { bottom: 0, height: 36 },
  snakeFloor: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#17191c' },
  snakeTrail: { position: 'absolute', left: 0, top: 46, flexDirection: 'row', alignItems: 'center' },
  snakeSeg: { width: 16, height: 14, marginRight: 2, borderRadius: 7, backgroundColor: '#7a4d2b', borderWidth: 1, borderColor: '#4a2f1c' },
  snakeHead: { width: 18, height: 18, borderRadius: 5, backgroundColor: '#24292e', borderWidth: 1, borderColor: '#3b444c', alignItems: 'flex-end', justifyContent: 'center' },
  snakeBlade: { width: 5, height: 18, backgroundColor: SC.pink, borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  snakeTuft: { position: 'absolute', right: 40, top: 46, width: 18, height: 18, borderRadius: 9, backgroundColor: '#b98552', ...glow('#e8c77e', 8) },
  shine: { position: 'absolute', top: -20, bottom: -20, width: 90, left: 0 },
  bird: { position: 'absolute', left: 56, top: 40, width: 18, height: 18, borderRadius: 9, backgroundColor: SC.neon },
  boardCard: { borderWidth: 1, borderColor: C.lime, borderRadius: 10, overflow: 'hidden', backgroundColor: C.card, flexDirection: 'row', ...glow(C.lime, 4) },
  podium: { width: 130, height: 110, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 6, paddingBottom: 6, backgroundColor: SC.surface, borderRightWidth: 1, borderRightColor: SC.border },
  bar: { width: 34, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 2, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barGold: { backgroundColor: '#d4b26a' },
  barSilver: { backgroundColor: '#c9ced6' },
  barBronze: { backgroundColor: '#b07a4f' },
  barNum: { color: C.bg, fontFamily: F.display, fontSize: 15, lineHeight: 18 },
  boardBody: { flex: 1, padding: 14 },
  boardKicker: { color: C.lime, fontFamily: F.mono, fontSize: 10, letterSpacing: 1.5 },
});
