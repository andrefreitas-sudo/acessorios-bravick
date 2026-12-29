// Estado do aplicativo: um só lugar com o que veio do banco, e um aviso quando algo muda.
export const E = {
  eu: null, uid: null, adm: false, geral: false, dentro: false,
  como: null,               // "ver como vendedor": { id, nome, loja }. id null = visão genérica de uma loja
  nome: '', pessoa: null,   // de quem é a tela: a própria pessoa ou a escolhida em "ver como"
  moto: -1,                 // moto escolhida no catálogo (-1 = nenhuma ou todas)
  minha: 0,                 // loja de quem está usando: 0 = Rio Preto, 1 = Prudente
  itens: [], por: {},       // catálogo (lista e por código)
  plano: {}, planoOk: false,// projeção de compra e transferência
  mov: {},                  // unidades em pedidos emitidos que ainda não estão no estoque
  sols: [], solsOk: false,  // pedidos dos vendedores
  peds: [], pedsOk: false,  // pedidos emitidos
  orcs: [], orcsOk: false,  // orçamentos salvos
  semRede: false, lidoEm: null, ultimaTecla: 0
};
const ouvintes = {};
export const ao = (assunto, f) => (ouvintes[assunto] ??= []).push(f);
export const avisar = (assunto, dado) => (ouvintes[assunto] || []).forEach(f => f(dado));

/* Valor único: é o que todo mundo vê (o banco já soma peça e instalação quando existe).
   As partes d.v (tabela), d.pv (ajustado) e d.mo (mão de obra) só existem na tela do ADM. */
export const precoDe = c => E.por[c]?.valor ?? null;
export const instalado = c => !!E.por[c]?.inst;
export const precoPeca = d => d.pv ?? d.v ?? null;
export const aplicarValor = x => { const d = E.por[x.cod], v = x.valor == null ? null : +x.valor; if (!d || (d.valor === v && d.inst === !!x.instalado)) return false; d.valor = v; d.inst = !!x.instalado; return true };
export const aplicarPartes = x => { const d = E.por[x.cod], n = y => y == null ? null : +y; if (!d || (d.v === n(x.preco) && d.pv === n(x.preco_manual) && d.mo === n(x.mao_obra))) return false; d.v = n(x.preco); d.pv = n(x.preco_manual); d.mo = n(x.mao_obra); return true };
// Depois de gravar uma parte, a mesma conta que o banco faz
export const recalcular = d => { const p = precoPeca(d); d.valor = p > 0 ? Math.round((p + (d.mo || 0)) * 100) / 100 : null; d.inst = p > 0 && d.mo != null };
/* O que dizer da instalação em cada item de um orçamento: [{v, i}]. "Somente a peça" só aparece
   quando o orçamento mistura os dois casos, para o cliente não se confundir. */
export const textoInstalacao = itens => { const misto = itens.some(x => x.i && x.v != null) && itens.some(x => !x.i && x.v != null); return x => x.v == null ? '' : x.i ? 'Instalação incluída' : misto ? 'Somente a peça' : '' };
export const SITUACAO_SOL = adm => adm
  ? { nova: 'Nova', compra: 'Em compra', transferencia: 'Em transferência', chegou: 'Chegou', recusada: 'Recusada', cancelada: 'Cancelada pelo vendedor' }
  : { nova: 'Em análise', compra: 'Em compra', transferencia: 'Vindo da outra loja', chegou: 'Chegou na loja', recusada: 'Não aprovado', cancelada: 'Cancelado por você' };
export const COR_SOL = { nova: 'alerta', compra: 'info', transferencia: 'info', chegou: 'ok', recusada: '', cancelada: '' };
