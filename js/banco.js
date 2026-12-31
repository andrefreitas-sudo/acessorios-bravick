/* Acesso ao Supabase. Lê a cada 30 s e logo depois de cada gravação.
   Uma leitura que começou antes de uma gravação é descartada (veja "seq"). */
import { E, avisar, aplicarValor, aplicarPartes } from './estado.js';

/* ---------- trava do "ver como vendedor" ----------
   Todo pedido ao servidor passa por aqui. Nesse modo só passam as leituras desta lista;
   qualquer gravação, mesmo de um botão esquecido na tela, volta com este recado. */
export const SO_CONSULTA = 'Somente consulta: você está vendo como vendedor. Saia dessa visão para fazer isso.';
const LEITURAS = /\/rest\/v1\/rpc\/ace_(eu|acessos)$/;
const portao = (url, op = {}) => {
  const u = new URL(url?.url || url), m = (op.method || url?.method || 'GET').toUpperCase();
  const grava = !['GET', 'HEAD', 'OPTIONS'].includes(m) && !LEITURAS.test(u.pathname) && (!u.pathname.startsWith('/auth/') || u.pathname.endsWith('/user'));
  if (E.como && grava) return Promise.resolve(new Response(JSON.stringify({ message: SO_CONSULTA, msg: SO_CONSULTA, code: 'P0001', error: 'consulta' }), { status: 403, headers: { 'content-type': 'application/json' } }));
  return fetch(url, op);
};
export const sb = supabase.createClient(CFG.url, CFG.chave, { global: { fetch: portao } });

/* ---------- erros ----------
   As funções do banco respondem em português (código P0001). O resto é recado técnico e não vai para a tela. */
let conferindo = false;
const conferirSessao = async () => {
  if (conferindo) return; conferindo = true;
  try { const { data, error } = await sb.auth.refreshSession(); if (error && !semRede(error.message) || !error && !data.session) avisar('sessao-fim') } catch { /* sem rede: tenta na próxima */ }
  conferindo = false;
};
const semRede = m => /fetch|network|load failed/i.test(m || '');
const traduzir = r => {
  const e = r.error, m = e.message || '';
  if (semRede(m)) return 'Sem conexão. Verifique a internet e tente de novo.';
  if (m == SO_CONSULTA) return m;
  if (/jwt|token/i.test(m) || /^PGRST30/.test(e.code || '') || r.status == 401) { conferirSessao(); return 'Sua sessão terminou. Entre de novo.' }
  if (e.code == '42501' || /permission denied|row-level security/i.test(m)) { conferirSessao(); return 'Você não tem acesso a esta parte. Se o seu acesso mudou, saia e entre de novo.' }
  if (e.code == 'P0001' || (/^23/.test(e.code || '') && !/violates|duplicate|constraint/i.test(m))) return m;
  if (e.code == '23505') return 'Este cadastro já existe.';
  return 'Não foi possível concluir. Tente de novo em instantes.';
};
export const ok = r => { if (r.error) throw Error(traduzir(r)); return r.data };
export const rpc = (f, p) => sb.rpc('ace_' + f, p).then(ok);

let seq = 0, relogio;
const grava = async f => { seq++; try { return await f() } finally { seq++ } };

// O ADM lê as linhas de todos. No "ver como", pede só as da pessoa escolhida (visão genérica: nenhuma).
const dePessoa = async tabela => {
  if (E.como && !E.como.id) return [];
  const q = sb.from(tabela).select('*').order('id', { ascending: false }).limit(500);
  return ok(await (E.como ? q.eq('vendedor', E.como.id) : q));
};

// Devolve true quando a leitura valeu.
export const reler = async () => {
  if (!E.eu) return false;
  const s = seq;
  try {
    const q = [dePessoa('ace_solicitacoes')];
    if (E.adm) q.push(
      sb.from('ace_projecao').select('*').then(ok),
      sb.from('ace_pedidos').select('*').order('numero', { ascending: false }).limit(1000).then(ok), rpc('movimento'));
    const [sols, proj, peds, mov] = await Promise.all(q);
    E.lidoEm = Date.now();
    if (E.semRede) { E.semRede = false; avisar('rede') }
    if (s != seq) { clearTimeout(relogio); relogio = setTimeout(reler, 1500); return false }
    if (E.adm) { E.mov = Object.fromEntries((mov || []).map(m => [m.cod, m])); avisar('leu:projecao', proj); avisar('leu:pedidos', peds) }
    E.sols = sols; E.solsOk = true; avisar('sols');
    return true;
  } catch { if (!E.semRede) { E.semRede = true; avisar('rede') } return false }
};

export const lerOrcamentos = async () => {
  E.orcs = await dePessoa('ace_orcamentos');
  E.orcsOk = true; avisar('orcs');
};

// Só código e valor: leve, para a mudança do ADM chegar às telas abertas. Devolve true se algo mudou.
// As partes (peça e mão de obra) só são pedidas na tela do ADM; o banco nega aos vendedores.
export const COLUNAS = 'cod,ordem,dados,valor,instalado';
let segurar = () => false;                       // valores.js avisa quais peças estão sendo gravadas
export const naoMexer = f => segurar = f;
export const lerPrecos = async () => {
  const s = seq;
  const [l, partes] = await Promise.all([sb.from('ace_itens').select('cod,valor,instalado').then(ok), E.adm ? rpc('valores') : []]);
  if (s != seq) return false;                    // alguém gravou no meio da leitura: vale a próxima
  let mudou = false;
  l.forEach(x => { if (!segurar(x.cod) && aplicarValor(x)) mudou = true });
  partes.forEach(x => { if (!segurar(x.cod) && aplicarPartes(x)) mudou = true });
  if (mudou) avisar('preco');
  return mudou;
};

