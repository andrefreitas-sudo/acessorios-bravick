// Catálogo: escolher a moto, buscar, filtrar e ver as peças.
import { E, ao, precoDe, instalado, SITUACAO_SOL } from './estado.js';
import { $, esc, reais, plural, pintarEm, dataCurta } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { MOTOS, MOTO_LINK, CATS, LOJAS, foto, eAlerta } from './dados.js';
import { janela, quantidade, vazio, nota } from './ui.js';
import { indexar, preparar } from './busca.js';
import * as orc from './orcamento.js';
import { abrirPeca } from './detalhe.js';
import { pedirPeca } from './solicitacoes.js';

// moto: null = ainda não escolheu, -1 = todas, 0 a 12 = modelo
const F = { moto: null, cat: '', disp: '' };
export const motoAtual = () => F.moto >= 0 && F.moto != null ? F.moto : -1;
export const linkCatalogo = () => F.moto == null ? '#catalogo' : F.moto < 0 ? '#todas' : '#' + MOTO_LINK[F.moto];

const filtrosDisp = () => {
  const [a, b] = [LOJAS[E.minha], LOJAS[1 - E.minha]];
  return [['', 'Estoque: todos'], ['mi', `Tem na ${E.adm ? 'loja ' + a : 'minha loja'}`], ['di', 'Tem em alguma loja'], ['ou', `Só em ${b}`], ['ze', 'Zerada nas duas'], ...(E.adm ? [['sv', 'Sem preço']] : [])];
};
const passaDisp = (d, s) => {
  const m = d.s[E.minha], o = d.s[1 - E.minha];
  return !s || (s == 'mi' ? m : s == 'di' ? m || o : s == 'ou' ? !m && o : s == 'ze' ? !m && !o : precoDe(d.c) == null);
};

/* ---------- escolha da moto ---------- */
const listaMotos = atual => `<div class="motos">${['350', '450', '650'].map(cc => `<section class="motor" aria-labelledby="cc${atual}${cc}"><h2 id="cc${atual}${cc}">${cc}<small> cilindradas</small></h2><ul>${MOTOS.map((m, i) => [m, i]).filter(([m]) => m.endsWith(cc)).sort((a, b) => a[0].localeCompare(b[0])).map(([m, i]) => {
  const l = E.itens.filter(d => d.m.includes(i)), a = l.filter(d => d.s[E.minha]).length;
  return `<li><a href="#${MOTO_LINK[i]}" ${i == F.moto ? 'aria-current="true"' : ''}><b>${esc(m)}</b><span>${a} em estoque de ${l.length}</span>${icone('segue')}</a></li>`;
}).join('')}</ul></section>`).join('')}</div><a class="rb-bt todas" href="#todas">Ver todas as ${E.itens.length} peças</a>`;

export const trocarMoto = () => {
  const j = janela({ titulo: 'Qual é a moto do cliente?', tipo: 'painel', largo: true, corpo: listaMotos('j') });
  j.el.addEventListener('click', e => e.target.closest('a') && j.fechar());
};

/* ---------- cartão da peça ---------- */
export const estoqueHtml = d => `<dl class="est">${[E.minha, 1 - E.minha].map((u, i) => `<div class="${d.s[u] ? 'tem' : 'zero'}"><dt>${E.adm || i ? LOJAS[u] : 'Sua loja'}</dt><dd>${d.s[u]}</dd></div>`).join('')}</dl>`;
export const precoHtml = (c, detalhe) => { const v = precoDe(c); return v ? `<p class="preco">${reais(v)}${instalado(c) ? '<small>Peça instalada</small>' : detalhe ? '<small>Somente a peça</small>' : ''}</p>` : '<p class="preco consultar">Valor a consultar</p>' };
export const jaPedi = c => {
  const a = E.sols.filter(s => s.cod == c && ['nova', 'compra', 'transferencia'].includes(s.st));
  return a.length ? `Você já pediu ${a.reduce((t, s) => t + s.qtd, 0)}: ${SITUACAO_SOL(false)[a[0].st].toLowerCase()}.` : '';
};
const acaoHtml = d => {
  const q = orc.quantas(d.c), n = nomeBonito(d.n);
  const orcar = t => q ? quantidade(q, n, `data-orc="${d.c}"`) : `<button type="button" class="rb-bt peq" data-por="${d.c}" data-f="a-${d.c}">${icone('soma')}${t}<span class="rb-oculto"> ao orçamento: ${esc(n)}</span></button>`;
  if (!E.adm && !d.s[E.minha]) return `<div class="duas">${orcar(q ? '' : 'Orçar')}<button type="button" class="rb-bt peq" data-pedir="${d.c}" data-f="p-${d.c}">${rotuloPedir(d)}<span class="rb-oculto">: ${esc(n)}</span></button></div>`;
  return orcar('Adicionar');
};
// Peça zerada na loja: o botão já diz se a outra loja tem
export const rotuloPedir = d => { const o = 1 - E.minha; return d.s[o] ? `Pedir (${d.s[o]} em ${LOJAS[o]})` : 'Pedir peça' };
const cartao = d => {
  const ja = E.adm ? '' : jaPedi(d.c);
  return `<li class="peca${!E.adm && !d.s[E.minha] ? ' zerada' : ''}${grupoVenda(d) == 2 ? ' fim' : ''}" data-c="${d.c}">${foto(d)}<div class="peca-t"><h3><button type="button" data-ver="${d.c}" data-f="v-${d.c}"><span>${esc(nomeBonito(d.n))}</span></button></h3><p class="rb-cod">${esc(d.c)}</p>
${d.o && eAlerta(d.o) ? `<p class="peca-al">${icone('alerta')}<span>${esc(d.o)}</span></p>` : ''}${ja ? `<p class="peca-ja">${icone('relogio')}<span>${ja}</span></p>` : ''}</div>
<div class="peca-p">${precoHtml(d.c)}${estoqueHtml(d)}</div><div class="peca-a">${acaoHtml(d)}</div></li>`;
};

