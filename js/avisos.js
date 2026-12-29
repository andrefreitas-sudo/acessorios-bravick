// Avisos por e-mail: quem recebe o quê (só ADM).
import { $, esc, dataHora, pintarEm } from './util.js';
import { icone } from './icones.js';
import { LOJAS, IDX_LOJA } from './dados.js';
import { janela, aviso, vazio, ossos, ocupar, confirmar } from './ui.js';
import { db } from './banco.js';

let L = null, H = null, erro = '';
const CH = [['compra', 'Compras'], ['transferencia', 'Transferências'], ['solicitacao', 'Pedidos de vendedores'], ['fechamento', 'Venda fechada'], ['ativo', 'Ativo']];
const lojaNome = l => l ? LOJAS[IDX_LOJA[l]] : 'As duas lojas';
const chave = (d, [k, t]) => `<label class="rb-chave"><input type="checkbox" role="switch" data-d="${d.id}" data-k="${k}" data-f="${k}-${d.id}" ${d[k] ? 'checked' : ''}><span>${t}</span></label>`;
const pintar = () => {
  if (erro) return pintarEm($('av-l'), `<div class="rb-cartao">${vazio('semrede', 'Não foi possível carregar', erro, '<button type="button" class="rb-bt" data-ler>Tentar de novo</button>')}</div>`);
  if (!L) return pintarEm($('av-l'), ossos(3, 90));
  $('av-l')._html = null;
  pintarEm($('av-l'), L.length ? `<ul class="rb-cartao rb-lista">${L.map(d => `<li class="dest ${d.ativo ? '' : 'pausado'}"><div class="dest-n"><b>${esc(d.nome)}</b><small>${esc(d.email)}</small><small>${lojaNome(d.loja)}</small></div><div class="dest-c">${CH.map(c => chave(d, c)).join('')}</div>
<div class="rb-acoes dest-a"><button type="button" class="rb-bt leve peq" data-teste="${d.id}">Enviar teste</button><button type="button" class="rb-bt leve icone peq" data-ed="${d.id}" data-f="ed-${d.id}" aria-label="Editar ${esc(d.nome)}">${icone('editar')}</button><button type="button" class="rb-bt leve icone peq" data-del="${d.id}" aria-label="Excluir ${esc(d.nome)}">${icone('lixo')}</button></div></li>`).join('')}</ul>`
    : `<div class="rb-cartao">${vazio('avisos', 'Ninguém recebe avisos ainda', 'Cadastre estoquistas e gestores. Quando um pedido for emitido, o PDF segue para quem estiver marcado.', '<button type="button" class="rb-bt pri" data-novo>Cadastrar a primeira pessoa</button>')}</div>`);
  $('av-novo').hidden = !L.length;
};
const MOT = { compra: 'Compra', transferencia: 'Transferência', solicitacao: 'Pedido de vendedor', fechamento: 'Venda fechada', teste: 'Teste' }, ST = { enviando: ['Enviando', 'info'], enviado: ['Enviado', 'ok'], erro: ['Não enviado', 'erro'] };
const pintarHist = () => {
  if (!H) return;
  pintarEm($('av-h'), H.length ? `<ul class="rb-cartao rb-lista hist">${H.map(m => `<li><b>${MOT[m.motivo] || esc(m.motivo)}</b><span>${m.para == '(ninguém)' ? 'Ninguém recebeu' : esc(m.para)}</span><small>${m.referencia && m.motivo != 'teste' ? esc(m.referencia) + ', ' : ''}${dataHora(m.em)}</small><span class="rb-selo ${ST[m.st]?.[1] || ''}">${ST[m.st]?.[0] || esc(m.st)}</span>${m.detalhe ? `<p class="hist-d">${esc(m.detalhe)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="rb-apoio">Nenhum e-mail enviado até agora.</p>');
};
const ler = async () => { try { L = await db.destinatarios(); erro = '' } catch (x) { if (!L) erro = x?.message || 'Tente de novo.' } pintar() };
const lerHist = async () => { try { H = await db.emails(); pintarHist() } catch (x) { if (!H) $('av-h').innerHTML = `<p class="rb-apoio">${esc(x?.message || 'O histórico não carregou.')}</p>` } };
const amigavel = x => /duplicate|unique/i.test(x?.message || '') ? 'Este e-mail já está cadastrado.' : x?.message || 'Não foi possível salvar. Tente de novo.';

const editar = d => {
  const novo = !d; d ??= { nome: '', email: '', loja: null, compra: true, transferencia: true, solicitacao: false, fechamento: false, ativo: true };
  const j = janela({
    titulo: novo ? 'Cadastrar pessoa' : 'Editar pessoa', corpo: `<form id="f-dest" class="rb-form" novalidate><label class="rb-campo">Nome<input class="rb-entrada" name="nome" maxlength="80" autocomplete="off" value="${esc(d.nome)}" autofocus></label><label class="rb-campo">E-mail<input class="rb-entrada" name="email" type="email" maxlength="254" autocomplete="off" value="${esc(d.email)}"></label>
<label class="rb-campo">Loja<small>Compras avisam a loja que recebe. Transferências avisam as duas.</small><select class="rb-entrada" name="loja"><option value="">As duas lojas</option><option value="RP" ${d.loja == 'RP' ? 'selected' : ''}>Rio Preto</option><option value="PP" ${d.loja == 'PP' ? 'selected' : ''}>Prudente</option></select></label>
<fieldset class="grupo"><legend>Recebe avisos de</legend>${CH.slice(0, 4).map(([k, t]) => `<label class="rb-chave"><input type="checkbox" role="switch" name="${k}" ${d[k] ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset><p class="rb-erro-campo" role="alert" hidden></p></form>`,
    pe: `<button type="button" class="rb-bt" data-fechar>Cancelar</button><button class="rb-bt pri" form="f-dest">${novo ? 'Cadastrar' : 'Salvar'}</button>`
  });
  const f = j.q('form').elements, falha = (t, c) => { const e = j.q('[role=alert]'); e.hidden = false; e.textContent = t; c?.focus() };
  j.q('form').onsubmit = e => {
    e.preventDefault();
    const nome = f.nome.value.trim(), email = f.email.value.trim().toLowerCase();
    if (!nome) return falha('Escreva o nome.', f.nome);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return falha('Confira o e-mail.', f.email);
    ocupar(j.q('.pri'), async () => {
      try { await db.salvarDestinatario({ id: d.id, nome, email, loja: f.loja.value || null, compra: f.compra.checked, transferencia: f.transferencia.checked, solicitacao: f.solicitacao.checked, fechamento: f.fechamento.checked, ativo: d.ativo }) } catch (x) { return falha(amigavel(x)) }
      await ler(); j.fechar(); aviso(novo ? `${nome} vai receber os avisos marcados.` : 'Dados salvos.');
    });
  };
};
export const telaAvisos = {
  montar(el) {
    el.innerHTML = `<div class="tela-topo"><h1 class="rb-t-pagina" tabindex="-1">Avisos por e-mail</h1><button type="button" class="rb-bt" id="av-novo" data-novo hidden>${icone('soma')}Cadastrar pessoa</button></div><p class="tela-intro">Cada pedido emitido segue por e-mail, com o PDF, para quem estiver marcado aqui.</p><div id="av-l"></div>
<div class="sub-topo"><h2 class="rb-t-secao">Últimos envios</h2><button type="button" class="rb-bt leve peq" data-hist>Atualizar</button></div><p class="rb-apoio sub-nota">Enviado quer dizer que o serviço de e-mail aceitou a mensagem. Se não chegar, confira o spam.</p><div id="av-h"></div>`;
    el.addEventListener('change', async e => {
      const i = e.target, d = L?.find(x => x.id == i.dataset.d); if (!d) return;
      const k = i.dataset.k, v = i.checked; i.disabled = true;
      try { await db.salvarDestinatario({ id: d.id, [k]: v }); d[k] = v; if (k == 'ativo') i.closest('li').classList.toggle('pausado', !v); aviso(k == 'ativo' ? v ? `${d.nome} voltou a receber avisos.` : `${d.nome} não recebe mais avisos.` : 'Preferência salva.') }
      catch (x) { i.checked = !v; aviso(amigavel(x)) }
      i.disabled = false; i.focus({ preventScroll: true });
    });
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'), s = b?.dataset; if (!b) return;
      if ('novo' in s) editar(); else if (s.ed) editar(L.find(x => x.id == s.ed)); else if ('ler' in s) { erro = ''; L = null; pintar(); ler() }
      else if ('hist' in s) ocupar(b, lerHist);
      else if (s.teste) ocupar(b, async () => { const d = L.find(x => x.id == s.teste); try { await db.testarAviso(d.id); aviso(`Teste a caminho de ${d.email}.`); setTimeout(lerHist, 5000) } catch (x) { aviso(x?.message || 'O teste não saiu.') } lerHist() });
      else if (s.del) { const d = L.find(x => x.id == s.del); if (await confirmar({ titulo: `Excluir ${d.nome}?`, texto: 'A pessoa deixa de receber qualquer aviso. Para só pausar, desligue a chave Ativo.', acao: 'Excluir' })) { try { await db.apagarDestinatario(d.id); await ler(); aviso('Pessoa excluída.') } catch (x) { aviso(amigavel(x)) } } }
    });
  },
  abrir() { pintar(); ler(); lerHist() }
};
