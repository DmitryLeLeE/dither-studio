param(
    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$python = Join-Path $root ".venv\Scripts\python.exe"
$pyinstaller = Join-Path $root ".venv\Scripts\pyinstaller.exe"
if (-not (Test-Path $python)) { throw "No .venv. Run setup.ps1 first." }
if (-not (Test-Path $pyinstaller)) {
    throw "PyInstaller is not installed. Run: .\.venv\Scripts\python.exe -m pip install pyinstaller"
}

if (-not $SkipTests) {
    Write-Host "Running tests before packaging ..."
    & $python -m pytest -q
    if ($LASTEXITCODE -ne 0) { throw "Tests failed; packaging aborted." }
}

Write-Host "Building DitherStudio.exe ..."
& $pyinstaller `
    --noconfirm `
    --clean `
    --windowed `
    --noupx `
    --name DitherStudio `
    --paths $root `
    --icon "ditherstudio\assets\icon.ico" `
    --add-data "ditherstudio\assets;ditherstudio\assets" `
    --add-data "ditherstudio\gui\assets;ditherstudio\gui\assets" `
    --collect-all numba `
    --collect-all llvmlite `
    --hidden-import "ditherstudio.gui.app" `
    --hidden-import "ditherstudio.gui.main_window" `
    --hidden-import "ditherstudio.gui.dialogs" `
    --hidden-import "ditherstudio.gui.library" `
    --hidden-import "ditherstudio.gui.params_panel" `
    --hidden-import "ditherstudio.gui.pipeline_panel" `
    --hidden-import "ditherstudio.gui.preview" `
    --hidden-import "ditherstudio.gui.theme" `
    --hidden-import "ditherstudio.gui.worker" `
    --exclude-module "PySide6.QtWebEngineCore" `
    --exclude-module "PySide6.QtWebEngineWidgets" `
    --exclude-module "PySide6.QtWebEngineQuick" `
    --exclude-module "PySide6.QtPdf" `
    --exclude-module "PySide6.QtPdfWidgets" `
    --exclude-module "PySide6.QtMultimedia" `
    --exclude-module "PySide6.QtQuick" `
    --exclude-module "PySide6.QtQml" `
    "tools\launcher.py"
if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed." }

$dist = Join-Path $root "dist\DitherStudio"
Copy-Item "README.md", "USER_GUIDE.md", "ALGORITHMS.md", "PROJECT_STATUS.md", "PACKAGING.md", "TESTING.md", "CHANGELOG.md", "LICENSE.txt" $dist -Force
$size = (Get-ChildItem $dist -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB
Write-Host ""
Write-Host ("Built: {0}" -f (Join-Path $dist "DitherStudio.exe"))
Write-Host ("Folder size: {0:N0} MB" -f $size)
Write-Host "Verification:"
Write-Host "  `$env:QT_QPA_PLATFORM='offscreen'; & '$dist\DitherStudio.exe' selftest -o '$root\tests\tmp\exe_selftest.png'"
exit 0
