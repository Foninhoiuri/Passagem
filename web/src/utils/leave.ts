// Aviso antes de sair com algo que ainda não chegou à sala. Um dono por vez: a sala aberta.
let pending = () => false
export function guardLeave(fn: (() => boolean) | null) { pending = fn || (() => false) }
export const canLeave = () => !pending() || window.confirm('Há algo que ainda não foi entregue. Sair desta sala mesmo assim? Streamings abertos aqui serão encerrados.')
window.addEventListener('beforeunload', e => { if (pending()) e.preventDefault() })
