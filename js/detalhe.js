// Painel com tudo sobre uma peça: aplicação, observações, valor (ADM edita) e reposição (ADM).
import { E, avisar, ao, precoPeca, recalcular } from './estado.js';
import { esc, reais, copiar, lerValor, lerMaoDeObra, comCentavos, pintarEm } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { MOTOS, LOJAS, TIPOS, foto, eAlerta } from './dados.js';
import { janela, aviso, nota, quantidade, ocupar, confirmar } from './ui.js';
import { db } from './banco.js';
import * as orc from './orcamento.js';
import * as proj from './projecao.js';
import { estoqueHtml, precoHtml, jaPedi, rotuloPedir } from './catalogo.js';
import { pedirPeca } from './solicitacoes.js';
import { emAberto } from './pedidos.js';

let aberta = null;
const ROT = { c0: 'Comprar para Rio Preto', c1: 'Comprar para Prudente', t01: 'Enviar de Rio Preto para Prudente', t10: 'Enviar de Prudente para Rio Preto' };

const pe = d => {
  const q = orc.quantas(d.c), n = nomeBonito(d.n), zerada = !d.s[E.minha];
  const pedir = !E.adm && zerada ? (cls => `<button type="button" class="rb-bt ${cls} cheio" data-pedir>${icone('solicitar')}${rotuloPedir(d)}</button>`) : null;
  const orcar = q ? `<div class="no-orc">${quantidade(q, n, `data-orc="${d.c}"`)}<a class="rb-bt pri" href="#orcamento" data-fechar>Ver orçamento</a></div>`
    : `<button type="button" class="rb-bt cheio ${pedir ? '' : 'pri'}" data-por data-f="por">${icone('soma')}Adicionar ao orçamento</button>`;
  return q ? orcar + (pedir?.('') || '') : (pedir?.('pri') || '') + orcar;   // um só botão vermelho
};

