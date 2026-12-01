# Instala ou atualiza o kangen (servidor local) no Windows, sem instalador.
#
# Baixa o zip da ultima release, extrai em %LOCALAPPDATA%\Programs\kangen e cria
# atalhos no Menu Iniciar e na Area de Trabalho. O banco fica em
# %LOCALAPPDATA%\kangen e nao e tocado pela troca de arquivos: antes de copiar o
# programa novo o script guarda uma copia do banco em
# backups\pre-atualizacao-<data>.
#
# Rodar o mesmo comando de novo atualiza: fecha o kangen em execucao, confere o
# pacote, troca o programa, mostra a versao antes e depois. Os dados ficam.
#
# Uso rapido:
#   irm https://raw.githubusercontent.com/lafco/kangen/main/scripts/install-windows.ps1 | iex
#
# Opcoes:
#   -Launch     abre o kangen depois de instalar
#   -Autostart  tambem cria o atalho na pasta de inicializacao do Windows
#   -Uninstall  remove atalhos e o programa (mantem os dados)
#   -Fonte DIR  instala a partir de uma pasta ja descompactada (zip que chegou
#               por e-mail ou pendrive), sem baixar nada
param(
    [switch]$Launch,
    [switch]$Autostart,
    [switch]$Uninstall,
    [string]$Fonte
)

$ErrorActionPreference = 'Stop'

# Garante TLS 1.2 no Windows PowerShell 5.1.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$repo = 'lafco/kangen'
$destino = Join-Path $env:LOCALAPPDATA 'Programs\kangen'
$dados = Join-Path $env:LOCALAPPDATA 'kangen'
$backups = Join-Path $dados 'backups'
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

# Versao que o binario informa (`kangen 0.4.0 (release)`), ou $null.
function Versao-De($exe) {
    if (-not (Test-Path $exe)) { return $null }
    try {
        return ((& $exe --version) 2>$null) -join ' '
    } catch {
        return $null
    }
}

# Fecha o kangen e espera o .exe ser liberado: o Windows mantem o arquivo
# travado por alguns instantes depois do Stop-Process, e a copia falharia.
function Fechar-Kangen {
    $processos = @(Get-Process kangen -ErrorAction SilentlyContinue)
    if ($processos.Count -eq 0) { return }
    Write-Host "Fechando o kangen em execucao..."
    $processos | Stop-Process -Force -ErrorAction SilentlyContinue
    $limite = (Get-Date).AddSeconds(15)
    while ((Get-Date) -lt $limite) {
        if (-not (Get-Process kangen -ErrorAction SilentlyContinue)) { return }
        Start-Sleep -Milliseconds 200
    }
    throw 'O kangen nao fechou. Feche pelo Gerenciador de Tarefas e rode de novo.'
}

