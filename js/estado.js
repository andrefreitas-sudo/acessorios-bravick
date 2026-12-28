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

export const precoDe = c => { const d = E.por[c]; return d ? d.pv ?? d.v : null };
export const SITUACAO_SOL = adm => adm
  ? { nova: 'Nova', compra: 'Em compra', transferencia: 'Em transferência', chegou: 'Chegou', recusada: 'Recusada', cancelada: 'Cancelada pelo vendedor' }
  : { nova: 'Em análise', compra: 'Em compra', transferencia: 'Vindo da outra loja', chegou: 'Chegou na loja', recusada: 'Não aprovado', cancelada: 'Cancelado por você' };
export const COR_SOL = { nova: 'alerta', compra: 'info', transferencia: 'info', chegou: 'ok', recusada: '', cancelada: '' };
