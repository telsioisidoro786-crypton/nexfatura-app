$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\auth.js'
$content = Get-Content $path -Raw

$content = $content -replace 'Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;', "Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;`r`n  Auth.getCurrentRole = getCurrentRole;"

Set-Content -Path $path -Value $content