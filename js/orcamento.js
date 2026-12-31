/* Orçamento em andamento: a "cesta" que o vendedor monta com o cliente ao lado.
   Fica guardado neste aparelho até ser salvo no banco. */
import { E, ao, avisar, precoDe, instalado, textoInstalacao } from './estado.js';
import { $, esc, reais, plural, telefone, soDigitos, isoLocal, pintarEm, num4, baixarArquivo } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { LOJAS, SIGLA_LOJA, MOD, MOTOS, foto } from './dados.js';
import { aviso, confirmar, escolher, quantidade, vazio, nota, ocupar } from './ui.js';
import { db, lerOrcamentos, lerPrecos, SO_CONSULTA } from './banco.js';

const novo = () => ({ id: null, cliente: '', telefone: '', validade: '', obs: '', moto: '', itens: [], desconto: 0, parcelas: 1 });
let O = novo();
// No "ver como", o rascunho é só um ensaio: fica na aba e não encosta no rascunho do ADM.
const gaveta = () => E.como ? sessionStorage : localStorage;
const chave = () => E.como ? `ace-orc-como-${E.como.id || E.como.loja}` : `ace-orc-${E.uid}`;
// Olha o que está guardado, para valer também com o ADM no "ver como"
export const temRascunho = () => { try { return JSON.parse(localStorage.getItem(`ace-orc-${E.uid}`))?.itens?.length > 0 } catch { return false } };
// Ao sair da conta: nenhum dado de cliente fica no aparelho
export const apagarRascunhos = () => [localStorage, sessionStorage].forEach(g => Object.keys(g).filter(k => k.startsWith('ace-orc-')).forEach(k => g.removeItem(k)));
// Itens cujo valor mudou em relação ao que a pessoa tinha visto: [{ c, de, para }]
const mudancas = (visto, agora) => Object.keys(agora).filter(c => c in visto && (visto[c] ?? null) !== (agora[c] ?? null)).map(c => ({ c, de: visto[c], para: agora[c] }));
export const textoMudanca = m => `O valor de ${nomeBonito(E.por[m.c]?.n || m.c)} mudou de ${m.de == null ? 'a consultar' : reais(m.de)} para ${m.para == null ? 'a consultar' : reais(m.para)}.`;
const guardar = () => { try { gaveta().setItem(chave(), JSON.stringify(O)) } catch { /* sem espaço: segue só na memória */ } };
export const carregarRascunho = () => {
  try {
    const x = JSON.parse(gaveta().getItem(chave()) || 'null');
    if (x && Array.isArray(x.itens)) O = { ...novo(), ...x, itens: x.itens.filter(i => E.por[i.c] && i.q > 0).map(i => ({ c: i.c, q: Math.min(999, Math.floor(i.q)) })) };
  } catch { O = novo() }
};

export const quantas = c => O.itens.find(i => i.c == c)?.q || 0;
export const total = itens => itens.reduce((s, i) => s + (precoDe(i.c) || 0) * i.q, 0);
const pecas = () => O.itens.reduce((s, i) => s + i.q, 0);
// total com desconto (líquido) e maior parcelamento possível com parcela mínima de R$ 100
const comDesconto = (bruto, desc) => Math.round(bruto * (1 - (+desc || 0) / 100) * 100) / 100;
const maxParcelas = liq => liq >= 100 ? Math.min(24, Math.floor(liq / 100)) : 1;

export const por = (c, q) => definir(c, quantas(c) + q);
export const definir = (c, q) => {
  q = Math.max(0, Math.min(999, Math.floor(+q) || 0));
  const i = O.itens.find(x => x.c == c);
  if (!i && q && O.itens.length >= 100) return aviso('Um orçamento pode ter até 100 peças diferentes.');
  if (q && !O.itens.length && E.moto >= 0 && !O.moto) O.moto = MOD[E.moto];
  if (i && q) i.q = q; else if (i) O.itens = O.itens.filter(x => x != i); else if (q) O.itens.push({ c, q });
  guardar(); pintarBarra(); avisar('orc', c);
};
// Botões − e + e número digitado, em qualquer tela que mostre data-orc="código"
export const ligarQuantidade = el => {
  el.addEventListener('click', e => { const b = e.target.closest('[data-orc] [data-q]'); if (b) { const c = b.closest('[data-orc]').dataset.orc; definir(c, quantas(c) + +b.dataset.q) } });
  el.addEventListener('change', e => { const w = e.target.closest?.('[data-orc]'); if (w) definir(w.dataset.orc, e.target.value) });
};

