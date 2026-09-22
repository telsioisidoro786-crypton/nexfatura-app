$path = "C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\app.js"
$content = Get-Content $path -Raw

# Find all occurrences of "TAB BAR"
$pattern = "TAB BAR"
$idx = 0
while (($idx = $content.IndexOf($pattern, $idx)) -ge 0) {
    Write-Host "Found at $idx: $($content.Substring($idx, 80))"
    $idx += $pattern.Length
}

# Also check for the exact comment line
$commentPattern = "// TAB BAR"
$idx = 0
while (($idx = $content.IndexOf($commentPattern, $idx)) -ge 0) {
    Write-Host "Comment at $idx: $($content.Substring($idx, 100))"
    $idx += $commentPattern.Length
}