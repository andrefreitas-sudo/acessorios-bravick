/* Valores e mão de obra (só ADM): uma linha por peça, com a mão de obra digitada direto na tabela.
   Cada campo é gravado sozinho ao sair dele; se a internet falhar, tenta de novo. */
import { E, ao, avisar, precoPeca, recalcular } from './estado.js';
import { $, esc, reais, plural, lerValor, lerMaoDeObra, comCentavos } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { MOTOS, CATS, foto } from './dados.js';
import { aviso, vazio, ocupar, confirmar, andarNaColuna } from './ui.js';
import { db, naoMexer } from './banco.js';
import { preparar, indexar } from './busca.js';
import { abrirPeca } from './detalhe.js';

/* ---------- gravação ---------- */
const fila = new Map(), indo = new Set(), espera = {};   // fila: código → valor que falta gravar
let estado = ['', ''];
export const valoresPendentes = () => fila.size + indo.size > 0;
naoMexer(c => fila.has(c) || indo.has(c));
const dizer = (texto, tipo) => { estado = [texto, tipo]; pintarEstado() };
const gravar = async c => {
  clearTimeout(espera[c]);
  if (indo.has(c) || !fila.has(c)) return;
  const d = E.por[c], v = fila.get(c); fila.delete(c);
  if (v === d.mo) { if (!valoresPendentes()) dizer('Tudo salvo', 'ok'); return }
  indo.add(c); dizer('Salvando…', 'indo');
  try {
    await db.maoDeObra(c, v); indo.delete(c); d.mo = v; recalcular(d); avisar('preco', c);
    if (fila.has(c)) return gravar(c);
    if (!valoresPendentes()) dizer('Tudo salvo', 'ok');
  } catch (x) {
    indo.delete(c); if (!fila.has(c)) fila.set(c, v);
    dizer(`${x?.message || 'Não foi possível salvar.'} Nova tentativa em instantes…`, 'erro');
    espera[c] = setTimeout(() => gravar(c), 5000);
  }
};
// "calma" espera a pessoa terminar de digitar, para o vendedor não ver um valor pela metade
const guardar = (c, v, calma) => { fila.set(c, v); clearTimeout(espera[c]); if (calma) espera[c] = setTimeout(() => gravar(c), 2000); else return gravar(c) };
const despejar = () => [...fila.keys()].forEach(gravar);
addEventListener('pagehide', despejar);
addEventListener('visibilitychange', () => document.hidden && despejar());
addEventListener('hashchange', despejar);

/* ---------- tabela ---------- */
const F = { moto: '', cat: '', sit: '' }, linhas = {};
let naLista = [], lote = null;                            // lote: última aplicação em massa, para desfazer
const linhaHtml = d => `<tr data-c="${d.c}"><th scope="row"><div class="rep-p">${foto(d, 'mini')}<div><button type="button" data-ver="${d.c}" data-f="val-${d.c}">${esc(nomeBonito(d.n))}</button><small class="rb-cod">${esc(d.c)}</small></div></div></th>
<td class="vp" data-l="Valor da peça"></td><td class="i vi" data-l="Mão de obra"><input inputmode="decimal" autocomplete="off" placeholder="0,00" data-j="0" aria-label="Mão de obra de instalação: ${esc(nomeBonito(d.n))}"></td><td class="vt" data-l="Peça instalada"></td></tr><tr class="rep-av" hidden><td colspan="4"></td></tr>`;
const moDe = d => fila.has(d.c) ? fila.get(d.c) : d.mo;
const pintarLinha = c => {
  const L = linhas[c], d = E.por[c]; if (!L) return;
  const p = precoPeca(d), mo = moDe(d), ruim = L.i.getAttribute('aria-invalid') == 'true';
  if (document.activeElement != L.i && !ruim) L.i.value = comCentavos(mo);
  L.i.classList.toggle('cheio', mo != null && !ruim);
  L.p.innerHTML = p ? reais(p) : `<button type="button" data-valor="${c}">Informar valor</button>`;
  L.t.textContent = p ? reais(p + (mo || 0)) : 'A consultar'; L.t.classList.toggle('sem', !p); L.t.dataset.l = mo ? 'Peça instalada' : 'Somente a peça';
  const recado = ruim ? '<span class="rep-prob">' + icone('alerta') + 'Não foi salvo. Digite um valor como 150,00, até 99.999,00.</span>' : !p && mo ? '<span>Falta o valor da peça. Enquanto isso, o vendedor vê “Valor a consultar”, mesmo com a mão de obra cadastrada.</span>' : '';
  L.av.hidden = L.tr.hidden || !recado; L.av.firstElementChild.innerHTML = recado;
};
const pintarProgresso = () => {
  const n = E.itens.filter(d => moDe(d) != null).length;
  $('val-prog').innerHTML = `<p><b>${n} de ${E.itens.length}</b> com mão de obra</p><i style="--p:${n / E.itens.length * 100}%"></i>`;
};
const pintarEstado = () => { const e = $('val-salvo'), [texto, tipo] = estado; if (e) { e.className = 'rep-salvo ' + tipo; e.innerHTML = tipo ? `${icone(tipo == 'erro' ? 'alerta' : tipo == 'ok' ? 'certo' : 'subir')}<span>${esc(texto)}</span>` : '<span>Salva ao sair de cada campo</span>' } };
const pintarLote = () => {
  const n = naLista.length, b = $('lote-b'); if (!b) return;
  b.textContent = `Aplicar a ${plural(n, 'peça', 'peças')}`; b.disabled = !n;
  $('lote-d').innerHTML = lote ? `Aplicado ${reais(lote.valor)} a ${plural(Object.keys(lote.antes).length, 'peça', 'peças')}. <button type="button" class="rb-link" data-desfaz>Desfazer</button>` : 'Usa a lista como está filtrada agora.';
};
// A lista só muda quando a pessoa mexe nos filtros: uma peça não some da mão de quem acabou de digitar.
const filtrar = () => {
  const bate = preparar($('val-b').value);
  const passa = d => ({ '': 1, sm: moDe(d) == null, cm: moDe(d) != null, sv: !precoPeca(d) })[F.sit];
  naLista = [];
  E.itens.forEach(d => { const sim = bate(d) && (F.moto === '' || d.m.includes(+F.moto)) && (F.cat === '' || d.k == F.cat) && passa(d); linhas[d.c].tr.hidden = !sim; if (sim) naLista.push(d.c); pintarLinha(d.c) });
  document.querySelectorAll('#val-t tbody').forEach(t => t.hidden = !t.querySelector('tr[data-c]:not([hidden])'));
  $('val-t').hidden = !naLista.length; $('val-vazio').hidden = !!naLista.length; $('val-n').textContent = plural(naLista.length, 'peça', 'peças'); pintarLote();
};

