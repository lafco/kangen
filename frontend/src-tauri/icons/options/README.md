# Opções de ícone — kangen

> **Escolhida:** 6 — Agenda, na variante **flat** (fundo cinza). Já aplicada em
> `frontend/src-tauri/icons/` e no atalho do GNOME.

Seis direções desenhadas na linguagem visual do app: grafite profundo
(`#121215` → `#24242b`) e laranja (`#f97316`), com creme para contraste.

| # | Conceito | Ideia |
|---|----------|-------|
| 1 | **Colunas** | Board em três colunas, com o cartão ativo em destaque. |
| 2 | **Monograma K** | K geométrico em creme e laranja; o mais autoral e legível. |
| 3 | **Fluxo** | Nós conectados até a tarefa concluída (board + canvas). |
| 4 | **Cartão** | Cartão de tarefa com check; direto ao ponto. |
| 5 | **Círculo** | Traço de pincel com check; mais calmo e orgânico. |
| 6 | **Agenda** | Calendário com check; o mais óbvio para o uso diário. |

- `preview.png` — folha de contato lado a lado (3 × 2) com testes em 32, 24 e 16 px.
- `preview-2col.png` — a mesma folha em 2 colunas, mais legível em painéis estreitos.
- `preview.html` — a mesma folha, aberta no navegador (`?layout=2col` para a versão vertical).
- `06-agenda-flat.svg` + PNGs — variante flat aplicada (fundo `#4f4f59`, traços `#33333b`).
- `flat-preview.png` / `flat-preview.html` — comparação entre a versão com profundidade e a flat.
- `NN-nome.svg` — fonte vetorial (1024 × 1024).
- `NN-nome.png` — render em 512 px.
- `NN-nome-32.png`, `-24.png`, `-16.png` — testes de legibilidade.

## Aplicar a opção escolhida

Depois da escolha, renderize a partir do SVG e substitua os ícones do Tauri:

```sh
nix-shell --run '
  rsvg-convert -w 32  -h 32  -o frontend/src-tauri/icons/32x32.png      frontend/src-tauri/icons/options/06-agenda-flat.svg
  rsvg-convert -w 128 -h 128 -o frontend/src-tauri/icons/128x128.png    frontend/src-tauri/icons/options/06-agenda-flat.svg
  rsvg-convert -w 256 -h 256 -o frontend/src-tauri/icons/128x128@2x.png frontend/src-tauri/icons/options/06-agenda-flat.svg
  rsvg-convert -w 512 -h 512 -o frontend/src-tauri/icons/icon.png       frontend/src-tauri/icons/options/06-agenda-flat.svg
'
```

Para o atalho do GNOME, copie o 512 px para o tema de ícones:

```sh
cp frontend/src-tauri/icons/icon.png ~/.local/share/icons/hicolor/512x512/apps/kangen.png
gtk-update-icon-cache -f -t ~/.local/share/icons/hicolor
```

Se quiser uma variante clara (fundo creme, marca grafite) da opção escolhida,
é só derivar do mesmo SVG.
