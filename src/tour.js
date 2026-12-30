// Ținte pentru tutorial: ecranele își înregistrează elementele, iar tutorialul le găsește și le evidențiază.
const nodes = {};

export function tourRef(name) {
  return (node) => {
    if (node) nodes[name] = node;
    else delete nodes[name];
  };
}

// Întoarce {x, y, w, h} în coordonatele ecranului, sau null dacă ținta nu e pe ecran acum
export function measureTarget(name) {
  return new Promise((resolve) => {
    const n = nodes[name];
    if (!n || !n.measureInWindow) return resolve(null);
    n.measureInWindow((x, y, w, h) => {
      if (w === 0 && h === 0) return resolve(null);
      resolve({ x, y, w, h });
    });
  });
}

// Derulare comandată de tutorial (ex.: coboară până la servicii)
const scrollers = {};
export function registerScroller(name, fn) {
  scrollers[name] = fn;
  return () => delete scrollers[name];
}
export function scrollTour(name, y) {
  scrollers[name]?.(y);
}
