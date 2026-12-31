/* PDFs: orçamento do cliente e pedidos de compra ou transferência.
   Mesmo desenho nos dois: papel branco, um traço vermelho, fotos e números alinhados. */
import { E, textoInstalacao } from './estado.js';
import { usarPDF, reais, dataSimples, dataHora, dataCurta, telefone, plural, nomePessoa, num4, unidades } from './util.js';
import { nomeBonito } from './nomes.js';
import { fotoJpeg, LOJAS_LONGO, IDX_LOJA, TIPO_NOME, TIPO_DESTINO, MOD, MOTOS } from './dados.js';

const W = 210, M = 14, TINTA = [35, 41, 46], APOIO = [86, 96, 105], LINHA = [221, 225, 228], MARCA = [196, 22, 28];

/* ---------- fonte: a mesma do sistema; se não carregar, usa Helvetica ---------- */
let fontes;
const lerFontes = () => fontes ??= Promise.all(['regular', 'semibold'].map(async n => {
  const r = await fetch(`vendor/fonts/mona-sans-pdf-${n}.ttf`); if (!r.ok) throw 0;
  const b = new Uint8Array(await r.arrayBuffer()); let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
})).catch(() => { fontes = null; return null });
const novoDoc = async titulo => {
  await usarPDF();
  const d = new jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true }), f = await lerFontes();
  d.letra = 'helvetica';
  if (f) {
    d.addFileToVFS('ms-r.ttf', f[0]); d.addFont('ms-r.ttf', 'MonaSans', 'normal');
    d.addFileToVFS('ms-s.ttf', f[1]); d.addFont('ms-s.ttf', 'MonaSans', 'bold'); d.letra = 'MonaSans';
  }
  d.setProperties({ title: titulo, author: 'Royal Enfield Bravick' });
  d.escrever = (t, x, y, { t: tam = 10, b = false, cor = TINTA, ...o } = {}) => d.setFont(d.letra, b ? 'bold' : 'normal').setFontSize(tam).setTextColor(...cor).text(t, x, y, o);
  return d;
};
// A fonte do PDF cobre o alfabeto latino. O que não existe nela é trocado ou retirado.
const lat = x => String(x ?? '').replace(/[\u2013\u2014]/g, '-').replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\u2026/g, '...').replace(/[^\n\x20-\x7e\xa0-\xff]/g, '');