export const abrirPeca = (c, editarValor) => {
  const d = E.por[c]; if (!d) return;
  const todos = d.m.length == MOTOS.length;
  const j = janela({
    titulo: nomeBonito(d.n), tipo: 'painel', aoFechar: () => aberta = null, pe: pe(d),
    corpo: `${foto(d, 'grande')}
<div class="det-linha"><p class="rb-cod">Código <b>${esc(d.c)}</b></p><button type="button" class="rb-bt leve peq" data-copiar>${icone('copiar')}Copiar código</button></div>
<div class="det-preco" data-preco></div><div class="det-est">${estoqueHtml(d)}</div>
${d.o ? nota(eAlerta(d.o) ? 'alerta' : 'info', esc(d.o)) : ''}<div data-ja></div>
${E.adm ? `<section class="det-rep"><h3 class="rb-t-secao">Reposição</h3><div class="rep-campos">${TIPOS.map(k => `<label class="rb-campo">${ROT[k]}<input class="rb-entrada" type="number" inputmode="numeric" min="0" max="9999" placeholder="0" data-k="${k}" ${E.planoOk ? '' : 'disabled'}></label>`).join('')}</div><p class="rb-apoio" data-fica></p><div data-prob></div></section>` : ''}
<section><h3 class="rb-t-secao">Serve em</h3>${todos ? '<p>Todas as motos Royal Enfield do catálogo.</p>' : `<ul class="serve">${d.m.map(i => `<li>${esc(MOTOS[i])}</li>`).join('')}</ul>`}</section>
${d.g ? `<section><h3 class="rb-t-secao">Nome na tabela da fábrica</h3><p>${esc(nomeBonito(d.g))}</p></section>` : ''}` });
  aberta = { c, j };

  const pintarPreco = editar => {
    const e = j.q('[data-preco]');
    if (editar) {
      e.innerHTML = `<form class="preco-ed" novalidate><div class="rb-dupla"><label class="rb-campo">Valor da peça<input class="rb-entrada" name="p" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${comCentavos(precoPeca(d))}"></label>
<label class="rb-campo">Mão de obra de instalação<input class="rb-entrada" name="m" inputmode="decimal" autocomplete="off" placeholder="Opcional" value="${comCentavos(d.mo)}"></label></div>
<p class="rb-apoio">${d.v ? `Tabela da peça: ${reais(d.v)}. Deixe vazio para voltar a ela.` : 'Sem valor da peça, o vendedor vê “Valor a consultar”.'} Mão de obra por unidade.</p>
<p class="preco-tot"><span data-rot></span><b data-tot></b></p><p class="rb-apoio">O vendedor e o cliente veem só o total.</p><p class="rb-erro-campo" role="alert" hidden></p>
<div class="rb-acoes"><button class="rb-bt pri">Salvar valores</button><button type="button" class="rb-bt" data-desiste>Cancelar</button></div></form>`;
      const f = e.querySelector('form'), { p, m } = f.elements, erro = f.querySelector('[role=alert]');
      const falha = (t, i) => { erro.hidden = false; erro.textContent = t; i?.setAttribute('aria-invalid', 'true'); i?.focus() };
      const somar = () => {
        const vp = p.value.trim() ? lerValor(p.value) : d.v, vm = lerMaoDeObra(m.value), ruim = Number.isNaN(vp) || Number.isNaN(vm);
        f.querySelector('[data-rot]').textContent = vm > 0 ? 'Valor da peça instalada' : 'Somente a peça';
        f.querySelector('[data-tot]').textContent = ruim ? 'Confira os valores' : vp > 0 ? reais(vp + (vm || 0)) : 'Valor a consultar';
      };
      somar(); p.focus(); p.select();
      f.oninput = ev => { erro.hidden = true; ev.target.removeAttribute('aria-invalid'); somar() };
      f.querySelector('[data-desiste]').onclick = () => { pintarPreco(); j.q('[data-editar]')?.focus() };
      f.onsubmit = ev => {
        ev.preventDefault();
        const v = lerValor(p.value), mo = lerMaoDeObra(m.value);
        if (Number.isNaN(v)) return falha('Digite o valor da peça como 1.250,00.', p);
        if (Number.isNaN(mo)) return falha('Digite a mão de obra como 150,00, até 99.999,00.', m);
        ocupar(f.querySelector('.pri'), async () => {
          const novo = v == null || v === d.v ? null : v, mudaPeca = novo !== d.pv, dif = v && d.v ? (v - d.v) / d.v : 0;
          if (mudaPeca && Math.abs(dif) > .3 && !await confirmar({ titulo: 'Confira o valor', texto: `${reais(v)} está ${Math.round(Math.abs(dif) * 100)}% ${dif > 0 ? 'acima' : 'abaixo'} da tabela, que é ${reais(d.v)}. Os vendedores passam a ver o novo valor na hora.`, acao: 'Usar este valor', perigo: false, voltar: 'Corrigir' })) return p.focus();
          let feito = false;
          try {
            if (mudaPeca) { await db.preco(c, novo); d.pv = novo; feito = true }
            if (mo !== d.mo) { await db.maoDeObra(c, mo); d.mo = mo; feito = true }
            recalcular(d); pintarPreco(); j.q('[data-editar]')?.focus(); avisar('preco', c); aviso('Valores salvos.');
          } catch (x) {
            if (feito) { recalcular(d); avisar('preco', c) }
            falha((feito ? 'O valor da peça foi salvo, mas a mão de obra não. ' : '') + (x?.message || 'Não foi possível salvar.'));
          }
        });
      };
      return;
    }
    const pc = precoPeca(d);
    e.innerHTML = `${precoHtml(c, true)}${E.adm ? `<button type="button" class="rb-bt leve peq" data-editar>${icone('editar')}${pc || d.mo ? 'Alterar valores' : 'Informar valores'}</button>${d.pv != null ? '<span class="rb-selo">Peça ajustada pelo ADM</span>' : ''}<p class="rb-apoio partes">${pc ? `Peça ${reais(pc)}` : 'Peça sem valor'}${d.mo ? `, mão de obra ${reais(d.mo)}` : ', sem mão de obra cadastrada'}. Só o ADM vê esta linha.</p>` : ''}`;
  };
  pintarPreco(editarValor);

  j.el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('por' in b.dataset) orc.por(c, 1);
    else if ('pedir' in b.dataset) { j.fechar(); pedirPeca(c) }
    else if ('editar' in b.dataset) pintarPreco(1);
    else if ('copiar' in b.dataset) aviso(await copiar(d.c) ? 'Código copiado.' : 'O navegador não permitiu copiar.');
  });
  j.el.addEventListener('input', e => { const k = e.target.dataset.k; if (k) proj.digitar(c, k, e.target.value) });
  orc.ligarQuantidade(j.el);
  atualizar();
};

const atualizar = () => {
  if (!aberta) return;
  const { c, j } = aberta, d = E.por[c], z = j.pe, campo = z.querySelector('[data-orc] input'), q = orc.quantas(c);
  if (campo && q) { if (document.activeElement != campo) campo.value = q }
  else { const tinha = z.contains(document.activeElement); z.innerHTML = pe(d); if (tinha) (z.querySelector('.no-orc a') || z.querySelector('button'))?.focus() }
  const ja = E.adm ? emAberto(c) : jaPedi(c);
  pintarEm(j.q('[data-ja]'), ja ? nota('info', esc(ja)) : '');
  if (!E.adm) return;
  j.el.querySelectorAll('[data-k]').forEach(i => { i.disabled = !E.planoOk; const q = proj.qtd(c, i.dataset.k); if (document.activeElement != i || (+i.value || 0) != q) i.value = q || '' });
  const [a, b] = proj.fica(d), p = proj.problema(c);
  j.q('[data-fica]').textContent = `Depois disso: ${a} em ${LOJAS[0]} e ${b} em ${LOJAS[1]}.`;
  pintarEm(j.q('[data-prob]'), p ? nota('erro', esc(p)) : '');
};
ao('conflito', c => { if (aberta?.c == c) aberta.j.el.querySelectorAll('[data-k]').forEach(i => i.value = proj.qtd(c, i.dataset.k) || '') });
['orc', 'plano', 'plano-pronto', 'sols', 'peds'].forEach(a => ao(a, atualizar));
