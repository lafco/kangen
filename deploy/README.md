# Operação (systemd)

Unidades de **usuário** do systemd (não exigem root). No NixOS são a forma mais
simples de manter o servidor rodando e agendar backup/manutenção.

## Servidor

```sh
cargo build --release -p kangen-server
npm --prefix frontend run build

mkdir -p ~/.config/systemd/user
cp deploy/kangen-server.service ~/.config/systemd/user/

systemctl --user daemon-reload
systemctl --user enable --now kangen-server
systemctl --user status kangen-server
journalctl --user -u kangen-server -f
```

Para o serviço continuar rodando sem sessão aberta: `loginctl enable-linger $USER`.

## Backup e manutenção

```sh
cp deploy/kangen-backup.service deploy/kangen-backup.timer \
   deploy/kangen-maintenance.service deploy/kangen-maintenance.timer \
   ~/.config/systemd/user/

systemctl --user daemon-reload
systemctl --user enable --now kangen-backup.timer kangen-maintenance.timer
systemctl --user list-timers
```

Rodar manualmente:

```sh
bash scripts/backup.sh
bash scripts/maintenance.sh
```

## Variáveis

Lidas do `.env` (ou do ambiente):

| Script | Variável | Padrão |
|---|---|---|
| `kangen-server` | `APK_FILE` | — (rota `/kangen-android.apk` responde 404) |
| `backup.sh` | `BACKUP_DIR` | `<repo>/backups` |
| `backup.sh` | `KEEP` | `14` (quantos dumps manter) |

`APK_FILE` aponta para o APK Android servido em `/kangen-android.apk` — o
destino do QR code de instalação do README. Publique uma versão nova com
`scripts/publish-apk.sh` (o arquivo é lido a cada request, sem restart).
Exemplo no `.env`:

```sh
APK_FILE=/home/lafco/kangen-apk/kangen-android.apk
```

## Acesso externo

O `tailscale serve` é independente do serviço:

```sh
tailscale serve --bg https / http://127.0.0.1:8787
tailscale serve reset   # desfaz
```
