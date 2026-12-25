import { BrowserWindow, desktopCapturer, screen } from 'electron'

/** Flux vidéo de l'écran du jeu : `grab` rend en PNG la seule zone de la fenêtre du jeu, `close` coupe le flux.
 *  Flux d'écran et non de fenêtre : sous Windows 10, capturer une fenêtre affiche un liseré jaune (KIC-097). */
export interface Rect { x: number; y: number; w: number; h: number } // pixels physiques
export interface GameStream { grab(game: Rect): Promise<Buffer>; close(): void }

const open = new Set<() => void>()
/** Ferme tous les flux : une fenêtre cachée restée ouverte empêcherait l'application de quitter. */
export const closeStreams = (): void => open.forEach((close) => close())

// Exécuté dans la fenêtre cachée (getUserMedia n'existe que côté page) ; 2 images/s au plus pour ne pas charger le jeu.
// L'écran n'est jamais lu en entier : seule la zone demandée (fractions de l'écran) est dessinée puis renvoyée.
const START = (id: string): string => `(async () => {
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: ${JSON.stringify(id)}, maxWidth: 7680, maxHeight: 4320, maxFrameRate: 2 } } })
  const v = document.createElement('video')
  v.srcObject = s
  await v.play()
  const c = document.createElement('canvas')
  window.grab = (x, y, w, h) => {
    c.width = Math.round(w * v.videoWidth); c.height = Math.round(h * v.videoHeight)
    c.getContext('2d').drawImage(v, Math.round(x * v.videoWidth), Math.round(y * v.videoHeight), c.width, c.height, 0, 0, c.width, c.height)
    return c.toDataURL('image/png')
  }
})()`

const within = <T>(p: Promise<T>, what: string): Promise<T> =>
  new Promise((ok, ko) => {
    const t = setTimeout(() => ko(new Error(what + ' : délai dépassé (10 s)')), 10000)
    p.then(ok, ko).finally(() => clearTimeout(t))
  })

export async function openStream(page: string, game: Rect): Promise<GameStream> {
  const display = screen.getDisplayNearestPoint(screen.screenToDipPoint({ x: Math.round(game.x + game.w / 2), y: Math.round(game.y + game.h / 2) }))
  const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
  const src = all.find((s) => s.display_id === String(display.id)) ?? (all.length === 1 ? all[0] : undefined)
  if (!src) throw new Error('écran du jeu introuvable')
  const origin = screen.dipToScreenPoint({ x: display.bounds.x, y: display.bounds.y })
  const width = Math.round(display.bounds.width * display.scaleFactor), height = Math.round(display.bounds.height * display.scaleFactor)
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
    grab: async (g) => {
      const area = [(g.x - origin.x) / width, (g.y - origin.y) / height, g.w / width, g.h / height]
      // Fenêtre déplacée sur un autre écran ou dépassant de celui-ci : la capture de fenêtre prend le relais
      if (area[0] < -0.01 || area[1] < -0.01 || area[0] + area[2] > 1.01 || area[1] + area[3] > 1.01) throw new Error('fenêtre du jeu hors de l’écran capturé')
      return Buffer.from((await within<string>(win.webContents.executeJavaScript('window.grab(' + area.join(',') + ')'), 'image du flux')).split(',')[1], 'base64')
    },
    close
  }
}
