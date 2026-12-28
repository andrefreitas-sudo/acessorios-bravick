// Peças que os vendedores pedem (zeradas na loja deles) e a análise do ADM.
import { E, ao, SITUACAO_SOL, COR_SOL } from './estado.js';
import { $, esc, dataHora, pintarEm, nomePessoa, num4 } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { LOJAS, LOJAS_LONGO, IDX_LOJA, foto } from './dados.js';
import { janela, aviso, nota, vazio, ossos, ocupar, confirmar } from './ui.js';
import { db, reler, SO_CONSULTA } from './banco.js';
import { qtd, tudoSalvo, transferivel, saindo } from './projecao.js';

/* ---------- vendedor: pedir uma peça ---------- */
export const pedirPeca = c => {
  const d = E.por[c], o = 1 - E.minha;
  const j = janela({
    titulo: 'Pedir peça', corpo: `<div class="item-topo">${foto(d, 'mini')}<div><b>${esc(nomeBonito(d.n))}</b><small class="rb-cod">${esc(c)}</small></div></div>
<p class="rb-apoio">${d.s[o] ? `Zerada na sua loja. Há ${d.s[o]} em ${LOJAS[o]}.` : 'Zerada nas duas lojas.'} O ADM decide se compra ou transfere, e você acompanha em Meus pedidos.</p>
${E.como ? nota('info', SO_CONSULTA) : ''}<form class="rb-form" id="f-pedir" novalidate><label class="rb-campo">Quantidade<input class="rb-entrada curta" name="q" type="number" inputmode="numeric" min="1" max="99" value="1" autofocus></label>
<label class="rb-campo">Cliente<small>Opcional</small><input class="rb-entrada" name="c" maxlength="80" autocomplete="off" autocapitalize="words"></label>
<label class="rb-campo">Observação<small>Opcional</small><textarea class="rb-entrada" name="o" rows="2" maxlength="300" placeholder="Ex.: cliente aguarda para a revisão"></textarea></label><p class="rb-erro-campo" role="alert" hidden></p></form>`,
    pe: '<button type="button" class="rb-bt" data-fechar>Cancelar</button><button class="rb-bt pri" form="f-pedir"' + (E.como ? ' disabled' : '') + '>Enviar ao ADM</button>'
  });
  const f = j.q('form'), erro = t => { const e = j.q('[role=alert]'); e.hidden = false; e.textContent = t };
  f.elements.q.select();
  f.oninput = () => j.q('[role=alert]').hidden = true;
  f.onsubmit = e => {
    e.preventDefault();
    const q = Math.floor(+f.elements.q.value);
    if (!(q >= 1 && q <= 99)) { erro('Digite uma quantidade de 1 a 99.'); return f.elements.q.focus() }
    ocupar(j.q('.pri'), async () => {
      try { await db.solicitar(c, q, f.elements.c.value, f.elements.o.value) } catch (x) { return erro(x?.message || 'Não foi possível enviar. Tente de novo.') }
      j.fechar(); aviso('Pedido enviado ao ADM para análise.'); await reler();
    });
  };
};

