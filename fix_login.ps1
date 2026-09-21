$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\login.js'
$content = Get-Content $path -Raw

# 1. Remove the duplicate ACCESS_BY_ROLE definition (from "Matriz de acesso" to the closing brace before hideLoginScreen)
$content = $content -replace '(?s)// Matriz de acesso por papel \(3 n\.\\.\\.\)\s+var ACCESS_BY_ROLE = \{.*?\n  \};', ''

# 2. Update Login.canAccess to delegate to Auth.canAccess
$content = $content -replace 'Login.canAccess = function \(viewName\) \{\s+var role = Login.getCurrentRole\(\);\s+if \(!role\) return false;\s+var allowed = ACCESS_BY_ROLE\[role\] \|\| ACCESS_BY_ROLE\.caixista;\s+return allowed.indexOf\(viewName\) !== -1;\s+\};', 'Login.canAccess = function (viewName) {\n    return window.Auth && window.Auth.canAccess ? window.Auth.canAccess(viewName) : false;\n  };'

# 3. Remove Login.ACCESS_BY_ROLE export (keep normalizeRole and ROLE_META)
$content = $content -replace 'Login.ACCESS_BY_ROLE = ACCESS_BY_ROLE;', ''

Set-Content -Path $path -Value $content