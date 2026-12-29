// Pedidos emitidos: histórico, PDF, e-mail aos responsáveis e situação.
import { E, ao, avisar } from './estado.js';
import { $, esc, dataHora, plural, unidades, semAcento, pintarEm, num4, baixarArquivo, espera } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { LISTAS, TIPOS, TIPO_NOME, TIPO_DESTINO, foto } from './dados.js';
import { janela, aviso, nota, vazio, ossos, ocupar, confirmar } from './ui.js';
import { db, reler } from './banco.js';

const SIT = { aberto: ['Em aberto', 'alerta'], recebido: ['Recebido', 'ok'], cancelado: ['Cancelado', ''] };
export const somaItens = p => p.itens.reduce((s, i) => s + (+i.q || 0), 0);

// Quanto de cada peça está em pedidos emitidos e ainda não entrou na planilha de estoque
const emTexto = { c0: 'compra para Rio Preto', c1: 'compra para Prudente', t01: 'Rio Preto para Prudente', t10: 'Prudente para Rio Preto' };
export const emAberto = c => { const x = E.mov[c]; return x && TIPOS.some(k => +x[k]) ? 'Em pedidos emitidos: ' + TIPOS.filter(k => +x[k]).map(k => `${x[k]} (${emTexto[k]})`).join(', ') + '.' : '' };
export const receberPedidos = linhas => {
  E.peds = linhas.map(p => ({ ...p, id: num4(p.numero), em: Date.parse(p.em) || p.em })).filter(p => Array.isArray(p.itens) && TIPO_NOME[p.tipo]);
  E.pedsOk = true;
  avisar('peds');
};
ao('leu:pedidos', receberPedidos);

/* ---------- e-mail ---------- */
const seloEmail = p => p.email_em ? '<span class="rb-selo ok">E-mail enviado</span>' : '<span class="rb-selo alerta">E-mail não enviado</span>';
export const enviarPorEmail = async (p, doc) => {
  const { pdfPedido } = await import('./pdf.js');
  const b64 = (doc || await pdfPedido(p)).output('datauristring').split(',')[1];
  const n = +await db.enviarPedido(+p.id, b64) || 0;
  if (n) { p.email_em = new Date().toISOString(); p.email_qtd = n; avisar('peds') }
  return n;
};
// O serviço de e-mail responde depois: espera um pouco e pergunta ao banco o que aconteceu.
export const conferirEnvio = async p => {
  let r = {};
  for (const ms of [3500, 5000, 8000]) {
    await espera(ms);
    try {
      await db.conferirEmails();
      const l = await db.emailsDoPedido(p.id), ult = l.filter(e => e.em == l[0].em), falhas = ult.filter(e => e.st == 'erro');
      if (ult.some(e => e.st == 'enviando')) continue;
      r = falhas.length == ult.length ? { erro: falhas[0]?.detalhe || 'O serviço de e-mail recusou o envio.' } : { ok: ult.length - falhas.length, falhas: falhas.length };
      break;
    } catch { break }
  }
  if (r.erro) { p.email_em = p.email_qtd = null; avisar('peds') }
  reler();
  return r;
};
export const nomeArquivo = p => `${p.tipo[0] == 'c' ? 'Compra' : 'Transferencia'}_${p.id}_${{ c0: 'Rio_Preto', c1: 'Prudente', t01: 'Rio_Preto_para_Prudente', t10: 'Prudente_para_Rio_Preto' }[p.tipo]}.pdf`;
export const baixarPedido = async (p, doc) => {
  const { pdfPedido } = await import('./pdf.js');
  baixarArquivo(nomeArquivo(p), (doc || await pdfPedido(p)).output('blob'));
};

/* ---------- lista ---------- */
const F = { tipo: '', st: '' };
const pintar = () => {
  if (!$('peds')) return;
  if (!E.pedsOk) return pintarEm($('peds'), ossos(4));
  const q = semAcento($('peds-b').value.trim());
  const l = E.peds.filter(p => (!F.tipo || p.tipo == F.tipo) && (!F.st || p.st == F.st) && (!q || semAcento(p.id + ' ' + p.itens.map(i => i.c + ' ' + i.n).join(' ')).includes(q)));
  pintarEm($('peds'), l.length ? `<ul class="rb-cartao rb-lista linhas">${l.map(p => `<li><button type="button" class="linha" data-p="${p.id}" data-f="p-${p.id}"><span class="l-n rb-num">${p.id}</span>${icone(p.tipo[0] == 'c' ? 'comprar' : 'transferir', 'l-i')}<span class="l-p"><b>${p.tipo[0] == 'c' ? 'Compra' : 'Transferência'}: ${TIPO_DESTINO[p.tipo]}</b><small>${dataHora(p.em)}, ${plural(p.itens.length, 'código', 'códigos')}, ${unidades(somaItens(p))}${p.resp ? `, ${esc(p.resp)}` : ''}</small></span><span class="l-s">${p.st != 'cancelado' ? seloEmail(p) : ''}<span class="rb-selo ${SIT[p.st][1]}">${SIT[p.st][0]}</span></span>${icone('segue')}</button></li>`).join('')}</ul>`
    : `<div class="rb-cartao">${E.peds.length ? vazio('busca', 'Nenhum pedido encontrado', 'Nenhum pedido passa nesses filtros.') : vazio('pedidos', 'Nenhum pedido emitido', 'Lance as quantidades em Reposição e emita a lista que quiser.', '<a class="rb-bt" href="#reposicao">Ir para Reposição</a>')}</div>`);
};

