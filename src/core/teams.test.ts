import { describe, expect, it } from 'vitest'
import { cleanTeams, createTeam, deleteTeam, teamAvailable, teamGroup, type Team } from './teams'
import { migrate, type Data } from './profiles'

const base: Data = { profiles: [{ id: 'a', name: 'Alpha', sessions: [] }, { id: 'b', name: 'Beta', sessions: [] }, { id: 'c', name: 'Gamma', sessions: [] }], activeProfileId: 'a', seasons: [] }
const lions: Team = { id: 't1', name: 'Les Lions', memberIds: ['a', 'b', 'c'] }

describe('createTeam', () => {
  it('crée une équipe de 2 ou 3 profils existants', () => {
    expect(createTeam(base, ' Duo ', ['a', 'b'], 't')?.teams).toEqual([{ id: 't', name: 'Duo', memberIds: ['a', 'b'] }])
    expect(createTeam(base, 'Trio', ['a', 'b', 'c'], 't')?.teams?.[0].memberIds).toEqual(['a', 'b', 'c'])
  })
  it('refuse un nom vide, un nom déjà pris (casse ignorée), un mauvais nombre de joueurs ou un profil inconnu', () => {
    const d = createTeam(base, 'Duo', ['a', 'b'], 't')!
    expect(createTeam(base, '  ', ['a', 'b'], 't')).toBeNull()
    expect(createTeam(d, 'duo', ['a', 'c'], 't2')).toBeNull()
    expect(createTeam(base, 'Solo', ['a'], 't')).toBeNull()
    expect(createTeam(base, 'Solo', ['a', 'a'], 't')).toBeNull() // doublons : un seul joueur
    expect(createTeam(base, 'Quatre', ['a', 'b', 'c', 'd'], 't')).toBeNull()
    expect(createTeam(base, 'Fantôme', ['a', 'zzz'], 't')).toBeNull()
  })
})

describe('deleteTeam', () => {
  it("supprime l'équipe ; sans équipe restante, le champ disparaît", () => {
    const d = { ...base, teams: [lions] }
    expect(deleteTeam(d, 't1')).toEqual(base)
    expect(deleteTeam(d, 'inconnue')).toBeNull()
  })
})

describe('teamAvailable / teamGroup', () => {
  const d = { ...base, teams: [lions] }
  it('disponible si le profil actif en fait partie et que tous les profils existent', () => {
    expect(teamAvailable(d, lions, 'a')).toBe(true)
    expect(teamGroup(d, 't1', 'b')).toEqual({ name: 'Les Lions', mates: ['Alpha', 'Gamma'], teamId: 't1' })
  })
  it("indisponible si le profil actif n'en fait pas partie ou si un profil a été supprimé ; équipe inconnue = null", () => {
    expect(teamGroup({ ...d, profiles: base.profiles.slice(0, 2) }, 't1', 'a')).toBeNull()
    expect(teamGroup({ ...d, teams: [{ ...lions, memberIds: ['b', 'c'] }] }, 't1', 'a')).toBeNull()
    expect(teamGroup(d, 'zzz', 'a')).toBeNull()
  })
})

describe('cleanTeams / lecture du fichier', () => {
  it('ne garde que les équipes valides, sans doublon de nom ni d\'id', () => {
    const raw = [lions, { id: 'x' }, { id: 't1', name: 'Autre', memberIds: ['a', 'b'] }, { id: 't2', name: 'les lions', memberIds: ['a', 'b'] }, { id: 't3', name: 'Seul', memberIds: ['a'] }, { id: 't4', name: 'Ok', memberIds: ['a', 'b', 'a'] }]
    expect(cleanTeams(raw)).toEqual([lions, { id: 't4', name: 'Ok', memberIds: ['a', 'b'] }])
    expect(cleanTeams('nimporte quoi')).toEqual([])
  })
  it("migrate conserve les équipes valides et n'ajoute rien quand il n'y en a pas", () => {
    const id = () => 'n'
    expect(migrate({ profiles: [{ id: 'a', name: 'A' }], activeProfileId: 'a', teams: [lions] }, id).teams).toEqual([lions])
    expect(migrate({ profiles: [{ id: 'a', name: 'A' }], activeProfileId: 'a' }, id)).not.toHaveProperty('teams')
  })
})
