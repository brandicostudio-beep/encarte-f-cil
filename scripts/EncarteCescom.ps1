$ErrorActionPreference = 'SilentlyContinue'
$projectDir = 'C:\Users\JOAO_VITOR\Documents\projetos\validade'

function Test-LocalPort([int]$port) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect('127.0.0.1', $port, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(200, $false)
        if ($ok) { $client.EndConnect($iar) }
        $client.Close()
        return $ok
    } catch {
        return $false
    }
}

if (-not (Test-LocalPort 7123)) {
    $rembgScript = Join-Path $projectDir 'scripts\rembg_server.py'
    if (Test-Path $rembgScript) {
        Start-Process -FilePath 'python' -ArgumentList "`"$rembgScript`"" -WorkingDirectory $projectDir -WindowStyle Hidden
    }
}

if (-not (Test-LocalPort 8080)) {
    $viteJs = Join-Path $projectDir 'node_modules\vite\bin\vite.js'
    Start-Process -FilePath 'node' -ArgumentList "`"$viteJs`" dev --port 8080 --host 127.0.0.1" -WorkingDirectory $projectDir -WindowStyle Hidden
}

$deadline = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt $deadline) {
    if (Test-LocalPort 8080) { break }
    Start-Sleep -Milliseconds 250
}

$appUrl = 'http://127.0.0.1:8080/encarte-semanal'
$browsers = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
)

$launched = $false
foreach ($b in $browsers) {
    if ($b -and (Test-Path $b)) {
        Start-Process -FilePath $b -ArgumentList "--app=`"$appUrl`""
        $launched = $true
        break
    }
}

if (-not $launched) {
    Start-Process $appUrl
}
