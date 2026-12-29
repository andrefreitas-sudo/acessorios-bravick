// Entrada do sistema: login, menu, troca de telas e recarga automática.
import { E, ao, aplicarPartes } from './estado.js';
import { $, esc, nomePessoa, iniciais, pintarEm, dataHora } from './util.js';
import { icone } from './icones.js';
import { sb, ok, rpc, db, COLUNAS, reler, vigiar } from './banco.js';
import { MOTO_LINK, LOJAS_LONGO, IDX_LOJA } from './dados.js';
import { janela, aviso, ocupar, ossos, confirmar, fecharJanelas } from './ui.js';
import { carregarRascunho, temRascunho, apagarRascunhos, pintarBarra, telaOrcamento } from './orcamento.js';
import { catalogo, linkCatalogo } from './catalogo.js';
import { telaOrcamentos } from './orcamentos.js';
import { telaSolicitacoes } from './solicitacoes.js';
import { telaReposicao } from './reposicao.js';
import { telaPedidos } from './pedidos.js';
import { telaEstoque, estoqueAberto } from './estoque.js';
import { telaAvisos } from './avisos.js';
import { telaAcessos } from './acessos.js';
import { pendente as projPendente } from './projecao.js';
import { telaValores, valoresPendentes } from './valores.js';

const pendente = () => projPendente() || valoresPendentes();

/* ---------- telas ---------- */
const TELAS = {
  catalogo: { nome: 'Catálogo', ic: 'catalogo', grupo: 'Venda', t: catalogo },
  orcamentos: { nome: 'Orçamentos', ic: 'orcamento', grupo: 'Venda', t: telaOrcamentos },
  orcamento: { nome: 'Orçamento', t: telaOrcamento, pai: 'orcamentos' },
  'meus-pedidos': { nome: 'Meus pedidos', ic: 'solicitar', grupo: 'Venda', t: telaSolicitacoes, so: 'vendedor' },
  solicitacoes: { nome: 'Solicitações', ic: 'solicitar', grupo: 'Reposição', t: telaSolicitacoes, so: 'adm' },
  reposicao: { nome: 'Reposição', ic: 'reposicao', grupo: 'Reposição', t: telaReposicao, so: 'adm' },
  pedidos: { nome: 'Pedidos emitidos', curto: 'Pedidos', ic: 'pedidos', grupo: 'Reposição', t: telaPedidos, so: 'adm' },
  valores: { nome: 'Valores e mão de obra', ic: 'etiqueta', grupo: 'Administração', t: telaValores, so: 'adm' },
  estoque: { nome: 'Atualizar estoque', ic: 'estoque', grupo: 'Administração', t: telaEstoque, so: 'adm' },
  avisos: { nome: 'Avisos por e-mail', ic: 'avisos', grupo: 'Administração', t: telaAvisos, so: 'adm' },
  acessos: { nome: 'Acessos', ic: 'acessos', grupo: 'Administração', t: telaAcessos, so: 'geral' }
};
const pode = t => !t.so || (t.so == 'vendedor' ? !E.adm : t.so == 'adm' ? E.adm : E.geral);
const doMenu = () => Object.entries(TELAS).filter(([, t]) => t.ic && pode(t));
let atual = null;

const rota = () => {
  let [h, parte = ''] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (h == 'resumo') [h, parte] = ['reposicao', 'resumo'];          // endereço da versão anterior
  if (h == 'solicitacoes' && !E.adm) h = 'meus-pedidos';
  if (MOTO_LINK.includes(h) || h == 'todas') return ['catalogo', h];
  return TELAS[h] && pode(TELAS[h]) ? [h, parte] : ['catalogo', ''];
};
const mostrar = () => {
  if (E.estoqueNovo && !pendente()) return location.reload();
  const [id, parte] = rota(), t = TELAS[id], mudou = id != atual;
  if (document.querySelector('dialog[open]')) fecharJanelas();
  document.querySelectorAll('#telas>section').forEach(s => s.hidden = s.id != 't-' + id);
  let el = $('t-' + id);
  if (!el) { el = document.createElement('section'); el.id = 't-' + id; el.className = 'tela'; $('telas').append(el); t.t.montar(el) }
  atual = id; t.t.abrir(parte, el); pintarBarra(); pintarMenu();
  document.title = `${t.nome} | Acessórios Bravick`;
  scrollTo(0, 0);
  if (mudou && document.activeElement?.closest('.rb-lateral,.rb-baixo') == null) el.querySelector('h1')?.focus({ preventScroll: true });
};

