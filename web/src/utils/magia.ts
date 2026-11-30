// O fundo reage ao app por aqui: uma onda a partir de um ponto, e a energia de um envio em curso.
export function onda(el?: Element | null) {
  const r = (el || document.querySelector('.stage-portal .portal, .home-portal .portal'))?.getBoundingClientRect()
  const detail = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }
  window.dispatchEvent(new CustomEvent('passagem-onda', { detail }))
}
export function energia(on: boolean) { window.dispatchEvent(new CustomEvent('passagem-energia', { detail: on })) }
