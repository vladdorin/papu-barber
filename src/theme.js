import { Platform, StyleSheet } from 'react-native';

// Tema: lumină caldă (fildeș), sticlă mată, negru cald ca accent principal, alamă ca detaliu.
const INK = '#1a1816';
const C2 = {
  bg: '#f3efe9',
  surface: '#fbf9f6',
  card: '#ffffff',
  border: '#e4ddd2',
  cyan: INK,
  pink: '#a87b44',
  lime: INK,
  purple: '#a87b44',
  neon: INK,
  text: INK,
  muted: '#857d74',
  danger: '#b5543c',
  overlay: 'rgba(40,32,24,0.38)',
  brass: '#a87b44',
  brass2: '#d8b47c',
  line: 'rgba(26,24,22,0.09)',
  ink2: '#4a443e',
};

export const C = C2;

// Sticla: pe web, alb translucid (cu blur în spate). Pe telefon nu avem blur, iar textul de dedesubt s-ar vedea
// prin card, așa că folosim aceeași nuanță, opacă: albul amestecat cu fundalul aplicației.
export function glass(a) {
  if (Platform.OS === 'web') return `rgba(255,255,255,${a})`;
  const mix = [243, 239, 233].map((c) => Math.round(255 * a + c * (1 - a)));
  return `rgb(${mix.join(',')})`;
}

// Jocurile rămân „pe întuneric” (ecran de consolă), pe tonuri calde: espresso și alamă.
export const CG = {
  bg: '#17130f',
  surface: '#211b16',
  card: '#2a231c',
  border: '#3d3228',
  neon: '#e3c48e',
  cyan: '#e3c48e',
  lime: '#e3c48e',
  pink: '#d08a5c',
  purple: '#d08a5c',
  text: '#f5efe6',
  muted: '#a39482',
  danger: '#b5654d',
  overlay: 'rgba(5,6,7,0.78)',
  brass: '#c9a46a',
  brass2: '#c9a46a',
  line: '#3c4247',
  ink2: '#c4c8cc',
};

// Fonturi încărcate în App.js (vezi useFonts): Inter (tot), Instrument Serif italic (cuvântul accentuat
// din titluri) și Barlow Condensed (titlurile mari de pe prima pagină și din jocuri).
const F2 = {
  display: 'Inter-ExtraBold',
  semi: 'Inter-SemiBold',
  body: 'Inter-Regular',
  bodySemi: 'Inter-SemiBold',
  mono: 'Inter-SemiBold',
  serif: 'InstrumentSerif-Italic',
  light: 'Inter-Light',
  thin: 'Inter-ExtraLight',
  medium: 'Inter-Medium',
  bold: 'Inter-Bold',
};
export const F = F2;

// Titlurile scrise cu majuscule devin „Propoziție”: „PAPU ARCADE” → „Papu arcade”
export function sentence(s) {
  if (typeof s !== 'string') return s;
  const letters = s.replace(/[^A-Za-zĂÂÎȘȚăâîșț]/g, '');
  if (letters.length < 2 || letters !== letters.toUpperCase()) return s;
  const low = s.toLowerCase();
  return low.charAt(0).toUpperCase() + low.slice(1);
}

// ---- Stilurile ecranelor (cont, admin, arcade, dialoguri…) trec prin ss(), care le aduce la tema aplicației:
// titlurile cu majuscule devin text normal, strâns; etichetele mici rămân cu majuscule, dar mai fine;
// cifrele mari devin subțiri; chenarele cu colțuri mici devin sticlă rotunjită.

const GLASS_EDGE = 'rgba(255,255,255,0.95)';
function v2Style(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return o;
  const r = { ...o };
  const fs = r.fontSize ?? 15;
  if (r.fontFamily) {
    const display = r.fontFamily === F2.display || r.fontFamily === F2.semi || r.fontFamily === F2.mono;
    if (r.textTransform === 'uppercase') {
      if (fs >= 17) {
        delete r.textTransform;
        r.fontFamily = fs >= 30 ? F2.display : F2.bold;
        r.letterSpacing = -fs * 0.035;
      } else {
        r.fontFamily = F2.semi;
        r.letterSpacing = Math.min(r.letterSpacing ?? 1.2, 1.4);
      }
    } else if (display && fs >= 34) {
      r.fontFamily = F2.light; // cifre și sume mari: subțiri, ca pe site
      r.letterSpacing = -fs * 0.05;
    } else if (r.fontFamily === F2.display) {
      r.fontFamily = F2.bold;
      r.letterSpacing = -fs * 0.03;
    } else if (display && (r.letterSpacing ?? 0) > 1.6 && fs < 14) {
      r.letterSpacing = 1.3;
    }
    if (r.lineHeight && r.lineHeight < fs * 1.08) r.lineHeight = Math.round(fs * 1.12);
    // textul nu primește umbre de cutie
    if (!r.backgroundColor && !r.borderWidth) {
      delete r.shadowColor; delete r.shadowOpacity; delete r.shadowRadius; delete r.shadowOffset; delete r.elevation; delete r.boxShadow;
    }
    // etichetele cu lățime fixă nu se rup pe două rânduri
    if (typeof r.width === 'number' && r.width < 90 && fs < 14 && (r.letterSpacing ?? 0) >= 1) r.width = r.width + 18;
  }
  const boxed = (r.borderWidth ?? 0) >= 1 && (r.borderRadius ?? 0) <= 10;
  if (boxed) {
    r.borderRadius = (r.padding || r.paddingVertical || r.paddingHorizontal || r.overflow === 'hidden') ? 22 : 14;
    r.borderWidth = StyleSheet.hairlineWidth;
    if (r.borderColor === C2.border || r.borderColor === C2.neon || r.borderColor === undefined) r.borderColor = GLASS_EDGE;
    if (r.backgroundColor === C2.card || r.backgroundColor === C2.surface || r.backgroundColor === undefined) r.backgroundColor = glass(0.7);
    r.shadowColor = '#46321a';
    r.shadowOpacity = 0.1;
    r.shadowRadius = 16;
    r.shadowOffset = { width: 0, height: 8 };
  } else if (typeof r.borderRadius === 'number' && r.borderRadius > 0 && r.borderRadius <= 8) {
    r.borderRadius = Math.round(r.borderRadius * 2.5);
  }
  return r;
}

// Folosit în loc de StyleSheet.create în ecranele comune
export function ss(sheet) {
  const out = {};
  for (const k of Object.keys(sheet)) out[k] = v2Style(sheet[k]);
  return StyleSheet.create(out);
}