/* ---------- menu ---------- */
const novas = () => E.sols.filter(s => s.st == 'nova').length;
const item = ([id, t], curto) => `<a class="rb-item" data-f="m-${id}" href="${id == 'catalogo' ? linkCatalogo() : '#' + id}" ${(TELAS[atual]?.pai || atual) == id ? 'aria-current="page"' : ''}>${icone(t.ic)}<span>${curto && t.curto || t.nome}</span>${id == 'solicitacoes' && novas() ? `<span class="rb-conta">${novas()}<span class="rb-oculto"> novas</span></span>` : ''}</a>`;
const papel = () => E.adm ? E.geral ? 'ADM geral' : 'ADM Estoque' : LOJAS_LONGO[E.minha];
const pintarMenu = () => {
  const m = doMenu(), g = [...new Set(m.map(([, t]) => t.grupo))], nome = E.nome;
  pintarEm($('lateral'), `<a class="rb-logo" href="#catalogo"><img src="icons/icon-192.png" alt=""><span>Acessórios<small>Royal Enfield Bravick</small></span></a>
<nav aria-label="Principal">${g.map(x => `${g.length > 1 ? `<h2>${x}</h2>` : ''}${m.filter(([, t]) => t.grupo == x).map(i => item(i)).join('')}`).join('')}</nav>
<div class="rb-fim">${E.dentro ? botaoVer() : `<button type="button" class="rb-item conta" data-conta data-f="conta" aria-haspopup="dialog"><span class="rb-pessoa">${esc(iniciais(nome))}</span><span><b>${esc(nome)}</b><small>${papel()}</small></span></button>`}</div>`);
  // No celular cabem 4 atalhos; o resto do ADM fica em "Mais"
  const baixo = E.adm ? m.filter(([id]) => ['catalogo', 'solicitacoes', 'reposicao', 'pedidos'].includes(id)) : m, resto = m.filter(x => !baixo.includes(x));
  const temMais = resto.length || (E.dentro && E.eu.papel != 'vendedor' && !E.como);
  pintarEm($('baixo'), baixo.map(i => item(i, true)).join('') + (temMais ? `<button type="button" data-mais data-f="mais" aria-haspopup="dialog" ${resto.some(([id]) => id == (TELAS[atual]?.pai || atual)) ? 'aria-current="page"' : ''}>${icone('mais')}<span>Mais</span></button>` : ''));
  if (!E.dentro) pintarEm($('topo'), `<a class="rb-logo" href="#catalogo"><img src="icons/icon-192.png" alt=""><span>Acessórios<small>${papel()}</small></span></a><button type="button" class="rb-pessoa" data-conta data-f="conta-c" aria-haspopup="dialog" aria-label="Sua conta: ${esc(nome)}">${esc(iniciais(nome))}</button>`);
};
const botaoVer = () => E.eu.papel == 'vendedor' || E.como ? '' : `<button type="button" class="rb-item" data-ver-como>${icone('olho')}<span>Ver como vendedor</span></button>`;

/* ---------- ver como vendedor ----------
   Continua sendo o login do ADM; só a tela muda. A trava de gravação está em banco.js. */
