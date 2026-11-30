param(
    [switch]$SkipBuild,
    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$python = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) { throw "No .venv. Run setup.ps1 first." }

$version = (& $python -c "import sys; sys.path.insert(0, '.'); from ditherstudio.version import __version__; print(__version__)").Trim()
if (-not $version) { throw "Cannot read version" }
Write-Host "Version: $version"

if (-not $SkipBuild) {
    if ($SkipTests) {
        & powershell -ExecutionPolicy Bypass -File (Join-Path $root "tools\build_exe.ps1") -SkipTests
    } else {
        & powershell -ExecutionPolicy Bypass -File (Join-Path $root "tools\build_exe.ps1")
    }
    if ($LASTEXITCODE -ne 0) { throw "build_exe.ps1 failed" }
}

$dist = Join-Path $root "dist\DitherStudio"
if (-not (Test-Path (Join-Path $dist "DitherStudio.exe"))) {
    throw "Packaged folder not found: $dist"
}

$release = Join-Path $root "release"
New-Item -ItemType Directory -Force $release | Out-Null
$zip = Join-Path $release "DitherStudio-$version-win64.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Write-Host "Compressing $dist ..."
Compress-Archive -Path (Join-Path $dist "*") -DestinationPath $zip -CompressionLevel Optimal
if (-not (Test-Path $zip)) { throw "ZIP was not produced" }

$hash = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
# Суммы пересчитываются по всем артефактам папки, а не затираются одной строкой.
& (Join-Path $root "tools\refresh-checksums.ps1") -ReleaseDir $release -Version $version | Out-Null
$sums = Join-Path $release "SHA256SUMS.txt"
$size = (Get-Item $zip).Length / 1MB
Write-Host ("ZIP: {0}" -f $zip)
Write-Host ("Size: {0:N1} MB" -f $size)
Write-Host ("SHA256: {0}" -f $hash)
Write-Host ("Checksums: {0}" -f $sums)
exit 0