/* ---------- resultado ----------
   Uma lista só, sem títulos no meio, para nenhuma linha ficar pela metade. Primeiro o que dá para vender agora:
   0 = tem na loja da pessoa, 1 = só na outra loja, 2 = zerada nas duas. Dentro de cada grupo, por categoria. */
export const grupoVenda = d => !d.s[0] && !d.s[1] ? 2 : E.adm || d.s[E.minha] ? 0 : 1;
const resultado = () => {
  const bate = preparar($('busca').value), busca = $('busca').value.trim();
  // A busca cita uma moto: oferece escolher. Se for outra que não a escolhida, só pergunta.
  const cita = bate.motos.filter(i => i != F.moto), outra = F.moto >= 0 && F.moto != null && cita.length && !bate.motos.includes(F.moto);
  pintarEm($('cat-cita'), cita.length && !(F.moto >= 0 && F.moto != null && !outra) ? `<div class="cita"><p>${outra ? `Você está em <b>${MOTOS[F.moto]}</b>. Trocar para` : 'Peças que servem na moto que você digitou. Escolher'}</p><div class="rb-acoes">${cita.map(i => `<button type="button" class="rb-bt" data-moto="${i}">${icone('moto')}${MOTOS[i]}</button>`).join('')}</div></div>` : '');
  $('cat-res').classList.toggle('outra', !!outra);
  if (outra) { $('cat-n').textContent = ''; return pintarEm($('pecas'), '') }
  const daMoto = F.moto == null || F.moto < 0 ? E.itens : E.itens.filter(d => d.m.includes(F.moto));
  const comBusca = daMoto.filter(d => bate(d) && passaDisp(d, F.disp));
  const cats = CATS.map((t, k) => [t, k, comBusca.filter(d => d.k == k)]).filter(x => x[2].length);
  if (F.cat !== '' && !cats.some(x => x[1] == F.cat)) F.cat = '';
  const mostra = F.cat === '' ? cats : cats.filter(x => x[1] == F.cat), todas = mostra.flatMap(x => x[2]).map((d, i) => [grupoVenda(d), i, d]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]), n = todas.length;
  pintarEm($('cats'), [['', 'Todas', comBusca.length], ...cats.map(([t, k, l]) => [k, t, l.length])].map(([k, t, q]) => `<button type="button" class="rb-ficha" data-cat="${k}" data-f="cat-${k}" aria-pressed="${k === F.cat}">${t}<span class="rb-num">${q}</span></button>`).join(''));
  const moto = F.moto >= 0 && F.moto != null ? MOTOS[F.moto] : '';
  $('cat-t').textContent = !moto && bate.motos.length ? `Peças para ${bate.motos.map(i => MOTOS[i]).join(' e ')}` : moto ? `Peças para ${moto}` : F.moto == null ? 'Resultado da busca' : 'Todas as peças';
  $('cat-n').textContent = plural(n, 'peça', 'peças');
  if (n) return pintarEm($('pecas'), `<ul class="grade">${todas.map(cartao).join('')}</ul>`);
  const fora = busca && moto ? E.itens.filter(d => bate(d) && passaDisp(d, F.disp)).length : 0;
  pintarEm($('pecas'), vazio('busca', 'Nenhuma peça encontrada',
    fora ? `Nada para ${moto}, mas há ${plural(fora, 'resultado', 'resultados')} em outras motos. Confira se serve na moto do cliente.` : busca ? 'Tente outra palavra, parte do código ou o nome da peça sem a cor.' : 'Nenhuma peça passa nesses filtros.',
    `<div class="rb-acoes">${fora ? '<a class="rb-bt" href="#todas">Buscar em todas as motos</a>' : ''}<button type="button" class="rb-bt" data-limpar>Limpar busca e filtros</button></div>`));
};

