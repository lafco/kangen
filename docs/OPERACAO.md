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
PostgreSQL local (autenticação peer via socket Unix)
```

O mesmo processo Rust serve a API, o WebSocket e o SPA já compilado em
`frontend/dist`. O servidor escuta **apenas em loopback**; o acesso externo é
feito pelo `tailscale serve`, que termina o TLS e encaminha para `127.0.0.1`.

## Estado atual

| Item | Situação |
|---|---|
| Backend release | `target/release/kangen-server` compilado |
| Frontend (SPA) | `frontend/dist` compilado |
| Serviço | `kangen-server.service` (systemd de usuário), `enabled` + `active` |
| Linger | habilitado (`Linger=yes`) — roda sem sessão aberta e sobe no boot |
| Acesso local | `http://127.0.0.1:8787` |
| Acesso remoto | `tailscale serve` → `https://daily.taildfed10.ts.net` (só tailnet) |
| App desktop (Tauri) | compilado (debug) + atalho `.desktop` instalado |
| Backup / manutenção | scripts prontos; **timers ainda não habilitados** |
| `APP_TOKEN` | não definido (ok para tailnet; rever se usar Funnel) |

## Subir / atualizar

Depois de mudar código (frontend ou backend):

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
O endereço padrão é `http://127.0.0.1:8787` e pode ser trocado com `KANGEN_URL`.

### Janela

- Abre centralizada em **1546×968**, com mínimo de **800×600**. Para mudar,
  ajuste `DEFAULT_WIDTH`, `DEFAULT_HEIGHT`, `MIN_WIDTH` e `MIN_HEIGHT` em
  `frontend/src-tauri/src/main.rs` e recompile.
- Em Wayland a **posição global** da janela é controlada pelo compositor: o app
  não consegue lê-la nem defini-la. Por isso o padrão é nascer centralizado
  (comportamento do GNOME). Para fixar uma posição exata seria preciso rodar o
  app via XWayland (`GDK_BACKEND=x11`) e usar `.position(x, y)`.
- Sem a barra de título do GNOME (`decorations(false)`). No topo fica uma faixa
  fina de 14 px com uma alça: **arraste por ela para mover a janela** e use
  **duplo clique** para maximizar/restaurar.
- Atalhos do GNOME continuam valendo: `Super` + arrastar move a janela,
  `Alt+F8` redimensiona e `Alt+F4` fecha.
- A faixa só aparece no app desktop: o shell carrega o SPA com `?desktop=1`.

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

### Atalho no menu de aplicativos (GNOME)

O atalho `deploy/kangen.desktop` foi instalado em:

- `~/.local/share/applications/kangen.desktop` — aparece no app finder/grade do GNOME
- `~/Desktop/kangen.desktop` — atalho na área de trabalho
- ícone em `~/.local/share/icons/hicolor/512x512/apps/kangen.png`

Se o repositório mudar de caminho, ajuste o `Exec=` do `.desktop`. Para
reinstalar:

```sh
cp deploy/kangen.desktop ~/.local/share/applications/
cp deploy/kangen.desktop ~/Desktop/
chmod +x ~/.local/share/applications/kangen.desktop ~/Desktop/kangen.desktop
```

`bundle.active` está `false` no `tauri.conf.json`, então não há AppImage/`.deb`;
o atalho aponta direto para o binário compilado.

## Backup e manutenção (melhoria futura)

Os scripts e units já existem, mas os timers **não estão habilitados**.

### O que existe

| Item | O que faz |
|---|---|
| `scripts/backup.sh` | `pg_dump` formato custom em `backups/`, rotação de 14 arquivos (`KEEP`) |
| `scripts/maintenance.sh` | `VACUUM (ANALYZE)` nas tabelas do kangen |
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
- **Logs do backend:** `journalctl --user -u kangen-server -f`.