/* ---------- lista ---------- */
let filtro = null;
const GRUPO = s => s == 'nova' ? 'nova' : ['compra', 'transferencia'].includes(s) ? 'anda' : 'fim';
// Quanto ainda dá para transferir: estoque da outra loja, menos o que já sai em pedidos, menos a projeção
const conta = s => { const d = E.por[s.cod], u = IDX_LOJA[s.loja], o = 1 - u; return { d, u, o, livre: d ? transferivel(s.cod, o) - qtd(s.cod, u ? 't01' : 't10') : 0 } };
const botoes = s => {
  if (!E.adm) return s.st == 'nova' ? `<button type="button" class="rb-bt peq" data-s="cancelar" data-i="${s.id}" ${E.como ? `disabled title="${SO_CONSULTA}"` : ''}>Cancelar pedido</button>` : '';
  const { d, o, livre } = conta(s), b = (a, t, cls = '', x = '') => `<button type="button" class="rb-bt peq ${cls}" data-s="${a}" data-i="${s.id}" ${x}>${t}</button>`;
  if (s.st == 'nova') {
    const pode = livre >= s.qtd;
    return (d && d.s[o] > 0 ? b('transferencia', icone('transferir') + `Transferir de ${LOJAS[o]}`, pode ? 'escuro' : '', pode ? '' : 'disabled') : '') + b('compra', icone('comprar') + 'Comprar', pode ? '' : 'escuro') + b('recusar', 'Recusar', 'leve');
  }
  const anda = GRUPO(s.st) == 'anda';
  return (anda ? b('chegou', icone('certo') + 'Marcar que chegou') : '') + ((anda && !s.pedido) || s.st == 'recusada' ? b('nova', 'Voltar para análise', 'leve') : '');
};
const cartao = s => {
  const { d, u, o, livre } = conta(s), bt = botoes(s);
  const partes = [E.adm && `Para ${LOJAS_LONGO[u]}`, E.adm && `pedido por ${esc(nomePessoa(s.vendedor_nome))}`, dataHora(s.criado_em)].filter(Boolean).join(', ');
  return `<li class="sol rb-cartao">${foto(d, 'media')}<div class="sol-t"><div class="sol-n"><h2><span class="rb-num">${+s.qtd} ×</span> ${esc(nomeBonito(s.nome))}</h2><span class="rb-selo ${COR_SOL[s.st]}">${SITUACAO_SOL(E.adm)[s.st]}</span></div>
<p class="rb-apoio"><span class="rb-cod">${esc(s.cod)}</span></p><p class="rb-apoio">${partes[0].toUpperCase() + partes.slice(1)}</p>
${s.cliente ? `<p>Cliente: <b>${esc(s.cliente)}</b></p>` : ''}${s.obs ? `<p class="fala">${esc(s.obs)}</p>` : ''}
${E.adm && d ? `<p class="rb-apoio">Estoque: ${d.s[0]} em ${LOJAS[0]}, ${d.s[1]} em ${LOJAS[1]}.${s.st == 'nova' && d.s[o] > 0 && livre < s.qtd ? ` Para transferir, ${livre > 0 ? `restam ${livre}` : 'não resta nada'} em ${LOJAS[o]}${saindo(s.cod, o) ? ` (${saindo(s.cod, o)} já saindo em pedidos)` : ''}.` : ''}</p>` : ''}
${E.adm && s.st != 'nova' && s.analisado_por ? `<p class="rb-apoio">Analisado por ${esc(nomePessoa(s.analisado_por))}.${s.pedido ? ` Pedido nº ${num4(s.pedido)}.` : s.em_projecao ? ' Falta emitir em <a class="rb-link" href="#reposicao/resumo">Reposição</a>.' : ''}</p>` : ''}
${s.resposta ? `<p><b>${E.adm ? 'Resposta' : 'Resposta do ADM'}:</b> ${esc(s.resposta)}</p>` : ''}</div>${bt ? `<div class="sol-a rb-acoes">${bt}</div>` : ''}</li>`;
};
const pintar = () => {
  if (!$('sols')) return;
  if (!E.solsOk) return pintarEm($('sols'), ossos(3, 120));
  const n = g => E.sols.filter(s => !g || GRUPO(s.st) == g).length;
  if (filtro == null) filtro = E.adm ? 'nova' : '';
  pintarEm($('sols-f'), (E.adm ? [['nova', 'Novas'], ['anda', 'Em andamento'], ['fim', 'Encerradas'], ['', 'Todas']] : [['', 'Todos'], ['nova', 'Em análise'], ['anda', 'Em andamento'], ['fim', 'Encerrados']])
    .map(([v, t]) => `<button type="button" class="rb-ficha" data-g="${v}" data-f="g-${v}" aria-pressed="${filtro == v}">${t}<span class="rb-num">${n(v)}</span></button>`).join(''));
  const l = E.sols.filter(s => !filtro || GRUPO(s.st) == filtro);
  pintarEm($('sols'), l.length ? `<ul class="sols">${l.map(cartao).join('')}</ul>` : `<div class="rb-cartao">${!E.sols.length
    ? E.como && !E.como.id ? vazio('solicitar', 'Aqui aparecem os pedidos de cada vendedor', 'Esta visão é da loja, não de uma pessoa, por isso a lista fica vazia.') : vazio('solicitar', E.adm ? 'Nenhum pedido dos vendedores' : 'Você ainda não pediu peças', E.adm ? 'Quando um vendedor pedir uma peça zerada na loja dele, ela aparece aqui.' : 'No catálogo, as peças zeradas na sua loja têm o botão Pedir peça.', E.adm ? '' : '<a class="rb-bt" href="#catalogo">Ir ao catálogo</a>')
    : filtro == 'nova' && E.adm ? vazio('certo', 'Tudo analisado', 'Nenhuma solicitação nova esperando por você.') : vazio('solicitar', 'Nada aqui', 'Nenhum pedido nesta situação.')}</div>`);
};

