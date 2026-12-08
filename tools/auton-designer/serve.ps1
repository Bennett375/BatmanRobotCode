$ErrorActionPreference = 'Stop'

$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) {
  throw 'Python was not found. Install Python or run: python serve.py'
}

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$url = 'http://localhost:18765/tools/auton-designer/'

Write-Host "Serving the repository at $url"
Write-Host 'Press Ctrl+C to stop the server.'
& $python.Source (Join-Path $PSScriptRoot 'serve.py')
