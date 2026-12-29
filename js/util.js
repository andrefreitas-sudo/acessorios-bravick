// Funções pequenas usadas em todo o sistema.
export const $ = id => document.getElementById(id);

// Todo texto vindo do banco passa por aqui antes de entrar em HTML.
export const esc = x => String(x ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

// Texto sem acento e em minúsculas, para comparar na busca.
export const semAcento = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const reais = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const plural = (n, um, varios) => `${n} ${n == 1 ? um : varios}`;
export const unidades = n => plural(n, 'unidade', 'unidades');
export const num4 = n => String(n).padStart(4, '0');

export const dataHora = t => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export const dataCurta = t => new Date(t).toLocaleDateString('pt-BR');
// "aaaa-mm-dd" sem passar por fuso horário
export const dataSimples = d => String(d ?? '').slice(0, 10).split('-').reverse().join('/');
export const isoLocal = (dias = 0) => {
  const d = new Date(); d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const nomePessoa = n => String(n ?? '').toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase());
export const iniciais = n => String(n ?? '').trim().split(/\s+/).filter((_, i, a) => i == 0 || i == a.length - 1).map(x => x[0]).join('').toUpperCase();

export const soDigitos = t => { let d = String(t ?? '').replace(/\D/g, ''); if (d.length > 11 && d.startsWith('55')) d = d.slice(2); return d.slice(0, 11); };
export const telefone = t => {
  const d = soDigitos(t);
  if (d.length < 3) return d;
  const m = d.length > 10 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, m)}${d.length > m ? '-' + d.slice(m) : ''}`;
};

// Dinheiro em português: "150", "150,5", "1.234,56", "R$ 80,00" e também "150.00". Vazio = null.
// Na dúvida ("1,234.56", letras, negativo) devolve NaN: melhor perguntar do que gravar errado.
export const lerValor = (texto, max = 999999.99) => {
  const t = String(texto ?? '').replace(/R\$|\s/gi, '');
  if (!t) return null;
  const n = /^(\d+|\d{1,3}(\.\d{3})+)(,\d{0,2})?$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : /^\d+\.\d{1,2}$/.test(t) ? Number(t) : NaN;
  return n > 0 && n <= max ? Math.round(n * 100) / 100 : NaN;
};
// Mão de obra: zero é o mesmo que vazio (sem instalação no valor)
export const lerMaoDeObra = t => /^(R\$)?\s*0+([.,]0*)?$/i.test(String(t).trim()) ? null : lerValor(t, 99999);
export const comCentavos = v => v == null ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const espera = ms => new Promise(r => setTimeout(r, ms));

// Entrega um arquivo para download.
export const baixarArquivo = (nome, dados, tipo) => {
  const u = URL.createObjectURL(dados instanceof Blob ? dados : new Blob([dados], { type: tipo }));
  const a = document.createElement('a');
  a.href = u; a.download = nome; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
};

export const copiar = async texto => { try { await navigator.clipboard.writeText(texto); return true } catch { return false } };

// Bibliotecas pesadas (PDF e Excel) só carregam quando alguém precisa delas.
const pedidos = {};
export const biblioteca = nome => pedidos[nome] ??= new Promise((ok, erro) => {
  const s = document.createElement('script');
  s.src = `vendor/${nome}.js`; s.onload = ok;
  s.onerror = () => { delete pedidos[nome]; s.remove(); erro(Error('Um componente não carregou. Verifique a internet e tente de novo.')) };
  document.head.append(s);
});
export const usarPDF = async () => { await biblioteca('jspdf'); await biblioteca('autotable') };
export const usarExcel = () => biblioteca('xlsx');

// Troca o HTML só quando ele mudou e devolve o foco a quem o tinha (elementos com data-f).
export const pintarEm = (el, html) => {
  if (!el || el._html === html) return;
  const f = el.contains(document.activeElement) ? document.activeElement.dataset.f : null;
  el._html = html; el.innerHTML = html;
  if (f) el.querySelector(`[data-f="${CSS.escape(f)}"]`)?.focus({ preventScroll: true });
};