// ADM edita um pedido em aberto: quantidades, remover e adicionar peças, responsável e observação.
const editarPedido = (p, jPai) => {
  let itens = p.itens.map(i => ({ c: i.c, n: i.n, q: Math.max(1, +i.q || 1) }));
  const j = janela({
    titulo: `Editar ${TIPO_NOME[p.tipo]} nº ${p.id}`, tipo: 'painel',
    corpo: `<p class="rb-apoio">Ajuste as quantidades, remova ou adicione peças. A projeção não muda. Depois de salvar, reenvie o PDF por e-mail se precisar.</p>
<div id="ed-itens"></div>
<label class="rb-busca" style="margin-top:14px"><span class="rb-oculto">Adicionar peça</span>${icone('busca')}<input class="rb-entrada" id="ed-busca" type="search" autocomplete="off" placeholder="Adicionar peça: código ou nome"></label>
<div id="ed-res"></div>
<label class="rb-campo" style="margin-top:14px">Responsável<input class="rb-entrada" id="ed-resp" maxlength="80" autocomplete="off" value="${esc(p.resp || '')}"></label>
<label class="rb-campo">Observação<textarea class="rb-entrada" id="ed-obs" rows="2" maxlength="500">${esc(p.obs || '')}</textarea></label>
<p class="rb-erro-campo" role="alert" hidden></p>`,
    pe: `<button type="button" class="rb-bt" data-fechar>Cancelar</button><button type="button" class="rb-bt pri" id="ed-salvar">Salvar alterações</button>`
  });
  const q = s => j.q(s);
  const syncQ = () => [...j.el.querySelectorAll('[data-ix]')].forEach(inp => { const d = itens[+inp.dataset.ix]; if (d) d.q = Math.max(1, Math.min(9999, +inp.value || 1)); });
  const pintarItens = () => {
    q('#ed-itens').innerHTML = itens.length
      ? `<ul class="itens">${itens.map((i, ix) => `<li>${foto(E.por[i.c], 'mini')}<div><b>${esc(nomeBonito(i.n))}</b><small class="rb-cod">${esc(i.c)}</small></div><input class="rb-entrada" style="width:84px" type="number" inputmode="numeric" min="1" max="9999" value="${i.q}" data-ix="${ix}" aria-label="Quantidade de ${esc(i.c)}"><button type="button" class="rb-bt leve icone peq" data-rm="${ix}" aria-label="Remover ${esc(i.c)}">${icone('lixo')}</button></li>`).join('')}</ul>`
      : '<p class="rb-erro-campo">Nenhuma peça. Adicione ao menos uma.</p>';
  };
  pintarItens();
  q('#ed-busca').oninput = e => {
    const s = semAcento(e.target.value.trim());
    if (s.length < 2) return q('#ed-res').innerHTML = '';
    const achados = (E.itens || []).filter(d => !itens.some(x => x.c == d.c) && semAcento(d.c + ' ' + d.n).includes(s)).slice(0, 8);
    q('#ed-res').innerHTML = achados.length
      ? `<ul class="rb-cartao rb-lista">${achados.map(d => `<li><button type="button" class="rb-item opcoes" data-add="${esc(d.c)}" style="width:100%;text-align:left;padding:10px 12px;display:block">${esc(nomeBonito(d.n))} <small class="rb-cod">${esc(d.c)}</small></button></li>`).join('')}</ul>`
      : '<p class="rb-apoio">Nada encontrado.</p>';
  };
  j.el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rm != null) { syncQ(); itens.splice(+b.dataset.rm, 1); pintarItens(); return; }
    if (b.dataset.add) { syncQ(); const d = E.por[b.dataset.add]; if (d && !itens.some(x => x.c == d.c)) itens.push({ c: d.c, n: d.n, q: 1 }); q('#ed-busca').value = ''; q('#ed-res').innerHTML = ''; pintarItens(); return; }
    if (b.id === 'ed-salvar') {
      syncQ();
      const a = q('[role=alert]');
      if (!itens.length) { a.hidden = false; a.textContent = 'Inclua ao menos uma peça.'; return; }
      ocupar(b, async () => {
        try { await db.editarPedido(p.id, itens.map(i => ({ c: i.c, q: i.q })), q('#ed-resp').value, q('#ed-obs').value) }
        catch (x) { a.hidden = false; a.textContent = x?.message || 'Não foi possível salvar.'; return }
        j.fechar(); if (jPai) jPai.fechar();
        aviso('Pedido atualizado. Reenvie o PDF por e-mail se precisar.'); reler();
      });
    }
  });
};

