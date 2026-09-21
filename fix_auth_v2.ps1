$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\auth.js'
$content = Get-Content $path -Raw

# Fix 1: Replace literal \n with actual newline in the exports
$content = $content -replace 'Auth.normalizeRole = normalizeRole;\n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;', "Auth.normalizeRole = normalizeRole;`r`n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;"

# Fix 2: Also handle the case with literal backslash-n
$content = $content -replace 'Auth.normalizeRole = normalizeRole;\\n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;', "Auth.normalizeRole = normalizeRole;`r`n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;"

# Fix 3: Also handle escaped backslash-n
$content = $content -replace 'Auth.normalizeRole = normalizeRole;\\\\n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;', "Auth.normalizeRole = normalizeRole;`r`n  Auth.ACCESS_BY_ROLE = ACCESS_BY_ROLE;"

Set-Content -Path $path -Value $content