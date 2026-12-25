import { desktopCapturer } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// shortcut: zones calibrées sur l'écran de fin de match d'une fenêtre 16:9 (variation et MMR à gauche de chaque ligne, en proportion de la fenêtre) ;
// plus large que 16:9 : zone centrée en 16:9 (hypothèse : le tableau suit la hauteur de la fenêtre) ; plus étroit que 16:9 non géré. OCR intégrée à Windows (Windows.Media.Ocr) via PowerShell : aucune dépendance.
// Deux zones OCR par ligne (MMR, puis la ligne entière, qui porte la variation, en secours : la ligne atténuée d'un coéquipier ne se lit parfois qu'entière) : la ligne du joueur (mise en évidence, icône de rang) revenait vide quand la zone était lue d'un seul tenant (KIC-073).
// L'équipe gagnante est toujours affichée en haut, quelle que soit sa couleur.
/** Par taille d'équipe : centre (en px sur 1080 de haut) de la 1re ligne du bloc gagnant (haut) et du bloc perdant (bas), et pas entre lignes. */
const LAYOUT: Record<number, { top: number; bottom: number; pitch: number }> = { 1: { top: 348, bottom: 487, pitch: 0 }, 2: { top: 312, bottom: 513, pitch: 56.5 }, 3: { top: 328, bottom: 579, pitch: 54 } }
const SCRIPT = "Add-Type -AssemblyName System.Runtime.WindowsRuntime\nAdd-Type -AssemblyName System.Drawing\n[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]\n$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]\n$null=[Windows.Storage.StorageFile,Windows.Foundation,ContentType=WindowsRuntime]\n$m=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|Select-Object -First 1\nfunction aw($op,$t){$x=$m.MakeGenericMethod($t).Invoke($null,@($op));$x.Wait(-1)|Out-Null;$x.Result}\n$eng=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()\nwhile(($ln=[Console]::In.ReadLine()) -ne $null){\nif($ln.StartsWith('?')){\ntry{\nif(-not ('W' -as [type])){Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class W{[StructLayout(LayoutKind.Sequential)]public struct R{public int l,t,r,b;}[StructLayout(LayoutKind.Sequential)]public struct P{public int x,y;}[DllImport(\"user32.dll\")]public static extern bool SetProcessDpiAwarenessContext(IntPtr c);[DllImport(\"user32.dll\")]public static extern bool GetClientRect(IntPtr h,out R r);[DllImport(\"user32.dll\")]public static extern bool ClientToScreen(IntPtr h,ref P p);[DllImport(\"user32.dll\")]public static extern IntPtr GetForegroundWindow();[DllImport(\"user32.dll\")]public static extern bool IsIconic(IntPtr h);}';[W]::SetProcessDpiAwarenessContext([IntPtr](-4))|Out-Null}\n$h=(Get-Process -Name $ln.Substring(1) -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowHandle -ne 0}|Select-Object -First 1).MainWindowHandle\nif(-not $h -or [W]::IsIconic($h)){throw 'fenetre du jeu introuvable ou reduite'}\n$r=New-Object W+R;$q=New-Object W+P\n[W]::GetClientRect($h,[ref]$r)|Out-Null;[W]::ClientToScreen($h,[ref]$q)|Out-Null\n$j=ConvertTo-Json -Compress @{x=$q.x;y=$q.y;w=$r.r;h=$r.b;front=([W]::GetForegroundWindow() -eq $h)}\n}catch{$j=ConvertTo-Json -Compress @{error=$_.Exception.Message}}\n[Console]::Out.WriteLine($j);[Console]::Out.Flush();continue\n}\n$bmp=$null\ntry{\n$a=$ln -split \"\\|\";$img=$a[0];$yc=$a[1];$pitch=$a[2];$rows=$a[3]\n$bmp=[System.Drawing.Bitmap]::FromFile($img)\n$W=$bmp.Width;$H=$bmp.Height;$X0=0\nif($W -gt $H*16/9){$X0=[int](($W-$H*16/9)/2);$W=[int]($H*16/9)}\n$yc=[double]$yc;$pitch=[double]$pitch\n$out=@()\nfor($k=0;$k -lt [int]$rows;$k++){\n  $t=@()\n  foreach($z in @(@(0.2818,0.0354),@(0.2474,0.099))){\n    $r=New-Object System.Drawing.Rectangle ($X0+[int]($W*$z[0])),([int]($H*($yc+$k*$pitch-0.0231))),([int]($W*$z[1])),([int]($H*0.0463))\n    $c=$bmp.Clone($r,$bmp.PixelFormat)\n    $o=New-Object System.Drawing.Bitmap ($c.Width*3),($c.Height*3)\n    $g=[System.Drawing.Graphics]::FromImage($o);$g.InterpolationMode='HighQualityBicubic';$g.DrawImage($c,0,0,$o.Width,$o.Height);$g.Dispose()\n    $p=$img+'.row'+$k+'.png';$o.Save($p)\n    $f=aw ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])\n    $s=aw ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])\n    $d=aw ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])\n    $b=aw ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])\n    $res=aw ($eng.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])\n    $t+=($res.Lines|ForEach-Object{$_.Text}) -join ' '\n    $s.Dispose();Remove-Item $p -ErrorAction SilentlyContinue\n  }\n  $out+=$t -join ' '\n}\n$bmp.Dispose()\n$j=ConvertTo-Json -Compress -InputObject @($out)\n}catch{if($bmp){$bmp.Dispose()};$j=ConvertTo-Json -Compress -InputObject @{error=$_.Exception.Message}}\n[Console]::Out.WriteLine($j);[Console]::Out.Flush()\n}\n"

