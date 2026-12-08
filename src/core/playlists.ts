// shortcut: table partielle des PlaylistId de Rocket League (à confirmer en jeu) ; les autres s'affichent « Mode n° X ». Compléter au fil des parties jouées.
const NAMES: Record<number, string> = {
  1: 'Duel (occasionnel)',
  2: 'Doubles (occasionnel)',
  3: 'Standard (occasionnel)',
  4: 'Chaos',
  10: 'Duel classé',
  11: 'Doubles classé',
  12: 'Solo Standard classé',
  13: 'Standard classé'
}

export const playlistName = (id: number): string => (id === 0 ? 'Mode inconnu' : NAMES[id] ?? `Mode n° ${id}`)
