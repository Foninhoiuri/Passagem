// comum.js: utilidades dos painéis. Tudo que vem dos dados entra como textContent (nunca innerHTML),
// porque nomes de arquivo são escritos por convidados da sala.

const ORIGEM_PASSAGEM = "__ORIGEM_PASSAGEM__"; // trocado pelo servidor (paineis.mjs) ao servir o painel

function el(tag, attrs, ...filhos) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "texto") e.textContent = String(v);
    else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : String(f));
  return e;
}

function formatarBytes(n) {
  n = Number(n) || 0;
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (i === 0 ? n : n.toFixed(n < 10 ? 1 : 0)).toString().replace(".", ",") + " " + u[i];
}

function formatarRestante(ms) {
  if (!(ms > 0)) return "expirado";
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  if (h >= 1) return h + "h " + String(m).padStart(2, "0") + "m";
  return m + "m " + String(ss).padStart(2, "0") + "s";
}

// Relógio do servidor: "agora" vem nos dados; corrige a diferença para o relógio do aparelho.
let desvioRelogio = 0;
const agoraServidor = () => Date.now() + desvioRelogio;
function acertarRelogio(agora) { if (Number(agora) > 0) desvioRelogio = Number(agora) - Date.now(); }

// Anel de tempo como o .timer do Passagem. "total" é a duração cheia (ex.: 24 h).
function anel(restanteMs, totalMs, pequeno) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 36 36");
  svg.setAttribute("aria-hidden", "true");
  const c1 = document.createElementNS(ns, "circle"), c2 = document.createElementNS(ns, "circle");
  for (const c of [c1, c2]) { c.setAttribute("cx", "18"); c.setAttribute("cy", "18"); c.setAttribute("r", "15.5"); svg.append(c); }
  const caixa = el("span", { class: "anel" + (pequeno ? " pequeno" : "") }, svg);
  caixa.atualizar = (rest) => {
    const p = Math.max(0, Math.min(1, totalMs > 0 ? rest / totalMs : 0));
    const comp = 2 * Math.PI * 15.5;
    c2.setAttribute("stroke-dasharray", (p * comp).toFixed(2) + " " + comp.toFixed(2));
    caixa.classList.toggle("fim", rest < 3600e3);
  };
  caixa.atualizar(restanteMs);
  return caixa;
}

// Rótulo curto do tipo, pelo nome do arquivo.
function rotuloTipo(item) {
  if (item.kind === "text") return "TXT";
  const ext = String(item.name || "").split(".").pop().toLowerCase();
  const mapa = { jpg: "IMG", jpeg: "IMG", png: "IMG", webp: "IMG", gif: "IMG", heic: "IMG", pdf: "PDF",
    mp4: "VÍD", mov: "VÍD", mkv: "VÍD", mp3: "ÁUD", m4a: "ÁUD", wav: "ÁUD", zip: "ZIP", rar: "ZIP", "7z": "ZIP" };
  return mapa[ext] || (ext && ext.length <= 4 && ext !== String(item.name).toLowerCase() ? ext.toUpperCase() : "ARQ");
}

// Só abre endereços do próprio Passagem (https e mesmo host). Qualquer outro link é ignorado.
function linkDoPassagem(url) {
  try {
    const u = new URL(String(url));
    const base = new URL(ORIGEM_PASSAGEM);
    return u.protocol === "https:" && u.host === base.host ? u.href : null;
  } catch (e) { return null; }
}

// Lê os dados do resultado: structuredContent primeiro; se não houver, tenta JSON no texto.
function dadosDoResultado(res) {
  if (!res) return null;
  if (res.structuredContent && typeof res.structuredContent === "object") return res.structuredContent;
  const t = res.content && res.content.find && res.content.find((c) => c && c.type === "text");
  if (t) try { return JSON.parse(t.text); } catch (e) { /* texto puro */ }
  return null;
}

// Mantém os relógios vivos: cada elemento registrado é atualizado uma vez por segundo.
const relogios = new Set();
setInterval(() => relogios.forEach((f) => f()), 1000);