const cabecalho = (d, titulo, numero, quando, sub) => {
  d.setFillColor(...MARCA).rect(M, 13, 16, 1.4, 'F');
  d.escrever('Royal Enfield Bravick', M, 23, { t: 16, b: true });
  d.escrever(sub, M, 28.5, { t: 9.5, cor: APOIO });
  d.escrever(numero ? `${titulo} nº ${numero}` : titulo, W - M, 23, { t: 13, b: true, align: 'right' });
  d.escrever(quando, W - M, 28.5, { t: 9.5, cor: APOIO, align: 'right' });
  d.setDrawColor(...LINHA).setLineWidth(.3).line(M, 33.5, W - M, 33.5);
  return 41;
};
// Colunas de "rótulo em cima, valor embaixo"; devolve a altura usada
const ficha = (d, y, cols) => {
  const l = (W - 2 * M) / cols.length; let alto = 0;
  cols.forEach(([r, linhas], i) => {
    const x = M + i * l; let yy = y;
    d.escrever(r, x, yy, { t: 8.5, cor: APOIO }); yy += 5;
    linhas.filter(Boolean).forEach((t, k) => { d.setFont(d.letra, k ? 'normal' : 'bold').setFontSize(k ? 9.5 : 10.5); d.splitTextToSize(lat(t), l - 5).forEach(p => { d.escrever(p, x, yy, { t: k ? 9.5 : 10.5, b: !k, cor: k ? APOIO : TINTA }); yy += 4.7 }) });
    alto = Math.max(alto, yy);
  });
  return alto;
};
const rodape = (d, texto) => {
  const n = d.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    d.setPage(i); d.setDrawColor(...LINHA).setLineWidth(.3).line(M, 281, W - M, 281);
    d.escrever(texto, M, 286.5, { t: 8.5, cor: APOIO });
    d.escrever(`Página ${i} de ${n}`, W - M, 286.5, { t: 8.5, cor: APOIO, align: 'right' });
  }
};
// Em listas longas as fotos vão mais leves, para o arquivo caber no e-mail (limite de 3 MB).
const fotosDe = async itens => { const F = {}, q = itens.length > 120 ? .55 : .82; for (const i of itens) F[i.c] ??= await fotoJpeg(E.por[i.c], q).catch(() => null); return F };
const tabela = (d, op, itens, F, larg) => {
  const alt = larg * 230 / 340;
  // cada peça: nome em destaque, código (e tabela RE) em cinza, na mesma célula
  const partes = (nome, extra, w) => [
    (d.setFont(d.letra, 'bold').setFontSize(9.5), d.splitTextToSize(nome, w)),
    (d.setFont(d.letra, 'normal').setFontSize(8.5), extra.split('\n').flatMap(t => d.splitTextToSize(t, w)))];
  const fixas = Object.values(op.columnStyles).reduce((s, c) => s + (c.cellWidth || 0), 0), larguraNome = W - 2 * M - fixas - 4;
  d.autoTable({
    margin: { left: M, right: M, top: 16, bottom: 22 }, rowPageBreak: 'avoid', showFoot: 'lastPage', theme: 'plain', ...op,
    body: op.body.map(l => { const [a, b] = partes(l.nome, l.extra, larguraNome); const c = [...l]; c[1] = { content: '', styles: { minCellHeight: Math.max(alt + 3, a.length * 4.2 + b.length * 3.9 + 5) } }; return c }),
    styles: { font: d.letra, fontSize: 9.5, valign: 'middle', textColor: TINTA, cellPadding: 2 },
    headStyles: { textColor: APOIO, fontStyle: 'normal', fontSize: 8.5, valign: 'bottom' }, footStyles: { fontStyle: 'bold' }, bodyStyles: { minCellHeight: alt + 3 },
    columnStyles: { ...op.columnStyles, 1: { cellWidth: larguraNome + 4 } },
    didParseCell: c => { if (c.section != 'body' && c.cell.colSpan == 1) { const h = op.columnStyles[c.column.index]?.halign; if (h) c.cell.styles.halign = h } },
    didDrawCell: c => {
      const { x, y, width: w, height: h } = c.cell, i = c.row.index;
      if (c.section == 'body' && c.column.index == 0) { const f = F[itens[i].c]; if (f) d.addImage(f, 'JPEG', x, y + (h - alt) / 2, larg, alt, itens[i].c, 'FAST') }
      if (c.section == 'body' && c.column.index == 1) {
        const [a, b] = partes(op.body[i].nome, op.body[i].extra, larguraNome);
        let yy = y + (h - a.length * 4.2 - b.length * 3.9) / 2 + 3.2;
        a.forEach(t => { d.escrever(t, x + 2, yy, { t: 9.5, b: true }); yy += 4.2 }); b.forEach(t => { d.escrever(t, x + 2, yy, { t: 8.5, cor: APOIO }); yy += 3.9 });
      }
      if (op.conferir && c.section == 'body' && c.column.index == op.conferir) d.setDrawColor(...APOIO).setLineWidth(.3).roundedRect(x + w / 2 - 3, y + h / 2 - 3, 6, 6, .8, .8);
      if (c.section != 'foot') d.setDrawColor(...LINHA).setLineWidth(c.section == 'head' ? .35 : .2).line(x, y + h, x + w, y + h);
    }
  });
  return d.lastAutoTable.finalY;
};
const linha = (cels, nome, extra) => Object.assign(cels, { nome: lat(nome), extra: lat(extra) });

/* ---------- orçamento: nunca mostra estoque nem o nome da tabela da fábrica ---------- */
export const pdfOrcamento = async o => {
  const d = await novoDoc(o.previa ? 'Prévia de orçamento' : `Orçamento ${num4(o.id)}`), F = await fotosDe(o.itens), sem = o.itens.filter(i => i.v == null).length, inst = textoInstalacao(o.itens);
  let y = cabecalho(d, o.previa ? 'Prévia de orçamento' : 'Orçamento', o.previa ? '' : num4(o.id), dataCurta(o.criado_em || Date.now()), 'Acessórios para motos Royal Enfield');
  y = ficha(d, y, [['Cliente', [o.cliente || 'Não informado', o.telefone && telefone(o.telefone), o.moto && `Moto: ${MOTOS[MOD.indexOf(o.moto)] || o.moto}`]], ['Atendido por', [nomePessoa(o.vendedor_nome), LOJAS_LONGO[IDX_LOJA[o.loja]]]], ['Valores válidos até', [dataSimples(o.validade)]]]);
  y = tabela(d, {
    startY: y + 3, head: [['', 'Peça', 'Quantidade', 'Valor unitário', 'Subtotal']],
    body: o.itens.map(i => linha(['', '', String(i.q), i.v == null ? 'A consultar' : reais(i.v), i.v == null ? 'A consultar' : reais(i.v * i.q)], nomeBonito(i.n), `Código ${i.c}${inst(i) ? '\n' + inst(i) : ''}`)),
    columnStyles: { 0: { cellWidth: 34 }, 2: { cellWidth: 22, halign: 'center' }, 3: { cellWidth: 28, halign: 'right' }, 4: { cellWidth: 30, halign: 'right', fontStyle: 'bold' } }
  }, o.itens, F, 32);
  d.setFont(d.letra, 'normal').setFontSize(9.5);
  const obs = o.obs ? d.splitTextToSize(lat(o.obs), 95) : [], precisa = Math.max(20, 12 + obs.length * 4.6);
  if (y + precisa > 277) { d.addPage(); y = 16 }
  const desc = +o.desconto || 0, bruto = +o.total || 0, liq = Math.round(bruto * (1 - desc / 100) * 100) / 100, parc = +o.parcelas || 1;
  y += 10;
  if (desc > 0) d.escrever(`Subtotal ${reais(bruto)}    Desconto ${desc.toLocaleString('pt-BR')}%  (-${reais(bruto - liq)})`, W - M - 2, y - 3, { t: 9, cor: APOIO, align: 'right' });
  const valor = reais(liq); d.setFont(d.letra, 'bold').setFontSize(18); const lv = d.getTextWidth(valor);
  d.escrever(valor, W - M - 2, y + 1, { t: 18, b: true, align: 'right' });
  d.escrever('Total', W - M - 2 - lv - 5, y + 1, { t: 11, cor: APOIO, align: 'right' });
  let yb = y + 7;
  if (parc > 1 && liq > 0) { d.escrever(`ou ${parc}x de ${reais(liq / parc)} sem juros`, W - M - 2, yb, { t: 9.5, b: true, align: 'right' }); yb += 5.5 }
  if (sem) d.escrever(`${plural(sem, 'peça', 'peças')} com valor a consultar, fora do total.`, W - M - 2, yb, { t: 8.5, cor: APOIO, align: 'right' });
  if (obs.length) { d.escrever('Observação', M, y - 3, { t: 8.5, cor: APOIO }); obs.forEach((t, i) => d.escrever(t, M, y + 2 + i * 4.6, { t: 9.5 })) }
  rodape(d, `Valores válidos até ${dataSimples(o.validade)}. Sujeito à disponibilidade de estoque.`);
  return d.output('blob');
};

