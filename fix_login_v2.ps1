$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\login.js'
$content = Get-Content $path -Raw

# Strategy: Split into lines, process, join back
$lines = $content -split "`r`n"
$newLines = @()
$inAccessByRole = $false
$braceCount = 0

for ($i = 0; $i -lt $lines.Count; $i++) {
    $line = $lines[$i]
    
    # Detect start of duplicate ACCESS_BY_ROLE
    if ($line -match '// Matriz de acesso por papel') {
        $inAccessByRole = $true
        $braceCount = 0
        continue
    }
    
    if ($inAccessByRole) {
        # Count braces to find end of object
        $braceCount += ($line -replace '[^{]', '').Length
        $braceCount -= ($line -replace '[^}]', '').Length
        
        if ($braceCount -le 0 -and $line -match '^\s*};') {
            $inAccessByRole = $false
            continue
        }
        continue
    }
    
    # Fix Login.canAccess
    if ($line -match 'Login.canAccess = function') {
        $newLines += '  Login.canAccess = function (viewName) {'
        $newLines += '    return window.Auth && window.Auth.canAccess ? window.Auth.canAccess(viewName) : false;'
        $newLines += '  };'
        # Skip the old implementation lines until closing brace
        $skipBrace = 0
        for ($j = $i + 1; $j -lt $lines.Count; $j++) {
            $skipBrace += ($lines[$j] -replace '[^{]', '').Length
            $skipBrace -= ($lines[$j] -replace '[^}]', '').Length
            if ($skipBrace -le 0 -and $lines[$j] -match '^\s*};') {
                $i = $j
                break
            }
        }
        continue
    }
    
    # Remove Login.ACCESS_BY_ROLE export
    if ($line -match 'Login.ACCESS_BY_ROLE = ACCESS_BY_ROLE;') {
        continue
    }
    
    $newLines += $line
}

$newContent = $newLines -join "`r`n"
Set-Content -Path $path -Value $newContent