export const abrirPedido = id => {
  const p = E.peds.find(x => x.id == id); if (!p) return;
  const j = janela({
    titulo: `${TIPO_NOME[p.tipo]} nº ${p.id}`, tipo: 'painel',
    corpo: `<p><b>${TIPO_DESTINO[p.tipo]}</b></p><p class="selos"><span class="rb-selo ${SIT[p.st][1]}">${SIT[p.st][0]}</span></p>
<p class="rb-apoio">Emitido em ${dataHora(p.em)}${p.resp ? ` por ${esc(p.resp)}` : ''}. ${plural(p.itens.length, 'código', 'códigos')}, ${unidades(somaItens(p))}.</p>${p.obs ? `<p class="fala">${esc(p.obs)}</p>` : ''}${p.st == 'recebido' ? '<p class="rb-apoio">Para cancelar um pedido recebido, volte antes para em aberto.</p>' : ''}
<div class="email-l" data-email></div>
<ul class="itens">${p.itens.map(i => `<li>${foto(E.por[i.c], 'mini')}<div><b>${esc(nomeBonito(i.n))}</b><small class="rb-cod">${esc(i.c)}</small></div><span class="rb-num"><b>${esc(i.q)}</b></span></li>`).join('')}</ul>`,
    pe: `<button type="button" class="rb-bt" data-a="pdf">${icone('baixar')}Baixar PDF</button>${p.st == 'aberto' ? `<button type="button" class="rb-bt" data-a="editar">${icone('editar')}Editar</button><button type="button" class="rb-bt leve perigo" data-a="cancelado">Cancelar pedido</button><button type="button" class="rb-bt pri" data-a="recebido">${icone('certo')}Marcar como recebido</button>` : p.st == 'recebido' ? '<button type="button" class="rb-bt" data-a="aberto">Voltar para em aberto</button>' : ''}`
  });
  const email = (tipo, texto) => {
    const n = p.email_qtd || 0, e = j.q('[data-email]'); if (!e) return;
    if (!tipo) [tipo, texto] = p.email_em ? ['ok', `E-mail enviado para ${plural(n, 'pessoa', 'pessoas')} em ${dataHora(p.email_em)}.`] : ['alerta', 'O e-mail deste pedido não foi enviado.'];
    e.innerHTML = p.st == 'cancelado' && !p.email_em ? '' : nota(tipo, texto) + (p.st != 'cancelado' ? `<button type="button" class="rb-bt peq" data-a="email">${icone('avisos')}${p.email_em ? 'Reenviar' : 'Enviar agora'}</button>` : '');
  };
  email();
  j.el.addEventListener('click', async e => {
    const b = e.target.closest('button[data-a]'), a = b?.dataset.a; if (!b) return;
    if (a == 'editar') return editarPedido(p, j);
    if (a == 'pdf') return ocupar(b, () => baixarPedido(p).catch(x => aviso(x?.message || 'Não foi possível baixar agora.')));
    if (a == 'email') return ocupar(b, async () => {
      try {
        const n = await enviarPorEmail(p);
        if (!n) return email('alerta', 'Ninguém está marcado para receber este aviso. <a class="rb-link" href="#avisos" data-fechar>Escolher quem recebe</a>');
        email('info', `E-mail a caminho de ${plural(n, 'pessoa', 'pessoas')}. Conferindo o envio…`);
        const r = await conferirEnvio(p); r.erro ? email('erro', 'E-mail não enviado. ' + esc(r.erro)) : email();
      } catch (x) { email('erro', 'E-mail não enviado. ' + esc(x?.message || 'Tente de novo.')) }
    });
    if (a == 'cancelado' && !await confirmar({ titulo: `Cancelar o pedido nº ${p.id}?`, texto: 'As solicitações dos vendedores ligadas a ele voltam para análise. Um pedido cancelado não pode ser reaberto.', acao: 'Cancelar pedido', voltar: 'Manter pedido' })) return;
    ocupar(b, async () => {
      try { await db.situacaoPedido(p.id, a) } catch (x) { reler(); return aviso(x?.message || 'Não foi possível alterar o pedido.') }
      p.st = a; avisar('peds'); j.fechar(); reler(); aviso(`Pedido ${p.id}: ${SIT[a][0].toLowerCase()}.`);
    });
  });
};

export const telaPedidos = {
  montar(el) {
    el.innerHTML = `<div class="tela-topo"><h1 class="rb-t-pagina" tabindex="-1">Pedidos emitidos</h1></div>
<div class="filtros tres"><label class="rb-busca"><span class="rb-oculto">Buscar</span>${icone('busca')}<input class="rb-entrada" id="peds-b" type="search" autocomplete="off" placeholder="Número, código ou nome"></label>
<label><span class="rb-oculto">Tipo</span><select class="rb-entrada" data-x="tipo"><option value="">Compras e transferências</option>${LISTAS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
<label><span class="rb-oculto">Situação</span><select class="rb-entrada" data-x="st"><option value="">Todas as situações</option>${Object.entries(SIT).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select></label></div><div id="peds"></div>`;
    el.addEventListener('input', e => { if (e.target.dataset.x) F[e.target.dataset.x] = e.target.value; pintar() });
    el.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) abrirPedido(b.dataset.p) });
    ao('peds', pintar);
  },
  abrir: pintar
};
