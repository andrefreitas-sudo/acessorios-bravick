// Reposição (ADM): lançar quantidades, ver sugestões, conferir o resumo e emitir os pedidos.
import { E, ao } from './estado.js';
import { $, esc, plural, unidades, pintarEm, copiar, baixarArquivo, usarExcel, num4 } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { MOTOS, CATS, LOJAS, LISTAS, TIPOS, foto } from './dados.js';
import { janela, aviso, nota, vazio, ossos, ocupar, confirmar } from './ui.js';
import { db, reler } from './banco.js';
import { preparar, indexar } from './busca.js';
import * as proj from './projecao.js';
import { abrirPeca } from './detalhe.js';
import { receberPedidos, emAberto, enviarPorEmail, conferirEnvio, baixarPedido } from './pedidos.js';

const F = { moto: '', cat: '', sit: '' };
const COL = [['c0', 'Comprar para', 'Rio Preto', 'Comprar para Rio Preto'], ['c1', 'Comprar para', 'Prudente', 'Comprar para Prudente'], ['t01', 'Transferir', 'para Prudente', 'Enviar de Rio Preto para Prudente'], ['t10', 'Transferir', 'para Rio Preto', 'Enviar de Prudente para Rio Preto']];

/* ---------- lançar ---------- */
const linhaHtml = d => `<tr data-c="${d.c}"><th scope="row"><div class="rep-p">${foto(d, 'mini')}<div><button type="button" data-ver="${d.c}" data-f="r-${d.c}">${esc(nomeBonito(d.n))}</button><small class="rb-cod">${esc(d.c)}</small></div></div></th>
<td class="e" data-l="Estoque Rio Preto"><span class="${d.s[0] ? 'tem' : 'zero'}">${d.s[0]}</span></td><td class="e" data-l="Estoque Prudente"><span class="${d.s[1] ? 'tem' : 'zero'}">${d.s[1]}</span></td>
${COL.map(([k, g, l, t], j) => `<td class="i ${k}" data-l="${g} ${l}"><input type="number" inputmode="numeric" min="0" max="9999" step="1" placeholder="0" id="${d.c}-${k}" data-j="${j}" data-k="${k}" aria-label="${t}: ${esc(nomeBonito(d.n))}" ${E.planoOk ? '' : 'disabled'}></td>`).join('')}
<td class="f" data-l="Fica Rio Preto"></td><td class="f" data-l="Fica Prudente"></td></tr><tr class="rep-av" data-av="${d.c}" hidden><td colspan="9"></td></tr>`;

