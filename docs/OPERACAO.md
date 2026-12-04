# Operação

Referência de como o kangen roda: como subir, como acessar de outro aparelho,
onde ficam os dados e o que o servidor faz sozinho.

## Visão geral

```
[janela do app (kangen --janela) | navegador: esta máquina, rede local ou túnel]
                 │  HTTP/HTTPS
                 ▼
        127.0.0.1:8787  ──  kangen-server (API REST + WebSocket + SPA embutida)
                 │
                 ▼
        banco SQLite (um arquivo) + media/ + backups/
```

Um processo Rust serve a API, o WebSocket e a SPA. Não há banco como serviço:
backup é gerar outro arquivo, e não existe daemon para cuidar.

## Instalação

O pacote da release (`kangen-<alvo>.tar.gz`/`.zip`) traz o binário com a SPA
embutida. Na máquina de destino não é preciso Rust, Node, Python nem Docker.

- Linux/macOS: `./install.sh` (binário em `~/.local/bin`, atalho e unit do
  `systemd --user`), `--no-service` ou `--uninstall`.
- Windows: descompactar o zip e rodar `INSTALAR.cmd` (copia para
  `%LOCALAPPDATA%\Programs\kangen`, cria atalhos e abre o app); na linha de
  comando, `powershell -ExecutionPolicy Bypass -File install-windows.ps1`.
  Sem o zip à mão, o mesmo script baixa a última release. Para rodar sem
  instalar, `kangen.bat`/`kangen.vbs`.

### Mandar a instalação por e-mail

```sh
scripts/package-email.sh                     # pacote da última release v*
scripts/package-email.sh --zip pacote.zip    # pacote já baixado
```

Sai `dist/kangen-<versao>-windows-e-mail.zip` (mais o `.sha256`): a pasta do
programa com `INSTALAR.cmd` garantido, uma folha `COMECE-AQUI.txt` e nada que
dependa de rede no destino. O script aborta se o anexo passar do limite
(`--limite`, 20 MB por padrão). Gmail recusa zip com `.exe` dentro — nesse caso
mande por link (release do GitHub ou `/baixar` do servidor).

O banco nasce separado em cada máquina: `%LOCALAPPDATA%\kangen` pertence ao
usuário do Windows, não à pasta onde o programa foi instalado. Duas cópias no
mesmo usuário compartilham o banco e a porta 8787; para isolar, aponte
`DATABASE_URL`, `MEDIA_DIR`, `BACKUP_DIR` e `BIND_ADDR` para outro lugar.

Rodar sem instalar também vale: o binário se vira sozinho.

## Diretórios

| O quê | Padrão |
|---|---|
| Dados (Unix) | `${XDG_DATA_HOME:-~/.local/share}/kangen` |
| Dados (Windows) | `%LOCALAPPDATA%\kangen` |
| Banco | `<dados>/kangen.db` |
| Imagens | `<dados>/media` |
| Backups | `<dados>/backups` |

Tudo sobrescrevível por `DATABASE_URL`, `MEDIA_DIR` e `BACKUP_DIR`.

## Serviço (systemd de usuário)

```sh
./install.sh
systemctl --user status kangen-server
journalctl --user -u kangen-server -f
```

Para o serviço rodar sem sessão aberta: `loginctl enable-linger $USER`.

A unit instalada não define banco: o servidor usa o diretório de dados do
usuário. Se você precisa apontar outro caminho, crie
`~/.config/systemd/user/kangen-server.service.d/override.conf`:

```ini
[Service]
Environment=DATABASE_URL=/mnt/disco/kangen.db MEDIA_DIR=/mnt/disco/media
```

## Backup e manutenção

O servidor faz um `VACUUM INTO` no boot e a cada 24 h, mantendo os
`BACKUP_KEEP` (padrão 14) mais recentes. `KANGEN_NO_BACKUP=1` desliga;
`BACKUP_DIR` muda o destino.

Manual:

```sh
bash scripts/backup.sh      # cópia consistente do banco (backups/)
bash scripts/maintenance.sh # VACUUM
```

As units `kangen-backup.timer` e `kangen-maintenance.timer` continuam no
repositório para quem preferir agendar por systemd em vez de usar o job
embutido. Backup na mão, sem o app:

```sh
sqlite3 ~/.local/share/kangen/kangen.db "VACUUM INTO '/mnt/disco/kangen.db'"
```

## Acesso de outro aparelho

O servidor escuta em `127.0.0.1` por padrão. Três caminhos, do mais fechado ao
mais aberto:

1. **Túnel privado** (Tailscale, WireGuard): mantenha o bind em loopback e
   encaminhe. Com Tailscale: `tailscale serve --bg https / http://127.0.0.1:8787`
   e acesse pelo MagicDNS (`https://minha-maquina.<tailnet>.ts.net`).
2. **Rede local**, com token obrigatório:
   `BIND_ADDR=0.0.0.0:8787 APP_TOKEN=uma-senha-longa`. O token vai em
   `Authorization: Bearer` (ou `X-App-Token`) e o WebSocket em `?token=`.
3. **Internet aberta**: não é o caminho recomendado; se for, use HTTPS na
   frente e token forte.

O feed ICS (`/agenda.ics`) é público por natureza — apps de calendário não
mandam o token. O acesso a ele fica limitado pelo caminho de rede escolhido.

O celular usa a PWA de `/mobile` pelo Tailscale; o passo a passo está em
[`MOBILE.md`](MOBILE.md). Não há APK nem app de loja.

## Verificação

```sh
curl -s http://127.0.0.1:8787/health
bash scripts/smoke.sh      # sobe com banco temporário, exercita a API e derruba
```

## Atualizar uma instalação

1. Baixe o pacote novo (ou rode `scripts/install-windows.ps1` no Windows).
2. Linux: `./install.sh` de novo — ele troca o binário e reinicia o serviço.
3. Windows: feche a janela do kangen, descompacte por cima, abra de novo.

O banco é migrado no boot (`sqlx::migrate`); as migrações são idempotentes e
não apagam dados. Faça o backup antes se estiver pulando várias versões.
