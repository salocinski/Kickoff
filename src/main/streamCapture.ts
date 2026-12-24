import { BrowserWindow, desktopCapturer } from 'electron'

/** Flux vidéo de la seule fenêtre du jeu (prototype KIC-095) : `grab` rend l'image courante en PNG, `close` coupe le flux. */
export interface GameStream { grab(): Promise<Buffer>; close(): void }

const open = new Set<() => void>()
/** Ferme tous les flux : une fenêtre cachée restée ouverte empêcherait l'application de quitter. */
export const closeStreams = (): void => open.forEach((close) => close())

// Exécuté dans la fenêtre cachée (getUserMedia n'existe que côté page) ; 2 images/s au plus pour ne pas charger le jeu.
const START = (id: string): string => `(async () => {
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: ${JSON.stringify(id)}, maxWidth: 3840, maxHeight: 2160, maxFrameRate: 2 } } })
  const v = document.createElement('video')
  v.srcObject = s
  await v.play()
  const c = document.createElement('canvas')
  window.grab = () => { c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); return c.toDataURL('image/png') }
})()`

const within = <T>(p: Promise<T>, what: string): Promise<T> =>
  new Promise((ok, ko) => {
    const t = setTimeout(() => ko(new Error(what + ' : délai dépassé (10 s)')), 10000)
    p.then(ok, ko).finally(() => clearTimeout(t))
  })

export async function openStream(page: string, name = 'Rocket League'): Promise<GameStream> {
  // Sans vignettes : la liste seule coûte ~0,25 s contre ~3 s avec les images
  const src = (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })).find((s) => s.name.includes(name))
  if (!src) throw new Error('fenêtre « ' + name + ' » introuvable')
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, sandbox: true } })
  const close = (): void => { open.delete(close); if (!win.isDestroyed()) win.destroy() }
  open.add(close)
  try {
    await within(win.loadFile(page), 'page du flux')
    await within(win.webContents.executeJavaScript(START(src.id)), 'ouverture du flux')
  } catch (e) {
    close()
    throw e
  }
  return {
    grab: async () => Buffer.from((await within<string>(win.webContents.executeJavaScript('window.grab()'), 'image du flux')).split(',')[1], 'base64'),
    close
  }
}
