// Atualização semanal do estoque: lê a planilha, mostra o que muda e só então grava.
import { E } from './estado.js';
import { $, esc, plural, semAcento, dataHora, usarExcel, nomePessoa } from './util.js';
import { icone } from './icones.js';
import { nomeBonito } from './nomes.js';
import { LOJAS_LONGO, foto } from './dados.js';
import { aviso, nota, ocupar } from './ui.js';
import { db } from './banco.js';
import { tudoSalvo } from './projecao.js';

let carga = null;
export const estoqueAberto = () => !!carga;

const codigo = x => String(x ?? '').replace(/\s/g, '').replace(/\.0$/, '').toUpperCase();
// "3,0000" = 3; "1.250" = 1250; "3.0000" = 3
const numero = x => {
  if (typeof x == 'number') return x;
  const t = String(x ?? '').trim(); if (!t) return NaN;
  return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
};
// CSV é lido como texto: deixado por conta da biblioteca, "3,0000" virava 30000.
const abrirPlanilha = async f => {
  const b = new Uint8Array(await f.arrayBuffer());
  if (/\.(csv|txt)$/i.test(f.name)) {
    let t = new TextDecoder('utf-8').decode(b); if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(b);
    const cab = t.split(/\r?\n/).find(l => /saldo/i.test(l)) || t.split(/\r?\n/)[0], sep = [';', '\t', ','].sort((x, y) => cab.split(y).length - cab.split(x).length)[0];
    return XLSX.read(t, { type: 'string', raw: true, FS: sep });
  }
  return XLSX.read(b, { type: 'array' });
};
const LIMITE_ITEM = 500, LIMITE_LOJA = .5;
const lerPlanilha = L => {
  const h = L.findIndex(r => r.some(c => /c[oó]digo mercadoria/i.test(c)) && r.some(c => /saldo/i.test(c)));
  if (h < 0) throw Error('Não encontrei as colunas “Código Mercadoria” e “Saldo Disponível”. Use a mesma planilha do envio semanal.');
  const H = L[h].map(String), acha = re => H.findIndex(c => re.test(c)), ic = acha(/c[oó]digo mercadoria/i), is = acha(/saldo/i), iu = acha(/cidade/i), id = acha(/descri/i);
  if (iu < 0) throw Error('Não encontrei a coluna “CIDADE”, que diz de qual loja é cada linha.');
  const q = {}, fora = {}, lin = [0, 0]; let ruim = 0, tot = 0;
  for (const r of L.slice(h + 1)) {
    const c = codigo(r[ic]); if (!c) continue; tot++;
    const t = semAcento(r[iu]), u = t.includes('rio preto') ? 0 : t.includes('prudente') ? 1 : -1, v = numero(r[is]);
    if (u < 0 || !Number.isFinite(v)) { ruim++; continue }
    lin[u]++;
    if (E.por[c]) { q[c] ??= [0, 0]; q[c][u] += Math.max(0, Math.trunc(v)) } else if (/^(KX[AQ]|1990)/.test(c) && v > 0) fora[c] = String(r[id] ?? '');
  }
  if (!tot) throw Error('A planilha não tem linhas.');
  return { q, fora, lin, ruim };
};