// PowerShell persistant : ouvert à la première détection de fin de match (openOcr), réutilisé par chaque essai, fermé en fin de lecture (closeOcr).
// Protocole : une ligne « image|yc|pitch|lignes » (ou « ?processus » : position de sa fenêtre) en entrée, une ligne JSON ({error} en cas d'échec) en sortie. Requêtes sérialisées.
let ps: ChildProcessWithoutNullStreams | undefined
let dir = ''
let buf = ''
let waiter: { ok: (l: string) => void; ko: (e: Error) => void } | undefined
let queue: Promise<unknown> = Promise.resolve()

/** Lance (ou réutilise) le PowerShell d'OCR ; l'appeler tôt masque son temps de chargement. */
export function openOcr(): ChildProcessWithoutNullStreams {
  if (ps) return ps
  if (dir) rmSync(dir, { recursive: true, force: true }) // reste d'un processus tombé
  dir = mkdtempSync(join(tmpdir(), 'kickoff-ocr-'))
  const script = join(dir, 'ocr.ps1')
  writeFileSync(script, String.fromCharCode(0xfeff) + SCRIPT) // BOM : PowerShell 5 lit sinon le script en ANSI
  const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true })
  buf = ''
  p.stdout.setEncoding('utf8')
  p.stdout.on('data', (d: string) => {
    buf += d
    for (let n = buf.indexOf('\n'); n >= 0; n = buf.indexOf('\n')) { const l = buf.slice(0, n).trim(); buf = buf.slice(n + 1); if (l) { const w = waiter; waiter = undefined; w?.ok(l) } }
  })
  p.on('error', (e) => { if (ps === p) ps = undefined; const w = waiter; waiter = undefined; w?.ko(e) })
  p.on('exit', () => { if (ps === p) ps = undefined; const w = waiter; waiter = undefined; w?.ko(new Error('PowerShell OCR arrêté')) })
  ps = p
  return p
}

/** Ferme le PowerShell d'OCR et supprime ses fichiers temporaires. */
export function closeOcr(): void {
  ps?.kill()
  ps = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = ''
}

const ask = (line: string): Promise<string> => {
  const run = (): Promise<string> => new Promise((ok, ko) => {
    const p = openOcr()
    const timer = setTimeout(() => { p.kill(); ko(new Error('délai OCR dépassé (20 s)')) }, 20000)
    waiter = { ok: (l) => { clearTimeout(timer); ok(l) }, ko: (e) => { clearTimeout(timer); ko(e) } }
    p.stdin.write(line + '\n')
  })
  const r = queue.then(run, run)
  queue = r.catch(() => undefined)
  return r
}

/** Zone cliente de la fenêtre du jeu, en pixels physiques ; `front` : le jeu est au premier plan. */
export interface GameRect { x: number; y: number; w: number; h: number; front: boolean }
export async function gameWindow(processName = 'RocketLeague'): Promise<GameRect> {
  const out = JSON.parse(await ask('?' + processName)) as GameRect & { error?: string }
  if (out.error || !(out.w > 0 && out.h > 0)) throw new Error(out.error ?? 'fenêtre du jeu sans surface')
  return out
}

/** Capture la fenêtre de Rocket League et lit le texte (variation, MMR) des lignes de l'équipe (`won` : bloc du haut) ; `error` dit pourquoi si indisponible. */
export async function readScoreboard(won: boolean, rows: number): Promise<{ rows: string[]; png: Buffer } | { error: string; png?: Buffer }> {
  const l = LAYOUT[rows]
  if (!l) return { error: 'taille d’équipe non gérée : ' + rows }
  const all = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 3840, height: 2160 } })
  const src = all.find((s) => s.name.includes('Rocket League'))
  if (!src) return { error: 'fenêtre « Rocket League » introuvable (fenêtres vues : ' + all.map((s) => s.name).slice(0, 8).join(' | ') + ')' }
  if (src.thumbnail.isEmpty()) return { error: 'capture de la fenêtre vide' }
  return readImage(src.thumbnail.toPNG(), won, rows)
}

/** Lit les lignes de l'équipe sur une image déjà capturée ; `file` distingue les captures lues en parallèle (flux vidéo). */
export async function readImage(png: Buffer, won: boolean, rows: number, file = 'fenetre.png'): Promise<{ rows: string[]; png: Buffer } | { error: string; png?: Buffer }> {
  const l = LAYOUT[rows]
  if (!l) return { error: 'taille d’équipe non gérée : ' + rows }
  try {
    openOcr()
    const img = join(dir, file)
    writeFileSync(img, png)
    const out: unknown = JSON.parse(await ask([img, (won ? l.top : l.bottom) / 1080, l.pitch / 1080, rows].join('|')))
    if (Array.isArray(out) && out.every((x) => typeof x === 'string')) return { rows: out, png }
    const msg = typeof out === 'object' && out !== null && 'error' in out ? String((out as { error: unknown }).error) : 'sortie OCR inattendue'
    return { error: msg, png }
  } catch (e) {
    return { error: 'OCR en échec : ' + (e instanceof Error ? e.message.split('\n')[0] : String(e)) }
  }
}