// "ocupado" é informado por main.js: enquanto alguém digita ou grava, a página não recarrega sozinha.
export const vigiar = ocupado => {
  let vez = 0;
  const olhar = async ev => {
    if (document.hidden) return;
    reler();
    if (ev?.type || ++vez % 2 == 0) lerPrecos().catch(() => { });   // a cada minuto e ao voltar para a tela
    try {
      const e = await rpc('eu');
      if (!e?.papel) return location.reload();
      // Estoque novo: a ordem da lista muda, então espera a pessoa parar ou ir para outra tela
      if (e.estoque_em != E.eu.estoque_em) { E.estoqueNovo = true; if (!ocupado()) location.reload() }
    } catch { /* sem rede: a próxima volta tenta de novo */ }
  };
  setInterval(() => olhar(), 30000);
  addEventListener('visibilitychange', olhar);
  addEventListener('online', olhar);
};

export const db = {
  // devolve a linha atual; ok=false quando outra pessoa mudou o valor antes
  salvarProjecao: (c, campos, antes) => grava(() => rpc('salvar_projecao', { p_cod: c, p_campos: campos, p_antes: antes })),
  sugestoes: () => rpc('sugestoes'),
  preco: (c, v) => grava(() => rpc('preco', { p_cod: c, p_valor: v })),
  maoDeObra: (c, v) => grava(() => rpc('mao_obra', { p_cod: c, p_valor: v })),
  emitir: p => grava(() => rpc('emitir', { p_tipo: p.tipo, p_itens: p.itens, p_resp: p.resp, p_obs: p.obs, p_limpar: true })),
  situacaoPedido: (n, s) => grava(() => sb.from('ace_pedidos').update({ st: s }).eq('numero', +n).then(ok)),
  editarPedido: (n, itens, resp, obs) => grava(() => rpc('editar_pedido', { p_numero: +n, p_itens: itens, p_resp: resp || null, p_obs: obs || null })),
  enviarPedido: (n, pdf) => rpc('enviar_pedido', { p_numero: +n, p_pdf: pdf }),

  solicitar: (c, q, cli, obs) => grava(() => rpc('solicitar', { p_cod: c, p_qtd: q, p_cliente: cli, p_obs: obs })),
  cancelarSolicitacao: i => grava(() => rpc('cancelar_solicitacao', { p_id: i })),
  analisar: (i, a, r) => grava(() => rpc('analisar', { p_id: i, p_acao: a, p_resposta: r || null })),

  salvarOrcamento: o => rpc('salvar_orcamento', { p_id: o.id ?? null, p_cliente: o.cliente, p_telefone: o.telefone || null, p_itens: o.itens.map(i => ({ c: i.c, q: i.q })), p_validade: o.validade || null, p_obs: o.obs || null, p_moto: o.moto || null, p_desconto: o.desconto || 0, p_parcelas: o.parcelas || 1 }).then(r => Array.isArray(r) ? r[0] : r),
  situacaoOrcamento: (id, st) => rpc('orcamento_situacao', { p_id: id, p_st: st }),
  // Guarda o PDF na pasta da pessoa e devolve um endereço que vale 15 dias.
  linkOrcamento: async (id, blob) => {
    const caminho = `${E.uid}/${id}-${crypto.randomUUID()}.pdf`, b = sb.storage.from('orcamentos');
    ok(await b.upload(caminho, blob, { contentType: 'application/pdf' }));
    return ok(await b.createSignedUrl(caminho, 15 * 86400)).signedUrl;
  },

  estoque: (itens, nome) => grava(() => rpc('atualizar_estoque', { p_itens: itens, p_arquivo: nome })),
  cargas: () => sb.from('ace_cargas').select('id,em,por_nome,arquivo').order('id', { ascending: false }).limit(8).then(ok),

  destinatarios: () => sb.from('ace_destinatarios').select('*').order('nome').then(ok),
  salvarDestinatario: ({ id, ...d }) => (id ? sb.from('ace_destinatarios').update(d).eq('id', id) : sb.from('ace_destinatarios').insert(d)).then(ok),
  apagarDestinatario: id => sb.from('ace_destinatarios').delete().eq('id', id).then(ok),
  conferirEmails: () => rpc('conferir_emails'),
  emailsDoPedido: n => sb.from('ace_emails').select('em,st,detalhe').eq('pedido', +n).order('id', { ascending: false }).limit(40).then(ok),
  testarAviso: id => rpc('teste_aviso', { p_id: id }),
  emails: async () => { await rpc('conferir_emails').catch(() => { }); return sb.from('ace_emails').select('*').order('id', { ascending: false }).limit(60).then(ok) },

  acessos: () => rpc('acessos'),
  definirAdm: (u, a) => rpc('definir_adm', { p_user: u, p_adm: a }),
  criarAdm: (n, m, s, l) => rpc('criar_adm', { p_nome: n, p_email: m, p_senha: s, p_loja: l }),
  criarVendedor: (n, m, s, l) => rpc('criar_vendedor', { p_nome: n, p_email: m, p_senha: s, p_loja: l }),

  modelos: () => rpc('modelos'),
  fecharVenda: (id, cli, mod, cha, prev) => rpc('fechar_venda', { p_id: id, p_cliente: cli, p_modelo: mod, p_chassi: cha, p_prev: prev })
};
