<#
.SYNOPSIS
    Inspect and optionally remove heavy QA/media artefacts from Git tracking
    so the repository stays compact (well under 100 MB).
.EXAMPLE
    pwsh tools/clean_repo_size.ps1 -DryRun
    pwsh tools/clean_repo_size.ps1 -UntrackHeavyAssets
#>
param(
    [switch]$DryRun,
    [switch]$UntrackHeavyAssets
)

$ErrorActionPreference = "Stop"

Write-Host "=== Top 15 largest blobs in full Git history ===" -ForegroundColor Cyan
git rev-list --objects --all |
    git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize) %(rest)' |
    Select-String '^blob' |
    ForEach-Object {
        $parts = $_.Line -split ' ', 4
        [PSCustomObject]@{
            SizeMB = [math]::Round([int64]$parts[2] / 1MB, 2)
            Path   = $parts[3]
        }
    } |
    Sort-Object SizeMB -Descending |
    Select-Object -First 15 |
    Format-Table -AutoSize

$heavyPaths = @(
    "docs/implementation/w2-s0-baseline",
    "docs/implementation/w2-s1",
    "docs/implementation/w2-s2",
    "docs/implementation/w2-s3",
    "docs/implementation/w2-s4",
    "docs/implementation/w2-s5",
    "docs/implementation/w2-s6",
    "docs/implementation/w2-s6-mobile",
    "docs/implementation/w2-s7",
    "docs/implementation/w2-s8",
    "docs/implementation/w2-shots",
    "docs/launch/video",
    "marketing/launch/gifs"
)

Write-Host "=== Candidate heavy directories in working tree ===" -ForegroundColor Cyan
foreach ($p in $heavyPaths) {
    if (Test-Path $p) {
        $bytes = (Get-ChildItem -Recurse -File $p | Measure-Object -Property Length -Sum).Sum
        $mb = [math]::Round(($bytes / 1MB), 2)
        Write-Host ("  {0,7:N2} MB  {1}" -f $mb, $p)
    }
}

if ($UntrackHeavyAssets -and -not $DryRun) {
    foreach ($p in $heavyPaths) {
        if (Test-Path $p) {
            git rm -r --cached --ignore-unmatch $p
        }
    }
    Write-Host "`nDone. Add removed folders to .gitignore, commit, and run git-filter-repo if you also want to shrink .git history." -ForegroundColor Green
} else {
    Write-Host "`nDry-run only. Re-run with -UntrackHeavyAssets to untrack these folders from Git (files stay on disk)." -ForegroundColor Yellow
}
