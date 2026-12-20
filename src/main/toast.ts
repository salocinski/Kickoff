import { BrowserWindow, screen } from 'electron'

const SECONDS = 10
let toast: BrowserWindow | null = null
let toastTitle = ''
let timer: ReturnType<typeof setTimeout> | undefined

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')

/** Notification temporaire (10 s) au premier plan, sans voler le focus ni capter la souris, sur l'écran où se trouve le curseur.
 *  shortcut: écran = celui du curseur (pas de lecture de la position exacte de la fenêtre du jeu) ; invisible en plein écran exclusif. */
export function showToast(title: string, lines: string[], seconds = SECONDS): void {
  clearTimeout(timer)
  toastTitle = title
  toast?.destroy()
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const W = 340
  const H = 52 + lines.length * 24
  const html =
    '<body style="margin:0;font:14px Segoe UI,sans-serif;color:#fff;background:#14213d;border:2px solid #3dd68c;border-radius:10px;box-sizing:border-box;height:100vh;padding:10px 14px;overflow:hidden">' +
    '<b style="color:#3dd68c">' + esc(title) + '</b>' + lines.map((l) => '<div>' + esc(l) + '</div>').join('') + '</body>'
  const w = new BrowserWindow({
    width: W, height: H, x: Math.round(area.x + (area.width - W) / 2), y: area.y + 24,
    frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false
  })
  toast = w
  w.setAlwaysOnTop(true, 'screen-saver') // au-dessus d'une fenêtre sans bordure
  w.setIgnoreMouseEvents(true)
  void w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).then(() => { if (!w.isDestroyed()) w.showInactive() })
  w.on('closed', () => { if (toast === w) toast = null })
  timer = setTimeout(() => { if (!w.isDestroyed()) w.destroy() }, seconds * 1000)
}

/** Ferme la notification seulement si c'est encore celle-ci (une notification plus récente n'est pas touchée). */
export function hideToast(title: string): void {
  if (toast && toastTitle === title) { clearTimeout(timer); toast.destroy() }
}
