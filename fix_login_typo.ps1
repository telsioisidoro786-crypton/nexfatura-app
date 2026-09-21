$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\login.js'
$content = Get-Content $path -Raw
$content = $content -replace 'document\.queryquerSelector', 'document.querySelector'
Set-Content -Path $path -Value $content