const conferir = async arquivo => {
  carga = null; $('est-p').innerHTML = '';
  if (!arquivo) return;
  $('est-p').innerHTML = '<p class="indo" role="status">Lendo a planilha…</p>';
  try {
    await usarExcel();
    let w; try { w = await abrirPlanilha(arquivo) } catch { throw Error('Não consegui ler este arquivo. Envie a planilha em Excel (.xlsx).') }
    const R = lerPlanilha(XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, raw: true, defval: '' }));
    const m = E.itens.map(d => ({ d, v: R.q[d.c] || [0, 0] })).filter(({ d, v }) => v[0] != d.s[0] || v[1] != d.s[1]);
    const hoje = j => E.itens.reduce((s, d) => s + d.s[j], 0), nova = j => E.itens.reduce((s, d) => s + (R.q[d.c]?.[j] || 0), 0), falta = [0, 1].filter(j => !R.lin[j]), F = Object.entries(R.fora);
    carga = { nome: arquivo.name, itens: Object.entries(R.q).map(([c, v]) => ({ c, rp: v[0], pp: v[1] })) };
    // Saltos que não combinam com uma semana normal: só grava com confirmação
    const salto = [0, 1].filter(j => !falta.includes(j) && hoje(j) > 0 && Math.abs(nova(j) - hoje(j)) / hoje(j) > LIMITE_LOJA), demais = E.itens.filter(d => (R.q[d.c] || []).some(x => x > LIMITE_ITEM));
    const com = (j, v) => E.itens.filter(d => v(d)[j] > 0).length, poucas = [0, 1].map(j => [j, com(j, d => d.s), com(j, d => R.q[d.c] || [0, 0])]).filter(([j, a, b]) => !falta.includes(j) && a >= 6 && b < a / 2);
    const duvidas = [falta.length && `A planilha não tem nenhuma linha de ${falta.map(j => LOJAS_LONGO[j]).join(' e ')}. Se gravar assim, essa loja fica com tudo zerado.`,
      ...salto.map(j => `${LOJAS_LONGO[j]} passaria de ${hoje(j)} para ${nova(j)} peças.`),
      ...poucas.map(([j, a, b]) => `${LOJAS_LONGO[j]} tem só ${plural(b, 'peça diferente', 'peças diferentes')} na planilha, e hoje são ${a}. O arquivo pode estar incompleto.`),
      demais.length && `${plural(demais.length, 'peça ficaria', 'peças ficariam')} com mais de ${LIMITE_ITEM} unidades: ${demais.slice(0, 4).map(d => d.c).join(', ')}${demais.length > 4 ? ' e outras' : ''}.`].filter(Boolean);
    const muda = (a, b) => a == b ? `<span class="igual">${b}</span>` : `<span class="era">${a}</span><span class="rb-oculto"> passa para </span> <b class="${b > a ? 'subiu' : 'desceu'}">${b}</b>`;
    $('est-p').innerHTML = `<div class="rb-cartao pad est-conf"><h2 class="rb-t-secao" tabindex="-1">Confira antes de gravar</h2><p class="rb-apoio">${esc(arquivo.name)}</p>
<div class="est-lojas">${[0, 1].map(j => `<div><span>${LOJAS_LONGO[j]}</span><p><b class="rb-num">${nova(j)}</b> peças em estoque</p><small>Hoje são ${hoje(j)}</small></div>`).join('')}</div>
${duvidas.length ? nota('erro', `<b>Confira a planilha.</b> ${duvidas.map(esc).join(' ')}<label class="rb-marca"><input type="checkbox" id="ez"><span>Está certo, quero gravar mesmo assim</span></label>`) : ''}
${R.ruim ? nota('alerta', `${plural(R.ruim, 'linha ignorada', 'linhas ignoradas')}: sem cidade ou saldo reconhecido.`) : ''}
<p>${m.length ? `<b>${plural(m.length, 'peça muda', 'peças mudam')} de quantidade.</b>` : '<b>Nenhuma quantidade muda.</b>'} As que não aparecem na planilha ficam com zero.</p>
<div class="rb-acoes"><button type="button" class="rb-bt pri" id="eg" ${duvidas.length || !carga.itens.length ? 'disabled' : ''}>Gravar novo estoque</button><button type="button" class="rb-bt" id="ed">Descartar</button></div>
${m.length ? `<details open><summary>Ver mudanças</summary><div class="rb-rola"><table class="rb-tabela est-t"><thead><tr><th>Peça</th><th class="n">Rio Preto</th><th class="n">Prudente</th></tr></thead><tbody>${m.map(({ d, v }) => `<tr><td><div class="rep-p">${foto(d, 'mini')}<div>${esc(nomeBonito(d.n))}<small class="rb-cod">${esc(d.c)}</small></div></div></td>${[0, 1].map(j => `<td class="n">${muda(d.s[j], v[j])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : ''}
${F.length ? `<details><summary>${plural(F.length, 'código de acessório', 'códigos de acessório')} na planilha que não ${F.length == 1 ? 'está' : 'estão'} no catálogo</summary><div class="rb-rola"><table class="rb-tabela"><tbody>${F.map(([c, t]) => `<tr><td class="rb-cod">${esc(c)}</td><td>${esc(nomeBonito(t))}</td></tr>`).join('')}</tbody></table></div></details>` : ''}</div>`;
    $('est-p').querySelector('h2').focus();
    if ($('ez')) $('ez').onchange = x => $('eg').disabled = !x.target.checked || !carga.itens.length;
    $('ed').onclick = () => { carga = null; $('ea').value = ''; $('est-p').innerHTML = ''; $('ea').focus() };
    $('eg').onclick = e => ocupar(e.currentTarget, async () => {
      if (!await tudoSalvo()) return aviso('Ainda há quantidades não salvas. Tente de novo.');
      try { await db.estoque(carga.itens, carga.nome) } catch (x) { return aviso(x?.message || 'Não foi possível gravar.') }
      carga = null;
      try { sessionStorage.setItem('ace-recado', 'Estoque atualizado. Os vendedores já veem as novas quantidades.') } catch { /* só perde o recado */ }
      location.hash = '#catalogo'; location.reload();
    });
  } catch (x) { carga = null; $('est-p').innerHTML = nota('erro', esc(x?.message || 'Não foi possível ler este arquivo.')) }
};

export const telaEstoque = {
  montar(el) {
    el.innerHTML = `<div class="tela-topo"><h1 class="rb-t-pagina" tabindex="-1">Atualizar estoque</h1></div><p class="tela-intro">Envie a planilha da semana, com código, saldo e cidade. Você confere as mudanças antes de gravar, e os vendedores passam a ver o novo estoque na hora.</p>
<label class="solta" id="solta">${icone('subir')}<b>Escolher a planilha</b><span class="so-pc">ou solte o arquivo aqui</span><small>Excel (.xlsx, .xls) ou CSV</small><input type="file" id="ea" accept=".xlsx,.xls,.csv"></label><div id="est-p"></div><section id="est-h"></section>`;
    $('ea').onchange = e => conferir(e.target.files[0]);
    const s = $('solta');
    ['dragover', 'dragleave', 'drop'].forEach(n => s.addEventListener(n, e => { e.preventDefault(); s.classList.toggle('sobre', n == 'dragover'); if (n == 'drop') conferir(e.dataTransfer.files[0]) }));
  },
  async abrir() {
    try {
      const l = await db.cargas();
      $('est-h').innerHTML = l.length ? `<h2 class="rb-t-secao">Últimas atualizações</h2><ul class="rb-cartao rb-lista hist">${l.map(c => `<li><b>${dataHora(c.em)}</b><span>${esc(nomePessoa(c.por_nome || ''))}</span><small>${esc(c.arquivo || '')}</small></li>`).join('')}</ul>` : '';
    } catch { $('est-h').innerHTML = '' }
  }
};
