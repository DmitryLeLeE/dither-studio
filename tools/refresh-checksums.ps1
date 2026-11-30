param(
    [string]$ReleaseDir,
    [string]$Version
)

# Пересобирает release\SHA256SUMS.txt по всем артефактам в папке.
# Раньше build_release.ps1 и build_installer.ps1 каждый затирал файл одной
# строкой, и после второй сборки в контрольных суммах оставался только установщик.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
if (-not $ReleaseDir) { $ReleaseDir = Join-Path $root "release" }
if (-not (Test-Path $ReleaseDir)) { throw "No release dir: $ReleaseDir" }

$sums = Join-Path $ReleaseDir "SHA256SUMS.txt"
$pattern = if ($Version) { "^DitherStudio-$([regex]::Escape($Version))-.*\.(zip|exe)$" } else { '^DitherStudio-.*\.(zip|exe)$' }
$artifacts = Get-ChildItem -Path $ReleaseDir -File |
    Where-Object { $_.Name -match $pattern } |
    Sort-Object Name

if (-not $artifacts) { throw "No artifacts in $ReleaseDir" }

$lines = foreach ($file in $artifacts) {
    $hash = (Get-FileHash -Algorithm SHA256 $file.FullName).Hash.ToLower()
    "{0}  {1}" -f $hash, $file.Name
}

$lines | Set-Content -Encoding ASCII $sums
Write-Host ("Checksums ({0} files): {1}" -f $artifacts.Count, $sums)
$lines | ForEach-Object { Write-Host ("  " + $_) }