/* ---------- barra sempre à mão ---------- */
const pintarBarra = () => {
  const b = $('barra-orc'), n = pecas(), some = !n || location.hash.startsWith('#orcamento');
  b.hidden = some; document.body.classList.toggle('com-barra', !some);
  if (n) pintarEm(b, `<span class="barra-q"><b>${O.id ? `Nº ${num4(O.id)}, ` : ''}${plural(n, 'peça', 'peças')}</b><small>${O.id ? `Editando: ${esc(O.cliente)}` : O.cliente ? esc(O.cliente) : 'no orçamento'}</small></span><span class="barra-v">${reais(total(O.itens))}</span><span class="barra-ir">Ver<span class="barra-l"> orçamento</span>${icone('segue')}</span>`);
};
export { pintarBarra };
ao('preco', pintarBarra);

/* ---------- a moto do cliente ---------- */
const nomeMoto = m => MOTOS[MOD.indexOf(m)] || '';
const serve = c => !O.moto || E.por[c].m.includes(MOD.indexOf(O.moto));
// Mudou a moto no catálogo com um orçamento em andamento: é outra moto do mesmo cliente, engano ou outro cliente?
let perguntando = false;
export const conferirMoto = async i => {
  if (i < 0 || !O.itens.length || O.moto == MOD[i] || perguntando) return;
  if (!O.moto) return;                    // peças escolhidas sem moto: a pessoa define na tela do orçamento
  perguntando = true;
  const r = await escolher({
    titulo: 'O orçamento é para outra moto', texto: `${O.id ? `O orçamento nº ${num4(O.id)}` : 'O orçamento em andamento'}${O.cliente ? ` de ${O.cliente}` : ''} é para ${nomeMoto(O.moto)}, e agora você escolheu ${MOTOS[i]}.`,
    opcoes: [['ver', `Manter ${nomeMoto(O.moto)} e só olhar`], ['troca', `Mudar o orçamento para ${MOTOS[i]}`], ['outro', O.id ? 'Parar de editar e começar outro' : 'Descartar e começar outro']]
  });
  perguntando = false;
  if (r == 'troca') { O.moto = MOD[i]; guardar(); avisar('orc'); const n = O.itens.filter(x => !serve(x.c)).length; if (n) aviso(`${plural(n, 'peça do orçamento não serve', 'peças do orçamento não servem')} na ${MOTOS[i]}. Confira no orçamento.`) }
  if (r == 'outro') limpar();
};

/* ---------- abrir um orçamento salvo para mexer ---------- */
export const editar = async (o, copia) => {
  if (O.itens.length && O.id !== (copia ? null : o.id) && !await confirmar({ titulo: 'Trocar o orçamento em andamento?', texto: `Há ${plural(pecas(), 'peça', 'peças')} em um orçamento que ainda não foi salvo. Ele será descartado.`, acao: 'Descartar e continuar' })) return false;
  const some = o.itens.filter(i => !E.por[i.c]).length;
  O = { id: copia ? null : o.id, cliente: o.cliente || '', telefone: o.telefone || '', validade: copia ? '' : o.validade || '', obs: o.obs || '', moto: o.moto || '', desconto: +o.desconto || 0, parcelas: +o.parcelas || 1, itens: o.itens.filter(i => E.por[i.c]).map(i => ({ c: i.c, q: i.q })), antes: Object.fromEntries(o.itens.map(i => [i.c, i.v ?? null])) };
  guardar(); pintarBarra(); avisar('orc');
  if (some) aviso(`${plural(some, 'peça saiu', 'peças saíram')} do catálogo e não ${some == 1 ? 'entrou' : 'entraram'}.`);
  location.hash = '#orcamento';
  return true;
};
const limpar = () => { O = novo(); guardar(); pintarBarra(); avisar('orc') };

