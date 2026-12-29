// Acessos (só ADM geral): quem é ADM Estoque.
import { $, esc, pintarEm, nomePessoa } from './util.js';
import { icone } from './icones.js';
import { LOJAS, IDX_LOJA } from './dados.js';
import { janela, aviso, vazio, ossos, ocupar, confirmar } from './ui.js';
import { db } from './banco.js';

let P = null;
const NIVEL = { geral: ['ADM geral', 'info'], estoque: ['ADM Estoque', 'ok'] };
const ler = async () => {
  if (!P) pintarEm($('ac-l'), ossos(5, 60));
  try { P = await db.acessos() || [] } catch (x) { if (!P) pintarEm($('ac-l'), `<div class="rb-cartao">${vazio('semrede', 'Não foi possível carregar', x?.message, '<button type="button" class="rb-bt" data-ler>Tentar de novo</button>')}</div>`); return }
  pintarEm($('ac-l'), `<ul class="rb-cartao rb-lista">${P.map(p => `<li class="ace"><div><b>${esc(nomePessoa(p.nome))}</b><small>${esc(p.email)}</small></div><span class="rb-apoio">${LOJAS[IDX_LOJA[p.loja]] || ''}</span><span class="rb-selo ${NIVEL[p.nivel]?.[1] || ''}">${NIVEL[p.nivel]?.[0] || 'Vendedor'}</span>${p.nivel == 'geral' ? '<span></span>' : `<button type="button" class="rb-bt peq" data-u="${esc(p.id)}" data-f="u-${esc(p.id)}">${p.nivel ? p.so_estoque ? 'Remover acesso' : 'Voltar a vendedor' : 'Tornar ADM Estoque'}</button>`}</li>`).join('')}</ul>`);
};
const cadastrar = (tipo) => {
  const vend = tipo === 'vend';
  const intro = vend
    ? 'Cria um login que abre só o sistema de Acessórios (consulta, orçamentos e pedidos). Não entra no Vendas Royal.'
    : 'Para quem ainda não tem login. No Vendas Royal, este login abre só a aba Acessórios.';
  const j = janela({
    titulo: vend ? 'Cadastrar vendedor' : 'Cadastrar ADM Estoque', corpo: `<p class="rb-apoio">${intro}</p><form id="f-ac" class="rb-form" autocomplete="off"><label class="rb-campo">Nome<input class="rb-entrada" name="n" maxlength="80" required autofocus></label><label class="rb-campo">E-mail<input class="rb-entrada" name="m" type="email" autocomplete="off" required></label><label class="rb-campo">Senha provisória<small>8 caracteres ou mais</small><input class="rb-entrada" name="s" type="password" minlength="8" autocomplete="new-password" required></label><label class="rb-campo">Loja<select class="rb-entrada" name="l"><option value="RP">São José do Rio Preto</option><option value="PP">Presidente Prudente</option></select></label><p class="rb-erro-campo" role="alert" hidden></p></form>`,
    pe: '<button type="button" class="rb-bt" data-fechar>Cancelar</button><button class="rb-bt pri" form="f-ac">Cadastrar</button>'
  });
  const f = j.q('form').elements;
  j.q('form').onsubmit = e => {
    e.preventDefault();
    ocupar(j.q('.pri'), async () => {
      try { await (vend ? db.criarVendedor : db.criarAdm)(f.n.value, f.m.value, f.s.value, f.l.value) } catch (x) { const a = j.q('[role=alert]'); a.hidden = false; a.textContent = x?.message || 'Não foi possível cadastrar.'; return }
      j.fechar(); aviso(`${vend ? 'Vendedor' : 'ADM Estoque'} cadastrado. Passe a ele o e-mail e a senha.`); ler();
    });
  };
};
export const telaAcessos = {
  montar(el) {
    el.innerHTML = `<div class="tela-topo"><h1 class="rb-t-pagina" tabindex="-1">Acessos</h1><div class="rb-acoes"><button type="button" class="rb-bt" data-nvend>${icone('soma')}Cadastrar vendedor</button><button type="button" class="rb-bt" data-novo>${icone('soma')}Cadastrar ADM Estoque</button></div></div><p class="tela-intro">Vendedores e supervisores consultam, fazem orçamentos e pedem peças. O ADM Estoque também atualiza o estoque, analisa solicitações e emite compras e transferências.</p><div id="ac-l"></div>`;
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'), s = b?.dataset; if (!b) return;
      if ('nvend' in s) return cadastrar('vend');
      if ('novo' in s) return cadastrar();
      if ('ler' in s) return ler();
      const p = P?.find(x => x.id == s.u); if (!p) return;
      const vira = !p.nivel, nome = nomePessoa(p.nome);
      if (!await confirmar({ titulo: vira ? `Tornar ${nome} ADM Estoque?` : p.so_estoque ? `Remover o acesso de ${nome}?` : `Voltar ${nome} a vendedor?`, texto: vira ? 'A pessoa passa a ver projeção, compras, transferências e solicitações de todos.' : p.so_estoque ? 'Este login deixa de abrir o sistema.' : 'A pessoa deixa de ver projeção, compras e transferências.', acao: vira ? 'Tornar ADM Estoque' : p.so_estoque ? 'Remover acesso' : 'Voltar a vendedor', perigo: !vira })) return;
      ocupar(b, async () => { try { await db.definirAdm(p.id, vira); aviso('Acesso alterado.') } catch (x) { aviso(x?.message || 'Não foi possível alterar.') } await ler() });
    });
  },
  abrir: ler
};