const agir = (b, f, texto, desfazer) => ocupar(b, async () => {
  try { await f(); aviso(texto, desfazer) } catch (x) { aviso(x?.message || 'Não foi possível concluir. Tente de novo.') }
  await reler();
});
const recusar = i => {
  const j = janela({
    titulo: 'Recusar pedido', corpo: '<form id="f-rec" class="rb-form"><label class="rb-campo">Motivo<small>Opcional. O vendedor vai ler.</small><input class="rb-entrada" id="rm" maxlength="300" autocomplete="off" autofocus></label></form>',
    pe: '<button type="button" class="rb-bt" data-fechar>Voltar</button><button class="rb-bt pri" form="f-rec">Recusar pedido</button>'
  });
  j.q('form').onsubmit = e => { e.preventDefault(); const t = j.q('#rm').value; agir(j.q('.pri'), async () => { await db.analisar(i, 'recusada', t); j.fechar() }, 'Pedido recusado.', { nome: 'Desfazer', fazer: () => agir(null, () => db.analisar(i, 'nova'), 'Voltou para análise.') }) };
};
export const telaSolicitacoes = {
  montar(el) {
    el.innerHTML = `<div class="tela-topo"><h1 class="rb-t-pagina" tabindex="-1">${E.adm ? 'Solicitações' : 'Meus pedidos'}</h1></div><p class="tela-intro">${E.adm ? 'Ao aprovar, a quantidade entra na projeção de compra ou de transferência. O pedido é emitido em Reposição.' : 'Peças que você pediu ao ADM e o andamento de cada uma.'}</p><div class="fichas-rola"><div class="rb-fichas" id="sols-f" role="group" aria-label="Situação"></div></div><div id="sols"></div>`;
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if ('g' in b.dataset) { filtro = b.dataset.g; return pintar() }
      const a = b.dataset.s, i = +b.dataset.i; if (!a) return;
      if (a == 'recusar') return recusar(i);
      if (a == 'cancelar') { if (await confirmar({ titulo: 'Cancelar este pedido?', texto: 'O ADM deixa de analisar a peça.', acao: 'Cancelar pedido' })) agir(b, () => db.cancelarSolicitacao(i), 'Pedido cancelado.'); return }
      if (!await tudoSalvo()) return aviso('Ainda há quantidades não salvas. Tente de novo em instantes.');
      agir(b, () => db.analisar(i, a), { compra: 'Incluído na projeção de compra.', transferencia: 'Incluído na projeção de transferência.', chegou: 'O vendedor verá que a peça chegou.', nova: 'Voltou para análise.' }[a],
        ['compra', 'transferencia'].includes(a) ? { nome: 'Desfazer', fazer: () => agir(null, () => db.analisar(i, 'nova'), 'Voltou para análise.') } : null);
    });
    ao('sols', pintar); ao('peds', () => E.adm && !el.hidden && pintar()); ao('plano', () => E.adm && !el.hidden && pintar());
  },
  abrir: pintar
};
