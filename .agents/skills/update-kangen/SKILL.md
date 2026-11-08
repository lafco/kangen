---
name: update-kangen
description: Deploy das alterações do kangen para todos os pontos de acesso (navegador, Tailscale, app desktop, Android e PWA do iPhone). Use quando o usuário pedir para "atualizar", "deploy", "publicar" ou "subir" mudanças no frontend ou backend — rode scripts/update-all.sh e relate o resultado.
---

# Atualizar o kangen em todos os lugares

Depois de editar código do kangen (`frontend/src`, `crates/`, `.env`), rode o
script de deploy único — ele atende todos os clientes, porque a UI (desktop e
mobile) e o backend vêm do mesmo servidor:

```sh
scripts/update-all.sh
```

Rode da raiz do repo (`/home/lafco/Projects/kangen`). O script:

1. Compila SPA + backend em release (`scripts/build.sh --release`);
2. Reinicia o serviço systemd de usuário `kangen-server` e espera o `/health`;
3. Confere `/`, `/mobile` e `/agenda.ics` (HTTP 200) e o `tailscale serve`;
4. Imprime o **carimbo do build** (`dd/MM, HH:mm`) e as URLs de acesso.

## Quando usar as flags

| Situação | Comando |
|---|---|
| Mudou `frontend/src` ou `crates/` (o caso comum) | `scripts/update-all.sh` |
| Mudou `frontend/src-tauri` (shell Tauri) **e** o usuário quer o APK novo | `scripts/update-all.sh --apk` |
| Mudou `frontend/src-tauri` e o usuário quer o shell desktop recompilado | `scripts/update-all.sh --desktop` |
| Mudou só o `.env` (sem mudança de código) | `scripts/update-all.sh --skip-build` |

Regra importante: **não rode `--apk`/`--desktop` por padrão** — são builds
pesados e só necessários quando `frontend/src-tauri` mudou. A UI (inclusive a
Agenda do celular) é servida pelo backend; reinstalar o app **não** é preciso
para mudanças de UI/backend.

## O que reportar ao usuário

Depois de rodar, diga:

1. Que o deploy terminou e o **carimbo do build** (ex.: `08/11, 18:14`);
2. As URLs: local `http://127.0.0.1:8787` e Tailscale
   `https://daily.taildfed10.ts.net` (conferir se o script as imprimiu);
3. O que cada aparelho precisa fazer para pegar a versão nova:
   - Navegador: recarregar (hard refresh Ctrl+Shift+R);
   - App desktop (Linux/Windows): fechar e reabrir a janela;
   - Android (app nativo): fechar e reabrir o app — a Agenda vem do servidor;
   - iPhone (PWA): matar o app (deslizar para cima) e abrir de novo, com o
     Tailscale ligado (a UI também recarrega sozinha após ~10 s fora do app).

Se o script falhar no passo 2 (serviço), investigue com
`journalctl --user -u kangen-server -n 50` antes de tentar de novo.

## Contexto da arquitetura (para não fazer trabalho desnecessário)

- O `kangen-server` lê os estáticos de `frontend/dist` **a cada request** —
  frontend novo aparece sem cache (HTML com `no-cache`, assets com hash).
- O serviço systemd roda `target/release/kangen-server` — por isso o build é
  sempre `--release` e o restart é necessário para mudanças de backend/`.env`.
- O acesso externo é `tailscale serve` (TLS) → `127.0.0.1:8787`; o script
  confere se está ativo. Para reativar:
  `tailscale serve --bg https / http://127.0.0.1:8787`.
- APK Android (`/kangen-android.apk`) só muda com `--apk` (rebuild + publish);
  publicação nova de APK não exige restart (arquivo lido a cada request).
- Referências: `README.md`, `docs/OPERACAO.md` (seção "Subir / atualizar"),
  `docs/MOBILE.md` (fim do arquivo).
