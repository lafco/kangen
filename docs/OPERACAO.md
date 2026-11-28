# Operação e acesso remoto

Documento de referência do estado atual do kangen: como subir, como acessar de
outras máquinas e o que ainda falta automatizar (backup/manutenção).

> Atualizado em 2026-10-17.

## Visão geral

```
[Windows / celular / outro PC]
        │  HTTPS via tailnet
        ▼
   tailscale serve
        │
        ▼
127.0.0.1:8787  ──  kangen-server (API REST + WebSocket + SPA)
        │
        ▼
banco SQLite (um arquivo em data/)
```

O mesmo processo Rust serve a API, o WebSocket e o SPA. O servidor escuta
**apenas em loopback**; o acesso externo é feito pelo `tailscale serve`, que
termina o TLS e encaminha para `127.0.0.1`.

O banco é um arquivo (`DATABASE_URL`), não um serviço: backup é copiar o
arquivo (`VACUUM INTO`), e não existe mais daemon para cuidar.

## Estado atual

| Item | Situação |
|---|---|
| Backend release | `target/release/kangen-server` compilado |
| Frontend (SPA) | `frontend/dist` no disco, ou embutida (`--features embed`) |
| Banco | SQLite, arquivo apontado por `DATABASE_URL` |
| Serviço | `kangen-server.service` (systemd de usuário), `enabled` + `active` |
| Linger | habilitado (`Linger=yes`) — roda sem sessão aberta e sobe no boot |
| Acesso local | `http://127.0.0.1:8787` |
| Acesso remoto | `tailscale serve` → `https://daily.taildfed10.ts.net` (só tailnet) |
| App desktop (Tauri) | compilado (debug) + atalho `.desktop` instalado |
| App desktop (Windows) | instalador NSIS via workflow `Windows app` + `scripts/install-windows.ps1` |
| Backup / manutenção | scripts prontos; **timers ainda não habilitados** |
| `APP_TOKEN` | não definido (ok para tailnet; rever se usar Funnel) |

## Subir / atualizar

Depois de mudar código (frontend ou backend):

```sh
scripts/update-all.sh   # build + restart + verificação + resumo dos aparelhos
```

Equivalentes manuais:

```sh
scripts/build.sh --release
systemctl --user restart kangen-server
```

Conferir:

```sh
systemctl --user status kangen-server
ss -ltnp | grep 8787
curl -I http://127.0.0.1:8787
```

O `.env` da raiz é lido pelo serviço via `EnvironmentFile`. Se mudar
`BIND_ADDR`, `DATABASE_URL` ou `APP_TOKEN`, reinicie o serviço.

### Desenvolvimento x produção

Produção é uma coisa só: banco `lafco`, porta `8787`, binário `release` sob o
`kangen-server.service`. Rodar o código em desenvolvimento usa **o mesmo banco**
(decisão do dono: uma base só, sem banco de teste para sincronizar), mas em
**outra porta** — um `cargo run` na 8787 derruba o serviço e, pior, o app passa
a servir o binário de debug no lugar do de produção:

```sh
# desenvolvimento, no mesmo banco de produção, sem derrubar o serviço
BIND_ADDR=127.0.0.1:8788 cargo run -p kangen-server
```

Duas consequências de trabalhar assim, ambas aceitas:

- as migrações da árvore em desenvolvimento são aplicadas no banco real assim
  que o servidor de debug sobe;
- o SPA servido em 8788 é o de `frontend/dist`, o mesmo de produção (rode
  `scripts/build.sh` antes se quiser ver o front novo).

Como o banco é único, rode `scripts/backup.sh` antes de mexer em schema ou em
dados em massa. O servidor de debug avisa no boot se tentar a porta de produção.

Para conferir quem está atendendo a porta de produção:

```sh
ss -ltnp | grep 8787            # deve ser target/release/kangen-server
systemctl --user is-active kangen-server
```

### Primeira instalação do serviço (referência)

```sh
mkdir -p ~/.config/systemd/user
cp deploy/kangen-server.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now kangen-server
loginctl enable-linger "$USER"
```

## Comandos do dia a dia

```sh
systemctl --user status kangen-server     # estado
systemctl --user restart kangen-server    # reiniciar
systemctl --user stop kangen-server       # parar
journalctl --user -u kangen-server -f     # logs ao vivo
```

