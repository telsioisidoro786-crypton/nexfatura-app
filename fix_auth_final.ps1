$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\auth.js'
$content = Get-Content $path -Raw

# Fix the literal \n in the exports section
$content = $content -replace 'Auth.normalizeRole = normalizeRole;\n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;', "Auth.normalizeRole = normalizeRole;`r`n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;"
$content = $content -replace 'Auth.normalizeRole = normalizeRole;`r`n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;', "Auth.normalizeRole = normalizeRole;`r`n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;"

Set-Content -Path $path -Value $content