import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { arcadeMyProfile, arcadeSetProfile, flappyLeaderboard, getSession, reportNickname, runLeaderboard, snakeLeaderboard } from '../api';
import { C, F, FadeIn, NeonButton, PageHead, glow, ss } from '../ui';

// Clasamentele jocurilor: săptămâna, luna, totalul. Pseudonimul se alege la finalul jocului.
const GAMES = [
  { key: 'flappy', label: 'Flappy Scissors', load: flappyLeaderboard, title: 'Flappy Scissors' },
  { key: 'run', label: 'Papu Run', load: runLeaderboard, title: 'Papu Run' },
  { key: 'snake', label: 'Hair Snake', load: snakeLeaderboard, title: 'Hair Snake' },
];
const MEDAL = [
  { color: '#d4b26a', label: 'AUR' },
  { color: '#c9ced6', label: 'ARGINT' },
  { color: '#b07a4f', label: 'BRONZ' },
];

const PERIODS = [
  { key: 'week', label: 'Săptămână' },
  { key: 'month', label: 'Lună' },
  { key: 'all', label: 'Total' },
];

export default function Leaderboard({ onBack }) {
  const [signedIn, setSignedIn] = useState(null); // null = încă nu știm
  const [game, setGame] = useState('flappy');
  const [period, setPeriod] = useState('week');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [nickname, setNickname] = useState(null); // pseudonimul curent, din profil
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);
  const [nameVersion, setNameVersion] = useState(0); // crește după o schimbare, ca să reîncarce clasamentele

  useEffect(() => {
    getSession().then((s) => setSignedIn(!!s));
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    arcadeMyProfile()
      .then((p) => setNickname(p?.nickname || null))
      .catch(() => setNickname(null));
  }, [signedIn, nameVersion]);

  async function saveName() {
    const nick = draft.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) {
      setNameError('Între 3 și 16 caractere: litere, cifre sau _.');
      return;
    }
    setSaving(true);
    setNameError('');
    try {
      // opt-in rămâne activ: dacă ești în clasament, schimbi doar numele
      await arcadeSetProfile(nick, true);
      setNickname(nick);
      setEditing(false);
      setNameVersion((v) => v + 1);
    } catch (e) {
      setNameError(e.message || 'Nu s-a putut salva pseudonimul.');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    GAMES.find((g) => g.key === game).load({ period, limit: 50 })
      .then((r) => alive && setRows(r || []))
      .catch(() => alive && setRows([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [game, period, signedIn, nameVersion]);

  function report(nick) {
    Alert.alert(`Raportezi „${nick}”?`, 'Nu o mai vezi în clasament, iar Papu decide dacă rămâne.', [
      { text: 'Renunță', style: 'cancel' },
      {
        text: 'Raportează',
        style: 'destructive',
        onPress: async () => {
          try {
            await reportNickname(nick);
          } catch (e) {
            Alert.alert('Raportarea nu a ajuns la Papu', e.message);
          }
          setNameVersion((v) => v + 1);
        },
      },
    ]);
  }
  const flag = (r) => !r.is_me && signedIn && (
    <Pressable onPress={() => report(r.nickname)} hitSlop={8} style={styles.flag} accessibilityRole="button" accessibilityLabel={`Raportează porecla ${r.nickname}`}>
      <Text style={styles.flagText}>⚑</Text>
    </Pressable>
  );

  const top = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Pressable onPress={onBack} style={styles.back}>
        <Text style={styles.backText}>← ARCADE</Text>
      </Pressable>
      <PageHead kicker="" title={GAMES.find((g) => g.key === game).title} />

      {signedIn && (
        <View style={styles.nameCard}>
          {editing ? (
            <>
              <Text style={styles.nameLabel}>PSEUDONIM NOU</Text>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="3–16 caractere"
                placeholderTextColor={C.muted}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={16}
                style={styles.nameInput}
              />
              {nameError ? <Text style={styles.errText}>{nameError}</Text> : null}
              <View style={{ marginTop: 10 }}>
                <NeonButton title={saving ? 'SE SALVEAZĂ…' : 'SALVEAZĂ'} onPress={saveName} color={C.neon} disabled={saving} />
              </View>
              <Pressable onPress={() => { setEditing(false); setNameError(''); }} style={styles.cancel}>
                <Text style={styles.nameLabel}>ANULEAZĂ</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.nameRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.nameLabel}>PSEUDONIMUL TĂU</Text>
                <Text style={styles.nameValue}>{nickname || 'nealeș încă'}</Text>
              </View>
              <Pressable
                onPress={() => { setDraft(nickname || ''); setNameError(''); setEditing(true); }}
                style={styles.changeBtn}
              >
                <Text style={styles.changeText}>{nickname ? 'SCHIMBĂ' : 'ALEGE'}</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}

      <View style={styles.tabRow}>
        {GAMES.map((g) => (
          <Pressable key={g.key} onPress={() => setGame(g.key)} style={[styles.tab, game === g.key && styles.tabOn]}>
            <Text style={[styles.tabText, game === g.key && { color: C.neon }]}>{g.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.tabRow}>
        {PERIODS.map((p) => (
          <Pressable key={p.key} onPress={() => setPeriod(p.key)} style={[styles.tab, period === p.key && styles.tabOn]}>
            <Text style={[styles.tabText, period === p.key && { color: C.neon }]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      {signedIn === false && <Text style={styles.cardDesc}>Conectează-te din Contul meu ca să vezi clasamentul.</Text>}
      {loading && <Text style={styles.cardDesc}>Se încarcă…</Text>}
      {!loading && signedIn && rows.length === 0 && (
        <Text style={styles.cardDesc}>Nimeni nu e în clasament încă. Fii primul.</Text>
      )}

      {top.map((r, i) => {
        const m = MEDAL[i];
        return (
          <FadeIn key={`${r.nickname}-${i}`} delay={i * 90}>
            <View style={[styles.podium, { borderColor: m.color }, glow(m.color, 6), r.is_me && styles.me]}>
              <Text style={[styles.podiumRank, { color: m.color }]}>{String(r.rnk).padStart(2, '0')}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.podiumName, { color: m.color }]}>{r.nickname}{r.is_me ? '  · tu' : ''}</Text>
                <Text style={styles.medal}>{m.label}</Text>
              </View>
              <Text style={[styles.podiumScore, { color: m.color }]}>{r.score}</Text>
              {flag(r)}
            </View>
          </FadeIn>
        );
      })}

      {rest.map((r) => (
        <View key={`${r.nickname}-${r.rnk}`} style={[styles.row, r.is_me && styles.me]}>
          <Text style={styles.rowRank}>{String(r.rnk).padStart(2, '0')}</Text>
          <Text style={styles.rowName}>{r.nickname}{r.is_me ? '  · tu' : ''}</Text>
          <Text style={styles.rowScore}>{r.score}</Text>
          {flag(r)}
        </View>
      ))}
      {signedIn && rows.some((r) => !r.is_me) && <Text style={styles.cardDesc}>Vezi o poreclă urâtă? Apasă pe ⚑ ca s-o raportezi.</Text>}
    </ScrollView>
  );
}

const styles = ss({
  pad: { padding: 16, paddingBottom: 60 },
  back: { alignSelf: 'flex-start', paddingVertical: 6, marginBottom: 4 },
  backText: { color: C.muted, fontFamily: F.mono, fontSize: 11, letterSpacing: 2 },
  cardDesc: { color: C.muted, fontFamily: F.body, fontSize: 14, marginTop: 10, lineHeight: 19 },
  tabRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  tab: { flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: 4, paddingVertical: 8, alignItems: 'center', backgroundColor: C.surface },
  tabOn: { borderColor: C.neon, backgroundColor: C.neon + '14' },
  tabText: { color: C.muted, fontFamily: F.mono, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase' },
  podium: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderRadius: 8,
    padding: 14,
    marginTop: 10,
    backgroundColor: C.card,
  },
  podiumRank: { fontFamily: F.display, fontSize: 40, lineHeight: 42, width: 52 },
  podiumName: { fontFamily: F.semi, fontSize: 20, letterSpacing: 0.5 },
  medal: { color: C.muted, fontFamily: F.mono, fontSize: 10, letterSpacing: 1.5, marginTop: 2 },
  podiumScore: { fontFamily: F.display, fontSize: 34 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  rowRank: { color: C.muted, fontFamily: F.mono, fontSize: 13, width: 28 },
  rowName: { color: C.text, fontFamily: F.bodySemi, fontSize: 15, flex: 1 },
  rowScore: { color: C.text, fontFamily: F.display, fontSize: 20 },
  me: { borderColor: C.neon },
  flag: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  flagText: { color: C.muted, fontFamily: F.body, fontSize: 16 },
  nameCard: { borderWidth: 1, borderColor: C.border, borderRadius: 8, padding: 14, marginTop: 14, backgroundColor: C.card },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nameLabel: { color: C.muted, fontFamily: F.mono, fontSize: 10, letterSpacing: 1.5 },
  nameValue: { color: C.text, fontFamily: F.semi, fontSize: 20, marginTop: 4 },
  changeBtn: { borderWidth: 1, borderColor: C.neon, borderRadius: 4, paddingVertical: 8, paddingHorizontal: 12 },
  changeText: { color: C.neon, fontFamily: F.mono, fontSize: 10, letterSpacing: 1.5 },
  nameInput: { borderWidth: 1, borderColor: C.border, borderRadius: 6, color: C.text, fontFamily: F.semi, fontSize: 18, paddingHorizontal: 12, paddingVertical: 10, marginTop: 8, backgroundColor: C.surface },
  errText: { color: C.pink, fontFamily: F.body, fontSize: 13, marginTop: 8 },
  cancel: { alignSelf: 'center', marginTop: 12, paddingVertical: 4 },
});