const recarregar = () => { history.replaceState(null, '', location.pathname + location.search); location.reload() };
const verComo = p => { sessionStorage.setItem('ace-ver', JSON.stringify(p)); recarregar() };
const sairDoComo = () => { Object.keys(sessionStorage).filter(k => k.startsWith('ace-orc-como-')).forEach(k => sessionStorage.removeItem(k)); sessionStorage.removeItem('ace-ver'); recarregar() };
const escolherPessoa = async () => {
  const geral = E.eu.papel == 'geral';
  const j = janela({
    titulo: geral ? 'Ver como quem?' : 'Ver como vendedor de qual loja?', tipo: 'painel', corpo: `<p class="rb-apoio">Você vê o que a pessoa vê, sem gravar nada. Nada muda no acesso dela.</p><div data-lista>${ossos(5, 52)}</div>` });
  const lista = j.q('[data-lista]'), linha = (p, t, sub) => `<li><button type="button" class="rb-item" data-p='${esc(JSON.stringify(p))}' ${E.como && E.como.id == p.id && E.como.loja == p.loja ? 'aria-current="true"' : ''}><span class="rb-pessoa">${esc(iniciais(t))}</span><span><b>${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${icone('segue')}</button></li>`;
  const generica = `<ul>${['RP', 'PP'].map(l => linha({ id: null, nome: 'Vendedor', loja: l }, 'Vendedor de ' + LOJAS_LONGO[IDX_LOJA[l]], '')).join('')}</ul>`;
  const carregar = async () => {
    if (!geral) { lista.innerHTML = generica; return }
    try {
      const l = (await db.acessos() || []).filter(p => !p.nivel && p.ativo !== false).map(p => ({ id: p.id, nome: nomePessoa(p.nome), loja: p.loja == 'PP' ? 'PP' : 'RP', email: p.email }));
      lista.innerHTML = l.length ? ['RP', 'PP'].map(u => { const x = l.filter(p => p.loja == u).sort((a, b) => a.nome.localeCompare(b.nome)); return x.length ? `<h3 class="rb-t-secao">${LOJAS_LONGO[IDX_LOJA[u]]}</h3><ul>${x.map(({ email, ...p }) => linha(p, p.nome, email)).join('')}</ul>` : '' }).join('') : '<p>Nenhum vendedor ou supervisor ativo.</p>';
    } catch (x) { lista.innerHTML = `<p class="rb-erro-campo" role="alert">${esc(x?.message || 'Não foi possível carregar.')}</p><button type="button" class="rb-bt" data-de-novo>Tentar de novo</button>` }
  };
  j.el.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.dataset.p) verComo(JSON.parse(b.dataset.p)); if (b && 'deNovo' in b.dataset) carregar() });
  carregar();
};
const lerComo = papel => {
  if (papel == 'vendedor') return null;
  try { const p = JSON.parse(sessionStorage.getItem('ace-ver') || 'null'); return p && typeof p == 'object' && ['RP', 'PP'].includes(p.loja) && (!p.id || papel == 'geral') ? { id: p.id || null, nome: String(p.nome || 'Vendedor'), loja: p.loja } : null } catch { return null }
};
// As barras fixas do catálogo e da reposição ficam logo abaixo da faixa, que pode ter uma ou duas linhas.
const medirTopo = () => { const f = $('como'), menu = E.dentro && innerWidth < 1024 ? 52 : 0; document.documentElement.style.setProperty('--ace-topo', menu + (f.hidden ? 0 : Math.ceil(f.getBoundingClientRect().height)) + 'px') };

