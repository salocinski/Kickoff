import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, KickoffApi } from '../shared'

const api: KickoffApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  addProfile: (n) => ipcRenderer.invoke('profile:add', n),
  selectProfile: (id) => ipcRenderer.invoke('profile:select', id),
  renameProfile: (id, n) => ipcRenderer.invoke('profile:rename', id, n),
  removeProfile: (id) => ipcRenderer.invoke('profile:remove', id),
  configureGame: () => ipcRenderer.invoke('game:configure'),
  chooseGameDir: () => ipcRenderer.invoke('game:choose'),
  addSeason: (n, d) => ipcRenderer.invoke('season:add', n, d),
  closeSeason: (id) => ipcRenderer.invoke('season:close', id),
  reopenSeason: (id) => ipcRenderer.invoke('season:reopen', id),
  removeSeason: (id) => ipcRenderer.invoke('season:remove', id),
  startSession: () => ipcRenderer.invoke('session:start'),
  stopSession: () => ipcRenderer.invoke('session:stop'),
  onState: (cb) => { ipcRenderer.on('state', (_e, s: AppState) => cb(s)) }
}
contextBridge.exposeInMainWorld('kickoff', api)