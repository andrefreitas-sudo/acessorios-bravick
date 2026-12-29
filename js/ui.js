// Peças de interface que precisam de comportamento: aviso, painel, diálogo, confirmação e quantidade.
import { esc } from './util.js';
import { icone } from './icones.js';

/* ---------- aviso flutuante ---------- */
let caixa, tempo;
const some = () => { if (caixa) { caixa.hidden = true; document.body.classList.remove('com-aviso') } };
addEventListener('hashchange', some);
export const aviso = (texto, acao) => {
  if (!caixa) { caixa = document.createElement('div'); caixa.className = 'rb-aviso'; caixa.setAttribute('role', 'status') }
  // Com um diálogo aberto, o aviso entra na coluna dele, antes dos botões. Fora dele, fica encaixado
  // logo acima do menu: a barra do orçamento sobe e a página ganha espaço para rolar.
  const j = [...document.querySelectorAll('dialog[open]')].pop();
  if (j) j.insertBefore(caixa, j.querySelector('.rb-pe-j')); else document.body.append(caixa);
  caixa.innerHTML = `<span>${esc(texto)}</span>${acao ? `<button type="button">${esc(acao.nome)}</button>` : ''}`;
  caixa.hidden = false; document.body.classList.toggle('com-aviso', !j);
  if (acao) caixa.querySelector('button').onclick = () => { some(); acao.fazer() };
  clearTimeout(tempo);
  tempo = setTimeout(some, acao ? 6000 : Math.min(6000, Math.max(3500, texto.length * 70)));
};

/* ---------- painel lateral (tipo 'painel') e diálogo central (tipo 'dialogo') ----------
   Usa <dialog>: prende o foco, fecha com Esc e devolve o foco a quem abriu. */
let nJanela = 0;
export const janela = ({ titulo, corpo = '', pe = '', tipo = 'dialogo', largo = false, fecharFora = tipo == 'painel', aoFechar }) => {
  const d = document.createElement('dialog'), id = 'jan' + ++nJanela;
  d.className = `rb-${tipo}${largo ? ' largo' : ''}`;
  d.setAttribute('aria-labelledby', id);
  d.innerHTML = `<div class="rb-topo-j"><h2 id="${id}" tabindex="-1">${esc(titulo)}</h2><button type="button" class="rb-bt leve icone" data-fechar aria-label="Fechar">${icone('fechar')}</button></div>
    <div class="rb-corpo-j">${corpo}</div>${pe ? `<div class="rb-pe-j">${pe}</div>` : ''}`;
  document.body.append(d);
  const quem = document.activeElement, fechar = () => d.open && d.close();
  d.addEventListener('click', e => {
    if (e.target.closest('[data-fechar]')) fechar();
    else if (fecharFora && e.target == d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) fechar() }
  });
  d.addEventListener('close', () => {
    if (caixa && d.contains(caixa)) { document.body.append(caixa); document.body.classList.toggle('com-aviso', !caixa.hidden) }
    d.remove(); aoFechar?.();
    if (quem && !quem.isConnected && quem.dataset?.f) document.querySelector(`[data-f="${CSS.escape(quem.dataset.f)}"]`)?.focus({ preventScroll: true });
  });
  d.showModal();
  if (!d.querySelector('[autofocus]')) d.querySelector('h2').focus({ preventScroll: true });
  return { el: d, corpo: d.querySelector('.rb-corpo-j'), pe: d.querySelector('.rb-pe-j'), fechar, q: s => d.querySelector(s) };
};
export const fecharJanelas = () => document.querySelectorAll('dialog[open]').forEach(d => d.close());

// Pergunta com botões empilhados; devolve o valor escolhido (null = fechou sem escolher)
export const escolher = ({ titulo, texto, opcoes }) => new Promise(r => {
  let v = null;
  const j = janela({ titulo, corpo: `<p>${esc(texto)}</p><div class="rb-escolhas">${opcoes.map(([k, t], i) => `<button type="button" class="rb-bt ${i ? '' : 'escuro'}" data-v="${esc(k)}">${esc(t)}</button>`).join('')}</div>`, aoFechar: () => r(v) });
  j.el.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { v = b.dataset.v; j.fechar() } });
});
export const confirmar = ({ titulo, texto, acao, perigo = true, voltar = 'Voltar' }) => new Promise(r => {
  let sim = false;
  const j = janela({
    titulo, corpo: `<p>${esc(texto)}</p>`, aoFechar: () => r(sim),
    pe: `<button type="button" class="rb-bt" data-fechar autofocus>${esc(voltar)}</button><button type="button" class="rb-bt ${perigo ? 'pri' : 'escuro'}" data-sim>${esc(acao)}</button>`
  });
  j.q('[data-sim]').onclick = () => { sim = true; j.fechar() };
});

/* ---------- botão ocupado: evita toque duplo e mostra que está trabalhando ---------- */
export const ocupar = async (b, f) => {
  if (b?.getAttribute('aria-busy') == 'true') return;
  b?.setAttribute('aria-busy', 'true');
  try { return await f() } finally { b?.removeAttribute('aria-busy') }
};

/* ---------- blocos prontos ---------- */
export const quantidade = (v, rotulo, attrs = '', max = 999) => `<span class="rb-qtd" ${attrs}><button type="button" data-q="-1" aria-label="Diminuir ${esc(rotulo)}">${icone('menos')}</button><input type="number" inputmode="numeric" min="0" max="${max}" value="${+v}" aria-label="Quantidade de ${esc(rotulo)}"><button type="button" data-q="1" aria-label="Aumentar ${esc(rotulo)}">${icone('soma')}</button></span>`;
export const nota = (tipo, html) => `<div class="rb-nota ${tipo}">${icone(tipo == 'alerta' || tipo == 'erro' ? 'alerta' : tipo == 'ok' ? 'certo' : 'info')}<div>${html}</div></div>`;
export const vazio = (ic, titulo, texto, botao = '') => `<div class="rb-vazio">${icone(ic)}<h2>${esc(titulo)}</h2>${texto ? `<p>${esc(texto)}</p>` : ''}${botao}</div>`;
export const ossos = (n, alt = 72) => `<div class="ossos" role="status"><span class="rb-oculto">Carregando</span>${'<span class="rb-osso" style="height:' + alt + 'px"></span>'.repeat(n)}</div>`;

// Enter e setas andam na coluna, como em uma planilha. Cada campo traz data-j = número da coluna.
export const andarNaColuna = t => t.addEventListener('keydown', e => {
  if (e.target.dataset.j == null || !['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  const todas = [...t.querySelectorAll(`tr[data-c]:not([hidden]) input[data-j="${e.target.dataset.j}"]`)], i = todas.indexOf(e.target) + (e.key == 'ArrowUp' || (e.key == 'Enter' && e.shiftKey) ? -1 : 1);
  if (todas[i]) { todas[i].focus({ preventScroll: true }); todas[i].scrollIntoView({ block: 'nearest' }) } else if (e.key == 'Enter') e.target.blur();
});