/* ---------- conta ---------- */
const sairDaConta = async () => {
  if (temRascunho() && !await confirmar({ titulo: 'Sair e apagar o orçamento em andamento?', texto: 'Há um orçamento que ainda não foi salvo. Ao sair, os dados do cliente são apagados deste aparelho.', acao: 'Sair e apagar', voltar: 'Continuar aqui' })) return;
  saindo = true; apagarRascunhos(); sessionStorage.removeItem('ace-ver');
  await sb.auth.signOut({ scope: 'local' }); recarregar();
};
const abrirConta = () => {
  const j = janela({ titulo: E.como ? `Vendo como ${E.nome}` : E.nome, corpo: `<p class="rb-apoio">${papel()}${E.como ? '. Somente consulta.' : ''}</p><div class="opcoes">${E.como ? `<button type="button" class="rb-item" data-trocar>${icone('olho')}<span>${E.eu.papel == 'geral' ? 'Trocar pessoa' : 'Trocar loja'}</span></button><button type="button" class="rb-item" data-voltar>${icone('fechar')}<span>Voltar ao painel do ADM</span></button>` : `${botaoVer()}<button type="button" class="rb-item" data-senha>${icone('senha')}<span>Trocar senha</span></button>`}<button type="button" class="rb-item" data-sair>${icone('sair')}<span>${E.como ? 'Sair da minha conta' : 'Sair'}</span></button></div>` });
  j.el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('senha' in b.dataset) { j.fechar(); trocarSenha() }
    if ('sair' in b.dataset) { j.fechar(); sairDaConta() }
  });
};
const trocarSenha = () => {
  const j = janela({
    titulo: 'Trocar senha', corpo: '<form id="f-se" class="rb-form"><input type="text" autocomplete="username" hidden><label class="rb-campo">Nova senha<small>8 caracteres ou mais. Vale também no Vendas Royal.</small><input class="rb-entrada" type="password" minlength="8" autocomplete="new-password" required autofocus></label><p class="rb-erro-campo" role="alert" hidden></p></form>',
    pe: '<button type="button" class="rb-bt" data-fechar>Cancelar</button><button class="rb-bt pri" form="f-se">Salvar senha</button>'
  });
  j.q('form').onsubmit = e => {
    e.preventDefault();
    ocupar(j.q('.pri'), async () => {
      const r = await sb.auth.updateUser({ password: j.q('input[type=password]').value });
      if (r.error) { const a = j.q('[role=alert]'); a.hidden = false; a.textContent = /different/i.test(r.error.message) ? 'Escolha uma senha diferente da atual.' : /weak|short|least/i.test(r.error.message) ? 'Senha fraca. Use 8 caracteres ou mais, com letras e números.' : 'Não foi possível trocar a senha. Tente de novo.'; return }
      j.fechar(); aviso('Senha trocada. Ela vale também no Vendas Royal.');
    });
  };
};
const abrirMais = () => {
  const m = doMenu().filter(([id]) => !['catalogo', 'solicitacoes', 'reposicao', 'pedidos'].includes(id));
  janela({ titulo: 'Mais opções', tipo: 'painel', corpo: `<div class="opcoes" data-fecha-nav>${E.adm ? m.map(i => item(i)).join('') : ''}${E.dentro ? botaoVer() : ''}</div>` });
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-conta],[data-mais],[data-ver-como],[data-trocar],[data-voltar],dialog .rb-item[href]'); if (!b) return;
  if ('conta' in b.dataset) abrirConta(); else if ('mais' in b.dataset) abrirMais(); else if ('voltar' in b.dataset) sairDoComo(); else if ('verComo' in b.dataset || 'trocar' in b.dataset) { fecharJanelas(); escolherPessoa() } else fecharJanelas();
});

/* ---------- começo ---------- */
const tela = t => ['vload', 'vlogin', 'app'].forEach(i => $(i).hidden = i != t);
const recado = (html, botao) => { tela('vload'); $('vload').innerHTML = `<div>${html}${botao ? '<button type="button" class="rb-bt" id="tn">Tentar de novo</button>' : ''}</div>`; if (botao) $('tn').onclick = entrar };
const FIM = '<p>Sua sessão terminou. Saia e entre de novo no Vendas Royal.</p>';
const esperaVisual = '<img src="icons/icon-192.png" alt="" width="56" height="56"><p role="status">Carregando o catálogo…</p>';

