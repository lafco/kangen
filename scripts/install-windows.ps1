# Instala ou atualiza o kangen (servidor local) no Windows, sem instalador.
#
# Baixa o zip da ultima release, extrai em %LOCALAPPDATA%\Programs\kangen e cria
# atalhos no Menu Iniciar e na Area de Trabalho. O banco fica em
# %LOCALAPPDATA%\kangen e nao e tocado por atualizacoes.
#
# Uso rapido:
#   irm https://raw.githubusercontent.com/lafco/kangen/main/scripts/install-windows.ps1 | iex
#
# Opcoes:
#   -Launch     abre o kangen depois de instalar
#   -Autostart  tambem cria o atalho na pasta de inicializacao do Windows
#   -Uninstall  remove atalhos e o programa (mantem os dados)
param(
    [switch]$Launch,
    [switch]$Autostart,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'

# Garante TLS 1.2 no Windows PowerShell 5.1.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$repo = 'lafco/kangen'
$destino = Join-Path $env:LOCALAPPDATA 'Programs\kangen'
$iniciar = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$atalhoIniciar = Join-Path $iniciar 'kangen.lnk'
$areaTrabalho = [Environment]::GetFolderPath('Desktop')
$atalhoDesktop = Join-Path $areaTrabalho 'kangen.lnk'
$autostartDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup'
$atalhoAuto = Join-Path $autostartDir 'kangen.lnk'
$vbs = Join-Path $destino 'kangen.vbs'

function Novo-Atalho($caminho, $alvo) {
    $shell = New-Object -ComObject WScript.Shell
    $atalho = $shell.CreateShortcut($caminho)
    $atalho.TargetPath = 'wscript.exe'
    $atalho.Arguments = "`"$alvo`""
    $atalho.WorkingDirectory = $destino
    $atalho.IconLocation = "$destino\kangen.ico"
    $atalho.Description = 'kangen - agenda, projetos, notas e canvas'
    $atalho.Save()
}

if ($Uninstall) {
    foreach ($atalho in @($atalhoIniciar, $atalhoDesktop, $atalhoAuto)) {
        Remove-Item $atalho -Force -ErrorAction SilentlyContinue
    }
    Get-Process kangen -ErrorAction SilentlyContinue | Stop-Process -Force
    Remove-Item $destino -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "kangen removido. Os dados continuam em $env:LOCALAPPDATA\kangen"
    return
}

Write-Host "Buscando a ultima release do kangen..."
$releases = @(Invoke-RestMethod `
    -Uri "https://api.github.com/repos/$repo/releases?per_page=100" `
    -Headers @{ 'User-Agent' = 'kangen-installer' })

$release = $releases |
    Where-Object { $_.assets.name -like 'kangen-windows-*.zip' } |
    Select-Object -First 1

if (-not $release) {
    throw "Nenhum kangen-windows-*.zip encontrado nas releases. Rode o workflow de release primeiro."
}

$asset = $release.assets |
    Where-Object { $_.name -like 'kangen-windows-*.zip' } |
    Select-Object -First 1

$tmp = Join-Path $env:TEMP $asset.name
Write-Host "Baixando $($release.tag_name) ($($asset.name))..."
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $tmp -UseBasicParsing

# Fecha o kangen em execucao: o .exe travado impede a troca.
Get-Process kangen -ErrorAction SilentlyContinue | Stop-Process -Force

$staging = Join-Path $env:TEMP 'kangen-unzip'
Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
Expand-Archive -Path $tmp -DestinationPath $staging -Force
Remove-Item $tmp -Force -ErrorAction SilentlyContinue

# O zip traz uma pasta kangen-windows-x86_64/ na raiz. Zips antigos (antes de
# 2026-12) vinham com os arquivos soltos: aceita os dois formatos.
$origem = Get-ChildItem $staging -Directory | Select-Object -First 1
$raiz = if ($origem) { $origem.FullName } else { $staging }

New-Item -ItemType Directory -Force -Path $destino | Out-Null
Copy-Item (Join-Path $raiz '*') $destino -Recurse -Force
Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue

if (-not (Test-Path $vbs)) {
    throw "Instalacao incompleta: $vbs nao encontrado."
}

Novo-Atalho $atalhoIniciar $vbs
Novo-Atalho $atalhoDesktop $vbs
if ($Autostart) { Novo-Atalho $atalhoAuto $vbs }

Write-Host "kangen instalado em $destino"
Write-Host "Abra pelo atalho 'kangen' no Menu Iniciar (ou na Area de Trabalho)."
Write-Host "Banco e imagens: $env:LOCALAPPDATA\kangen"

if ($Launch) {
    Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$vbs`""
}
