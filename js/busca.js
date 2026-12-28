// Busca do catálogo: sem acento, por partes, e com os nomes que se usam na loja.
import { semAcento } from './util.js';
import { MOD } from './dados.js';

// O catálogo mistura nomes oficiais, de Portugal e da fábrica. Aqui, o jeito de falar do balcão.
const TOP = ['top case', 'caixa superior', 'top box'], MOTOR = ['protecao de motor', 'protecoes de motor', 'protecao do motor', 'protecoes do motor', 'protetores de motor', 'protetor de motor', 'defesas de motor'], ALF = ['alforge'], BAG = ['bagageiro', 'porta cargas', 'suporte traseiro'];
const TAMBEM = {
  guidao: ['guidao', 'guiador'], pedaleira: ['pedaleira', 'pousa pes', 'poisa pes', 'apoios de pes'], estribo: ['pedaleira', 'poisa pes', 'apoios de pes'], banco: ['assento'],
  escapamento: ['escapamento', 'silenciador'], ponteira: ['ponteira', 'silenciador'], descarga: ['escapamento', 'silenciador'], bau: TOP, bauleto: TOP, topcase: TOP,
  milha: ['neblina', 'antinevoeiro'], neblina: ['neblina', 'antinevoeiro'], farol: ['farol', 'farois'], roda: ['roda', 'jante'], aro: ['roda', 'jante'], espelho: ['retrovisor'],
  pisca: ['pisca', 'indicadores'], seta: ['pisca', 'indicadores'], manopla: ['manopla', 'punho'], punho: ['punho', 'manopla'], paralama: ['paralama', 'guarda lama'], tanque: ['tanque', 'deposito'],
  matacachorro: MOTOR, slider: MOTOR, parabrisa: ['para-brisa', 'para brisa', 'vidro'], bolha: ['para-brisa', 'para brisa', 'viseira'], cambio: ['cambio', 'mudancas'], marcha: ['cambio', 'mudancas'],
  bagageiro: BAG, rack: BAG, mala: [...ALF, 'top case'], malalateral: ALF, bolsa: ['bolsa', 'alforge', 'saco'], bolsalateral: ALF, encosto: ['encosto'], sissybar: ['encosto'], sissy: ['encosto'], peito: ['carter'], capa: ['capa', 'cobertura'], grade: ['grade', 'grelha'], viseira: ['viseira']
};
const CHAVES = Object.keys(TAMBEM), VAZIAS = new Set(['de', 'do', 'da', 'dos', 'das', 'para', 'com', 'e', 'o', 'a']);
// Expressões de duas palavras viram uma só antes da busca
const JUNTAS = [[/mata[\s-]+cachorros?/g, 'matacachorro'], [/para[\s-]+brisas?/g, 'parabrisa'], [/para[\s-]+lamas?/g, 'paralama'], [/malas? laterai?s?\w*/g, 'malalateral'], [/bolsas? laterai?s?\w*/g, 'bolsalateral'], [/sissy[\s-]+bar/g, 'sissybar'], [/top[\s-]+case/g, 'topcase']];
// As observações ficam de fora: "não compatível com Himalayan" não pode aparecer para quem busca Himalayan.
export const indexar = d => semAcento([d.c, d.n, d.n0, d.g].join(' '));

/* Moto escrita na busca: "himalayan", "classic 350", "gt", "retrovisor bear". Nomes compostos vêm primeiro,
   para "super meteor" não virar Meteor 350 nem "goan classic" virar Classic. */
const MOTO = [['super meteor', 'SUPER METEOR'], ['supermeteor', 'SUPER METEOR'], ['goan classic', 'GOAN CLASSIC'], ['continental gt', 'CONTINENTAL GT'], ['continental', 'CONTINENTAL GT'], ['gt', 'CONTINENTAL GT'], ['goan', 'GOAN CLASSIC'],
  ['himalayan', 'HIMALAYAN'], ['himalaia', 'HIMALAYAN'], ['interceptor', 'INTERCEPTOR'], ['guerrilla', 'GUERRILLA'], ['guerrila', 'GUERRILLA'], ['shotgun', 'SHOTGUN'], ['classic', 'CLASSIC'], ['meteor', 'METEOR'], ['bullet', 'BULLET'], ['hunter', 'HNTR'], ['hntr', 'HNTR'], ['bear', 'BEAR']];
const acharMotos = t => {
  for (const [fala, nome] of MOTO) {
    const m = t.match(new RegExp(`(^| )${fala}( ?(350|450|650))?(?= |$)`));
    if (!m) continue;
    const todas = MOD.map((x, i) => [x, i]).filter(([x]) => x.replace(/ \d+$/, '') == nome), certas = m[3] ? todas.filter(([x]) => x.endsWith(m[3])) : todas;
    return { motos: (certas.length ? certas : todas).map(x => x[1]), resto: t.replace(m[0], ' ').replace(/\s+/g, ' ').trim() };
  }
  return { motos: [], resto: t };
};
/* Devolve a função que testa uma peça. Ela carrega .motos (modelos citados) e .resto (o que sobrou da busca). */
export const preparar = texto => {
  const { motos, resto } = acharMotos(semAcento(texto).trim().replace(/\s+/g, ' '));
  const t = JUNTAS.reduce((s, [re, p]) => s.replace(re, p), resto);
  let ps = t.split(/\s+/).filter(Boolean); if (ps.some(p => !VAZIAS.has(p)) || motos.length) ps = ps.filter(p => !VAZIAS.has(p));
  const op = ps.map(p => {
    const um = p.length > 4 && p.endsWith('s') ? p.slice(0, -1) : p;            // plural simples
    return [p, um, ...CHAVES.filter(k => k == p || k == um || (p.length > 3 && k.startsWith(p))).flatMap(k => TAMBEM[k])];
  });
  const f = d => (!motos.length || motos.some(m => d.m.includes(m))) && op.every(o => o.some(x => d.x.includes(x)));
  return Object.assign(f, { motos, resto });
};
