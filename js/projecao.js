/* Projeção de compra e transferência.
   Cada quantidade digitada é gravada sozinha, com nova tentativa se a internet falhar. */
import { E, ao, avisar } from './estado.js';
import { db } from './banco.js';
import { TIPOS, LOJAS } from './dados.js';
import { espera } from './util.js';

const sujo = new Set(), gravando = new Set(), relogio = {}, campos = {};
const base = {};                 // última linha conhecida do banco, por peça
export const conflito = {};      // valor que outra pessoa mudou enquanto alguém digitava aqui
export const salvamento = { texto: '', tipo: '' };
const dizer = (texto, tipo = '') => { Object.assign(salvamento, { texto, tipo }); avisar('salvamento') };

export const qtd = (c, k) => E.plano[c]?.[k] || 0;
export const temPlano = c => TIPOS.some(k => qtd(c, k));
export const lista = k => E.itens.filter(d => qtd(d.c, k));
export const soma = k => lista(k).reduce((s, d) => s + qtd(d.c, k), 0);
export const origem = k => k == 't01' ? 0 : k == 't10' ? 1 : -1;
// Pedidos emitidos que ainda não estão na planilha de estoque
const mov = (c, k) => +E.mov[c]?.[k] || 0;
export const saindo = (c, u) => mov(c, u ? 't10' : 't01');
export const transferivel = (c, u) => Math.max(0, E.por[c].s[u] - saindo(c, u));
export const fica = d => { const t = k => qtd(d.c, k) + mov(d.c, k); return [d.s[0] + t('c0') - t('t01') + t('t10'), d.s[1] + t('c1') - t('t10') + t('t01')] };
export const problema = c => {
  const d = E.por[c], a = [];
  ['t01', 't10'].forEach(k => { const u = origem(k), s = saindo(c, u); if (qtd(c, k) > transferivel(c, u)) a.push(`${LOJAS[u]} tem ${d.s[u]} em estoque${s ? `, ${s} já saindo em pedidos,` : ''} e a transferência pede ${qtd(c, k)}.`) });
  if (qtd(c, 't01') && qtd(c, 't10')) a.push('Há transferência nos dois sentidos.');
  return a.join(' ');
};

const limpo = o => { const r = {}; for (const k of TIPOS) { const v = Math.floor(Number(o?.[k])); if (v > 0) r[k] = Math.min(v, 9999) } return r };
export const definir = (c, o) => {
  const v = limpo(o);
  if (Object.keys(v).length) E.plano[c] = v; else delete E.plano[c];
  avisar('plano', c);
};

const enviar = async c => {
  clearTimeout(relogio[c]);
  if (gravando.has(c) || !sujo.has(c)) return;
  gravando.add(c); sujo.delete(c);
  const ks = [...(campos[c] || TIPOS)]; campos[c] = new Set; dizer('Salvando…', 'indo');
  try {
    const v = Object.fromEntries(ks.map(k => [k, qtd(c, k)])), antes = Object.fromEntries(ks.map(k => [k, base[c]?.[k] || 0]));
    const r = await db.salvarProjecao(c, v, antes);
    gravando.delete(c);
    // ok=false com os mesmos valores: a gravação anterior chegou e só a resposta se perdeu
    if (!r.ok && ks.some(k => r[k] != v[k])) return brigou(c, ks, antes, r);
    base[c] = r;
    if (!sujo.has(c)) definir(c, r);
    if (sujo.has(c)) enviar(c); else if (!sujo.size && !gravando.size) dizer('Tudo salvo', 'ok');
  } catch {
    gravando.delete(c); sujo.add(c); ks.forEach(k => campos[c].add(k));
    dizer('Não foi possível salvar. Nova tentativa em instantes…', 'erro');
    relogio[c] = setTimeout(() => enviar(c), 5000);
  }
};
// Outra pessoa mudou antes: vale o que está no banco, e a tela conta o que aconteceu. Nada é gravado por cima.
const brigou = (c, ks, antes, r) => {
  const mudou = TIPOS.filter(k => r[k] != (base[c]?.[k] || 0)), meu = {};
  [...new Set([...ks, ...(campos[c] || [])])].forEach(k => { if (qtd(c, k) != r[k]) meu[k] = qtd(c, k) });
  conflito[c] = { mudou: mudou.map(k => [k, base[c]?.[k] || 0, r[k]]), meu };
  sujo.delete(c); clearTimeout(relogio[c]); campos[c] = new Set; base[c] = r;
  definir(c, r); dizer('Outra pessoa mudou uma quantidade', 'erro'); avisar('conflito', c);
};
// "Usar o meu valor": agora sobre a linha atual, por escolha de quem está na tela
export const insistir = c => { const m = conflito[c]?.meu || {}; delete conflito[c]; definir(c, { ...E.plano[c], ...m }); Object.keys(m).forEach(k => salvar(c, 0, k)) };
export const aceitar = c => { delete conflito[c]; avisar('plano', c) };
const salvar = (c, agora, k) => {
  sujo.add(c); campos[c] ??= new Set; (k ? [k] : TIPOS).forEach(x => campos[c].add(x));
  clearTimeout(relogio[c]);
  if (agora) return enviar(c);
  relogio[c] = setTimeout(() => enviar(c), 500);
};

// Uma célula mudou (tabela ou painel de detalhe)
export const digitar = (c, k, v) => { delete conflito[c]; definir(c, { ...E.plano[c], [k]: v }); salvar(c, 0, k) };
export const somar = (c, k, n) => { definir(c, { ...E.plano[c], [k]: qtd(c, k) + n }); return salvar(c, 1, k) };
// Várias peças de uma vez (limpar e desfazer), em grupos de 4
export const definirVarias = async mapa => {
  const cs = Object.keys(mapa); cs.forEach(c => definir(c, mapa[c]));
  for (let i = 0; i < cs.length; i += 4) await Promise.all(cs.slice(i, i + 4).map(c => salvar(c, 1)));
};
export const pendente = () => sujo.size + gravando.size > 0;
export const tudoSalvo = async () => {
  for (let i = 0; i < 40 && pendente(); i++) { [...sujo].forEach(enviar); await espera(200) }
  return !pendente();
};

ao('leu:projecao', linhas => {
  const veio = Object.fromEntries(linhas.map(r => [r.cod, r]));
  E.itens.forEach(({ c }) => {
    if (sujo.has(c) || gravando.has(c)) return;
    base[c] = veio[c];
    if (JSON.stringify(limpo(veio[c])) != JSON.stringify(limpo(E.plano[c]))) definir(c, veio[c]);
  });
  if (!E.planoOk) { E.planoOk = true; avisar('plano-pronto') }
});
// Depois de emitir, o banco já descontou: a tela acompanha sem gravar de novo.
export const descontar = (c, k, n) => { const v = { ...E.plano[c], [k]: Math.max(0, qtd(c, k) - n) }; base[c] = { ...base[c], [k]: Math.max(0, (base[c]?.[k] || 0) - n) }; definir(c, v) };
const despejar = () => [...sujo].forEach(enviar);
addEventListener('pagehide', despejar);
addEventListener('visibilitychange', () => document.hidden && despejar());
