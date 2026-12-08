# Builds the desktop app: "Main Skills Sim.exe" in the project folder.
#
#   powershell -ExecutionPolicy Bypass -File tools\build-app.ps1
#   powershell -ExecutionPolicy Bypass -File tools\build-app.ps1 -Shortcut    (also put an icon on the desktop)
#
# The program is one file. Beside model-3d it uses that folder, so on this computer a change to the simulator
# needs no new build. Anywhere else it uses the copy of the simulator packed into it here: build again before
# handing it to somebody.
#
# Needs nothing installed: it uses the C# compiler that comes with Windows, and the WebView2 files in
# desktop-app\webview2.
param([switch]$Shortcut, [string]$Out)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$app  = Join-Path $root 'desktop-app'
$wv   = Join-Path $app 'webview2'
$exe  = if ($Out) { $Out } else { Join-Path $root 'Main Skills Sim.exe' }
$csc  = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$zip  = Join-Path ([System.IO.Path]::GetTempPath()) ('main-skills-sim-' + [guid]::NewGuid().ToString('N') + '.zip')

# Everything the page reads. The bundled routes, and the robot's own skills_route.txt, are in robot-copy\static.
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$files = @(Get-ChildItem (Join-Path $root 'model-3d') -Recurse -File | Where-Object { $_.FullName -notlike '*\routes\mine\*' -and $_.Extension -ne '.ps1' })
$files += Get-ChildItem (Join-Path $root 'robot-copy\static') -File
$archive = [System.IO.Compression.ZipFile]::Open($zip, 'Create')
try {
    foreach ($f in $files) {
        $name = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $f.FullName, $name, 'Optimal')
    }
    foreach ($n in 'LICENSE.txt', 'NOTICE.txt') {
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $wv $n), "webview2/$n", 'Optimal')
    }
} finally { $archive.Dispose() }

$options = @(
    '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/warn:4', "/out:$exe",
    "/win32icon:$app\app.ico", "/win32manifest:$app\app.manifest",
    "/reference:$wv\Microsoft.Web.WebView2.Core.dll", "/reference:$wv\Microsoft.Web.WebView2.WinForms.dll",
    '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', '/reference:System.IO.Compression.dll', '/reference:System.Web.Extensions.dll', '/reference:System.Management.dll',
    "/resource:$zip,simulator.zip"
)
foreach ($n in 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader-x64.dll', 'WebView2Loader-x86.dll', 'WebView2Loader-arm64.dll') {
    $options += "/resource:$wv\$n,$n"
}
try {
    & $csc $options (Join-Path $app 'App.cs')
    if ($LASTEXITCODE -ne 0) { Write-Host 'NOT BUILT. If it says the file is in use, close Main Skills Sim and try again.' -ForegroundColor Red; exit 1 }
} finally { Remove-Item $zip -ErrorAction SilentlyContinue }
Write-Host ("Built {0} ({1:N1} MB, {2} simulator files packed)" -f $exe, ((Get-Item $exe).Length / 1MB), $files.Count)

if ($Shortcut) {
    $link = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Main Skills Sim.lnk'
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
    $s.TargetPath = $exe; $s.WorkingDirectory = $root; $s.Description = '47874R BATMAN Skills simulator'
    $s.Save()
    Write-Host "Put an icon on the desktop: $link"
}
