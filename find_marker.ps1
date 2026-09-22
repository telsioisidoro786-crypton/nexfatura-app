$content = Get-Content "C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\app.js" -Raw
$idx = $content.IndexOf("TAB BAR")
Write-Host "Index: $idx"
if ($idx -ge 0) {
    Write-Host "Context: $($content.Substring($idx-50, 100))"
}