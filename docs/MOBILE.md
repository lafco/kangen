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
- Abre sem rede: o shell vem do service worker e os dados do último bundle
  gravado no aparelho (IndexedDB). Offline dá para navegar o calendário,
  concluir e mover cards, criar e apagar cards, editar no modal, mexer no
  checklist e nas categorias, criar e arquivar plantas — tudo entra numa fila e
  sobe sozinho quando a rede volta (o banner mostra quantas alterações faltam).
- Avisos de conflito (quando uma alteração local sobrescreve a de outro
  aparelho) e de recusa do servidor ficam persistidos no aparelho: continuam
  visíveis depois de fechar e reabrir a PWA e são dispensados pelo botão `ok`
  do banner.
- Atualiza sozinha quando o servidor publica uma versão nova.

Não faz:

- Não tem o board, o Canvas nem o editor de notas completo — isso é a interface
  de desktop, em `/`.
- Upload de imagem e o template de cultivo (fases, itens) só com rede.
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
| Banner "offline · dados de …" | sem rede na hora de abrir; a tela mostra o último bundle gravado. "tentar agora" repete o pull |
| Banner "… 1 alteração na fila" | ainda há alteração para enviar: volta a rede e ela sobe sozinha |
| Banner "alteração recusada pelo servidor" | o servidor respondeu 4xx (card inválido, por exemplo); a alteração foi descartada e o motivo aparece no title do banner. O aviso fica persistido no aparelho e continua visível depois de fechar/reabrir a PWA; o botão `ok` dispensa e limpa o registro persistido |
| Banner "N alteração(ões) sobrescreveu/sobrescreveram o outro aparelho" | conflito de last-write-wins: a alteração local venceu. O aviso fica persistido no aparelho e continua visível depois de fechar/reabrir a PWA; o botão `ok` dispensa e limpa o registro persistido |
| Banner "offline · sem dados salvos" | primeira abertura sem rede: ainda não há cache local. Abra uma vez com rede |
| Dados velhos | service worker com cache antigo: feche e reabra a PWA |
