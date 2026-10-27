# Instala ou atualiza o app desktop do kangen no Windows.
#
# Uso rapido (instala em silencio):
#   irm https://raw.githubusercontent.com/lafco/kangen/main/scripts/install-windows.ps1 | iex
#
# Uso com o instalador visivel:
#   irm https://raw.githubusercontent.com/lafco/kangen/main/scripts/install-windows.ps1 -OutFile "$env:TEMP\install-kangen.ps1"
#   powershell -ExecutionPolicy Bypass -File "$env:TEMP\install-kangen.ps1" -Interactive
#
# Opcoes:
#   -Interactive  mostra o instalador em vez de instalar em silencio
#   -Launch       abre o app depois de instalar
param(
    [switch]$Interactive,
    [switch]$Launch
)

$ErrorActionPreference = 'Stop'

# Garante TLS 1.2 no Windows PowerShell 5.1.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$repo = 'lafco/kangen'

Write-Host "Buscando a ultima release do kangen..."
# Lista as releases (mais recentes primeiro) e pega a primeira que tenha o
# instalador do Windows. Assim releases mobile (Android/iOS) não atrapalham.
$releases = @(Invoke-RestMethod `
    -Uri "https://api.github.com/repos/$repo/releases?per_page=100" `
    -Headers @{ 'User-Agent' = 'kangen-installer' })

$release = $releases |
    Where-Object { $_.assets.name -like '*-setup.exe' } |
    Select-Object -First 1

$asset = $release.assets |
    Where-Object { $_.name -like '*-setup.exe' } |
    Select-Object -First 1

if (-not $asset) {
    throw "Nenhum instalador *-setup.exe encontrado. Rode o workflow 'Windows app' no GitHub Actions primeiro."
}

$tmp = Join-Path $env:TEMP $asset.name
Write-Host "Baixando $($release.tag_name) ($($asset.name))..."
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $tmp -UseBasicParsing

Write-Host "Instalando..."
$installed = Test-Path (Join-Path $env:LOCALAPPDATA 'kangen')
if ($Interactive) {
    $proc = Start-Process -FilePath $tmp -Wait -PassThru
} else {
    $installArgs = if ($installed) { @('/S', '/UPDATE') } else { @('/S') }
    $proc = Start-Process -FilePath $tmp -ArgumentList $installArgs -Wait -PassThru
}
Remove-Item $tmp -Force -ErrorAction SilentlyContinue

if ($proc.ExitCode -ne 0) {
    throw "O instalador retornou o codigo $($proc.ExitCode)."
}

$installDir = Join-Path $env:LOCALAPPDATA 'kangen'
$exe = Get-ChildItem -Path $installDir -Filter '*.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ne 'uninstall.exe' } |
    Select-Object -First 1

if ($exe) {
    Write-Host "kangen instalado em $($exe.FullName)"
} else {
    Write-Host "kangen instalado. Procure por 'kangen' no menu Iniciar."
}

if ($Launch -and $exe) {
    Start-Process -FilePath $exe.FullName
}