## Acesso de outras máquinas

### Com Tailscale (recomendado, privado)

O `tailscale serve` já está configurado:

```sh
tailscale serve status
# https://daily.taildfed10.ts.net (tailnet only)
# |-- / proxy http://127.0.0.1:8787
```

Qualquer dispositivo logado **no mesmo tailnet** acessa:

```
https://daily.taildfed10.ts.net
```

Use sempre `https` e o nome do MagicDNS — o certificado é emitido para ele e o
servidor só escuta em loopback.

#### Windows (passo a passo)

1. Instalar: `winget install -e --id Tailscale.Tailscale` (ou o `.msi` em
   <https://tailscale.com/download/windows>).
2. Abrir o app na bandeja e clicar em **Log in** com **a mesma conta** deste
   tailnet (`taildfed10.ts.net`).
3. Confirmar que o PC aparece em `tailscale status` nesta máquina.
4. Abrir `https://daily.taildfed10.ts.net` no navegador.

Não é preciso abrir porta nem mexer no firewall: o tráfego vai pelo túnel até o
`tailscale serve`.

Desfazer o Serve, se necessário: `tailscale serve reset`.

### Sem Tailscale — Funnel (público na internet)

```sh
tailscale funnel --bg http://127.0.0.1:8787
tailscale funnel status
```

Aí qualquer navegador acessa `https://daily.taildfed10.ts.net`, sem instalar
nada. Na primeira vez pode ser preciso habilitar o Funnel no console
(`https://login.tailscale.com/admin`).

> **Atenção:** o Funnel expõe o app publicamente. Com `APP_TOKEN` vazio, qualquer
> pessoa com a URL lê e edita os dados. Se for usar Funnel, defina
> `APP_TOKEN` no `.env` e rode `scripts/build.sh --release` (o script espelha
> `APP_TOKEN` em `VITE_APP_TOKEN`). Ainda assim o token fica embutido no bundle
> do SPA — é barreira contra acesso casual, não autenticação forte.
> Para desligar: `tailscale funnel reset`.

### Sem Tailscale — rede local

No `.env`:

```sh
BIND_ADDR=0.0.0.0:8787
```

Reinicie o serviço e libere a porta no firewall do NixOS:

```nix
networking.firewall.allowedTCPPorts = [ 8787 ];
```

```sh
sudo nixos-rebuild switch
systemctl --user restart kangen-server
```

No outro PC: `http://192.168.0.72:8787` (mesma rede, sem HTTPS).

## App desktop (Tauri)

O shell Tauri abre uma janela nativa apontando para o SPA servido pelo backend.
O endereço pode ser trocado em tempo de execução com `KANGEN_URL`. O padrão de
compilação é `http://127.0.0.1:8787`, exceto no build do Windows, que define
`KANGEN_URL` em tempo de compilação para a URL do Tailscale.

### Janela

- Abre centralizada em **1546×968**, com mínimo de **800×600**. Em monitores
  menores, o tamanho é limitado a ~92% da tela. Para mudar, ajuste
  `DEFAULT_WIDTH`, `DEFAULT_HEIGHT`, `MIN_WIDTH` e `MIN_HEIGHT` em
  `frontend/src-tauri/src/main.rs` e recompile.
- Em Wayland a **posição global** da janela é controlada pelo compositor: o app
  não consegue lê-la nem defini-la. Por isso o padrão é nascer centralizado
  (comportamento do GNOME). Para fixar uma posição exata seria preciso rodar o
  app via XWayland (`GDK_BACKEND=x11`) e usar `.position(x, y)`.
- No Linux, sem a barra de título do GNOME (`decorations(false)`). No topo fica
  uma faixa fina de 14 px com uma alça: **arraste por ela para mover a janela** e
  use **duplo clique** para maximizar/restaurar. No Windows, a janela mantém a
  barra nativa.
- Atalhos do GNOME continuam valendo: `Super` + arrastar move a janela,
  `Alt+F8` redimensiona e `Alt+F4` fecha.
- A faixa só aparece no Linux: o shell carrega o SPA com `?desktop=1` quando a
  janela não tem decoração nativa.

### Compilar

```sh
nix-shell --run 'cargo build --manifest-path frontend/src-tauri/Cargo.toml'
```

Binário: `frontend/src-tauri/target/debug/kangen-desktop`.

> Se o build falhar com caminhos antigos do projeto, limpe o cache:
> `rm -rf frontend/src-tauri/target`.

### Abrir

```sh
scripts/kangen-desktop.sh
```

O script sobe o serviço se necessário, exporta `KANGEN_URL` e executa o binário.
Para apontar para outro host:

```sh
KANGEN_URL=https://daily.taildfed10.ts.net scripts/kangen-desktop.sh
```

O script também põe os schema dirs da **GTK 3** na frente do `XDG_DATA_DIRS`.
O seletor de arquivos que o WebKitGTK abre num `<input type="file">` (o botão
**Imagem** do canvas) é o da GTK 3, e ele faz
`g_settings_new("org.gtk.Settings.FileChooser")` — schema que vive no pacote da
GTK 3, não no `gsettings-desktop-schemas`, e que a sessão do GNOME não põe no
`XDG_DATA_DIRS` (ela só põe o do GTK 4). Sem ele, `g_settings_new` vira
`g_error` e **aborta o processo**: o app fechava no clique de "Imagem". O
prefixo é derivado do `libgtk-3.so.0` que o binário carrega, então nada de
caminho de store cravado.

O shell Tauri faz o mesmo sozinho, em `ensure_gtk3_schema_dirs`
(`frontend/src-tauri/src/lib.rs`), antes do `gtk::init()`: abrir o binário
direto também não reproduz mais o crash. O script cobre binário antigo, já
compilado antes dessa correção.

### Windows (instalação e atualização)

O app Windows é um shell Tauri que carrega o SPA do servidor. A UI e o backend
continuam sendo atualizados só no servidor; reinstalar o app só é necessário
quando o próprio shell Tauri mudar.

O workflow `.github/workflows/windows-app.yml` compila o instalador NSIS no
GitHub Actions e publica uma release. Ele define `KANGEN_URL` em tempo de
compilação, então o app instalado abre direto em
`https://daily.taildfed10.ts.net`.

Na máquina Windows, instalar ou atualizar com um comando:

```powershell
irm https://raw.githubusercontent.com/lafco/kangen/main/scripts/install-windows.ps1 | iex
```

O script baixa o `*-setup.exe` da última release e roda em silêncio. Para ver o
instalador, baixe o script e rode com `-Interactive`. Depois procure **kangen**
no menu Iniciar.

> Se a máquina já tiver `KANGEN_URL` definida (de instruções antigas), remova-a
> para valer a URL compilada no instalador:
> `[Environment]::SetEnvironmentVariable('KANGEN_URL', $null, 'User')`.

Para publicar uma nova versão do shell:

1. Aumente `version` em `frontend/src-tauri/tauri.conf.json`.
2. Rode o workflow **Windows app** em Actions → Run workflow.
3. A release `app-v<versão>` é criada com o instalador.

O instalador usa `installMode: currentUser`, instala em
`%LOCALAPPDATA%\kangen` e não pede administrador. O WebView2 é baixado
automaticamente se não estiver presente. O instalador não é assinado; se o
Windows mostrar o SmartScreen, use **Mais informações → Executar assim mesmo**.

### Atalho no menu de aplicativos (GNOME)

O nome do arquivo `.desktop` precisa ser igual ao app id que a janela anuncia
(`dev.lafco.kangen`, definido em `frontend/src-tauri/src/main.rs`); é assim que o
GNOME associa a janela ao nome **kangen** e ao ícone. O atalho
`deploy/dev.lafco.kangen.desktop` foi instalado em:

- `~/.local/share/applications/dev.lafco.kangen.desktop` — aparece no app finder/grade do GNOME
- `~/Desktop/dev.lafco.kangen.desktop` — atalho na área de trabalho
- ícone em `~/.local/share/icons/hicolor/512x512/apps/kangen.png`

Se o repositório mudar de caminho, ajuste o `Exec=` do `.desktop`. Para
reinstalar (e remover o antigo `kangen.desktop`, que não casava com o app id e
por isso aparecia como “kangen-desktop” sem ícone):

```sh
rm -f ~/.local/share/applications/kangen.desktop ~/Desktop/kangen.desktop
cp deploy/dev.lafco.kangen.desktop ~/.local/share/applications/
cp deploy/dev.lafco.kangen.desktop ~/Desktop/
chmod +x ~/.local/share/applications/dev.lafco.kangen.desktop ~/Desktop/dev.lafco.kangen.desktop
```

O `main.rs` define `prgname` e program class como `dev.lafco.kangen` porque o GTK
deriva o `app_id` da janela no Wayland do nome do processo (por padrão, o nome
do binário: `kangen-desktop`) e o `WM_CLASS` no X11 do program class. Depois de
mudar o app id, recompile o shell Tauri (seção **Compilar**).

O `tauri.conf.json` usa `bundle.targets: ["nsis"]`, gerado no Windows pelo
workflow; no Linux não há AppImage/`.deb` e o atalho aponta direto para o binário
compilado.

## Backup e manutenção (melhoria futura)

Os scripts e units já existem, mas os timers **não estão habilitados**.

### O que existe

| Item | O que faz |
|---|---|
| `scripts/backup.sh` | `VACUUM INTO` em `backups/kangen-<data>.db`, rotação de 14 arquivos (`KEEP`) |
| `scripts/maintenance.sh` | `VACUUM (ANALYZE)` nas tabelas do kangen |
| `tools/export-acervo.py` | sessões/notas em Markdown + `acervo.json` com todo o banco |
| `scripts/publish-binarios.sh` | baixa a release `v*` para `downloads/`, servido em `/baixar` |
| `deploy/kangen-backup.timer` | diário, com atraso aleatório de até 1h, `Persistent=true` |
| `deploy/kangen-maintenance.timer` | semanal, mesmo esquema |

Rodar manualmente:

```sh
bash scripts/backup.sh
bash scripts/maintenance.sh
```

Variáveis (lidas do `.env`): `DATABASE_URL`, `BACKUP_DIR` (padrão
`<repo>/backups`), `KEEP` (padrão `14`).

### Habilitar os timers

```sh
cp deploy/kangen-backup.service deploy/kangen-backup.timer \
   deploy/kangen-maintenance.service deploy/kangen-maintenance.timer \
   ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now kangen-backup.timer kangen-maintenance.timer
systemctl --user list-timers
```

Conferir a última execução:

```sh
journalctl --user -u kangen-backup.service -n 20
journalctl --user -u kangen-maintenance.service -n 20
```

### Próximos passos sugeridos

- **Ativar os timers** (comando acima).
- **Backup fora do disco local:** hoje os dumps ficam em `backups/` na mesma
  máquina. Copiar para outro nó do tailnet ou storage externo (ex.: `rsync`
  via Tailscale, `rclone`).
- **Testar o restore:** não há script para isso; o caminho manual é
  `pg_restore --clean --no-owner -d "$DATABASE_URL" backups/kangen-<data>.dump`
  (testar num banco descartável).
- **Monitorar o serviço:** alerta se `kangen-server` cair ou se o backup falhar.
- **`APP_TOKEN`:** definir se o app sair do tailnet (ex.: Funnel).

## Troubleshooting

- **Porta 8787 ocupada:** `ss -ltnp | grep 8787`. Se houver um processo manual
  antigo, mate-o e use `systemctl --user restart kangen-server`.
- **Build do Tauri com caminhos antigos:** `rm -rf frontend/src-tauri/target` e
  recompile.
- **Nome do Tailscale não resolve:** confira o MagicDNS em
  `https://login.tailscale.com/admin/dns`; teste `ping daily.taildfed10.ts.net`.
- **Acesso externo parou:** `tailscale serve status` e, se preciso,
  `tailscale serve --bg http://127.0.0.1:8787`.
- **App desktop fecha sozinho ao abrir o seletor de arquivos:** confirme com
  `coredumpctl info <pid>`; `Settings schema 'org.gtk.Settings.FileChooser' is
  not installed` (GLib-GIO-ERROR, SIGABRT) é binário anterior à correção de
  `ensure_gtk3_schema_dirs` — recompile o shell (ou abra por
  `scripts/kangen-desktop.sh`, que injeta o schema dir da GTK 3 no
  `XDG_DATA_DIRS`).
- **Logs do backend:** `journalctl --user -u kangen-server -f`.
