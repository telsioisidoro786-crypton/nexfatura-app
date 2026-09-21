$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\auth.js'
$content = Get-Content $path -Raw
$content = $content -replace "Auth.normalizeRole = normalizeRole;`r`n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;", "Auth.normalizeRole = normalizeRole;`r`n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;"
$content = $content -replace "Auth.normalizeRole = normalizeRole;\n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;", "Auth.normalizeRole = normalizeRole;\n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;"
Set-Content -Path $path -Value $content