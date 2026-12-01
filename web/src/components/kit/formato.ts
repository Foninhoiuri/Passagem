// Regras puras dos componentes do Kit Web (sem React), testadas em formato.teste.ts.

/** Moeda estilo caixa registradora: só dígitos, entrando pela direita. '12345' → 12345 centavos. */
export function digitosParaCentavos(texto: string, maxDigitos = 13): number | null {
  const d = texto.replace(/\D/g, '').replace(/^0+/, '').slice(0, maxDigitos);
  return d ? Number(d) : null;
}

const fmts = new Map<string, Intl.NumberFormat>();
/** 123456 → '1.234,56' (sem o símbolo, que fica fixo ao lado do campo). */
export function centavosParaTexto(centavos: number | null, moeda = 'BRL', locale = 'pt-BR'): string {
  if (centavos === null) return '';
  const k = locale + moeda;
  if (!fmts.has(k)) fmts.set(k, new Intl.NumberFormat(locale, { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  return fmts.get(k)!.format(centavos / 100);
}

/** Símbolo da moeda no locale: BRL → 'R$', USD → 'US$'. */
export function simboloMoeda(moeda = 'BRL', locale = 'pt-BR'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: moeda }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? moeda;
}

/** Mantém o número dentro de [min, max] e no passo. */
export function limitar(v: number, min = -Infinity, max = Infinity, passo = 1): number {
  const base = Number.isFinite(min) ? min : 0;
  const noPasso = Math.round((v - base) / passo) * passo + base;
  return Math.min(max, Math.max(min, Number(noPasso.toFixed(10))));
}

// Datas como 'AAAA-MM-DD' (sem fuso: o dia escolhido é o dia gravado).
export const isoDe = (a: number, m: number, d: number) => `${a}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export function partesIso(iso: string): [number, number, number] {
  const [a, m, d] = iso.split('-').map(Number);
  return [a, m - 1, d];
}
export function hojeIso(agora = new Date()): string {
  return isoDe(agora.getFullYear(), agora.getMonth(), agora.getDate());
}
/** Soma dias a uma data ISO (meses e anos viram sozinhos). */
export function somarDias(iso: string, dias: number): string {
  const [a, m, d] = partesIso(iso);
  const t = new Date(Date.UTC(a, m, d + dias));
  return isoDe(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
}
/** Grade do mês: 6 semanas × 7 dias começando no domingo; null fora do mês. */
export function gradeDoMes(ano: number, mes: number): (string | null)[] {
  const inicio = new Date(Date.UTC(ano, mes, 1)).getUTCDay();
  const dias = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return Array.from({ length: 42 }, (_, i) => {
    const d = i - inicio + 1;
    return d >= 1 && d <= dias ? isoDe(ano, mes, d) : null;
  });
}
export type Curva = 'suave' | 'linear' | 'degrau';
const fx = (n: number) => +n.toFixed(2);
const sg = (n: number) => (n < 0 ? -1 : 1);
/** Caminho SVG por pontos [x, y] (x crescente). 'suave' = monotônica (não passa do valor entre os pontos), como o d3 monotoneX. */
export function caminhoCurva(p: [number, number][], curva: Curva = 'suave'): string {
  if (!p.length) return '';
  const ini = `M${fx(p[0][0])},${fx(p[0][1])}`;
  if (p.length === 1) return ini;
  if (curva === 'linear' || (curva === 'suave' && p.length < 3)) return ini + p.slice(1).map(([x, y]) => `L${fx(x)},${fx(y)}`).join('');
  if (curva === 'degrau') {
    return ini + p.slice(1).map(([x, y], i) => `H${fx((p[i][0] + x) / 2)}V${fx(y)}H${fx(x)}`).join('');
  }
  const n = p.length;
  const h = (i: number) => p[i + 1][0] - p[i][0];
  const s = (i: number) => (p[i + 1][1] - p[i][1]) / h(i);
  const t = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a = s(i - 1), b = s(i), m = (a * h(i) + b * h(i - 1)) / (h(i - 1) + h(i));
    t[i] = (sg(a) + sg(b)) * Math.min(Math.abs(a), Math.abs(b), 0.5 * Math.abs(m)) || 0;
  }
  t[0] = (3 * s(0) - t[1]) / 2;
  t[n - 1] = (3 * s(n - 2) - t[n - 2]) / 2;
  let d = ini;
  for (let i = 0; i < n - 1; i++) {
    const dx = h(i) / 3;
    d += `C${fx(p[i][0] + dx)},${fx(p[i][1] + dx * t[i])} ${fx(p[i + 1][0] - dx)},${fx(p[i + 1][1] - dx * t[i + 1])} ${fx(p[i + 1][0])},${fx(p[i + 1][1])}`;
  }
  return d;
}

/** Marcas "bonitas" do eixo Y de 0 até um número ≥ max (passo 1, 2 ou 5 × 10ⁿ). */
export function ticksBonitos(max: number, n = 5): number[] {
  if (!(max > 0)) return [0, 1];
  const bruto = max / Math.max(1, n);
  const e = Math.floor(Math.log10(bruto));
  const f = bruto / 10 ** e;
  const passo = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * 10 ** e;
  const out: number[] = [];
  for (let v = 0; ; v += passo) {
    out.push(Number(v.toFixed(10)));
    if (v >= max) return out;
  }
}

export type HSV = { h: number; s: number; v: number }; // h 0–360, s e v 0–1
/** '#abc', 'abc' ou '#aabbcc' → '#aabbcc' (minúsculo); inválido → null. */
export function hexValido(t: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t.trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return '#' + (h.length === 3 ? [...h].map((c) => c + c).join('') : h);
}
export function hsvParaHex({ h, s, v }: HSV): string {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.min(5, Math.floor((((h % 360) + 360) % 360) / 60))];
  return '#' + [r, g, b].map((n) => Math.round((n + m) * 255).toString(16).padStart(2, '0')).join('');
}
export function hexParaHsv(hex: string): HSV | null {
  const ok = hexValido(hex);
  if (!ok) return null;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(ok.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max === 0 ? 0 : d / max, v: max };
}

/** '2026-11-28' → '28 de nov. de 2026'. */
export function dataPorExtenso(iso: string, locale = 'pt-BR', opcoes: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const [a, m, d] = partesIso(iso);
  return new Intl.DateTimeFormat(locale, { ...opcoes, timeZone: 'UTC' }).format(new Date(Date.UTC(a, m, d)));
}

// Horas como 'HH:MM' (24 h) ou '' quando vazio ou incompleto.
/** O que a pessoa digita: só os dígitos, com os dois-pontos no lugar. '830' → '8:30', '7' → '7'. */
export function mascaraHora(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 4);
  return d.length < 3 ? d : `${d.slice(0, -2)}:${d.slice(-2)}`;
}
/** Fecha o que foi digitado em 'HH:MM': '8' → '08:00', '8:30' → '08:30'; hora impossível → ''. */
export function fecharHora(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 4);
  if (!d) return '';
  const [h, m] = d.length < 3 ? [Number(d), 0] : [Number(d.slice(0, -2)), Number(d.slice(-2))];
  return h < 24 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : '';
}
/** Soma minutos a 'HH:MM', dando a volta na meia-noite. */
export function somarMinutos(hora: string, min: number): string {
  const [h, m] = (hora || '00:00').split(':').map(Number);
  const t = (((h * 60 + m + min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