/* ---------- o mesmo valor em várias peças ---------- */
const aplicarVarias = async mapa => {
  const cs = Object.keys(mapa);
  for (let i = 0; i < cs.length; i += 6) await Promise.all(cs.slice(i, i + 6).map(c => { linhas[c].i.removeAttribute('aria-invalid'); return guardar(c, mapa[c]) }));
  cs.forEach(pintarLinha); pintarProgresso();
  return !cs.some(c => fila.has(c) || indo.has(c));
};
const aplicarLote = async () => {
  const campo = $('lote-v'), v = lerValor(campo.value, 99999), erro = $('lote-e');
  if (!v) { erro.textContent = 'Digite um valor como 150,00, até 99.999,00.'; campo.setAttribute('aria-invalid', 'true'); return campo.focus() }
  const cs = [...naLista], troca = cs.filter(c => moDe(E.por[c]) != null && moDe(E.por[c]) !== v).length;
  if (!await confirmar({ titulo: `Aplicar a ${plural(cs.length, 'peça', 'peças')}?`, texto: `${cs.length == E.itens.length ? 'Todas as' : 'As'} ${cs.length} peças da lista passam a ter ${reais(v)} de mão de obra. ${troca ? `${plural(troca, 'já tem outro valor, que será substituído', 'já têm outro valor, que será substituído')}.` : 'Nenhuma tem outro valor hoje.'} O total muda para os vendedores na hora.`, acao: `Aplicar a ${plural(cs.length, 'peça', 'peças')}` })) return;
  await ocupar($('lote-b'), async () => {
    lote = { valor: v, antes: Object.fromEntries(cs.map(c => [c, moDe(E.por[c])])) };
    const bom = await aplicarVarias(Object.fromEntries(cs.map(c => [c, v])));
    aviso(bom ? `Mão de obra aplicada a ${plural(cs.length, 'peça', 'peças')}.` : 'Parte ainda não foi salva. O sistema continua tentando.', { nome: 'Desfazer', fazer: desfazerLote });
  });
  pintarLote();
};
const desfazerLote = async () => {
  if (!lote) return; const { valor, antes } = lote; lote = null; pintarLote();
  // só volta as que ainda estão com o valor aplicado; o que foi corrigido depois fica
  const mapa = Object.fromEntries(Object.entries(antes).filter(([c]) => moDe(E.por[c]) === valor));
  aviso(await aplicarVarias(mapa) ? 'Valores anteriores recuperados.' : 'Parte ainda não foi salva. O sistema continua tentando.');
};

