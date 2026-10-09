# Operação (systemd)

Unidades de **usuário** do systemd (não exigem root). No NixOS são a forma mais
simples de manter o servidor rodando e agendar backup/manutenção.

## Servidor

```sh
cargo build --release -p kanb-server
npm --prefix frontend run build

mkdir -p ~/.config/systemd/user
cp deploy/kanb-server.service ~/.config/systemd/user/

systemctl --user daemon-reload
systemctl --user enable --now kanb-server
systemctl --user status kanb-server
journalctl --user -u kanb-server -f
```

Para o serviço continuar rodando sem sessão aberta: `loginctl enable-linger $USER`.

## Backup e manutenção

```sh
cp deploy/kanb-backup.service deploy/kanb-backup.timer \
   deploy/kanb-maintenance.service deploy/kanb-maintenance.timer \
   ~/.config/systemd/user/

systemctl --user daemon-reload
systemctl --user enable --now kanb-backup.timer kanb-maintenance.timer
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
| `backup.sh` | `BACKUP_DIR` | `<repo>/backups` |
| `backup.sh` | `KEEP` | `14` (quantos dumps manter) |
| `maintenance.sh` | `RETENTION_DAYS` | `180` (0 = não poda histórico) |

## Acesso externo

O `tailscale serve` é independente do serviço:

```sh
tailscale serve --bg https / http://127.0.0.1:8787
tailscale serve reset   # desfaz
```