// Aviso de que outra pessoa mudou o valor, com a escolha de usar o que foi digitado aqui
const ROT = Object.fromEntries(COL.map(([k, , , t]) => [k, t]));
const brigaHtml = (c, br) => `<div class="briga"><p>${icone('alerta')}<span><b>Outra pessoa mudou esta peça.</b> ${br.mudou.map(([k, de, para]) => `${ROT[k]}: ${de} → ${para}`).join('. ')}.${Object.keys(br.meu).length ? ` Você tinha digitado ${Object.entries(br.meu).map(([k, v]) => `${v} em ${ROT[k].toLowerCase().replace(/rio preto/g, 'Rio Preto').replace(/prudente/g, 'Prudente')}`).join(' e ')}.` : ''}</span></p><div class="rb-acoes"><button type="button" class="rb-bt peq" data-fica="${c}">Ficar com o valor atual</button>${Object.keys(br.meu).length ? `<button type="button" class="rb-bt peq" data-meu="${c}">Usar o que digitei</button>` : ''}</div></div>`;
const linhas = {};
const pintarLinha = c => {
  const L = linhas[c]; if (!L) return;
  const d = E.por[c];
  L.i.forEach(i => { const v = proj.qtd(c, i.dataset.k); if (document.activeElement != i || (+i.value || 0) != v) i.value = v || '';   // o campo em foco também acompanha o banco
    i.classList.toggle('cheio', !!v) });
  proj.fica(d).forEach((x, j) => L.f[j].textContent = x);
  L.tr.classList.toggle('on', proj.temPlano(c));
  const p = proj.problema(c), a = emAberto(c);
  const br = proj.conflito[c];
  L.av.hidden = L.tr.hidden || !(p || a || br);
  L.av.firstElementChild.innerHTML = (br ? brigaHtml(c, br) : '') + (p ? `<span class="rep-prob">${icone('alerta')}${esc(p)}</span>` : '') + (a ? `<span>${esc(a)}</span>` : '');
};
const filtrar = () => {
  const bate = preparar($('rep-b').value); let n = 0;
  const passa = d => { const [a, b] = d.s; return { '': 1, pl: proj.temPlano(d.c), ze: !a && !b, rp: a && !b, pp: b && !a, am: a && b }[F.sit] };
  E.itens.forEach(d => {
    const ok = bate(d) && (F.moto === '' || d.m.includes(+F.moto)) && (F.cat === '' || d.k == F.cat) && passa(d), L = linhas[d.c];
    L.tr.hidden = !ok; n += !!ok; pintarLinha(d.c);
  });
  document.querySelectorAll('#rep-t tbody').forEach(t => t.hidden = !t.querySelector('tr[data-c]:not([hidden])'));
  $('rep-t').hidden = !n; $('rep-vazio').hidden = !!n; $('rep-n').textContent = plural(n, 'peça', 'peças');
};
const pintarTotais = () => {
  const b = proj.soma('c0') + proj.soma('c1'), t = proj.soma('t01') + proj.soma('t10');
  $('rep-tot').innerHTML = `Comprar <b>${b}</b>, transferir <b>${t}</b>`;
};
const pintarSalvo = () => {
  const { texto, tipo } = proj.salvamento, e = $('rep-salvo');
  e.className = 'rep-salvo ' + tipo; e.innerHTML = tipo ? `${icone(tipo == 'erro' ? 'alerta' : tipo == 'ok' ? 'certo' : 'subir')}<span>${esc(texto)}</span>` : `<span>${E.planoOk ? 'O que você digitar é salvo sozinho' : 'Carregando as quantidades…'}</span>`;
};

/* ---------- sugestões ---------- */
let sug = null, sugErro = '';
const lerSugestoes = async () => {
  sugErro = '';
  try { const l = await db.sugestoes(); sug = (l || []).filter(s => E.por[s.cod] && TIPOS.includes(s.tipo) && s.qtd > 0) } catch (x) { sugErro = x?.message || 'Não foi possível carregar.' }
  pintarSugestoes();
};
const acaoTexto = s => s.tipo[0] == 'c' ? `Comprar ${s.qtd} para ${LOJAS[+s.tipo[1]]}` : `Transferir ${s.qtd} de ${LOJAS[proj.origem(s.tipo)]} para ${LOJAS[1 - proj.origem(s.tipo)]}`;
const pintarSugestoes = () => {
  $('sug-n').hidden = !sug?.length; $('sug-n').textContent = sug?.length || '';
  const e = $('sugs'); if (!e) return;
  if (sugErro) return pintarEm(e, `<div class="rb-cartao">${vazio('semrede', 'As sugestões não carregaram', sugErro, '<button type="button" class="rb-bt" data-sug-ler>Tentar de novo</button>')}</div>`);
  if (!sug) return pintarEm(e, ossos(4));
  if (!sug.length) return pintarEm(e, `<div class="rb-cartao">${vazio('ideia', 'Nada a sugerir agora', 'As sugestões aparecem quando uma loja zera e a outra tem sobra, ou quando há procura por uma peça zerada nas duas.')}</div>`);
  pintarEm(e, [['transferencia', 'Transferir entre as lojas', 'transferir'], ['compra', 'Comprar', 'comprar']].map(([a, t, ic]) => {
    const l = sug.filter(s => s.acao == a); if (!l.length) return '';
    return `<section class="sug"><div class="sug-h"><h2 class="rb-t-secao">${t}</h2>${l.length > 1 ? `<button type="button" class="rb-bt peq" data-todas="${a}">Incluir as ${l.length}</button>` : ''}</div><ul class="rb-cartao rb-lista">${l.map(s => `<li class="sug-i">${foto(E.por[s.cod], 'mini')}<div><b>${esc(nomeBonito(E.por[s.cod].n))}</b> <small class="rb-cod">${esc(s.cod)}</small><p class="sug-a">${icone(ic)}${acaoTexto(s)}</p><p class="rb-apoio">${esc(s.motivo)}</p></div><button type="button" class="rb-bt peq" data-inc="${sug.indexOf(s)}" ${E.planoOk ? '' : 'disabled'}>${icone('soma')}Incluir</button></li>`).join('')}</ul></section>`;
  }).join(''));
};
const incluir = async (l, b) => ocupar(b, async () => {
  l.forEach(s => proj.somar(s.cod, s.tipo, s.qtd));
  sug = sug.filter(s => !l.includes(s));
  const bom = await proj.tudoSalvo();
  aviso(bom ? l.length == 1 ? `Incluído na projeção: ${acaoTexto(l[0]).replace(/^./, x => x.toLowerCase())}.` : `${l.length} sugestões incluídas na projeção.` : 'Incluído, mas ainda não salvo. Verifique a internet.',
    { nome: 'Desfazer', fazer: async () => { l.forEach(s => proj.somar(s.cod, s.tipo, -s.qtd)); await proj.tudoSalvo(); lerSugestoes() } });
  await lerSugestoes();
});

