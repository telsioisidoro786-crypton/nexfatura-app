$path = "C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\app.js"
$content = Get-Content $path -Raw
$idx = $content.IndexOf("TAB BAR")
Write-Host "Index: $idx"
if ($idx -ge 0) {
    $ctx = $content.Substring($idx-10, 120)
    Write-Host "Context: $ctx"
}