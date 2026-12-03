$ErrorActionPreference = 'Stop'

$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) {
  throw 'Python was not found. Install Python or run: python -m http.server 18765 --bind 127.0.0.1'
}

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$url = 'http://localhost:18765/tools/auton-designer/'

Write-Host "Serving the repository at $url"
Write-Host 'Press Ctrl+C to stop the server.'
& $python.Source -m http.server 18765 --bind 127.0.0.1 --directory $repositoryRoot
