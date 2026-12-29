// Orçamentos salvos: lista, detalhe e envio ao cliente (compartilhar, link no WhatsApp, baixar).
import { E, ao, textoInstalacao } from './estado.js';
import { $, esc, reais, plural, telefone, dataSimples, dataCurta, isoLocal, pintarEm, nomePessoa, num4, semAcento, baixarArquivo } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { LOJAS_LONGO, IDX_LOJA, MOD, MOTOS, foto } from './dados.js';
import { janela, aviso, nota, vazio, ossos, ocupar } from './ui.js';
import { db, lerOrcamentos, SO_CONSULTA } from './banco.js';
import { editar, textoMudanca } from './orcamento.js';

const vencido = o => o.st == 'aberto' && o.validade && String(o.validade).slice(0, 10) < isoLocal();
const selo = o => vencido(o) ? '<span class="rb-selo alerta">Vencido</span>' : { aberto: '<span class="rb-selo info">Em aberto</span>', fechado: '<span class="rb-selo ok">Fechado</span>', perdido: '<span class="rb-selo">Perdido</span>' }[o.st];
const meu = o => o.vendedor == E.pessoa;
const trava = () => E.como ? 'disabled' : '';
const F = { st: '', vend: '' };
const dono = o => o.vendedor || 'saiu:' + o.vendedor_nome;   // login excluído: sobra só o nome

/* ---------- lista ---------- */
const pintar = () => {
  if (!$('orcs')) return;
  if (!E.orcsOk) return;
  const q = semAcento($('orcs-busca').value.trim());
  const base = E.orcs.filter(o => (!F.vend || dono(o) == F.vend) && (!q || semAcento(`${num4(o.id)} ${o.cliente} ${o.telefone || ''} ${o.itens.map(i => i.c).join(' ')}`).includes(q)));
  const generica = E.como && !E.como.id;
  const conta = s => base.filter(o => !s || o.st == s).length;
  pintarEm($('orcs-st'), [['', 'Todos'], ['aberto', 'Em aberto'], ['fechado', 'Fechados'], ['perdido', 'Perdidos']].map(([v, t]) => `<button type="button" class="rb-ficha" data-st="${v}" data-f="st-${v}" aria-pressed="${F.st == v}">${t}<span class="rb-num">${conta(v)}</span></button>`).join(''));
  if (E.adm) {
    const vs = [...new Map(E.orcs.map(o => [dono(o), o.vendedor_nome]))].sort((a, b) => String(a[1]).localeCompare(b[1]));
    pintarEm($('orcs-vend'), `<option value="">Todos os vendedores</option>${vs.map(([i, n]) => `<option value="${esc(i)}" ${F.vend == i ? 'selected' : ''}>${esc(nomePessoa(n))}</option>`).join('')}`);
  }
  const l = base.filter(o => !F.st || o.st == F.st);
  pintarEm($('orcs'), l.length ? `<ul class="rb-cartao rb-lista linhas">${l.map(o => `<li><button type="button" class="linha" data-o="${o.id}" data-f="o-${o.id}"><span class="l-n rb-num">${num4(o.id)}</span><span class="l-p"><b>${esc(o.cliente || 'Sem nome')}</b><small>${dataCurta(o.criado_em)}, ${plural(o.itens.reduce((s, i) => s + i.q, 0), 'peça', 'peças')}${E.adm ? `, por ${esc(nomePessoa(o.vendedor_nome))}` : ''}</small></span><span class="l-v rb-num">${reais(o.total || 0)}</span><span class="l-s">${selo(o)}</span>${icone('segue')}</button></li>`).join('')}</ul>`
    : `<div class="rb-cartao">${E.orcs.length ? vazio('busca', 'Nada por aqui', 'Nenhum orçamento passa nesses filtros.') : generica ? vazio('orcamento', 'Aqui aparecem os orçamentos de cada vendedor', 'Esta visão é da loja, não de uma pessoa, por isso a lista fica vazia.') : vazio('orcamento', 'Nenhum orçamento ainda', 'Escolha a moto do cliente, adicione as peças e envie o PDF pelo WhatsApp.', '<a class="rb-bt pri" href="#catalogo">Fazer um orçamento</a>')}</div>`);
};
const carregar = async () => {
  if (!E.orcsOk) pintarEm($('orcs'), ossos(4));
  try { await lerOrcamentos() } catch (x) {
    if (E.orcsOk) return;
    pintarEm($('orcs'), `<div class="rb-cartao">${vazio('semrede', 'Não foi possível carregar', x?.message, '<button type="button" class="rb-bt" data-de-novo>Tentar de novo</button>')}</div>`);
  }
};
export const telaOrcamentos = {
  montar(el) {
    el.innerHTML = `<div class="tela-topo"><h1 class="rb-t-pagina" tabindex="-1">Orçamentos</h1><a class="rb-bt" href="#orcamento">${icone('soma')}Novo orçamento</a></div>
<div class="filtros"><label class="rb-busca"><span class="rb-oculto">Buscar</span>${icone('busca')}<input class="rb-entrada" id="orcs-busca" type="search" autocomplete="off" placeholder="Cliente, número ou código"></label>${E.adm ? '<label><span class="rb-oculto">Vendedor</span><select class="rb-entrada" id="orcs-vend"></select></label>' : ''}</div>
<div class="fichas-rola"><div class="rb-fichas" id="orcs-st" role="group" aria-label="Situação"></div></div><div id="orcs"></div>`;
    $('orcs-busca').oninput = pintar;
    if (E.adm) $('orcs-vend').oninput = e => { F.vend = e.target.value; pintar() };
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if ('st' in b.dataset) { F.st = b.dataset.st; pintar() }
      if (b.dataset.o) abrirOrcamento(E.orcs.find(o => o.id == b.dataset.o));
      if ('deNovo' in b.dataset) carregar();
    });
    ao('orcs', pintar);
  },
  abrir() { pintar(); carregar() }
};