/* ---------- tela ---------- */
const alertaEstoque = i => {
  const d = E.por[i.c], m = d.s[E.minha], o = d.s[1 - E.minha], outra = LOJAS[1 - E.minha];
  if (i.q <= m) return '';
  const base = m ? `Só há ${m} na ${E.adm ? 'loja ' + LOJAS[E.minha] : 'sua loja'}` : `Sem estoque na ${E.adm ? 'loja ' + LOJAS[E.minha] : 'sua loja'}`;
  return `${base}. ${o ? `Há ${o} em ${outra}.` : `Também não há em ${outra}.`}`;
};
const linha = i => {
  const d = E.por[i.c], v = precoDe(i.c), n = nomeBonito(d.n), al = alertaEstoque(i), inst = textoInstalacao(O.itens.map(x => ({ v: precoDe(x.c), i: instalado(x.c) })))({ v, i: instalado(i.c) });
  return `<li class="orc-i">${foto(d)}<div class="orc-n"><h3>${esc(n)}</h3><p class="rb-cod">${esc(i.c)}</p>${inst ? `<p class="inst">${inst}</p>` : ''}${d.o ? `<p class="peca-al">${icone('alerta')}<span>${esc(d.o)}</span></p>` : ''}${serve(i.c) ? '' : `<p class="peca-al">${icone('alerta')}<span>Não serve na ${esc(nomeMoto(O.moto))}, segundo o catálogo.</span></p>`}${al ? `<p class="orc-al">${icone('estoque')}<span>${esc(al)}</span></p>` : ''}</div>
<div class="orc-q">${quantidade(i.q, n, `data-orc="${i.c}"`)}</div>
<div class="orc-v">${v ? `<b>${reais(v * i.q)}</b>${i.q > 1 ? `<small>${reais(v)} cada</small>` : ''}` : '<b>A consultar</b>'}</div>
<button type="button" class="rb-bt leve icone peq" data-tira="${i.c}" aria-label="Retirar ${esc(n)}">${icone('lixo')}</button></li>`;
};
const pintarItens = () => {
  const sem = O.itens.filter(i => !precoDe(i.c)), fora = O.itens.filter(i => !serve(i.c)).length, al = O.itens.some(alertaEstoque);
  const mud = O.antes ? mudancas(O.antes, Object.fromEntries(O.itens.map(i => [i.c, precoDe(i.c) || null]))) : [];
  pintarEm($('orc-itens'), O.itens.map(linha).join(''));
  const bruto = total(O.itens), desc = +O.desconto || 0, liq = comDesconto(bruto, desc), maxN = maxParcelas(liq);
  if (O.parcelas > maxN) O.parcelas = maxN;
  if (O.parcelas < 1) O.parcelas = 1;
  if ($('orc-total')) $('orc-total').textContent = reais(liq);
  const selP = $('orc-parc');
  if (selP) {
    selP.innerHTML = Array.from({ length: maxN }, (_, k) => k + 1).map(n => `<option value="${n}">${n === 1 ? 'À vista (sem parcelar)' : `${n}x de ${reais(liq / n)} sem juros`}</option>`).join('');
    selP.value = O.parcelas; selP.disabled = maxN <= 1;
  }
  if ($('orc-resumo')) $('orc-resumo').textContent = desc > 0 ? `Subtotal ${reais(bruto)} · desconto ${desc.toLocaleString('pt-BR')}% (−${reais(bruto - liq)})` : '';
  pintarEm($('orc-obs-t'), (mud.length ? nota('alerta', `<b>Valores mudaram desde o orçamento salvo.</b> ${mud.map(m => esc(textoMudanca(m))).join(' ')}`) : '') + (fora ? nota('alerta', `${plural(fora, 'peça não serve', 'peças não servem')} na ${esc(nomeMoto(O.moto))}. Confira antes de enviar.`) : '') + (sem.length ? nota('alerta', `${plural(sem.length, 'peça está', 'peças estão')} com valor a consultar e fora do total.`) : '') + (al ? '<p class="rb-apoio">Os avisos de estoque são só para você. Eles não saem no PDF.</p>' : ''));
};
const campo = (id, rotulo, attrs, dica = '') => `<label class="rb-campo">${rotulo}${dica ? `<small>${dica}</small>` : ''}<input class="rb-entrada" id="${id}" autocomplete="off" aria-describedby="${id}-e" ${attrs}><span class="rb-erro-campo" id="${id}-e" role="alert"></span></label>`;

