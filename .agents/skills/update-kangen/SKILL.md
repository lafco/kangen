---
name: update-kangen
description: Deploy das alterações do kangen para todos os pontos de acesso (navegador local, Tailscale e PWA do celular). Use quando o usuário pedir para "atualizar", "deploy", "publicar" ou "subir" mudanças no frontend ou backend — rode scripts/update-all.sh e relate o resultado.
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
| Mudou só o `.env` (sem mudança de código) | `scripts/update-all.sh --skip-build` |

A UI (inclusive a Agenda do celular) é servida pelo backend: não há app a
reinstalar para mudanças de UI ou backend.

## O que reportar ao usuário

Depois de rodar, diga:

1. Que o deploy terminou e o **carimbo do build** (ex.: `08/11, 18:14`);
2. As URLs: local `http://127.0.0.1:8787` e Tailscale
   `https://daily.taildfed10.ts.net` (conferir se o script as imprimiu);
3. O que cada aparelho precisa fazer para pegar a versão nova:
   - Navegador: recarregar (hard refresh Ctrl+Shift+R);
   - PWA no celular (Android e iPhone): fechar e abrir de novo, com o
     Tailscale ligado (a UI também recarrega sozinha após ~10 s fora do app).

Se o script falhar no passo 2 (serviço), investigue com
`journalctl --user -u kangen-server -n 50` antes de tentar de novo.

## Contexto da arquitetura (para não fazer trabalho desnecessário)

- O `kangen-server` instala dois modos: com a feature `embed` a SPA vai dentro
  do binário (é o que a release publica e o `install.sh` põe em
  `~/.local/bin/kangen`); sem ela, serve os estáticos de `frontend/dist` a cada
  request. O script lê o `ExecStart` da unit: se aponta para o binário
  instalado, builda com `--embed` e troca o arquivo (parar -> `install` ->
  subir, porque `cp` sobre binário em execução dá "Text file busy"); se aponta
  para `target/release/kangen-server`, só reinicia.
- O acesso externo é `tailscale serve` (TLS) → `127.0.0.1:8787`; o script
  confere se está ativo. Para reativar:
  `tailscale serve --bg https / http://127.0.0.1:8787`.
- Referências: `README.md`, `docs/OPERACAO.md` (seção "Subir / atualizar"),
  `docs/MOBILE.md` (fim do arquivo).