/* ---------- tela ---------- */
const op = (l, t) => `<option value="">${t}</option>${l.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}`;
export const telaValores = {
  montar(el) {
    E.itens.forEach(d => d.x ??= indexar(d));
    el.innerHTML = `<div class="tela-topo"><h1 class="rb-t-pagina" tabindex="-1">Valores e mão de obra</h1><div class="val-prog" id="val-prog" role="status"></div></div>
<p class="tela-intro">A mão de obra é por unidade e entra no valor da peça. O vendedor e o cliente veem só o total, com o aviso “Peça instalada”.</p>
<div class="rep-barra"><label class="rb-busca"><span class="rb-oculto">Buscar</span>${icone('busca')}<input class="rb-entrada" id="val-b" type="search" autocomplete="off" placeholder="Nome ou código"></label>
<div class="rep-sel"><select class="rb-entrada" data-x="moto" aria-label="Moto">${op(MOTOS.map((m, i) => [i, m]), 'Moto')}</select><select class="rb-entrada" data-x="cat" aria-label="Categoria">${op(CATS.map((m, i) => [i, m]), 'Categoria')}</select><select class="rb-entrada" data-x="sit" aria-label="Situação">${op([['sm', 'Sem mão de obra'], ['cm', 'Com mão de obra'], ['sv', 'Sem valor da peça']], 'Situação')}</select></div>
<p class="rep-info"><span id="val-n" role="status"></span><span id="val-salvo" role="status"></span></p></div>
<form class="rb-cartao lote" id="lote" novalidate><label class="rb-campo">Mesma mão de obra para a lista<input class="rb-entrada" id="lote-v" inputmode="decimal" autocomplete="off" placeholder="0,00" aria-describedby="lote-e"></label><button class="rb-bt" id="lote-b"></button><p class="rb-apoio" id="lote-d" role="status"></p><p class="rb-erro-campo cheia" id="lote-e" role="alert"></p></form>
<table class="rep val" id="val-t"><thead><tr><th scope="col">Peça</th><th scope="col">Valor da peça</th><th scope="col">Mão de obra</th><th scope="col">Total para o cliente</th></tr></thead>
${CATS.map((t, k) => { const l = E.itens.filter(d => d.k == k); return l.length ? `<tbody><tr class="rep-cat"><th colspan="4" scope="rowgroup">${t}</th></tr>${l.map(linhaHtml).join('')}</tbody>` : '' }).join('')}</table>
<div class="rb-cartao" id="val-vazio" hidden>${vazio('busca', 'Nenhuma peça encontrada', 'Nenhuma peça passa nesses filtros.')}</div>`;
    el.querySelectorAll('tr[data-c]').forEach(tr => linhas[tr.dataset.c] = { tr, i: tr.querySelector('input'), p: tr.querySelector('.vp'), t: tr.querySelector('.vt'), av: tr.nextElementSibling });
    const t = $('val-t'), ler = (i, calma) => {
      const c = i.closest('tr').dataset.c, v = lerMaoDeObra(i.value);
      if (Number.isNaN(v)) { clearTimeout(espera[c]); fila.delete(c); if (!calma) i.setAttribute('aria-invalid', 'true') }
      else { i.removeAttribute('aria-invalid'); if (v !== E.por[c].mo || fila.has(c) || indo.has(c)) guardar(c, v, calma) }
      pintarLinha(c); pintarProgresso();
    };
    t.addEventListener('input', e => ler(e.target, true));
    t.addEventListener('change', e => ler(e.target));
    t.addEventListener('focusin', e => e.target.matches('input') && e.target.select());
    t.addEventListener('focusout', e => { if (e.target.matches('input')) { const c = e.target.closest('tr').dataset.c; setTimeout(() => pintarLinha(c)) } });
    andarNaColuna(t);
    $('val-b').oninput = filtrar;
    el.addEventListener('change', e => { if (e.target.dataset.x) { F[e.target.dataset.x] = e.target.value; filtrar() } });
    $('lote-v').oninput = e => { e.target.removeAttribute('aria-invalid'); $('lote-e').textContent = '' };
    $('lote').onsubmit = e => { e.preventDefault(); aplicarLote() };
    el.addEventListener('click', e => { const s = e.target.closest('button')?.dataset; if (!s) return; if (s.ver) abrirPeca(s.ver); else if (s.valor) abrirPeca(s.valor, true); else if ('desfaz' in s) desfazerLote() });
    ao('preco', c => { if (c) pintarLinha(c); else E.itens.forEach(d => pintarLinha(d.c)); pintarProgresso() });
    pintarEstado();
  },
  abrir() { filtrar(); pintarProgresso() }
};
