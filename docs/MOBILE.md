# A Agenda no celular (PWA pelo Tailscale)

O kangen não tem app de loja. No celular a Agenda é a **PWA** em `/mobile`,
servida pelo mesmo servidor: instala pelo navegador, atualiza junto com o
servidor e não precisa de loja, conta de desenvolvedor nem APK.

O acesso é pelo **Tailscale** — o celular precisa do app Tailscale conectado ao
mesmo tailnet. O `tailscale serve` já entrega HTTPS, que é o que o navegador
exige para instalar uma PWA.

## 1. Servidor: expor pelo Tailscale

Na máquina onde o kangen roda (uma vez só):

```sh
systemctl --user status kangen-server        # o servidor está de pé?
tailscale serve --bg https / http://127.0.0.1:8787
tailscale serve status
```

O `status` mostra a URL, algo como
`https://minha-maquina.<tailnet>.ts.net`. Confira no navegador da própria
máquina antes de ir para o celular.

O `APP_TOKEN` pode ficar vazio neste arranjo: ninguém fora do tailnet alcança a
porta. Se você usa o kangen também em rede local aberta, mantenha o token e
exporte `VITE_APP_TOKEN` antes de compilar o front.

## 2. Android

1. Instale o Tailscale no celular e conecte no mesmo tailnet.
2. Abra `https://minha-maquina.<tailnet>.ts.net/mobile` no Chrome.
3. Menu (três pontos) → **Adicionar à tela inicial** (ou "Instalar app").
4. Abre em tela cheia, com o ícone do kangen.

## 3. iPhone

1. Instale o Tailscale e conecte no mesmo tailnet.
2. Abra a mesma URL no **Safari** (no iOS a instalação só existe no Safari).
3. **Compartilhar** → **Adicionar à Tela de Início**.

## O que a PWA faz e o que não faz

Faz:

- Agenda com os cards de vencimento dos mesmos projetos do desktop.
- Marcar card como concluído, abrir a nota, alternar perfis.
- Cache do shell: a tela abre mesmo com o servidor fora do ar (os dados não).
- Atualiza sozinha quando o servidor publica uma versão nova.

Não faz:

- Não tem o board, o Canvas, o editor de notas completo nem as Plantas — isso é
  a interface de desktop, em `/`.
- Não funciona em rede sem Tailscale (nem em 4G sem o app conectado).
- Sem widget, sem atalho de compartilhamento, sem notificação push.

## Calendário no celular (sem abrir o app)

O servidor publica um feed ICS com os cards que têm vencimento:

```
https://minha-maquina.<tailnet>.ts.net/agenda.ics
```

| URL | Projetos no feed |
|---|---|
| `?profile=shared` (padrão) | só os compartilhados |
| `?profile=me` | Lindo + compartilhados |
| `?profile=her` | Linda + compartilhados |
| `?profile=all` | todos |

No iPhone: Ajustes → Calendário → Contas → Adicionar Conta → Outra →
**Assinar Calendário**, e cole a URL. No Android, o Google Agenda assina por
"Adicionar calendário → A partir de URL". O feed é público (apps de calendário
não mandam o token), e o acesso fica limitado ao tailnet.

## Atualizar a PWA

Nada a fazer: o service worker busca a versão nova na próxima abertura. Se
parecer travado numa versão antiga, feche a PWA e abra de novo; em último caso,
remova da tela de início e instale outra vez.

## Diagnosticar

| Sintoma | Causa provável |
|---|---|
| "Adicionar à tela inicial" não aparece | URL em `http://` (precisa de HTTPS do Tailscale) ou Safari no iOS |
| Tela em branco no celular | celular fora do tailnet, ou `tailscale serve` desfeito (`tailscale serve reset`) |
| Pede token e não aceita | `APP_TOKEN` definido no servidor sem `VITE_APP_TOKEN` no build do front |
| Dados velhos | service worker com cache antigo: feche e reabra a PWA |
