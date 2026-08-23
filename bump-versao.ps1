# bump-versao.ps1 - NexFatura v1.5
# Sobe a versao em simultaneo nos 4 lugares que tem de estar sincronizados
# (ver vault: [[Sistema OTA]] e [[Build e Distribuicao]]):
#   1. package.json  -> "version"
#   2. config.xml    -> widget version="X.Y.Z"
#   3. www/js/app.js -> App.updateConfig.version + versionCode
#   4. versionCode   = MAJOR*10000 + MINOR*100 + PATCH (calculado aqui)
#
# NOTA TECNICA (licao de 23/08/2026): este script le e grava bytes UTF-8
# diretamente via [System.IO.File] - Get-Content/Set-Content do PowerShell 5.1
# corrompe acentos em ficheiros UTF-8 sem BOM. Substituicoes usam ${1}/${2}
# porque "$19" seria interpretado como grupo 19 da regex.
#
# Uso:
#   .\bump-versao.ps1              # bump de PATCH (1.4.1 -> 1.4.2)
#   .\bump-versao.ps1 -Minor       # bump de MINOR (1.4.1 -> 1.5.0)
#   .\bump-versao.ps1 -Major       # bump de MAJOR (1.4.1 -> 2.0.0)
#   .\bump-versao.ps1 -Set 1.6.0   # definir explicitamente
param(
  [switch]$Minor,
  [switch]$Major,
  [string]$Set
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

function Read-TextUtf8([string]$path) {
  return [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
}
function Write-TextUtf8NoBom([string]$path, [string]$content) {
  [System.IO.File]::WriteAllText($path, $content, [System.Text.UTF8Encoding]::new($false))
}

# --- determinar nova versao ---
$pkgPath = "$root\package.json"
$pkgRaw = Read-TextUtf8 $pkgPath
$pkg = $pkgRaw | ConvertFrom-Json
$current = [version]$pkg.version

if ($Set) {
  if ($Set -notmatch '^\d+\.\d+\.\d+$') { throw "Versao invalida: '$Set' (use X.Y.Z)" }
  $new = [version]$Set
} elseif ($Major) {
  $new = [version]::new($current.Major + 1, 0, 0)
} elseif ($Minor) {
  $new = [version]::new($current.Major, $current.Minor + 1, 0)
} else {
  $new = [version]::new($current.Major, $current.Minor, $current.Build + 1)
}

$vs = "{0}.{1}.{2}" -f $new.Major, $new.Minor, $new.Build
$vc = $new.Major * 10000 + $new.Minor * 100 + $new.Build

Write-Host "NexFatura: $current -> $vs (versionCode $vc)" -ForegroundColor Cyan

# --- 1. package.json ---
$pkgRaw = $pkgRaw -replace '"version":\s*"[^"]+"', "`"version`": `"$vs`""
Write-TextUtf8NoBom $pkgPath $pkgRaw

# --- 2. config.xml ---
$configPath = "$root\config.xml"
$configXml = Read-TextUtf8 $configPath
$configXml = $configXml -replace '(<widget[^>]*?version=")[^"]+(")', "`${1}$vs`${2}"
Write-TextUtf8NoBom $configPath $configXml

# --- 3. app.js (version + versionCode) ---
$appPath = "$root\www\js\app.js"
$appJs = Read-TextUtf8 $appPath
$appJs = $appJs -replace "(version:\s*')[^']+(')", "`${1}$vs`${2}"
$appJs = $appJs -replace "(versionCode:\s*)\d+", "`${1}$vc"
Write-TextUtf8NoBom $appPath $appJs

Write-Host ""
Write-Host "Atualizados: package.json · config.xml · www/js/app.js" -ForegroundColor Green

# --- verificacao automatica (nunca mais confiar às cegas) ---
$okPkg = (Read-TextUtf8 $pkgPath) -match "`"version`": `"$vs`""
$okCfg = ((Read-TextUtf8 $configPath) | Select-String -SimpleMatch "widget id=`"com.minipdv.app`" version=`"$vs`"") -ne $null
$okApp = ((Read-TextUtf8 $appPath) -match "versionCode:\s*$vc")
if (-not ($okPkg -and $okCfg -and $okApp)) {
  Write-Host "ERRO: verificacao pos-edicao falhou! Verifique os ficheiros." -ForegroundColor Red
  exit 1
}
Write-Host "Verificacao: as 3 alteracoes estao no sitio." -ForegroundColor Green
Write-Host ""
Write-Host "Proximos passos (checklist OTA - ver vault [[Sistema OTA]]):" -ForegroundColor Yellow
Write-Host "  1. cordova build android --release -- --packageType=apk"
Write-Host "  2. Copiar APK para ota-publish/apks/"
Write-Host "  3. Atualizar ota-publish/update.json:"
Write-Host "     versionCode: $vc · fileSize · sha256 (Get-FileHash -Algorithm SHA256) · changelog[]"
Write-Host "  4. Publicar no repo GitHub Pages 'nexfatura-updates'"