const entrar = async () => {
  recado(esperaVisual);
  let e, itens, est, sessao;
  try {
    sessao = (await sb.auth.getSession()).data.session;
    if (!sessao) return E.dentro ? recado(FIM) : tela('vlogin');
    if (navigator.onLine === false) throw Error('Sem conexão.');   // não espera as tentativas da biblioteca
    [e, itens, est] = await Promise.all([rpc('eu'), sb.from('ace_itens').select(COLUNAS).order('ordem').then(ok), sb.from('ace_estoque').select('*').then(ok)]);
  } catch (x) {
    if (/sessão terminou|jwt|session|token/i.test(x.message)) { if (E.dentro) return recado(FIM); await sb.auth.signOut({ scope: 'local' }); return tela('vlogin') }
    addEventListener('online', entrar, { once: true });
    return recado(`${icone('semrede')}<h1>Não foi possível carregar</h1><p>Verifique a internet. O estoque e os valores vêm sempre do sistema, para você não vender com dado antigo.</p>`, true);
  }
  if (!e?.papel) {
    if (E.dentro) return recado('<p>Seu usuário não tem acesso aos acessórios. Fale com o ADM.</p>');
    await sb.auth.signOut({ scope: 'local' }); tela('vlogin'); $('lm').textContent = 'Este usuário não tem acesso. Fale com o ADM.'; return;
  }
  const s = Object.fromEntries(est.map(x => [x.cod, [x.rp, x.pp]]));
  E.eu = e; E.uid = sessao.user.id; E.como = lerComo(e.papel);
  E.pessoa = E.como ? E.como.id : E.uid; E.nome = nomePessoa(E.como?.nome || e.nome); E.minha = IDX_LOJA[E.como?.loja || e.loja] ?? 0;
  E.adm = e.papel != 'vendedor' && !E.como; E.geral = E.adm && e.papel == 'geral';
  E.itens = itens.map(x => ({ ...x.dados, c: x.cod, s: s[x.cod] || [0, 0], valor: x.valor == null ? null : +x.valor, inst: !!x.instalado }));
  E.por = Object.fromEntries(E.itens.map(d => [d.c, d]));
  if (E.adm) try { (await rpc('valores')).forEach(aplicarPartes) } catch (x) { return recado(`${icone('semrede')}<h1>Não foi possível carregar</h1><p>${esc(x.message)}</p>`, true) }
  carregarRascunho();
  $('como').hidden = !E.como;
  if (E.como) {
    $('como').querySelector('span').innerHTML = `Você está vendo como <b>${esc(E.nome)}</b>, ${LOJAS_LONGO[E.minha]}. Somente consulta`;
    $('como').querySelector('[data-trocar]').textContent = e.papel == 'geral' ? 'Trocar pessoa' : 'Trocar loja';
    new ResizeObserver(medirTopo).observe($('como'));
  }
  tela('app'); medirTopo(); addEventListener('resize', medirTopo); mostrar();
  addEventListener('hashchange', mostrar);
  ao('sols', () => { pintarMenu(); if (E.adm && window.parent !== window) window.parent.postMessage({ aceNovas: novas() }, location.origin) });
  ao('rede', () => { $('rede').hidden = !E.semRede; if (E.semRede) $('rede').querySelector('span').textContent = `Sem conexão. ${E.lidoEm ? `Mostrando os dados de ${dataHora(E.lidoEm)}.` : 'Tentando de novo…'}` });
  reler();
  vigiar(() => pendente() || document.querySelector('dialog[open]') || estoqueAberto() || Date.now() - E.ultimaTecla < 60000);
  const r = sessionStorage.getItem('ace-recado'); if (r) { sessionStorage.removeItem('ace-recado'); aviso(r) }
};
/* ---------- sessão ----------
   Vale para todas as abas: se a sessão acabar, volta ao login (o rascunho fica guardado para a mesma pessoa);
   se outra pessoa entrar em outra aba, esta recarrega com o acesso dela. */
let saindo = false;
sb.auth.onAuthStateChange((evento, sessao) => {
  if (!E.uid || saindo) return;
  if (evento == 'SIGNED_OUT' || (sessao && sessao.user.id != E.uid)) { saindo = true; sessionStorage.removeItem('ace-ver'); location.reload() }
});
ao('sessao-fim', async () => { if (saindo || !E.uid) return; saindo = true; await sb.auth.signOut({ scope: 'local' }).catch(() => { }); sessionStorage.removeItem('ace-ver'); location.reload() });
['input', 'pointerdown', 'keydown', 'scroll'].forEach(n => addEventListener(n, () => E.ultimaTecla = Date.now(), { capture: true, passive: true }));

E.dentro = window.parent !== window && new URLSearchParams(location.search).has('dentro');
document.body.classList.toggle('dentro', E.dentro);
$('rede').insertAdjacentHTML('afterbegin', icone('semrede'));
$('como').querySelector('p').insertAdjacentHTML('afterbegin', icone('olho'));
$('fl').onsubmit = ev => {
  ev.preventDefault();
  ocupar($('lb'), async () => {
    $('lm').textContent = '';
    const r = await sb.auth.signInWithPassword({ email: $('le').value.trim().toLowerCase(), password: $('ls').value }).catch(() => ({ error: { message: 'fetch' } }));
    if (r.error) { $('lm').textContent = /fetch|network/i.test(r.error.message) ? 'Sem conexão. Verifique a internet.' : 'E-mail ou senha incorretos.'; return }
    $('ls').value = ''; await entrar();
  });
};
if ('serviceWorker' in navigator && location.protocol == 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
entrar();
