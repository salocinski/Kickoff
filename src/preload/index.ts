import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, KickoffApi } from '../shared'

const api: KickoffApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  addProfile: (n) => ipcRenderer.invoke('profile:add', n),
  selectProfile: (id) => ipcRenderer.invoke('profile:select', id),
  renameProfile: (id, n) => ipcRenderer.invoke('profile:rename', id, n),
  removeProfile: (id) => ipcRenderer.invoke('profile:remove', id),
  setMainProfile: (id) => ipcRenderer.invoke('profile:main', id),
  setProfileHidden: (id, hidden) => ipcRenderer.invoke('profile:hidden', id, hidden),
  setProfileMmr: (id, mode, mmr) => ipcRenderer.invoke('profile:mmr', id, mode, mmr),
  setSetting: (key, value) => ipcRenderer.invoke('setting:set', key, value),
  exportData: () => ipcRenderer.invoke('data:export'),
  restoreData: () => ipcRenderer.invoke('data:restore'),
  eraseData: (scope) => ipcRenderer.invoke('data:erase', scope),
  configureGame: () => ipcRenderer.invoke('game:configure'),
  chooseGameDir: () => ipcRenderer.invoke('game:choose'),
  addSeason: (n, d) => ipcRenderer.invoke('season:add', n, d),
  closeSeason: (id) => ipcRenderer.invoke('season:close', id),
  reopenSeason: (id) => ipcRenderer.invoke('season:reopen', id),
  removeSeason: (id) => ipcRenderer.invoke('season:remove', id),
  createTeam: (n, ids) => ipcRenderer.invoke('team:create', n, ids),
  removeTeam: (id) => ipcRenderer.invoke('team:remove', id),
  startSession: (o) => ipcRenderer.invoke('session:start', o),
  stopSession: () => ipcRenderer.invoke('session:stop'),
  setMmr: (mode, mmr, player) => ipcRenderer.invoke('session:mmr', mode, mmr, player),
  toggleHud: () => ipcRenderer.invoke('hud:toggle'),
  resizeHud: (expanded) => ipcRenderer.invoke('hud:size', expanded),
  onState: (cb) => { ipcRenderer.on('state', (_e, s: AppState) => cb(s)) }
}
contextBridge.exposeInMainWorld('kickoff', api)