# Copia o banco antes da troca (o app novo aplica migracoes no primeiro start).
function Copiar-Banco {
    $db = Join-Path $dados 'kangen.db'
    if (-not (Test-Path $db)) { return $null }

    $pasta = Join-Path $backups ("pre-atualizacao-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    New-Item -ItemType Directory -Force -Path $pasta | Out-Null
    # Banco em modo WAL: o .db sozinho pode nao ter as ultimas gravacoes.
    foreach ($sufixo in @('', '-wal', '-shm')) {
        $origem = "$db$sufixo"
        if (Test-Path $origem) {
            Copy-Item $origem (Join-Path $pasta "kangen.db$sufixo") -Force
        }
    }

    # Esta copia nao entra na poda dos 14 backups diarios (nome diferente):
    # mantem as 3 ultimas atualizacoes.
    Get-ChildItem $backups -Directory -Filter 'pre-atualizacao-*' -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending |
        Select-Object -Skip 3 |
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

    return $pasta
}

if ($Uninstall) {
    foreach ($atalho in @($atalhoIniciar, $atalhoDesktop, $atalhoAuto)) {
        Remove-Item $atalho -Force -ErrorAction SilentlyContinue
    }
    Get-Process kangen -ErrorAction SilentlyContinue | Stop-Process -Force
    Remove-Item $destino -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "kangen removido. Os dados continuam em $dados"
    return
}

if ($Fonte) {
    if (-not (Test-Path $Fonte)) { throw "Fonte nao encontrada: $Fonte" }
    $raiz = (Resolve-Path $Fonte).Path
    Write-Host "Instalando a partir de $raiz"
} else {
    Write-Host "Buscando a ultima release do kangen..."
    $resposta = Invoke-RestMethod `
        -Uri "https://api.github.com/repos/$repo/releases?per_page=100" `
        -Headers @{ 'User-Agent' = 'kangen-installer' }
    # Windows PowerShell 5.1 devolve a lista enumerada; o PowerShell 7 devolve
    # tudo como um item so. Normaliza para uma lista simples nos dois.
    $releases = @($resposta)
    if ($releases.Count -eq 1 -and $releases[0] -is [array]) { $releases = @($releases[0]) }

    $release = $releases |
        Where-Object { @($_.assets | Where-Object { $_.name -like 'kangen-windows-*.zip' }).Count -gt 0 } |
        Select-Object -First 1

    if (-not $release) {
        throw 'Nenhum kangen-windows-*.zip encontrado nas releases. Rode o workflow de release primeiro.'
    }

    $asset = @($release.assets | Where-Object { $_.name -like 'kangen-windows-*.zip' })[0]

    $tmp = Join-Path $env:TEMP $asset.name
    Write-Host "Baixando $($release.tag_name) ($($asset.name))..."
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $tmp -UseBasicParsing

    $staging = Join-Path $env:TEMP 'kangen-unzip'
    Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
    Expand-Archive -Path $tmp -DestinationPath $staging -Force
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue

    # O zip traz uma pasta kangen-windows-x86_64/ na raiz. Zips antigos (antes
    # de 2026-12) vinham com os arquivos soltos: aceita os dois formatos.
    $origem = Get-ChildItem $staging -Directory | Select-Object -First 1
    $raiz = if ($origem) { $origem.FullName } else { $staging }
}

# Confere o pacote ANTES de mexer na instalacao: zip truncado nao pode deixar o
# app pela metade (nem apagar o que ja esta instalado).
foreach ($arquivo in @('kangen.exe', 'kangen.vbs', 'kangen.bat')) {
    if (-not (Test-Path (Join-Path $raiz $arquivo))) {
        throw "Pacote incompleto: $arquivo nao veio no zip. A instalacao atual nao foi alterada."
    }
}

$versaoAntes = Versao-De (Join-Path $destino 'kangen.exe')

Fechar-Kangen
$copiaDoBanco = Copiar-Banco

New-Item -ItemType Directory -Force -Path $destino | Out-Null
Copy-Item (Join-Path $raiz '*') $destino -Recurse -Force
# `$staging` só existe no caminho de download; com -Fonte não há o que limpar.
if ($staging) { Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue }

$versaoDepois = Versao-De (Join-Path $destino 'kangen.exe')
if (-not $versaoDepois) {
    throw "O kangen em $destino nao respondeu a --version. Rode o instalador de novo."
}

Novo-Atalho $atalhoIniciar $vbs
Novo-Atalho $atalhoDesktop $vbs
if ($Autostart) { Novo-Atalho $atalhoAuto $vbs }

if ($versaoAntes) {
    Write-Host "kangen atualizado: $versaoAntes -> $versaoDepois"
} else {
    Write-Host "kangen instalado: $versaoDepois"
}
Write-Host "Programa: $destino"
Write-Host "Banco e imagens: $dados"
if ($copiaDoBanco) { Write-Host "Copia do banco antes da troca: $copiaDoBanco" }
Write-Host "Abra pelo atalho 'kangen' no Menu Iniciar (ou na Area de Trabalho)."

if ($Launch) {
    Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$vbs`""
}
