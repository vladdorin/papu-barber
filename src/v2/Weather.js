// Vremea la ora programării (Open-Meteo: gratuit, fără cheie, prognoză pe 16 zile).
import React from 'react';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { dayString } from '../slots';

export const SALON = { lat: 46.079049, lon: 23.5613829 }; // Strada Tulnicului, Alba Iulia (OpenStreetMap)

let cache = null; // { at, map: Map('YYYY-MM-DDTHH:00' -> {...}) }
let inflight = null;

export function loadWeather() {
  if (cache && Date.now() - cache.at < 30 * 60000) return Promise.resolve(cache.map);
  if (inflight) return inflight;
  const q = `latitude=${SALON.lat}&longitude=${SALON.lon}&timezone=Europe%2FBucharest&forecast_days=16&hourly=temperature_2m,apparent_temperature,weather_code,precipitation_probability,is_day`;
  inflight = (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500 * attempt));
      try {
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
        if (!r.ok) continue;
        const h = (await r.json()).hourly;
        const map = new Map();
        h.time.forEach((t, i) =>
          map.set(t, { t: h.temperature_2m[i], a: h.apparent_temperature[i], code: h.weather_code[i], pp: h.precipitation_probability[i] ?? 0, day: !!h.is_day[i] })
        );
        cache = { at: Date.now(), map };
        return map;
      } catch {
        /* reîncercăm */
      }
    }
    throw new Error('Prognoza nu răspunde');
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

// prognoza pentru ora cea mai apropiată de data dată (ora României = ora telefonului lui Papu)
export function weatherAt(map, date) {
  if (!map || !date) return null;
  const d = new Date(date.getTime() + 30 * 60000);
  return map.get(`${dayString(d)}T${String(d.getHours()).padStart(2, '0')}:00`) || null;
}

export function wxKind(code, day) {
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (code === 3) return 'cloud';
  if (code === 2 || code === 1) return day ? 'partly' : 'partly-night';
  return day ? 'sun' : 'moon';
}
export const WX_WORD = { storm: 'Furtună', snow: 'Ninsoare', rain: 'Ploaie', fog: 'Ceață', cloud: 'Înnorat', partly: 'Parțial noros', 'partly-night': 'Parțial noros', sun: 'Senin', moon: 'Senin' };
export function wxAdvice(w, kind) {
  if (kind === 'storm') return 'Furtună: ia umbrela, merită';
  if (kind === 'snow') return 'Ninge: încălțări bune';
  if (kind === 'rain' || w.pp >= 60) return 'Plouă: ia o umbrelă';
  if (w.a < -5) return 'Ger: căciulă și fular';
  if (w.a < 3) return 'Frig: geacă groasă';
  if (w.a < 12) return 'Răcoare: ia o geacă';
  if (w.a < 20) return 'Plăcut: un hanorac ajunge';
  if (w.a < 27) return 'Cald: tricou și gata';
  return 'Caniculă: vino cu apă';
}

function Sun({ cx, cy, r }) {
  return (
    <G>
      <Circle cx={cx} cy={cy} r={r + 6} fill="#ffc83d" opacity={0.18} />
      <Circle cx={cx} cy={cy} r={r} fill="url(#gSun)" />
    </G>
  );
}
function Moon({ cx, cy, s = 1 }) {
  return <Path transform={`translate(${cx} ${cy}) scale(${s})`} d="M4-14A14 14 0 1 0 14 6 11 11 0 0 1 4-14z" fill="url(#gMoon)" />;
}
function Cloud({ dx = 0, dy = 0, fill = 'url(#gCloud)' }) {
  return (
    <G transform={`translate(${dx} ${dy})`}>
      <G transform="translate(0 2.5)" fill="#5a4020" opacity={0.12}>
        <Circle cx={25} cy={38} r={9} /><Circle cx={35} cy={32} r={12} /><Circle cx={45} cy={39} r={8} /><Rect x={16} y={38} width={37} height={10} rx={5} />
      </G>
      <G fill={fill}>
        <Circle cx={25} cy={38} r={9} /><Circle cx={35} cy={32} r={12} /><Circle cx={45} cy={39} r={8} /><Rect x={16} y={38} width={37} height={10} rx={5} />
      </G>
    </G>
  );
}

export function WxIcon({ kind, size = 60 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <RadialGradient id="gSun" cx="40%" cy="35%" r="70%">
          <Stop offset="0" stopColor="#fff3b0" /><Stop offset="0.55" stopColor="#ffc83d" /><Stop offset="1" stopColor="#f59a1b" />
        </RadialGradient>
        <LinearGradient id="gCloud" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffffff" /><Stop offset="1" stopColor="#dcd6ce" />
        </LinearGradient>
        <LinearGradient id="gMoon" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#fbf3dc" /><Stop offset="1" stopColor="#d9c79c" />
        </LinearGradient>
      </Defs>
      {kind === 'sun' && <Sun cx={32} cy={32} r={16} />}
      {kind === 'moon' && <Moon cx={30} cy={32} s={1.1} />}
      {kind === 'partly' && (<><Sun cx={25} cy={25} r={13} /><Cloud dx={4} dy={6} /></>)}
      {kind === 'partly-night' && (<><Moon cx={24} cy={24} s={0.85} /><Cloud dx={4} dy={6} /></>)}
      {kind === 'cloud' && (<><Cloud dx={-8} fill="#cfc8bf" /><Cloud dx={2} dy={4} /></>)}
      {kind === 'fog' && (
        <>
          <Cloud dy={-2} />
          <Line x1={16} y1={53} x2={48} y2={53} stroke="#bdb5aa" strokeWidth={2.4} strokeLinecap="round" />
          <Line x1={22} y1={58} x2={42} y2={58} stroke="#bdb5aa" strokeWidth={2.4} strokeLinecap="round" />
        </>
      )}
      {kind === 'rain' && (
        <>
          <Cloud dy={-4} />
          {[26, 35, 44].map((x) => <Line key={x} x1={x} y1={51} x2={x - 2} y2={57} stroke="#5b8fd6" strokeWidth={2.4} strokeLinecap="round" />)}
        </>
      )}
      {kind === 'snow' && (
        <>
          <Cloud dy={-4} />
          {[25, 35, 44].map((x) => <Circle key={x} cx={x} cy={55} r={2} fill="#9fb6d6" />)}
        </>
      )}
      {kind === 'storm' && (<><Cloud dy={-4} /><Path d="M34 46l-6 9h5l-3 8 9-11h-5l3-6z" fill="#ffc83d" /></>)}
    </Svg>
  );
}
