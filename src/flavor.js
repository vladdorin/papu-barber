// Varianta interfeței, aleasă la build (Expo pune valorile EXPO_PUBLIC_* direct în cod):
//   v1 (implicit): tema industrială întunecată, aplicația din magazine
//   v2: tema luminoasă, inspirată din site-ul nou (EXPO_PUBLIC_UI=v2)
//   v3: v2 + prima pagină cu elemente din v1 (hero cu poze, textele v1, serviciile în carusel) (EXPO_PUBLIC_UI=v3)
// DEMO (EXPO_PUBLIC_DEMO=1, pentru teste): date de test pentru cont și admin, fără scrieri în baza de date,
// ca să se vadă toate ecranele fără login real.
export const V3 = process.env.EXPO_PUBLIC_UI === 'v3';
export const V2 = process.env.EXPO_PUBLIC_UI === 'v2' || V3; // v3 folosește tot designul v2
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1'; // doar la build-urile de test (v2, v3 sau v1 local); producția nu-l setează
