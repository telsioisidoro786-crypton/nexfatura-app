$raw = "protocol=https`nhost=github.com`n" | git credential fill
$line = $raw | Where-Object { $_ -like 'password=*' } | Select-Object -First 1
$tok = $line.Substring(9).Trim()
$h = @{ Authorization = "Bearer $tok"; Accept = "application/vnd.github+json" }
$r = Invoke-RestMethod -Uri 'https://api.github.com/repos/telsioisidoro786-crypton/nexfatura-desktop/releases/tags/v1.25.0' -Headers $h -TimeoutSec 30
$uploadUrl = ($r.upload_url -replace '\{.*$','') + '?name='
Write-Output ("Upload para: " + $r.html_url)
$dir = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\nexfatura-desktop\dist'
foreach ($a in @('NexFatura Setup 1.25.0.exe','latest.yml','NexFatura Setup 1.25.0.exe.blockmap')) {
  $f = Join-Path $dir $a
  if (-not (Test-Path $f)) { Write-Output ("ausente " + $a); continue }
  & curl.exe -sS --retry 3 --retry-delay 2 -X POST ($uploadUrl + [uri]::EscapeDataString($a)) -H ("Authorization: Bearer " + $tok) -H 'Accept: application/vnd.github+json' -H 'Content-Type: application/octet-stream' --data-binary ('@' + $f) -o NUL
  Write-Output ("upload " + $a + " exit=" + $LASTEXITCODE)
}
