// O catálogo guarda os nomes em CAIXA ALTA. Aqui eles viram texto normal,
// mantendo siglas (LED, GT, HNTR, RE) e nomes de linha (Airfly, Touring, Super Meteor).
const SIGLAS = new Set(['led', 'gt', 'hntr', 're', 'rsu', 'usb', 'abs', 'gps', 'pvc', 'eva']);
const MEDIDAS = new Set(['mm', 'cm', 'ml', 'kg', 'km']);
const PROPRIOS = ['Royal Enfield', 'British Racing Green', 'Super Meteor', 'Goan Classic', 'Continental', 'Interceptor', 'Himalayan', 'Guerrilla',
  'Shotgun', 'Classic', 'Meteor', 'Bullet', 'Bear', 'Black Magic', 'Rocker Red', 'Ice Queen', 'Long Haul', 'Low Ride', 'Air Fly', 'Airfly', 'Evo',
  'Octagon', 'Trapezium', 'Adventure', 'Rally', 'Touring', 'Urban', 'Commuter', 'Signature', 'Scrambler', 'Deluxe', 'Tripper', 'Halcyon', 'Aero', 'Drag', 'Tail Tidy', 'Custom'];
const reProprios = new RegExp(`(?<![\\p{L}\\d])(${PROPRIOS.join('|')})(?![\\p{L}\\d])`, 'giu');
const certo = Object.fromEntries(PROPRIOS.map(p => [p.toLowerCase(), p]));
const memoria = new Map();

export const nomeBonito = original => {
  const s = String(original ?? '');
  if (memoria.has(s)) return memoria.get(s);
  let r = s;
  if (!/\p{Ll}/u.test(s)) {                       // só mexe no que veio todo em maiúsculas
    r = s.replace(/[\p{L}\d]+/gu, p => {
      const m = p.toLowerCase();
      if (/\d/.test(p)) return p;                 // códigos e números ficam como estão
      if (MEDIDAS.has(m)) return m;
      if (SIGLAS.has(m) || (m.length > 1 && !/[aeiouyà-ü]/.test(m))) return p;
      return m;
    }).replace(reProprios, p => certo[p.toLowerCase()]);
    r = r.replace(/\p{L}/u, x => x.toUpperCase());
  }
  memoria.set(s, r);
  return r;
};
