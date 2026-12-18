import { desktopCapturer } from 'electron'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// shortcut: zones calibrées sur l'écran de fin de match d'une fenêtre 16:9 (variation et MMR à gauche de chaque ligne, en proportion de la fenêtre) ;
// plus large que 16:9 : zone centrée en 16:9 (hypothèse : le tableau suit la hauteur de la fenêtre) ; plus étroit que 16:9 non géré. OCR intégrée à Windows (Windows.Media.Ocr) via PowerShell : aucune dépendance.
// Trois zones OCR par ligne (variation, MMR, puis l'ensemble en secours : la ligne atténuée d'un coéquipier ne se lit parfois qu'entière) : la ligne du joueur (mise en évidence, icône de rang) revenait vide quand la zone était lue d'un seul tenant (KIC-073).
// L'équipe gagnante est toujours affichée en haut, quelle que soit sa couleur.
/** Par taille d'équipe : centre (en px sur 1080 de haut) de la 1re ligne du bloc gagnant (haut) et du bloc perdant (bas), et pas entre lignes. */
const LAYOUT: Record<number, { top: number; bottom: number; pitch: number }> = { 1: { top: 348, bottom: 487, pitch: 0 }, 2: { top: 312, bottom: 513, pitch: 56.5 }, 3: { top: 328, bottom: 579, pitch: 54 } }
const SCRIPT = "param($img,$yc,$pitch,$rows)\nAdd-Type -AssemblyName System.Runtime.WindowsRuntime\nAdd-Type -AssemblyName System.Drawing\n[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]\n$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]\n$null=[Windows.Storage.StorageFile,Windows.Foundation,ContentType=WindowsRuntime]\n$m=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|Select-Object -First 1\nfunction aw($op,$t){$x=$m.MakeGenericMethod($t).Invoke($null,@($op));$x.Wait(-1)|Out-Null;$x.Result}\n$eng=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()\n$bmp=[System.Drawing.Bitmap]::FromFile($img)\n$W=$bmp.Width;$H=$bmp.Height;$X0=0\nif($W -gt $H*16/9){$X0=[int](($W-$H*16/9)/2);$W=[int]($H*16/9)}\n$yc=[double]$yc;$pitch=[double]$pitch\n$out=@()\nfor($k=0;$k -lt [int]$rows;$k++){\n  $t=@()\n  foreach($z in @(@(0.2474,0.0344),@(0.2818,0.0354),@(0.2474,0.099))){\n    $r=New-Object System.Drawing.Rectangle ($X0+[int]($W*$z[0])),([int]($H*($yc+$k*$pitch-0.0231))),([int]($W*$z[1])),([int]($H*0.0463))\n    $c=$bmp.Clone($r,$bmp.PixelFormat)\n    $o=New-Object System.Drawing.Bitmap ($c.Width*3),($c.Height*3)\n    $g=[System.Drawing.Graphics]::FromImage($o);$g.InterpolationMode='HighQualityBicubic';$g.DrawImage($c,0,0,$o.Width,$o.Height);$g.Dispose()\n    $p=$img+'.row'+$k+'.png';$o.Save($p)\n    $f=aw ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])\n    $s=aw ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])\n    $d=aw ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])\n    $b=aw ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])\n    $res=aw ($eng.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])\n    $t+=($res.Lines|ForEach-Object{$_.Text}) -join ' '\n    $s.Dispose();Remove-Item $p -ErrorAction SilentlyContinue\n  }\n  $out+=$t -join ' '\n}\n$bmp.Dispose()\nConvertTo-Json -Compress -InputObject @($out)\n"

/** Capture la fenêtre de Rocket League et lit le texte (variation, MMR) des lignes de l'équipe (`won` : bloc du haut) ; `error` dit pourquoi si indisponible. */
export async function readScoreboard(won: boolean, rows: number): Promise<{ rows: string[]; png: Buffer } | { error: string; png?: Buffer }> {
  const l = LAYOUT[rows]
  if (!l) return { error: 'taille d’équipe non gérée : ' + rows }
  const all = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 3840, height: 2160 } })
  const src = all.find((s) => s.name.includes('Rocket League'))
  if (!src) return { error: 'fenêtre « Rocket League » introuvable (fenêtres vues : ' + all.map((s) => s.name).slice(0, 8).join(' | ') + ')' }
  if (src.thumbnail.isEmpty()) return { error: 'capture de la fenêtre vide' }
  const dir = mkdtempSync(join(tmpdir(), 'kickoff-ocr-'))
  try {
    const img = join(dir, 'fenetre.png')
    const script = join(dir, 'ocr.ps1')
    const png = src.thumbnail.toPNG()
    writeFileSync(img, png)
    writeFileSync(script, String.fromCharCode(0xfeff) + SCRIPT) // BOM : PowerShell 5 lit sinon le script en ANSI
    const out = await new Promise<string>((res, rej) => execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, img, String((won ? l.top : l.bottom) / 1080), String(l.pitch / 1080), String(rows)], { timeout: 20000, windowsHide: true }, (e, so) => (e ? rej(e) : res(so))))
    const rowsText: unknown = JSON.parse(out)
    return Array.isArray(rowsText) && rowsText.every((x) => typeof x === 'string') ? { rows: rowsText, png } : { error: 'sortie OCR inattendue', png }
  } catch (e) {
    return { error: 'OCR en échec : ' + (e instanceof Error ? e.message.split('\n')[0] : String(e)) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}