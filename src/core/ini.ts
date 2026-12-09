// Lecture / modification de la clé PacketSendRate d'un fichier .ini, sans toucher au reste (commentaires, fins de ligne).
const KEY = /^([ \t]*PacketSendRate[ \t]*=[ \t]*)(.*)$/im

/** Valeur de PacketSendRate, ou null si absente ou non numérique. */
export function getPacketSendRate(text: string): number | null {
  const v = KEY.exec(text)?.[2].trim()
  return v && /^\d+$/.test(v) ? Number(v) : null
}

/** Remplace la valeur (ligne ajoutée en fin de fichier si la clé est absente). */
export function setPacketSendRate(text: string, rate: number): string {
  if (!Number.isInteger(rate) || rate < 0) throw new Error('PacketSendRate invalide')
  if (KEY.test(text)) return text.replace(KEY, (_m, k: string) => k + rate)
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  return text + (text.endsWith('\n') || !text ? '' : eol) + 'PacketSendRate=' + rate + eol
}
