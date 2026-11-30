/** Código ou link de sala, do jeito que a pessoa copiar: "684805", "684 805", o bloco da tela, "Código: 684-805", endereço com ou sem http. Vazio se não for nenhum. */
export function roomCode(value: string, host: string) {
  const v = value.trim(), at = v.indexOf(host + '/')
  if (at >= 0 && v.length < 300) {
    const link = /^(?:[A-Za-z0-9_-]{32}|\d{6})(?![A-Za-z0-9_-])/.exec(v.slice(at + host.length + 1))
    if (link) return link[0]
  }
  const m = /^(?:c[óo]digo(?: da sala)?:?\s*)?(\d{3})[\s\u00a0.-]?(\d{3})(?:\s*digite em \S+)?$/i.exec(v)
  return m ? m[1] + m[2] : ''
}
