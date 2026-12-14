$ErrorActionPreference = 'Stop'

$rootDir = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $rootDir 'manifest.json'
$manifest = Get-Content -Raw -Encoding UTF8 $manifestPath | ConvertFrom-Json
$version = $manifest.version

$distDir = Join-Path $rootDir 'dist'
$stagingDir = Join-Path $distDir '_staging'
$zipPath = Join-Path $distDir "works-approval-quickbar-v$version.zip"

if (Test-Path $stagingDir) {
  Remove-Item -Recurse -Force $stagingDir
}
New-Item -ItemType Directory -Force -Path $stagingDir | Out-Null

$includeItems = @(
  'manifest.json',
  'icon.png',
  'popup.html',
  'popup.js',
  'src'
)

foreach ($item in $includeItems) {
  $srcPath = Join-Path $rootDir $item
  if (-not (Test-Path $srcPath)) {
    throw "Required item not found: $item"
  }
  Copy-Item -Recurse -Force $srcPath (Join-Path $stagingDir $item)
}

if (Test-Path $zipPath) {
  Remove-Item -Force $zipPath
}

Compress-Archive -Path (Join-Path $stagingDir '*') -DestinationPath $zipPath -CompressionLevel Optimal
Remove-Item -Recurse -Force $stagingDir

Write-Host "Built: $zipPath"