const pintar = () => {
  const escolher = F.moto == null && !$('busca').value.trim();
  $('cat-escolha').hidden = !escolher; $('cat-res').hidden = escolher; $('cat-est').hidden = !escolher;
  $('bt-moto').hidden = escolher;
  $('faixa').classList.toggle('inicio', escolher);
  $('bt-moto').querySelector('b').textContent = F.moto == null || F.moto < 0 ? 'Todas as motos' : MOTOS[F.moto];
  if (escolher) pintarEm($('cat-escolha'), listaMotos('p')); else resultado();
};
// Atualiza só um cartão, sem mexer na rolagem
const pintarCartao = c => {
  const li = $('pecas').querySelector(`[data-c="${c}"]`), d = E.por[c];
  if (!li) return;
  const a = li.querySelector('.peca-a'), tinha = a.contains(document.activeElement);
  const campo = a.querySelector('[data-orc] input'), q = orc.quantas(c);
  if (campo && q) { if (document.activeElement != campo) campo.value = q } else { a.innerHTML = acaoHtml(d); if (tinha) (a.querySelector('[data-q="1"]') || a.querySelector('button'))?.focus({ preventScroll: true }) }
  $('pecas')._html = null;
};

export const notaEstoque = () => {
  const em = E.eu.estoque_em && new Date(E.eu.estoque_em), dias = em ? Math.floor((Date.now() - em) / 864e5) : 0;
  if (!em) return nota('alerta', 'O estoque ainda não foi informado.');
  if (dias > 7) return nota('alerta', `O estoque está há <b>${dias} dias</b> sem atualização. ${E.adm ? '<a class="rb-link" href="#estoque">Atualizar agora</a>' : 'Confirme a peça na prateleira antes de fechar a venda.'}`);
  return `<p class="rb-apoio">Estoque de ${dataCurta(em)}.${E.adm ? '' : ' Confirme a peça na prateleira antes de fechar a venda.'}</p>`;
};

export const catalogo = {
  montar(el) {
    el.innerHTML = `<h1 class="rb-t-pagina" id="cat-h" tabindex="-1">Qual é a moto do cliente?</h1>
<div class="faixa" id="faixa"><button type="button" class="bt-moto" id="bt-moto" aria-haspopup="dialog">${icone('moto')}<span><b></b><small>Trocar moto</small></span>${icone('abre')}</button>
<label class="rb-busca"><span class="rb-oculto">Buscar por nome ou código</span>${icone('busca')}<input class="rb-entrada" id="busca" type="search" placeholder="Buscar peça" autocomplete="off" enterkeyhint="search"></label></div>
<div id="cat-est"></div>
<div id="cat-escolha"></div>
<div id="cat-res" hidden><div id="cat-cita"></div><div class="cat-topo"><div><h2 class="rb-t-pagina" id="cat-t"></h2><p class="rb-apoio" id="cat-n" role="status"></p></div>
<label class="sel-disp"><span class="rb-oculto">Disponibilidade</span><select class="rb-entrada" id="disp"></select></label></div><div class="cat-est">${notaEstoque()}</div>
<div class="fichas-rola"><div class="rb-fichas" id="cats" role="group" aria-label="Categoria"></div></div><div id="pecas"></div></div>`;
    $('disp').innerHTML = filtrosDisp().map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
    E.itens.forEach(d => d.x = indexar(d));
    $('cat-est').innerHTML = notaEstoque();
    $('bt-moto').onclick = trocarMoto;
    $('busca').oninput = pintar;
    $('disp').oninput = e => { F.disp = e.target.value; pintar() };
    $('cats').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) { F.cat = b.dataset.cat === '' ? '' : +b.dataset.cat; pintar(); if ($('pecas').getBoundingClientRect().top < 0) $('cat-res').scrollIntoView() } };
    $('cat-cita').onclick = e => { const b = e.target.closest('[data-moto]'); if (b) { $('busca').value = preparar($('busca').value).resto; location.hash = '#' + MOTO_LINK[b.dataset.moto] } };
    $('pecas').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.ver) abrirPeca(b.dataset.ver);
      else if (b.dataset.por) orc.por(b.dataset.por, 1);
      else if (b.dataset.pedir) pedirPeca(b.dataset.pedir);
      else if ('limpar' in b.dataset) { $('busca').value = $('disp').value = F.disp = F.cat = ''; pintar() }
    });
    orc.ligarQuantidade($('pecas'));
    ao('orc', c => c ? pintarCartao(c) : !el.hidden && pintar());
    ao('sols', () => !E.adm && !el.hidden && pintar());
    ao('preco', () => !el.hidden && pintar());
  },
  abrir(rota) {
    const i = MOTO_LINK.indexOf(rota), nova = i >= 0 ? i : rota == 'todas' ? -1 : null;
    if (nova !== F.moto) F.cat = '';
    const mudou = nova !== F.moto;
    F.moto = nova; E.moto = motoAtual();
    if (mudou) orc.conferirMoto(E.moto);
    $('cat-h').classList.toggle('rb-oculto', nova != null || !!$('busca').value.trim());
    pintar();
  }
};
