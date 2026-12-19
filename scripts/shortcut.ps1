# Ярлик «Posticum Editor» на робочому столі й у меню «Пуск» для зібраної програми (npm run app).
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root "src-tauri\target\release\posticum-editor.exe"
if (-not (Test-Path $exe)) { throw "Немає $exe. Спершу зберіть програму: npm run app -w @posticum/editor" }
$icon = Join-Path $root "src-tauri\icons\icon.ico"
$shell = New-Object -ComObject WScript.Shell
$places = @(
  [Environment]::GetFolderPath("Desktop"),
  (Join-Path ([Environment]::GetFolderPath("Programs")) "")
)
foreach ($dir in $places) {
  $lnk = $shell.CreateShortcut((Join-Path $dir "Posticum Editor.lnk"))
  $lnk.TargetPath = $exe
  $lnk.WorkingDirectory = Split-Path -Parent $exe
  $lnk.IconLocation = "$icon,0"
  $lnk.Description = "Редактор дописів вікі Posticum"
  $lnk.Save()
  Write-Host "Ярлик: $($lnk.FullName)"
}
