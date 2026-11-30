// Jogo local: conta o que este aparelho enviou e recebeu. Nada sai do navegador.
const LEVELS = [[0, 'Fresta'], [5, 'Janela'], [20, 'Porta'], [50, 'Ponte'], [120, 'Túnel'], [300, 'Portal'], [700, 'Dobra espacial']] as const
export function levelOf(n: number) {
  let i = LEVELS.length - 1
  while (n < LEVELS[i][0]) i--
  return { index: i, name: LEVELS[i][1] as string, next: LEVELS[i + 1]?.[0] as number | undefined, floor: LEVELS[i][0] as number }
}
const KEY = 'passagem-total'
export function total() { try { return Math.max(0, Math.floor(Number(localStorage.getItem(KEY)) || 0)) } catch { return 0 } }
export function addTotal(n: number) {
  const v = total() + n
  try { localStorage.setItem(KEY, String(v)) } catch { /* Sem armazenamento, o nível só não é lembrado. */ }
  return v
}
