$raw = "protocol=https`nhost=github.com`n" | git credential fill
$line = $raw | Where-Object { $_ -like 'password=*' } | Select-Object -First 1
$tok = $line.Substring(9).Trim()
$h = @{ Authorization = "Bearer $tok"; Accept = "application/vnd.github+json" }
$r = Invoke-RestMethod -Uri 'https://api.github.com/repos/telsioisidoro786-crypton/nexfatura-desktop/releases/tags/v1.25.0' -Headers $h -TimeoutSec 30
Write-Output ("Release: " + $r.tag_name)
foreach ($a in $r.assets) { Write-Output ("  " + $a.name + " " + [math]::Round($a.size/1MB,2) + " MB") }