/* ---------- resumo ---------- */
const textoLista = k => { const t = LISTAS.find(l => l[0] == k)[1], A = proj.lista(k); return A.length ? `${t.toUpperCase()}\n${A.map(d => `${d.c} | ${nomeBonito(d.n)} | ${proj.qtd(d.c, k)}`).join('\n')}\nTotal: ${unidades(proj.soma(k))}` : '' };
const levar = async t => aviso(!t ? 'Não há nada lançado para copiar.' : await copiar(t) ? 'Lista copiada.' : 'O navegador não permitiu copiar.');
const pintarResumo = () => {
  if (!$('resumo')) return;
  const algum = E.itens.some(d => proj.temPlano(d.c));
  $('res-acoes').hidden = !algum;
  if (!E.planoOk) return pintarEm($('resumo'), ossos(2, 140));
  if (!algum) return pintarEm($('resumo'), `<div class="rb-cartao">${vazio('reposicao', 'Nada lançado ainda', 'Digite as quantidades em Lançar ou aproveite as sugestões. O resumo por loja se monta sozinho.', '<div class="rb-acoes"><a class="rb-bt" href="#reposicao">Lançar quantidades</a><a class="rb-bt" href="#reposicao/sugestoes">Ver sugestões</a></div>')}</div>`);
  pintarEm($('resumo'), `<div class="res-g">${LISTAS.map(([k, t]) => {
    const A = proj.lista(k), u = proj.origem(k);
    return `<section class="rb-cartao res"><div class="res-h">${icone(k[0] == 'c' ? 'comprar' : 'transferir')}<div><h2 class="rb-t-secao">${t}</h2><p class="rb-apoio">${A.length ? `${plural(A.length, 'código', 'códigos')}, ${unidades(proj.soma(k))}` : 'Nada lançado'}</p></div></div>
${A.length ? `<ul class="itens">${A.map(d => `<li>${foto(d, 'mini')}<div><button type="button" class="res-ir" data-ir="${d.c}" data-f="ir-${k}-${d.c}">${esc(nomeBonito(d.n))}</button><small class="rb-cod">${esc(d.c)}</small>${u >= 0 && proj.qtd(d.c, k) > proj.transferivel(d.c, u) ? `<small class="rep-prob">${icone('alerta')}Só dá para transferir ${proj.transferivel(d.c, u)} de ${LOJAS[u]}</small>` : ''}</div><span class="rb-num"><b>${proj.qtd(d.c, k)}</b></span></li>`).join('')}</ul><div class="res-a"><button type="button" class="rb-bt escuro" data-emitir="${k}">Emitir pedido</button><button type="button" class="rb-bt leve" data-copia="${k}">${icone('copiar')}Copiar lista</button></div>` : ''}</section>`;
  }).join('')}</div>`);
};
const planilha = async b => ocupar(b, async () => {
  try { await usarExcel() } catch (x) { return aviso(x.message) }
  const w = XLSX.utils.book_new();
  LISTAS.forEach(([k, , aba]) => {
    const A = proj.lista(k), u = k[0] == 'c' ? [+k[1]] : k == 't01' ? [0, 1] : [1, 0];
    const x = XLSX.utils.aoa_to_sheet([['Código', 'Acessório', 'Quantidade', ...u.map(y => 'Estoque atual ' + LOJAS[y])], ...A.map(d => [d.c, nomeBonito(d.n), proj.qtd(d.c, k), ...u.map(y => d.s[y])]), ['Total', '', { t: 'n', v: proj.soma(k), ...(A.length ? { f: `SUM(C2:C${A.length + 1})` } : {}) }]]);
    x['!cols'] = [{ wch: 13 }, { wch: 62 }, { wch: 12 }, { wch: 24 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(w, x, aba);
  });
  baixarArquivo('Projecao_Compras_Transferencias.xlsx', XLSX.write(w, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  aviso('Planilha baixada.');
});
const apagarTudo = async () => {
  if (!await confirmar({ titulo: 'Limpar a projeção?', texto: 'Todas as quantidades digitadas, de compra e de transferência, serão apagadas.', acao: 'Limpar tudo' })) return;
  const antes = JSON.parse(JSON.stringify(E.plano));
  proj.definirVarias(Object.fromEntries(Object.keys(antes).map(c => [c, {}])));
  aviso('Projeção apagada.', { nome: 'Desfazer', fazer: () => { proj.definirVarias(antes); aviso('Projeção recuperada.') } });
};

/* ---------- emitir ---------- */
const emitir = k => {
  if (!E.planoOk || !E.pedsOk) return aviso('Para emitir, aguarde a conexão com os dados.');
  const A = proj.lista(k), u = proj.origem(k), z = u >= 0 ? A.filter(d => proj.qtd(d.c, k) > proj.transferivel(d.c, u)).length : 0;
  let resp = ''; try { resp = localStorage.getItem('ace-resp') || '' } catch { /* sem armazenamento */ }
  const j = janela({
    titulo: 'Emitir pedido', corpo: `<p><b>${LISTAS.find(l => l[0] == k)[1]}</b></p><p class="rb-apoio">${plural(A.length, 'código', 'códigos')}, ${unidades(proj.soma(k))}. Os itens saem da projeção, o PDF é baixado e segue por e-mail a quem está marcado em Avisos.</p>${z ? nota('erro', `${plural(z, 'item pede', 'itens pedem')} mais do que ${LOJAS[u]} pode enviar agora. Ajuste em Lançar antes de emitir.`) : ''}
<form id="f-em" class="rb-form"><label class="rb-campo">Responsável<small>Opcional</small><input class="rb-entrada" name="r" maxlength="80" autocomplete="off" value="${esc(resp)}" autofocus></label><label class="rb-campo">Observação<small>Opcional</small><textarea class="rb-entrada" name="o" rows="2" maxlength="500"></textarea></label><p class="rb-erro-campo" role="alert" hidden></p></form>`,
    pe: '<button type="button" class="rb-bt" data-fechar>Cancelar</button><button class="rb-bt pri" form="f-em"' + (z ? ' disabled' : '') + '>Emitir pedido</button>'
  });
  const f = j.q('form'), falha = t => { const e = j.q('[role=alert]'); e.hidden = false; e.textContent = t };
  f.onsubmit = e => {
    e.preventDefault();
    ocupar(j.q('.pri'), async () => {
      if (!await proj.tudoSalvo()) return falha('Ainda há quantidades não salvas. Verifique a internet e tente de novo.');
      const L = proj.lista(k); if (!L.length) return j.fechar();
      const p = { tipo: k, em: Date.now(), st: 'aberto', resp: f.elements.r.value.trim(), obs: f.elements.o.value.trim(), itens: L.map(d => ({ c: d.c, n: d.n, q: proj.qtd(d.c, k) })) };
      try { localStorage.setItem('ace-resp', p.resp) } catch { /* sem armazenamento */ }
      const jaHavia = new Set(E.peds.map(x => x.id));
      let numero;
      try { numero = await db.emitir(p) } catch (x) {
        // A resposta pode ter se perdido com o pedido já gravado: relê e conta só o que é verdade.
        const leu = await reler(), igual = q => q.length == p.itens.length && p.itens.every(i => q.some(y => y.c == i.c && +y.q == i.q));
        const saiu = leu && E.peds.find(y => !jaHavia.has(y.id) && y.tipo == k && (!y.por || y.por == E.uid) && igual(y.itens));
        if (saiu) { j.fechar(); return emitido(saiu.id) }
        return falha(leu ? 'O pedido não foi emitido. ' + (x?.message || 'Tente de novo.') : 'A conexão caiu e não deu para saber se o pedido foi emitido. Quando a internet voltar, confira em Pedidos emitidos antes de tentar de novo.');
      }
      const novo = !E.peds.some(x => +x.id == numero);   // repetido em até 2 minutos: o banco devolve o mesmo número
      if (novo) receberPedidos([{ ...p, numero }, ...E.peds.map(x => ({ ...x, numero: +x.id }))]);
      if (novo) p.itens.forEach(i => proj.descontar(i.c, k, i.q));
      reler(); j.fechar(); emitido(num4(numero));
    });
  };
};
// Depois de emitir: baixa o PDF, envia o e-mail e mostra o que aconteceu com cada um.
const emitido = async id => {
  const p = () => E.peds.find(x => x.id == id);
  const j = janela({ titulo: `Pedido nº ${id} emitido`, corpo: '<div class="passos"><div data-pdf role="status"></div><div data-mail role="status"></div></div>', pe: '<a class="rb-bt" href="#pedidos" data-fechar>Ver pedidos</a><button type="button" class="rb-bt pri" data-fechar>Concluir</button>' });
  const passo = (q, tipo, html) => { const e = j.q(q); if (e) e.innerHTML = tipo ? nota(tipo, html) : `<p class="indo">${html}</p>` };
  passo('[data-pdf]', '', 'Montando o PDF…');
  let doc;
  try { const { pdfPedido } = await import('./pdf.js'); doc = await pdfPedido(p()); await baixarPedido(p(), doc); passo('[data-pdf]', 'ok', 'PDF baixado.') }
  catch { passo('[data-pdf]', 'alerta', 'O PDF não foi baixado agora. Baixe em Pedidos emitidos.') }
  const falhou = t => passo('[data-mail]', 'erro', `<b>Pedido emitido, e-mail não enviado.</b> ${esc(t)} <button type="button" class="rb-link" data-remandar>Reenviar</button>`);
  const mandar = async () => {
    passo('[data-mail]', '', 'Enviando o e-mail…');
    try {
      const n = await enviarPorEmail(p(), doc);
      if (!n) return passo('[data-mail]', 'alerta', 'Ninguém está marcado para receber este aviso. <a class="rb-link" href="#avisos" data-fechar>Escolher quem recebe</a>');
      passo('[data-mail]', 'info', `E-mail a caminho de ${plural(n, 'pessoa', 'pessoas')}. Conferindo o envio…`);
      const r = await conferirEnvio(p());
      if (r.erro) falhou(r.erro); else passo('[data-mail]', 'ok', r.ok ? `E-mail enviado para ${plural(r.ok, 'pessoa', 'pessoas')}.${r.falhas ? ` ${plural(r.falhas, 'envio falhou', 'envios falharam')}, veja em Avisos por e-mail.` : ''}` : `E-mail a caminho de ${plural(n, 'pessoa', 'pessoas')}.`);
    } catch (x) { falhou(x?.message || '') }
  };
  j.el.addEventListener('click', e => e.target.closest('[data-remandar]') && mandar());
  await mandar();
};

/* ---------- tela ---------- */
const op = (l, t) => `<option value="">${t}</option>${l.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}`;
export const telaReposicao = {
  montar(el) {
    E.itens.forEach(d => d.x ??= indexar(d));
    el.innerHTML = `<div class="tela-topo"><h1 class="rb-t-pagina" tabindex="-1">Reposição</h1><p class="rep-tot rb-num" id="rep-tot"></p></div>
<nav class="rb-abas" aria-label="Partes da reposição"><a href="#reposicao" data-aba="">Lançar</a><a href="#reposicao/sugestoes" data-aba="sugestoes">Sugestões<span class="rb-conta calma" id="sug-n" hidden></span></a><a href="#reposicao/resumo" data-aba="resumo">Resumo</a></nav>
<section data-parte=""><div class="rep-barra"><label class="rb-busca"><span class="rb-oculto">Buscar</span>${icone('busca')}<input class="rb-entrada" id="rep-b" type="search" autocomplete="off" placeholder="Nome ou código"></label>
<div class="rep-sel"><select class="rb-entrada" data-x="moto" aria-label="Moto">${op(MOTOS.map((m, i) => [i, m]), 'Moto')}</select><select class="rb-entrada" data-x="cat" aria-label="Categoria">${op(CATS.map((m, i) => [i, m]), 'Categoria')}</select><select class="rb-entrada" data-x="sit" aria-label="Situação">${op([['pl', 'Com projeção'], ['ze', 'Zeradas nas duas'], ['rp', 'Só em Rio Preto'], ['pp', 'Só em Prudente'], ['am', 'Nas duas lojas']], 'Situação')}</select></div>
<p class="rep-info"><span id="rep-n" role="status"></span><span id="rep-salvo" role="status"></span></p></div>
<table class="rep" id="rep-t"><thead><tr><th rowspan="2" scope="col">Peça</th><th colspan="2" scope="colgroup">Estoque</th><th colspan="2" scope="colgroup">Comprar para</th><th colspan="2" scope="colgroup">Transferir</th><th colspan="2" scope="colgroup">Fica com</th></tr><tr><th scope="col">Rio Preto</th><th scope="col">Prudente</th><th scope="col">Rio Preto</th><th scope="col">Prudente</th><th scope="col">para Prudente</th><th scope="col">para Rio Preto</th><th scope="col">Rio Preto</th><th scope="col">Prudente</th></tr></thead>
${CATS.map((t, k) => { const l = E.itens.filter(d => d.k == k); return l.length ? `<tbody><tr class="rep-cat"><th colspan="9" scope="rowgroup">${t}</th></tr>${l.map(linhaHtml).join('')}</tbody>` : '' }).join('')}</table>
<div class="rb-cartao" id="rep-vazio" hidden>${vazio('busca', 'Nenhuma peça encontrada', 'Nenhuma peça passa nesses filtros.')}</div></section>
<section data-parte="sugestoes" hidden><p class="tela-intro">Calculadas com o estoque de hoje, os pedidos em aberto e o que já está na projeção.</p><div id="sugs"></div></section>
<section data-parte="resumo" hidden><div class="rb-acoes res-acoes" id="res-acoes"><button type="button" class="rb-bt" id="res-xls">${icone('planilha')}Baixar em Excel</button><button type="button" class="rb-bt" id="res-cp">${icone('copiar')}Copiar tudo</button><button type="button" class="rb-bt leve perigo" id="res-lim">Limpar projeção</button></div><div id="resumo"></div></section>`;
    el.querySelectorAll('tr[data-c]').forEach(tr => linhas[tr.dataset.c] = { tr, i: [...tr.querySelectorAll('input')], f: tr.querySelectorAll('.f'), av: tr.nextElementSibling });
    const t = $('rep-t');
    t.addEventListener('input', e => { const k = e.target.dataset.k; if (k) proj.digitar(e.target.closest('tr').dataset.c, k, e.target.value) });
    t.addEventListener('focusin', e => e.target.matches('input') && e.target.select());
    t.addEventListener('focusout', e => { const c = e.target.closest('tr')?.dataset.c; if (c) setTimeout(() => pintarLinha(c)) });
    t.addEventListener('wheel', e => { if (e.target == document.activeElement && e.target.type == 'number') e.target.blur() }, { passive: true });
    // Enter e setas andam na coluna, como em uma planilha
    t.addEventListener('keydown', e => {
      if (!e.target.dataset.k || !['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const todas = [...t.querySelectorAll(`tr[data-c]:not([hidden]) input[data-j="${e.target.dataset.j}"]`)], i = todas.indexOf(e.target) + (e.key == 'ArrowUp' || (e.key == 'Enter' && e.shiftKey) ? -1 : 1);
      if (todas[i]) { todas[i].focus({ preventScroll: true }); todas[i].scrollIntoView({ block: 'nearest' }) }
    });
    $('rep-b').oninput = filtrar;
    el.addEventListener('change', e => { if (e.target.dataset.x) { F[e.target.dataset.x] = e.target.value; filtrar() } });
    el.addEventListener('click', e => {
      const b = e.target.closest('button'), s = b?.dataset; if (!b) return;
      if (s.ver || s.ir) abrirPeca(s.ver || s.ir);
      else if (s.fica) { proj.aceitar(s.fica); linhas[s.fica].i[0].focus({ preventScroll: true }) }
      else if (s.meu) { proj.insistir(s.meu); linhas[s.meu].i[0].focus({ preventScroll: true }) }
      else if (s.inc) incluir([sug[+s.inc]], b);
      else if (s.todas) incluir(sug.filter(x => x.acao == s.todas), b);
      else if ('sugLer' in s) { sug = null; sugErro = ''; pintarSugestoes(); lerSugestoes() }
      else if (s.copia) levar(textoLista(s.copia));
      else if (s.emitir) emitir(s.emitir);
    });
    $('res-xls').onclick = e => planilha(e.currentTarget);
    $('res-cp').onclick = () => levar(TIPOS.map(textoLista).filter(Boolean).join('\n\n'));
    $('res-lim').onclick = apagarTudo;
    let vez; const depois = () => { cancelAnimationFrame(vez); vez = requestAnimationFrame(() => { pintarTotais(); pintarResumo() }) };
    ao('plano', c => { pintarLinha(c); depois() });
    ao('plano-pronto', () => { el.querySelectorAll('#rep-t input').forEach(i => i.disabled = false); pintarSalvo(); depois(); pintarEm($('sugs'), ''); pintarSugestoes() });
    ao('salvamento', pintarSalvo);
    ao('conflito', c => {
      const L = linhas[c]; L.i.forEach(i => i.value = proj.qtd(c, i.dataset.k) || ''); pintarLinha(c);
      aviso(`Outra pessoa mudou ${nomeBonito(E.por[c].n)}: ${proj.conflito[c].mudou.map(([k, a, b]) => `${ROT[k].toLowerCase().replace(/rio preto/g, 'Rio Preto').replace(/prudente/g, 'Prudente')}, ${a} → ${b}`).join('; ')}. O valor que você digitou não foi gravado.`);
    });
    ao('peds', () => E.itens.forEach(d => pintarLinha(d.c)));
    pintarTotais(); pintarSalvo(); filtrar();
  },
  abrir(parte, el) {
    if (!el.querySelector(`[data-parte="${CSS.escape(parte)}"]`)) parte = '';
    el.querySelectorAll('[data-parte]').forEach(s => s.hidden = s.dataset.parte != parte);
    el.querySelectorAll('[data-aba]').forEach(a => a.dataset.aba == parte ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    if (parte == 'resumo') pintarResumo();
    if (parte == 'sugestoes') pintarSugestoes();
    lerSugestoes();
  }
};
