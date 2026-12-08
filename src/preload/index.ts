import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, KickoffApi } from '../shared'

const api: KickoffApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  setPlayerName: (n) => ipcRenderer.invoke('player:set', n),
  startSession: () => ipcRenderer.invoke('session:start'),
  stopSession: () => ipcRenderer.invoke('session:stop'),
  onState: (cb) => { ipcRenderer.on('state', (_e, s: AppState) => cb(s)) }
}
contextBridge.exposeInMainWorld('kickoff', api)
