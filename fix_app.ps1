$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\app.js'
$content = Get-Content $path -Raw

$content = $content -replace "window\.Login && typeof window\.Login\.canAccess === 'function'", "window.Auth && typeof window.Auth.canAccess === 'function'"
$content = $content -replace "window\.Login\.canAccess\(viewName\)", "window.Auth.canAccess(viewName)"
$content = $content -replace "window\.Login\.getCurrentRole\(\)", "window.Auth.getCurrentRole ? window.Auth.getCurrentRole() : (window.Login.getCurrentRole ? window.Login.getCurrentRole() : null)"

Set-Content -Path $path -Value $content