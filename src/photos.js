// Pozele din aplicație și poza + descrierea fiecărui serviciu (folosite pe prima pagină și în Admin → Prețuri)
export const PHOTOS = {
  fade: require('../assets/photos/fade.jpg'),
  fade2: require('../assets/photos/fade2.jpg'),
  shave: require('../assets/photos/shave.jpg'),
  pole: require('../assets/photos/pole.jpg'),
  razor: require('../assets/photos/razor.jpg'),
  beard: require('../assets/photos/beard.jpg'),
  clippers: require('../assets/photos/clippers.jpg'),
  hooks: require('../assets/photos/hooks.jpg'),
  tuns: require('../assets/photos/tuns.jpg'),
  barba: require('../assets/photos/barba.jpg'),
  tunsBarba: require('../assets/photos/tuns-barba.jpg'),
};

const SVC_INFO = {
  tuns: { desc: 'Fade sau clasic, cum îți stă bine.', img: PHOTOS.tuns },
  'aranjat barbă': { desc: 'Contur cu brici, formă curată și finisaj.', img: PHOTOS.barba },
  barbă: { desc: 'Contur cu brici, formă curată și finisaj.', img: PHOTOS.barba },
  'tuns + barbă': { desc: 'Pachetul complet, într-o singură vizită.', img: PHOTOS.tunsBarba },
};
const FALLBACK = [PHOTOS.fade2, PHOTOS.razor, PHOTOS.clippers, PHOTOS.beard];
// poza pusă de Papu din Admin are prioritate; altfel, cea din aplicație
export const svcInfo = (s, i) => {
  const base = SVC_INFO[(s.name || '').trim().toLowerCase()] || { desc: '', img: FALLBACK[i % FALLBACK.length] };
  return s.photo_url ? { ...base, img: { uri: s.photo_url } } : base;
};
