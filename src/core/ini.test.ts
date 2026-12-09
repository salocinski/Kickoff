import { describe, expect, it } from 'vitest'
import { getPacketSendRate, setPacketSendRate } from './ini'

const ini = '[TAGame.MatchStatsExporter_TA]\r\n; commentaire\r\nPort=49123\r\nPacketSendRate=0\r\nWebPort=49124\r\n'

describe('PacketSendRate', () => {
  it('lit la valeur, null si absente ou non numérique', () => {
    expect(getPacketSendRate(ini)).toBe(0)
    expect(getPacketSendRate('PacketSendRate = 30')).toBe(30)
    expect(getPacketSendRate('Port=1')).toBeNull()
    expect(getPacketSendRate('PacketSendRate=abc')).toBeNull()
  })
  it('remplace seulement cette ligne, fins de ligne et commentaires intacts', () => {
    expect(setPacketSendRate(ini, 30)).toBe(ini.replace('PacketSendRate=0', 'PacketSendRate=30'))
  })
  it('ajoute la clé si absente, avec le bon saut de ligne ; idempotent', () => {
    expect(setPacketSendRate('Port=1\r\n', 30)).toBe('Port=1\r\nPacketSendRate=30\r\n')
    expect(setPacketSendRate('Port=1', 30)).toBe('Port=1\nPacketSendRate=30\n')
    const once = setPacketSendRate(ini, 30)
    expect(setPacketSendRate(once, 30)).toBe(once)
  })
  it('refuse une valeur invalide', () => {
    expect(() => setPacketSendRate(ini, -1)).toThrow()
    expect(() => setPacketSendRate(ini, 1.5)).toThrow()
  })
})
