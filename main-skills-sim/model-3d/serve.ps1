# Tiny file server for the simulator (no Node / Python needed).
# Serves the PROJECT folder so the simulator can also read the shared route file, and saves the routes built in
# the simulator's route editor into model-3d\routes\mine (see Invoke-RouteApi below). It only answers this computer.
# Usage:  powershell -ExecutionPolicy Bypass -File model-3d\serve.ps1 [-Port 8123]
# Then open http://localhost:8123/model-3d/
# Or just double-click "Start simulator.cmd" in the project folder (it passes -Open).
param([int]$Port = 8123, [switch]$Open)
$ErrorActionPreference = 'Stop'
$page = "http://localhost:$Port/model-3d/"
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'
  '.jpeg' = 'image/jpeg'; '.svg' = 'image/svg+xml'; '.wasm' = 'application/wasm'; '.txt' = 'text/plain; charset=utf-8'
  '.md' = 'text/plain; charset=utf-8'; '.ico' = 'image/x-icon'
}
# Routes built in the simulator's route editor are saved here, one JSON file each. This is the only folder the
# server ever writes to, and only through the three /api/routes addresses below.
$routesDir = Join-Path $root 'model-3d\routes\mine'
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Send-Json($res, $obj, [int]$code = 200) {
  $bytes = $utf8.GetBytes((ConvertTo-Json -InputObject $obj -Compress -Depth 4))
  $res.StatusCode = $code
  $res.ContentType = 'application/json; charset=utf-8'
  $res.Headers['Cache-Control'] = 'no-store'
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}
# GET  /api/routes                    the saved routes: { ok, routes: [{ slug, name }] }
# POST /api/routes/save?name=SLUG     body = canonical JSON; writes model-3d\routes\mine\SLUG.auton.json
# POST /api/routes/delete?name=SLUG   removes that route (including any legacy .txt file)
# A SLUG is 1 to 40 of a-z, 0-9 and "-", so it can never name a file outside that folder. Changes are only
# taken from this simulator's own page (the Origin header), not from another web site open in the browser.
function Invoke-RouteApi($ctx, [string]$rel) {
  $req = $ctx.Request; $res = $ctx.Response
  if ($rel -eq 'api/routes' -and $req.HttpMethod -eq 'GET') {
    $list = @()
    if (Test-Path $routesDir) {
      $seen = @{}
      foreach ($f in (Get-ChildItem $routesDir -File | Where-Object { $_.Name -match '\.auton\.json$' -or $_.Extension -eq '.txt' } | Sort-Object Name)) {
        $slug = $f.BaseName -replace '\.auton$', ''
        if ($seen.ContainsKey($slug)) { continue }
        $seen[$slug] = $true
        $name = $slug
        if ($f.Name -match '\.auton\.json$') {
          try {
            $routine = Get-Content -LiteralPath $f.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($routine.name -is [string] -and $routine.name.Trim()) { $name = $routine.name.Trim() }
          } catch {
            $name = "$slug (invalid JSON)"
          }
        } else {
          $first = [string](Get-Content -LiteralPath $f.FullName -TotalCount 1 -Encoding UTF8)
          if ($first -match '^# ROUTE "(.+)"') { $name = $Matches[1] }
        }
        $list += @{ slug = $slug; name = $name }
      }
    }
    Send-Json $res @{ ok = $true; routes = $list }
    return
  }
  if ($req.HttpMethod -ne 'POST' -or ($rel -ne 'api/routes/save' -and $rel -ne 'api/routes/delete')) { Send-Json $res @{ ok = $false; error = 'no such address' } 404; return }
  if ($req.Headers['Origin'] -ne "http://localhost:$Port") { Send-Json $res @{ ok = $false; error = 'not from the simulator page' } 403; return }
  $slug = [string]$req.QueryString['name']
  if ($slug -notmatch '^[a-z0-9][a-z0-9-]{0,39}$') { Send-Json $res @{ ok = $false; error = 'the name must be 1 to 40 letters, digits or dashes' } 400; return }
  $file = Join-Path $routesDir "$slug.auton.json"
  if ($rel -eq 'api/routes/delete') {
    if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
    $legacyFile = Join-Path $routesDir "$slug.txt"
    if (Test-Path -LiteralPath $legacyFile -PathType Leaf) { Remove-Item -LiteralPath $legacyFile }
    Send-Json $res @{ ok = $true }
    return
  }
  if ($req.ContentLength64 -gt 400000) { Send-Json $res @{ ok = $false; error = 'the route is too long' } 413; return }
  $reader = New-Object System.IO.StreamReader($req.InputStream, $utf8)
  $text = $reader.ReadToEnd(); $reader.Dispose()
  if ($text.Length -lt 1 -or $text.Length -gt 400000) { Send-Json $res @{ ok = $false; error = 'the route is empty or too long' } 400; return }
  if (-not (Test-Path $routesDir)) { New-Item -ItemType Directory -Path $routesDir | Out-Null }
  [System.IO.File]::WriteAllText($file, $text, $utf8)
  Send-Json $res @{ ok = $true; file = "model-3d/routes/mine/$slug.auton.json" }
}
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try {
  $listener.Start()
} catch {
  # The port is taken: almost always because the server is already running in another window.
  Write-Host "Port $Port is already in use, so the simulator is probably already running."
  if ($Open) { Write-Host "Opening $page"; Start-Process $page }
  exit 2
}
Write-Host "Simulator is running at $page"
Write-Host "Leave this window open while you use it. Close the window (or press Ctrl+C) to stop."
if ($Open) { Start-Process $page }
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $rel = [System.Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if ($rel -eq '') { $res.Redirect('/model-3d/'); $res.Close(); continue }
      if ($rel -like 'api/*') { Invoke-RouteApi $ctx $rel; continue }
      $path = [System.IO.Path]::GetFullPath((Join-Path $root $rel))
      if (-not $path.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) { $res.StatusCode = 403; $res.Close(); continue }
      if (Test-Path $path -PathType Container) {
        if (-not $ctx.Request.Url.AbsolutePath.EndsWith('/')) { $res.Redirect($ctx.Request.Url.AbsolutePath + '/'); $res.Close(); continue }
        $path = Join-Path $path 'index.html'
      }
      # A route saved as text by an older version is asked for by its .auton.json name; hand out the text file.
      if (-not (Test-Path $path -PathType Leaf) -and $path -like (Join-Path $routesDir '*.auton.json')) {
        $legacy = $path -replace '\.auton\.json$', '.txt'
        if (Test-Path $legacy -PathType Leaf) { $path = $legacy }
      }
      if (Test-Path $path -PathType Leaf) {
        $bytes = [System.IO.File]::ReadAllBytes($path)
        $ext = [System.IO.Path]::GetExtension($path).ToLowerInvariant()
        $ct = $mime[$ext]; if (-not $ct) { $ct = 'application/octet-stream' }
        $res.ContentType = $ct
        $res.Headers['Cache-Control'] = 'no-store'
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $res.StatusCode = 404
        $msg = [System.Text.Encoding]::UTF8.GetBytes("404 $rel")
        $res.OutputStream.Write($msg, 0, $msg.Length)
      }
    } catch {
      try { $res.StatusCode = 500 } catch {}
    } finally {
      try { $res.Close() } catch {}
    }
  }
} finally {
  $listener.Stop()
}