/* ---------- pedido de compra ou de transferência ---------- */
export const pdfPedido = async p => {
  const tr = p.tipo[0] == 't', d = await novoDoc(`${TIPO_NOME[p.tipo]} ${p.id}`), F = await fotosDe(p.itens), soma = p.itens.reduce((s, i) => s + (+i.q || 0), 0);
  const [a, b] = p.tipo == 't01' ? LOJAS_LONGO : [LOJAS_LONGO[1], LOJAS_LONGO[0]];
  let y = cabecalho(d, TIPO_NOME[p.tipo], p.id, dataHora(p.em), 'Acessórios');
  y = ficha(d, y, [...(tr ? [['Sai de', [a]], ['Vai para', [b]]] : [['Comprar para', [TIPO_DESTINO[p.tipo]]]]), ['Responsável', [p.resp || 'Não informado']]]);
  if (p.st == 'cancelado') { d.escrever('Pedido cancelado', M, y + 2, { t: 11, b: true, cor: MARCA }); y += 7 }
  if (p.obs) { y += 2; d.escrever('Observação', M, y + 2, { t: 8.5, cor: APOIO }); d.setFont(d.letra, 'normal').setFontSize(9.5); const l = d.splitTextToSize(lat(p.obs), W - 2 * M); l.forEach((t, i) => d.escrever(t, M, y + 7 + i * 4.6, { t: 9.5 })); y += 6 + l.length * 4.6 }
  y = tabela(d, {
    startY: y + 3, head: [['', 'Peça', 'Quantidade', ...(tr ? ['Conferido'] : [])]],
    body: p.itens.map(i => { const g = E.por[i.c]?.g; return linha(['', '', String(i.q), ...(tr ? [''] : [])], nomeBonito(i.n), `Código ${i.c}${g ? `\nTabela RE: ${nomeBonito(g)}` : ''}`) }),
    foot: [[{ content: `Total: ${plural(p.itens.length, 'código', 'códigos')}, ${unidades(soma)}`, colSpan: 2 }, String(soma), ...(tr ? [''] : [])]],
    columnStyles: { 0: { cellWidth: 27 }, 2: { cellWidth: 24, halign: 'center', fontStyle: 'bold', fontSize: 12 }, ...(tr ? { 3: { cellWidth: 24, halign: 'center' } } : {}) }, conferir: tr ? 3 : 0
  }, p.itens, F, 25);
  y += 26; if (y > 268) { d.addPage(); y = 42 }
  (tr ? ['Separado por (origem)', 'Recebido por (destino)'] : ['Solicitado por', 'Aprovado por']).forEach((t, j) => {
    const x = M + j * 96; d.setDrawColor(...APOIO).setLineWidth(.3).line(x, y, x + 86, y);
    d.escrever(t, x, y + 5, { t: 9 }); d.escrever('Data: ___/___/______', x + 86, y + 5, { t: 9, cor: APOIO, align: 'right' });
  });
  rodape(d, `${TIPO_NOME[p.tipo]} nº ${p.id}`);
  return d;
};
