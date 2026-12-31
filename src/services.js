// Ordinea serviciilor, după popularitate: tuns, tuns + barbă, barbă. Orice alt serviciu vine după ele, după preț.
const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function rank(name) {
  const n = plain(name);
  const tuns = n.includes('tuns');
  const barba = n.includes('barb');
  if (tuns && !barba) return 0;
  if (tuns) return 1;
  return barba ? 2 : 3;
}
export const byPopularity = (list) => [...list].sort((a, b) => rank(a.name) - rank(b.name) || Number(a.price_ron) - Number(b.price_ron));
