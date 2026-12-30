// Constantes do catálogo e acesso às fotos (folhas de 6 x 6 fotos de 340 x 230).
export const MOD = ['CLASSIC 650', 'BEAR 650', 'SHOTGUN 650', 'SUPER METEOR 650', 'INTERCEPTOR 650', 'CONTINENTAL GT 650', 'GUERRILLA 450', 'HIMALAYAN 450', 'GOAN CLASSIC 350', 'BULLET 350', 'HNTR 350', 'CLASSIC 350', 'METEOR 350'];
export const CATS = ['Proteção', 'Pedaleiras e comandos', 'Guidão e retrovisores', 'Assentos e encostos', 'Para-brisas e defletores', 'Bagagem', 'Iluminação', 'Acabamento e outros', 'Capacetes'];
const FN = ['fotos/f-eeb5c1699b52.jpg', 'fotos/f-642123ffa560.jpg', 'fotos/f-f33608e4947b.jpg', 'fotos/f-39131853f56d.jpg', 'fotos/f-7550b6b930b3.jpg', 'fotos/f-acbc1b1dc1e7.jpg', 'fotos/f-2f24801b724e.jpg'];

export const MOTOS = MOD.map(m => m.toLowerCase().replace(/(^| )\w/g, x => x.toUpperCase()).replace('Hntr', 'HNTR').replace('Gt', 'GT'));
export const MOTO_LINK = MOD.map(m => m.toLowerCase().replace(/ +/g, '-'));

export const LOJAS = ['Rio Preto', 'Prudente'];
export const LOJAS_LONGO = ['São José do Rio Preto', 'Presidente Prudente'];
export const IDX_LOJA = { RP: 0, PP: 1 };
export const SIGLA_LOJA = ['RP', 'PP'];

// Os quatro movimentos da projeção
export const TIPOS = ['c0', 'c1', 't01', 't10'];
export const LISTAS = [
  ['c0', 'Comprar para ' + LOJAS_LONGO[0], 'Comprar Rio Preto'],
  ['c1', 'Comprar para ' + LOJAS_LONGO[1], 'Comprar Prudente'],
  ['t01', 'Transferir de Rio Preto para Prudente', 'Rio Preto para Prudente'],
  ['t10', 'Transferir de Prudente para Rio Preto', 'Prudente para Rio Preto']];
export const TIPO_NOME = { c0: 'Pedido de compra', c1: 'Pedido de compra', t01: 'Pedido de transferência', t10: 'Pedido de transferência' };
export const TIPO_DESTINO = { c0: LOJAS_LONGO[0], c1: LOJAS_LONGO[1], t01: LOJAS_LONGO[0] + ' para ' + LOJAS_LONGO[1], t10: LOJAS_LONGO[1] + ' para ' + LOJAS_LONGO[0] };

// Observação que pode evitar uma venda errada (compatibilidade, item à parte, cor a conferir)
export const eAlerta = o => /não|(^|\s)só\s|somente|\busar?m?\b|precisa|à parte|conferir|indica|lado /i.test(o || '');

/* ---------- fotos ---------- */
export const foto = (d, classe = '') => {
  if (!d || !(d.f >= 0) || !FN[Math.floor(d.f / 36)]) return `<span class="foto sem ${classe}"><small>Sem foto</small></span>`;
  const q = d.f % 36;
  return `<span class="foto ${classe}" style="background-image:url(${FN[Math.floor(d.f / 36)]});background-position:${q % 6 * 20}% ${Math.floor(q / 6) * 20}%"></span>`;
};
const folhas = {};
const folha = n => folhas[n] ??= fetch(FN[n]).then(r => { if (!r.ok) throw 0; return r.blob() }).then(createImageBitmap).catch(() => { delete folhas[n]; return null });
// Recorte da foto em JPEG, para os PDFs
export const fotoJpeg = async (d, qualidade = .82) => {
  if (!d || !(d.f >= 0)) return null;
  const b = await folha(Math.floor(d.f / 36));
  if (!b) return null;
  const q = d.f % 36, v = document.createElement('canvas');
  v.width = 340; v.height = 230;
  const x = v.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 340, 230);
  x.drawImage(b, q % 6 * 340, Math.floor(q / 6) * 230, 340, 230, 0, 0, 340, 230);
  return v.toDataURL('image/jpeg', qualidade);
};
