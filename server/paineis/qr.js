// qr.js: gerador de QR Code sem dependências (modo byte, UTF-8, versões 1 a 40).
// Baseado no algoritmo público do Project Nayuki (QR Code generator library, licença MIT).
// Uso: const m = qrMatriz("https://...", "M");  // m.tamanho, m.modulo(x, y) -> true/false
//      const svg = qrSvg("https://...", { nivel: "M", margem: 4 });
// Roda dentro do painel (inline) e no Node (os testes importam a mesma função).

function qrMatriz(texto, nivel) {
  const NIVEIS = { L: 0, M: 1, Q: 2, H: 3 };
  const BITS_FORMATO = { L: 1, M: 0, Q: 3, H: 2 };
  const ecl = NIVEIS[nivel || "M"];
  const ECC_POR_BLOCO = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  const NUM_BLOCOS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];

  const bytes = typeof TextEncoder === "function"
    ? Array.from(new TextEncoder().encode(String(texto)))
    : Array.from(unescape(encodeURIComponent(String(texto))), (c) => c.charCodeAt(0));

  function modulosBrutos(ver) {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }
  const codewordsDados = (ver) =>
    Math.floor(modulosBrutos(ver) / 8) - ECC_POR_BLOCO[ecl][ver] * NUM_BLOCOS[ecl][ver];

  // Escolhe a menor versão que cabe.
  let versao = 0;
  for (let v = 1; v <= 40; v++) {
    const bitsContagem = v <= 9 ? 8 : 16;
    const usados = 4 + bitsContagem + bytes.length * 8;
    if (bytes.length < 1 << bitsContagem && usados <= codewordsDados(v) * 8) { versao = v; break; }
  }
  if (!versao) throw new Error("Texto longo demais para um QR Code");

  // Fluxo de bits: modo byte (0100), contagem, dados, terminador e enchimento.
  const bits = [];
  const poe = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  poe(4, 4);
  poe(bytes.length, versao <= 9 ? 8 : 16);
  for (const b of bytes) poe(b, 8);
  const capacidade = codewordsDados(versao) * 8;
  poe(0, Math.min(4, capacidade - bits.length));
  poe(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < capacidade; p ^= 0xec ^ 0x11) poe(p, 8);
  const dados = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    dados.push(b);
  }

  // Reed-Solomon sobre GF(2^8) com polinômio 0x11D.
  const mult = (x, y) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  };
  const divisor = (grau) => {
    const r = new Array(grau).fill(0);
    r[grau - 1] = 1;
    let raiz = 1;
    for (let i = 0; i < grau; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = mult(r[j], raiz);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      raiz = mult(raiz, 0x02);
    }
    return r;
  };
  const resto = (dadosBloco, div) => {
    const r = div.map(() => 0);
    for (const b of dadosBloco) {
      const fator = b ^ r.shift();
      r.push(0);
      div.forEach((c, i) => (r[i] ^= mult(c, fator)));
    }
    return r;
  };

  // Divide em blocos, calcula ECC e intercala.
  const nBlocos = NUM_BLOCOS[ecl][versao];
  const eccLen = ECC_POR_BLOCO[ecl][versao];
  const totalCw = Math.floor(modulosBrutos(versao) / 8);
  const nCurtos = nBlocos - (totalCw % nBlocos);
  const lenCurto = Math.floor(totalCw / nBlocos);
  const div = divisor(eccLen);
  const blocos = [];
  for (let i = 0, k = 0; i < nBlocos; i++) {
    const n = lenCurto - eccLen + (i < nCurtos ? 0 : 1);
    const d = dados.slice(k, k + n);
    k += n;
    const ecc = resto(d, div);
    if (i < nCurtos) d.push(0);
    blocos.push(d.concat(ecc));
  }
  const final = [];
  for (let i = 0; i < blocos[0].length; i++) {
    blocos.forEach((b, j) => {
      if (i !== lenCurto - eccLen || j >= nCurtos) final.push(b[i]);
    });
  }

  // Matriz e padrões de função.
  const tam = versao * 4 + 17;
  const mod = Array.from({ length: tam }, () => new Array(tam).fill(false));
  const func = Array.from({ length: tam }, () => new Array(tam).fill(false));
  const set = (x, y, escuro) => { mod[y][x] = escuro; func[y][x] = true; };

  for (let i = 0; i < tam; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const localizador = (x, y) => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && xx < tam && yy >= 0 && yy < tam) set(xx, yy, d !== 2 && d !== 4);
      }
  };
  localizador(3, 3); localizador(tam - 4, 3); localizador(3, tam - 4);

  const posAlinhamento = (() => {
    if (versao === 1) return [];
    const n = Math.floor(versao / 7) + 2;
    const passo = Math.floor((versao * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
    const r = [6];
    for (let p = tam - 7; r.length < n; p -= passo) r.splice(1, 0, p);
    return r;
  })();
  const na = posAlinhamento.length;
  for (let i = 0; i < na; i++)
    for (let j = 0; j < na; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          set(posAlinhamento[i] + dx, posAlinhamento[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }

  const desenhaFormato = (mascara) => {
    const dadosF = (BITS_FORMATO[nivel || "M"] << 3) | mascara;
    let rem = dadosF;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const b = ((dadosF << 10) | rem) ^ 0x5412;
    const bit = (i) => ((b >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(tam - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, tam - 15 + i, bit(i));
    set(8, tam - 8, true);
  };
  desenhaFormato(0); // reserva as áreas

  if (versao >= 7) {
    let rem = versao;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const b = (versao << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const escuro = ((b >>> i) & 1) !== 0;
      const a = tam - 11 + (i % 3), c = Math.floor(i / 3);
      set(a, c, escuro); set(c, a, escuro);
    }
  }

  // Coloca os codewords em zigue-zague.
  let i = 0;
  for (let dir = tam - 1; dir >= 1; dir -= 2) {
    if (dir === 6) dir = 5;
    for (let v = 0; v < tam; v++)
      for (let j = 0; j < 2; j++) {
        const x = dir - j;
        const sobe = ((dir + 1) & 2) === 0;
        const y = sobe ? tam - 1 - v : v;
        if (!func[y][x] && i < final.length * 8) {
          mod[y][x] = ((final[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
          i++;
        }
      }
  }

  const aplicaMascara = (m) => {
    for (let y = 0; y < tam; y++)
      for (let x = 0; x < tam; x++) {
        let inv;
        switch (m) {
          case 0: inv = (x + y) % 2 === 0; break;
          case 1: inv = y % 2 === 0; break;
          case 2: inv = x % 3 === 0; break;
          case 3: inv = (x + y) % 3 === 0; break;
          case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: inv = ((x * y) % 2) + ((x * y) % 3) === 0; break;
          case 6: inv = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          case 7: inv = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        }
        if (!func[y][x] && inv) mod[y][x] = !mod[y][x];
      }
  };

  const penalidade = () => {
    let r = 0;
    const N1 = 3, N2 = 3, N3 = 40, N4 = 10;
    const linha = (get) => {
      let cor = false, corrida = 0;
      const hist = [0, 0, 0, 0, 0, 0, 0];
      const addHist = (c) => { if (hist[0] === 0) c += tam; hist.pop(); hist.unshift(c); };
      const conta = () => {
        const n = hist[1];
        const core = n > 0 && hist[2] === n && hist[3] === n * 3 && hist[4] === n && hist[5] === n;
        return (core && hist[0] >= n * 4 && hist[6] >= n ? 1 : 0) + (core && hist[6] >= n * 4 && hist[0] >= n ? 1 : 0);
      };
      for (let k = 0; k < tam; k++) {
        if (get(k) === cor) {
          corrida++;
          if (corrida === 5) r += N1; else if (corrida > 5) r++;
        } else {
          addHist(corrida);
          if (!cor) r += conta() * N3;
          cor = get(k);
          corrida = 1;
        }
      }
      // terminar
      if (cor) { addHist(corrida); corrida = 0; }
      corrida += tam;
      addHist(corrida);
      r += conta() * N3;
    };
    for (let y = 0; y < tam; y++) linha((x) => mod[y][x]);
    for (let x = 0; x < tam; x++) linha((y) => mod[y][x]);
    for (let y = 0; y < tam - 1; y++)
      for (let x = 0; x < tam - 1; x++) {
        const c = mod[y][x];
        if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) r += N2;
      }
    let escuros = 0;
    for (const row of mod) for (const c of row) if (c) escuros++;
    const total = tam * tam;
    const k = Math.ceil(Math.abs(escuros * 20 - total * 10) / total) - 1;
    r += k * N4;
    return r;
  };

  let melhor = 0, menor = Infinity;
  for (let m = 0; m < 8; m++) {
    aplicaMascara(m); desenhaFormato(m);
    const p = penalidade();
    if (p < menor) { menor = p; melhor = m; }
    aplicaMascara(m); // desfaz (XOR)
  }
  aplicaMascara(melhor); desenhaFormato(melhor);

  return { versao, mascara: melhor, tamanho: tam, modulo: (x, y) => mod[y][x] };
}

// Devolve um <svg> como texto (módulos escuros num único <path>).
function qrSvg(texto, opcoes) {
  const o = Object.assign({ nivel: "M", margem: 4, escuro: "#0d0b16", claro: "#ffffff" }, opcoes || {});
  const q = qrMatriz(texto, o.nivel);
  const lado = q.tamanho + o.margem * 2;
  let d = "";
  for (let y = 0; y < q.tamanho; y++)
    for (let x = 0; x < q.tamanho; x++)
      if (q.modulo(x, y)) d += "M" + (x + o.margem) + "," + (y + o.margem) + "h1v1h-1z";
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + lado + " " + lado +
    '" shape-rendering="crispEdges" role="img"><rect width="100%" height="100%" fill="' + o.claro +
    '"/><path d="' + d + '" fill="' + o.escuro + '"/></svg>';
}

if (typeof module !== "undefined" && module.exports) module.exports = { qrMatriz, qrSvg };