export const telaOrcamento = {
  montar(el) {
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tira) { const c = b.dataset.tira, q = quantas(c); definir(c, 0); aviso('Peça retirada.', { nome: 'Desfazer', fazer: () => definir(c, q) }) }
      if ('previa' in b.dataset) return ocupar(b, previa);
      if ('descarta' in b.dataset && await confirmar({ titulo: O.id ? 'Parar de editar?' : 'Descartar este orçamento?', texto: O.id ? 'As mudanças feitas agora serão perdidas. O orçamento salvo continua como estava.' : 'As peças e os dados do cliente serão apagados deste aparelho.', acao: O.id ? 'Parar de editar' : 'Descartar' })) { const id = O.id; limpar(); location.hash = id ? '#orcamentos' : '#catalogo' }
    });
    ligarQuantidade(el);
    el.addEventListener('input', e => {
      const id = e.target.id;
      if (id == 'orc-fone') { e.target.value = telefone(e.target.value); O.telefone = soDigitos(e.target.value) }
      else if (id == 'orc-moto') { O.moto = e.target.value; pintarItens() }
      else if (id == 'orc-desc') { let v = parseFloat(String(e.target.value).replace(',', '.')); if (!isFinite(v) || v < 0) v = 0; if (v > 5) { v = 5; e.target.value = 5 } O.desconto = v; pintarItens() }
      else if (id == 'orc-parc') { O.parcelas = Math.max(1, parseInt(e.target.value) || 1); pintarItens() }
      else if (id == 'orc-cli') O.cliente = e.target.value; else if (id == 'orc-val') O.validade = e.target.value; else if (id == 'orc-obs') O.obs = e.target.value; else return;
      e.target.removeAttribute('aria-invalid'); if ($(id + '-e')) $(id + '-e').textContent = ''; $('orc-erro').hidden = true; guardar();
    });
    el.addEventListener('submit', e => { e.preventDefault(); salvar() });
    ao('orc', () => !el.hidden && telaOrcamento.abrir(null, el));
    ao('preco', () => !el.hidden && telaOrcamento.abrir(null, el));
  },
  abrir(_, el) {
    pintarBarra(); if (_ !== null) lerPrecos().catch(() => { });
    if (!O.itens.length) { el._tem = null; el.innerHTML = `<h1 class="rb-t-pagina" tabindex="-1">Novo orçamento</h1><div class="rb-cartao">${vazio('orcamento', 'Comece pelas peças', 'Escolha a moto do cliente no catálogo e adicione o que ele quiser. O total aparece aqui.', '<a class="rb-bt pri" href="#catalogo">Escolher a moto</a>')}</div>`; return }
    const versao = O.id || 'novo';
    if (el._tem !== versao || !$('orc-itens')) {
      el._tem = versao;
      el.innerHTML = `<div class="orc-topo"><h1 class="rb-t-pagina" tabindex="-1">${O.id ? `Editar orçamento nº ${num4(O.id)}` : 'Novo orçamento'}</h1><button type="button" class="rb-bt leve peq" data-descarta>${O.id ? 'Parar de editar' : 'Descartar'}</button></div>
<div class="orc-colunas"><div><ul class="rb-cartao rb-lista" id="orc-itens"></ul><a class="rb-bt leve orc-mais" id="orc-mais">${icone('soma')}Adicionar mais peças</a></div>
<form class="rb-cartao pad rb-form" novalidate>
${campo('orc-cli', 'Cliente', 'maxlength="80" required autocapitalize="words"')}
${campo('orc-fone', 'WhatsApp do cliente', 'type="tel" inputmode="tel" placeholder="(17) 99999-9999"', 'Opcional. Com ele, a conversa já abre pronta.')}
<label class="rb-campo">Moto do cliente<select class="rb-entrada" id="orc-moto"><option value="">Não informada</option>${MOTOS.map((m, i) => [m, MOD[i]]).sort((a, b) => a[0].localeCompare(b[0])).map(([m, v]) => `<option value="${v}">${m}</option>`).join('')}</select></label>
${campo('orc-val', 'Valores válidos até', `type="date" min="${isoLocal()}" max="${isoLocal(90)}"`)}
${campo('orc-desc', 'Desconto (%)', 'type="number" min="0" max="5" step="0.5" inputmode="decimal" placeholder="0"', 'Opcional. Máximo 5%.')}
<label class="rb-campo">Parcelamento<small>Parcela mínima de R$ 100, sem juros.</small><select class="rb-entrada" id="orc-parc"><option value="1">À vista (sem parcelar)</option></select></label>
<label class="rb-campo">Observação para o cliente<small>Opcional. Sai no PDF.</small><textarea class="rb-entrada" id="orc-obs" rows="2" maxlength="500"></textarea></label>
<div class="orc-fim"><p class="orc-total"><span>Total</span><b id="orc-total"></b></p><p id="orc-resumo" class="rb-apoio"></p><div id="orc-obs-t"></div><p class="rb-erro-campo" id="orc-erro" role="alert" hidden></p>
${E.como ? nota('info', SO_CONSULTA) + '<button type="button" class="rb-bt cheio" data-previa>Ver prévia do PDF</button>' : ''}<button class="rb-bt pri cheio" id="orc-salvar" ${E.como ? 'disabled' : ''}>Salvar orçamento</button></div></form></div>`;
      if (!O.validade || O.validade < isoLocal()) O.validade = isoLocal(7);
      $('orc-cli').value = O.cliente; $('orc-fone').value = telefone(O.telefone); $('orc-val').value = O.validade; $('orc-obs').value = O.obs; $('orc-desc').value = O.desconto ? O.desconto : '';
    }
    import('./catalogo.js').then(m => $('orc-mais') && ($('orc-mais').href = m.linkCatalogo()));
    $('orc-moto').value = O.moto;
    pintarItens();
  }
};

