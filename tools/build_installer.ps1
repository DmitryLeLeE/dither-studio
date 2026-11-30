param(
    [switch]$SkipBuild,
    [switch]$SkipSign
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$python = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) { throw "No .venv. Run setup.ps1 first." }

function Read-Version {
    $text = Get-Content -Raw (Join-Path $root "ditherstudio\version.py")
    $match = [regex]::Match($text, '__version__\s*=\s*"([^"]+)"')
    if (-not $match.Success) { throw "Cannot read __version__ from version.py" }
    return $match.Groups[1].Value
}

$version = Read-Version
Write-Host "Dither Studio version: $version"

if (-not $SkipBuild) {
    if (-not (Test-Path (Join-Path $root "dist\DitherStudio\DitherStudio.exe"))) {
        Write-Host "No packaged build; running tools\build_exe.ps1 ..."
        & powershell -ExecutionPolicy Bypass -File (Join-Path $root "tools\build_exe.ps1")
        if ($LASTEXITCODE -ne 0) { throw "build_exe.ps1 failed" }
    }
}

$exe = Join-Path $root "dist\DitherStudio\DitherStudio.exe"
if (-not (Test-Path $exe)) { throw "Packaged exe not found: $exe" }

$iscc = (Get-Command iscc -ErrorAction SilentlyContinue)
if (-not $iscc) {
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 6\ISCC.exe"),
        "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
        "C:\Program Files\Inno Setup 6\ISCC.exe"
    )
    foreach ($candidate in $candidates) {
        if (Test-Path $candidate) { $iscc = Get-Item $candidate; break }
    }
}
if (-not $iscc) {
    Write-Host ""
    Write-Host "BLOCKED: Inno Setup 6 is not installed." -ForegroundColor Yellow
    Write-Host "Install it from https://jrsoftware.org/isdl.php (or: winget install JRSoftware.InnoSetup)."
    Write-Host "The script and the .iss file are ready; no installer was produced."
    exit 2
}

New-Item -ItemType Directory -Force (Join-Path $root "release") | Out-Null
$iss = Join-Path $root "installer\ditherstudio.iss"
$isccPath = if ($iscc -is [System.Management.Automation.CommandInfo]) { $iscc.Source } else { $iscc.FullName }

$signArgs = @()
if (-not $SkipSign -and $env:DITHER_SIGN_CERT) {
    $signtool = $env:DITHER_SIGNTOOL
    if (-not $signtool) { $signtool = "signtool" }
    $timestamp = if ($env:DITHER_SIGN_TIMESTAMP) { $env:DITHER_SIGN_TIMESTAMP } else { "http://timestamp.digicert.com" }
    $signArgs = @("/Ssigntool=$signtool sign /fd SHA256 /tr $timestamp /td SHA256 /f `"$env:DITHER_SIGN_CERT`" `$f")
    Write-Host "Code signing configured with $signtool"
} else {
    Write-Host "Code signing is not configured; the installer will be unsigned."
    Write-Host "Set DITHER_SIGN_CERT (and optionally DITHER_SIGNTOOL) to sign."
}

Write-Host "Building installer with $isccPath ..."
& $isccPath "/DMyAppVersion=$version" @signArgs $iss
if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }

$setup = Join-Path $root "release\DitherStudio-$version-setup.exe"
if (-not (Test-Path $setup)) { throw "Installer was not produced: $setup" }

$hash = (Get-FileHash -Algorithm SHA256 $setup).Hash
# Суммы пересчитываются по всем артефактам папки (ZIP + установщик).
& (Join-Path $root "tools\refresh-checksums.ps1") -ReleaseDir (Join-Path $root "release") -Version $version | Out-Null
$sums = Join-Path $root "release\SHA256SUMS.txt"
Write-Host ""
Write-Host ("Installer: {0}" -f $setup)
Write-Host ("Size: {0:N1} MB" -f ((Get-Item $setup).Length / 1MB))
Write-Host ("SHA256: {0}" -f $hash)
Write-Host ("Checksums: {0}" -f $sums)
exit 0
