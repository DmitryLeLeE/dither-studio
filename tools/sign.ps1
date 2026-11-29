param(
    [Parameter(Mandatory = $true, ValueFromRemainingArguments = $true)]
    [string[]]$Files
)

$ErrorActionPreference = "Stop"

if (-not $env:DITHER_SIGN_CERT) {
    Write-Host "BLOCKED: DITHER_SIGN_CERT is not set. No signing was performed."
    Write-Host "Set DITHER_SIGN_CERT to a .pfx file and DITHER_SIGN_PASSWORD if needed."
    exit 2
}

$signtool = $env:DITHER_SIGNTOOL
if (-not $signtool) { $signtool = "signtool" }
if (-not (Get-Command $signtool -ErrorAction SilentlyContinue)) {
    throw "signtool not found. Install the Windows SDK or set DITHER_SIGNTOOL."
}

$timestamp = if ($env:DITHER_SIGN_TIMESTAMP) { $env:DITHER_SIGN_TIMESTAMP } else { "http://timestamp.digicert.com" }
$arguments = @("sign", "/fd", "SHA256", "/tr", $timestamp, "/td", "SHA256", "/f", $env:DITHER_SIGN_CERT)
if ($env:DITHER_SIGN_PASSWORD) {
    $arguments += @("/p", $env:DITHER_SIGN_PASSWORD)
}

foreach ($file in $Files) {
    if (-not (Test-Path $file)) { throw "File not found: $file" }
    Write-Host "Signing $file ..."
    & $signtool @arguments $file
    if ($LASTEXITCODE -ne 0) { throw "signtool failed for $file" }
    $signature = Get-AuthenticodeSignature $file
    Write-Host ("Status: {0}; Subject: {1}" -f $signature.Status, $signature.SignerCertificate.Subject)
}
exit 0