/* ---------- detalhe e envio ---------- */
const primeiroNome = n => nomePessoa(String(n || '').trim().split(/\s+/)[0]);
const mensagem = (o, link) => `Olá${o.cliente ? ', ' + primeiroNome(o.cliente) : ''}! Aqui é ${nomePessoa(o.vendedor_nome).split(' ')[0]}, da Royal Enfield Bravick. Segue o seu orçamento nº ${num4(o.id)}${o.total > 0 ? `, no total de ${reais(o.total)}` : ''}, com valores válidos até ${dataSimples(o.validade)}:\n${link}`;

// mudancas: valores que ficaram diferentes do que a tela mostrava. O envio só libera depois de a pessoa ver.
export const abrirOrcamento = (o, recem, mudancas = []) => {
  if (!o) return;
  const sem = o.itens.filter(i => i.v == null).length, venc = vencido(o);
  const inst = textoInstalacao(o.itens);
  const podeEditar = meu(o) && o.st == 'aberto';
  const j = janela({
    titulo: `Orçamento nº ${num4(o.id)}`, tipo: 'painel',
    corpo: `${E.como ? nota('info', SO_CONSULTA) : ''}${mudancas.length ? `<div class="mudou" data-mudou>${nota('alerta', `<b>Confira antes de enviar.</b><ul>${mudancas.map(m => `<li>${esc(textoMudanca(m))}</li>`).join('')}</ul>O total agora é ${reais(o.total || 0)}.<br><button type="button" class="rb-bt" data-entendi>Entendi, usar estes valores</button>`)}</div>` : ''}${recem ? nota('ok', '<b>Orçamento salvo.</b> Agora é só enviar ao cliente.') : ''}
<div class="det-orc"><p><b class="rb-t-secao">${esc(o.cliente || 'Sem nome')}</b> ${selo(o)}</p><p class="rb-apoio">${o.telefone ? telefone(o.telefone) + '. ' : ''}Feito em ${dataCurta(o.criado_em)} por ${esc(nomePessoa(o.vendedor_nome))}, ${LOJAS_LONGO[IDX_LOJA[o.loja]] || ''}. ${venc ? 'Venceu' : 'Vale até'} ${venc ? 'em ' : ''}${dataSimples(o.validade)}.${o.moto ? ` Moto: ${esc(MOTOS[MOD.indexOf(o.moto)] || o.moto)}.` : ''}</p></div>
${venc ? nota('alerta', 'A validade passou. Use Duplicar para refazer com os valores de hoje.') : ''}
<ul class="itens">${o.itens.map(i => `<li>${foto(E.por[i.c], 'mini')}<div><b>${esc(nomeBonito(i.n))}</b><small class="rb-cod">${esc(i.c)}, ${plural(i.q, 'unidade', 'unidades')}${i.v != null && i.q > 1 ? ` a ${reais(i.v)}` : ''}</small>${inst(i) ? `<small class="inst">${inst(i)}</small>` : ''}</div><span class="rb-num">${i.v == null ? 'A consultar' : reais(i.v * i.q)}</span></li>`).join('')}</ul>
<p class="orc-total"><span>Total</span><b>${reais(o.total || 0)}</b></p>${sem ? `<p class="rb-apoio">${plural(sem, 'peça com valor a consultar ficou', 'peças com valor a consultar ficaram')} fora do total.</p>` : ''}
${o.obs ? `<p class="det-obs"><b>Observação:</b> ${esc(o.obs)}</p>` : ''}
<div class="det-gestao"><h3 class="rb-t-secao">Como ficou a venda?</h3><div class="rb-acoes">${o.st == 'aberto' ? `<button type="button" class="rb-bt peq" data-st="fechado" ${trava()}>${icone('certo')}Cliente fechou</button><button type="button" class="rb-bt peq" data-st="perdido" ${trava()}>${icone('fechar')}Venda perdida</button>` : `<button type="button" class="rb-bt peq" data-st="aberto" ${trava()}>Reabrir</button>`}</div>
<div class="rb-acoes">${podeEditar ? `<button type="button" class="rb-bt leve peq" data-editar>${icone('editar')}Editar</button>` : ''}<button type="button" class="rb-bt leve peq" data-duplicar>${icone('duplicar')}Duplicar</button></div></div>`,
    pe: `<p class="rb-apoio cheia" role="status" data-estado>Preparando o PDF…</p>`
  });
  const estado = t => { const e = j.q('[data-estado]'); if (e) { e.textContent = t; e.hidden = !t } };

  // O PDF fica pronto antes do toque: o navegador só deixa compartilhar logo depois de um gesto.
  let blob, arquivo;
  const preparar = async () => {
    j.pe.innerHTML = '<p class="rb-apoio cheia" role="status" data-estado>Preparando o PDF…</p>';
    try {
      const { pdfOrcamento } = await import('./pdf.js');
      blob = await pdfOrcamento(o);
      arquivo = new File([blob], `Orcamento_${num4(o.id)}_Bravick.pdf`, { type: 'application/pdf' });
    } catch (x) {
      j.pe.innerHTML = `<p class="rb-erro-campo cheia" role="alert">${esc(x?.message || 'Não foi possível montar o PDF.')}</p><button type="button" class="rb-bt" data-refazer>Tentar de novo</button>`; return;
    }
    let partilha = false; try { partilha = !!navigator.canShare?.({ files: [arquivo] }) } catch { /* navegador sem suporte */ }
    j.pe.innerHTML = `<p class="rb-apoio cheia" role="status" data-estado ${partilha ? '' : 'hidden'}>${partilha ? 'No próximo passo, escolha o WhatsApp.' : ''}</p>
${partilha ? `<button type="button" class="rb-bt pri" data-partilhar ${trava()}>${icone('conversa')}Enviar PDF</button><button type="button" class="rb-bt" data-link ${trava()}>Enviar link</button>` : `<button type="button" class="rb-bt pri" data-link ${trava()}>${icone('conversa')}Enviar pelo WhatsApp</button>`}
<button type="button" class="rb-bt" data-baixar>${icone('baixar')}Baixar PDF</button>`;
  };
  if (mudancas.length) j.pe.innerHTML = '<p class="rb-apoio cheia">Confira os valores que mudaram para liberar o envio.</p>'; else preparar();

  const enviarLink = b => ocupar(b, async () => {
    estado('Gerando o link…');
    let url;
    try { url = await db.linkOrcamento(o.id, blob) } catch (x) { estado(x?.message || 'Não foi possível gerar o link. Tente de novo.'); return }
    const zap = `https://wa.me/${o.telefone ? '55' + o.telefone : ''}?text=${encodeURIComponent(mensagem(o, url))}`;
    const w = window.open(zap, '_blank');
    if (w) { try { w.opener = null } catch { /* outra origem */ } estado('Conversa aberta com o link do PDF. O link vale por 15 dias.') }
    else { estado('O link está pronto e vale por 15 dias. Toque para abrir a conversa.'); const a = document.createElement('a'); a.className = 'rb-bt pri'; a.href = zap; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Abrir o WhatsApp'; b.replaceWith(a); a.focus() }
  });

  j.el.addEventListener('click', async e => {
    const b = e.target.closest('button'), t = b?.dataset; if (!b) return;
    if ('partilhar' in t) { try { await navigator.share({ files: [arquivo], title: `Orçamento nº ${num4(o.id)}` }); estado('PDF enviado.') } catch (x) { if (x?.name != 'AbortError') estado('Este aparelho não compartilhou o arquivo. Use Enviar link ou Baixar PDF.') } }
    else if ('entendi' in t) { j.q('[data-mudou]').remove(); j.q('h2').focus(); preparar() }
    else if ('link' in t) enviarLink(b);
    else if ('baixar' in t) { baixarArquivo(arquivo.name, blob); aviso('PDF baixado.') }
    else if ('refazer' in t) preparar();
    else if ('editar' in t || 'duplicar' in t) { if (await editar(o, 'duplicar' in t)) j.fechar() }
    else if (t.st) ocupar(b, async () => {
      try { await db.situacaoOrcamento(o.id, t.st) } catch (x) { return aviso(x?.message || 'Não foi possível alterar.') }
      j.fechar(); aviso({ fechado: 'Venda marcada como fechada.', perdido: 'Venda marcada como perdida.', aberto: 'Orçamento reaberto.' }[t.st]); lerOrcamentos().catch(() => { });
    });
  });
};
