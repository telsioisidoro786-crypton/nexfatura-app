$raw = "protocol=https`nhost=github.com`n" | git credential fill
$line = $raw | Where-Object { $_ -like 'password=*' } | Select-Object -First 1
$tok = $line.Substring(9).Trim()
$h = @{ Authorization = "Bearer $tok"; Accept = "application/vnd.github+json" }
$relBody = @{
  tag_name = 'v1.21.4'
  name = 'NexFatura Desktop v1.21.4'
  body = 'Sessão mantida após atualização (sem voltar ao login); notificações com identidade NexFatura; verificação de atualizações pelo Electron.'
  draft = $false
  prerelease = $false
} | ConvertTo-Json -Depth 5
try {
  $r = Invoke-RestMethod -Uri 'https://api.github.com/repos/telsioisidoro786-crypton/nexfatura-desktop/releases' -Method Post -Headers $h -Body ([System.Text.Encoding]::UTF8.GetBytes($relBody)) -ContentType 'application/json' -TimeoutSec 30
  $uploadUrl = ($r.upload_url -replace '\{.*$','') + '?name='
  Write-Output ("Release: " + $r.html_url)
  $dir = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\nexfatura-desktop\dist'
  foreach ($a in @('NexFatura Setup 1.21.4.exe','latest.yml','NexFatura Setup 1.21.4.exe.blockmap')) {
    $f = Join-Path $dir $a
    if (-not (Test-Path $f)) { Write-Output ("ausente " + $a); continue }
    & curl.exe -sS -X POST ($uploadUrl + [uri]::EscapeDataString($a)) -H ("Authorization: Bearer " + $tok) -H 'Accept: application/vnd.github+json' -H 'Content-Type: application/octet-stream' --data-binary ('@' + $f) -o NUL
    Write-Output ("upload " + $a + " exit=" + $LASTEXITCODE)
  }
} catch {
  Write-Output ("erro: " + $_.Exception.Message)
  if ($_.ErrorDetails) { Write-Output $_.ErrorDetails.Message }
}
