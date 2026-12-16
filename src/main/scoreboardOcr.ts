import { desktopCapturer } from 'electron'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// shortcut: zones calibrées sur l'écran de fin de match en 2v2 (variation et MMR à gauche de chaque ligne, en proportion de la fenêtre) ;
// 1v1 et 3v3 non calibrés. OCR intégrée à Windows (Windows.Media.Ocr) via PowerShell : aucune dépendance. Bleu en haut (0), orange en dessous (1).
const SCRIPT = "param($img,$team,$rows)\nAdd-Type -AssemblyName System.Runtime.WindowsRuntime\nAdd-Type -AssemblyName System.Drawing\n[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]\n$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]\n$null=[Windows.Storage.StorageFile,Windows.Foundation,ContentType=WindowsRuntime]\n$m=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|Select-Object -First 1\nfunction aw($op,$t){$x=$m.MakeGenericMethod($t).Invoke($null,@($op));$x.Wait(-1)|Out-Null;$x.Result}\n$eng=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()\n$bmp=[System.Drawing.Bitmap]::FromFile($img)\n$W=$bmp.Width;$H=$bmp.Height\n$y0=@(0.2639,0.4491)[[int]$team]\n$out=@()\nfor($k=0;$k -lt [int]$rows;$k++){\n  $r=New-Object System.Drawing.Rectangle ([int]($W*0.2474)),([int]($H*($y0+$k*0.0463))),([int]($W*0.099)),([int]($H*0.0463))\n  $c=$bmp.Clone($r,$bmp.PixelFormat)\n  $o=New-Object System.Drawing.Bitmap ($c.Width*3),($c.Height*3)\n  $g=[System.Drawing.Graphics]::FromImage($o);$g.InterpolationMode='HighQualityBicubic';$g.DrawImage($c,0,0,$o.Width,$o.Height);$g.Dispose()\n  $p=$img+'.row'+$k+'.png';$o.Save($p)\n  $f=aw ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])\n  $s=aw ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])\n  $d=aw ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])\n  $b=aw ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])\n  $res=aw ($eng.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])\n  $out+=($res.Lines|ForEach-Object{$_.Text}) -join ' '\n  $s.Dispose();Remove-Item $p -ErrorAction SilentlyContinue\n}\n$bmp.Dispose()\nConvertTo-Json -Compress -InputObject @($out)\n"

/** Capture la fenêtre de Rocket League et lit le texte (variation, MMR) des lignes de l'équipe ; `error` dit pourquoi si indisponible. */
export async function readScoreboard(team: number, rows: number): Promise<{ rows: string[] } | { error: string }> {
  const all = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 3840, height: 2160 } })
  const src = all.find((s) => s.name.includes('Rocket League'))
  if (!src) return { error: 'fenêtre « Rocket League » introuvable (fenêtres vues : ' + all.map((s) => s.name).slice(0, 8).join(' | ') + ')' }
  if (src.thumbnail.isEmpty()) return { error: 'capture de la fenêtre vide' }
  const dir = mkdtempSync(join(tmpdir(), 'kickoff-ocr-'))
  try {
    const img = join(dir, 'fenetre.png')
    const script = join(dir, 'ocr.ps1')
    writeFileSync(img, src.thumbnail.toPNG())
    writeFileSync(script, String.fromCharCode(0xfeff) + SCRIPT) // BOM : PowerShell 5 lit sinon le script en ANSI
    const out = await new Promise<string>((res, rej) => execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, img, String(team), String(rows)], { timeout: 20000, windowsHide: true }, (e, so) => (e ? rej(e) : res(so))))
    const rowsText: unknown = JSON.parse(out)
    return Array.isArray(rowsText) && rowsText.every((x) => typeof x === 'string') ? { rows: rowsText } : { error: 'sortie OCR inattendue' }
  } catch (e) {
    return { error: 'OCR en échec : ' + (e instanceof Error ? e.message.split('\n')[0] : String(e)) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
