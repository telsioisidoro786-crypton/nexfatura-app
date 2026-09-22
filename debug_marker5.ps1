$path = "C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\app.js"
$content = Get-Content $path -Raw

$pattern = "TAB BAR"
$idx = 0
$results = @()
while (($idx = $content.IndexOf($pattern, $idx)) -ge 0) {
    $ctx = $content.Substring($idx, 80)
    $results += "Found at " + $idx + ": " + $ctx
    $idx += $pattern.Length
}

$commentPattern = "// TAB BAR"
$idx = 0
while (($idx = $content.IndexOf($commentPattern, $idx)) -ge 0) {
    $ctx = $content.Substring($idx, 100)
    $results += "Comment at " + $idx + ": " + $ctx
    $idx += $commentPattern.Length
}

$results | Out-File "C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\marker_results.txt" -Encoding UTF8