// Prévia sem gravar nada: usada no "ver como vendedor"
const previa = async () => {
  try {
    const { pdfOrcamento } = await import('./pdf.js');
    const itens = O.itens.map(i => ({ c: i.c, n: E.por[i.c].n, q: i.q, v: precoDe(i.c) || null, i: instalado(i.c) }));
    baixarArquivo('Previa_Orcamento.pdf', await pdfOrcamento({ ...O, itens, previa: true, total: total(O.itens), vendedor_nome: E.nome, loja: SIGLA_LOJA[E.minha] }));
    aviso('Prévia baixada. Nada foi salvo.');
  } catch (x) { aviso(x?.message || 'Não foi possível montar o PDF.') }
};
const salvar = () => E.como ? aviso(SO_CONSULTA) : ocupar($('orc-salvar'), async () => {
  // O recado aparece junto do campo, e a tela rola até ele
  const falha = (t, id) => {
    if (!id) { $('orc-erro').hidden = false; $('orc-erro').textContent = t; return }
    $(id + '-e').textContent = t; $(id).setAttribute('aria-invalid', 'true'); $(id).focus({ preventScroll: true }); $(id).scrollIntoView({ block: 'center' });
  };
  if (!O.cliente.trim()) return falha('Escreva o nome do cliente.', 'orc-cli');
  if (O.telefone && !/^[1-9][1-9](9\d{8}|[2-9]\d{7})$/.test(O.telefone)) return falha('Confira o WhatsApp. Use DDD e número, como (17) 99999-9999.', 'orc-fone');
  if (O.validade && O.validade < isoLocal()) return falha('A validade precisa ser de hoje em diante.', 'orc-val');
  if (O.validade > isoLocal(90)) return falha('A validade pode ser de até 90 dias.', 'orc-val');
  const visto = { ...Object.fromEntries(O.itens.map(i => [i.c, precoDe(i.c) || null])), ...(O.antes || {}) };
  let r;
  try { r = await db.salvarOrcamento({ ...O, cliente: O.cliente.trim(), obs: O.obs.trim() }) } catch (x) { return falha(x?.message || 'Não foi possível salvar. Tente de novo.') }
  E.orcs = [r, ...E.orcs.filter(o => o.id != r.id)];
  limpar(); location.hash = '#orcamentos';
  const { abrirOrcamento } = await import('./orcamentos.js');
  const mud = mudancas(visto, Object.fromEntries(r.itens.map(i => [i.c, i.v ?? null])));
  abrirOrcamento(r, true, mud);
  if (mud.length) lerPrecos().catch(() => { });
  lerOrcamentos().catch(() => { });
});
