$content = Get-Content "C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\app.js" -Raw
$patterns = @("TAB BAR", "createListPager", "MORE_TAB_VIEWS", "closeTabSubmenu")
foreach ($p in $patterns) {
    $idx = $content.IndexOf($p)
    if ($idx -ge 0) {
        $ctx = $content.Substring($idx, 80)
        Write-Host "Found " + $p + " at " + $idx + ": " + $ctx
    } else {
        Write-Host $p + " NOT FOUND"
    }
}