param(
    [string]$IndexUrl = "",
    [string]$Python = "py -3.11"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

if (-not (Test-Path ".venv\Scripts\python.exe")) {
    Write-Host "Creating virtual environment .venv ..."
    $created = $false
    if (Get-Command py -ErrorAction SilentlyContinue) {
        & py -3.11 -m venv .venv
        $created = ($LASTEXITCODE -eq 0)
    }
    if (-not $created) {
        & python -m venv .venv
    }
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path ".venv\Scripts\python.exe")) {
        throw "Cannot create venv. Install Python 3.11 and retry."
    }
}

$pythonExe = Join-Path $root ".venv\Scripts\python.exe"
$pipArgs = @("-m", "pip", "install", "--disable-pip-version-check", "-r", "requirements.txt")
if ($IndexUrl -ne "") {
    $pipArgs += @("--index-url", $IndexUrl, "--trusted-host", ([Uri]$IndexUrl).Host)
}
Write-Host "Installing dependencies into .venv ..."
& $pythonExe @pipArgs
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Install failed. If pypi.org is unreachable, retry with a mirror:" -ForegroundColor Yellow
    Write-Host "  powershell -ExecutionPolicy Bypass -File .\setup.ps1 -IndexUrl https://mirrors.aliyun.com/pypi/simple/"
    exit 1
}

Write-Host "Verifying imports ..."
& $pythonExe -c "import numpy, PIL, numba, PySide6, pytest, psutil; print('OK: numpy', numpy.__version__, '| PySide6', PySide6.__version__, '| numba', numba.__version__)"
if ($LASTEXITCODE -ne 0) { throw "Dependency check failed." }

Write-Host ""
Write-Host "Done. Run the application with: .\run.bat"
