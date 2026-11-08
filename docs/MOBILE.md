# App mobile (Android/iOS)

A versão mobile do kangen é uma **Agenda** — o mesmo backend e os mesmos
projetos do app desktop, mas com uma interface própria, pensada para o celular.

Ela segue a mesma arquitetura do desktop: um shell Tauri fino que carrega a
interface servida pelo `kangen-server`, via Tailscale. A única diferença é o
caminho carregado:

| App | URL carregada |
|---|---|
| Desktop | `https://<host>.ts.net/` (SPA completo) |
| Mobile | `https://<host>.ts.net/mobile` (Agenda) |

## O que a Agenda mobile faz

- Abre na **visão mensal** (calendário): grid do mês com mini-cards por dia
  (na cor do projeto, quantos couberem na célula + contador `+N`), navegação
  entre meses e destaque de hoje.
- **Visão diária**: clicar num dia do mês abre os cards daquele dia, com
  **botão voltar** (seta ←) que retorna ao mês, faixa dos 7 dias para
  navegar/arrastar e criar/editar cards.
- **Cards completos no dia**: título, projeto (cor e nome), chips de
  categoria e balões de prioridade, repetição, checklist (`feitos/total`) e
  cards filhos — as mesmas informações do card no desktop.
- **Segurar o card** (~meio segundo) abre o menu de contexto (o equivalente
  ao clique direito do desktop): **Editar**, **Concluir/Reabrir** e
  **Excluir**. Um toque simples continua abrindo a edição.
- **Arrastar card entre dias**: segure a alça (⠿) à direita do card e arraste
  para um dia da faixa de 7 dias (visão dia).
- **Voltar (Android e iOS)**: o botão/gesto de voltar (arrastar do canto da
  tela) fecha o editor/menu quando aberto, volta do dia para o mês e só
  encerra o app quando já está no mês — as telas são espelhadas no history do
  navegador, então o gesto do iOS navega a pilha em vez de fechar o PWA.
- Criar card num dia (com seletor de projeto), alternar entre os perfis
  (Lindo/Linda) e mostrar/ocultar concluídas.

Não há board, canvas nem notas markdown no mobile — o foco é só a agenda.

## Pré-requisitos

- **Android**: JDK 17, Android Studio + SDK e **NDK** (o CI já usa a versão
  `26.1.10909125`), `ANDROID_HOME` definido.
- **iOS**: macOS + Xcode (e, para instalar no aparelho, uma conta Apple
  Developer para assinar).
- Targets Rust:
  - Android: `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`
  - iOS: `rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios`
- `@tauri-apps/cli` (já está em `frontend/package.json` como devDependency).

## Configurar o projeto nativo

O projeto Android gerado (`src-tauri/gen/android`) **é commitado** no repo,
inclusive o config de assinatura no `app/build.gradle.kts`. O `tauri android init`
regenera os arquivos do template sem sobrescrever edições locais, então dá para
rodá-lo de novo à vontade (o CI também roda antes de buildar).

Dentro de `frontend/`:

```sh
npx tauri android init --ci   # gera/atualiza src-tauri/gen/android
npx tauri ios init --ci       # gera src-tauri/gen/apple (só em macOS)
```

O `identifier` usado é `dev.lafco.kangen` (o mesmo do desktop). Se quiser um
app mobile com identidade separada nas lojas, troque o `identifier` em
`frontend/src-tauri/tauri.conf.json` antes do `init`.

### Ícones

O conjunto completo de ícones (desktop, Android adaptive e iOS AppIcon) é
regenerado a partir de `icons/icon.png`:

```sh
cd frontend/src-tauri
npx tauri icon icons/icon.png
```

Ele atualiza `icons/` (commitado) e os mipmaps do projeto Android em
`gen/android` (também commitados). O iOS usa `icons/ios/` no `init` da CI.

## Compilar localmente

Com o servidor rodando e acessível pelo Tailscale (veja o README):

```sh
cd frontend
KANGEN_URL=https://daily.taildfed10.ts.net npx tauri android build --apk
```

> `KANGEN_URL` é gravado em tempo de compilação (vira o `DEFAULT_URL` no
> `main.rs`). Sem ele, o app aponta para `http://127.0.0.1:8787` — que não
> existe no celular.

O APK sai em `src-tauri/gen/android/app/build/outputs/apk/`. Transfira para o
celular e instale (o Android pode pedir para liberar "instalar de fontes
desconhecidas").

### Assinatura do release

Sem assinatura o Android não instala o APK. O release é assinado com um
keystore que fica **fora do git** (a mesma chave em todas as releases, senão
o Android não deixa atualizar):

- `src-tauri/gen/android/kangen-release.jks` — o keystore (gitignored).
- `src-tauri/gen/android/key.properties` — aponta para o keystore + senhas
  (gitignored). Se existir, `app/build.gradle.kts` assina o release; sem ele,
  o release sai sem assinatura (só para dev).

Quem não tem o keystore pode buildar o **debug** (auto-assinado, para testar):

```sh
KANGEN_URL=https://daily.taildfed10.ts.net npx tauri android build --debug
```

Para criar um keystore novo (se perder o atual, os usuários precisarão
**desinstalar** antes de instalar de novo):

```sh
cd frontend/src-tauri/gen/android
keytool -genkeypair -v -keystore kangen-release.jks -alias kangen \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass SENHA -keypass SENHA -dname "CN=kangen, OU=dev, O=lafco, C=BR"
printf 'storeFile=kangen-release.jks\nstorePassword=SENHA\nkeyAlias=kangen\nkeyPassword=SENHA\n' > key.properties
```

Para rodar num aparelho conectado durante o desenvolvimento:

```sh
npx tauri android dev
```

## Instalar no celular (Android, via Tailscale)

O repo é privado, então link do GitHub dá 404 num celular sem sessão — o QR
code do README aponta para o **kangen-server no Tailscale**, que serve o APK
em `/kangen-android.apk`:

```text
https://daily.taildfed10.ts.net/kangen-android.apk
```

O APK é lido do caminho configurado em `APK_FILE` no `.env` do servidor.

Fluxo para publicar uma versão nova:

1. (Opcional) Aumente `version` em `frontend/src-tauri/tauri.conf.json` — o
   CLI do Tauri deriva o `versionCode` dele durante o build (ex.: `0.1.0` →
   `1000`), que o Android exige crescente para permitir atualizar.
2. Gere o APK: build local (`npx tauri android build --apk`) ou rode o
   workflow **Android app** no Actions (que também guarda uma cópia na
   release `android-latest`, como backup — download exige login no GitHub).
3. Publique no servidor (na máquina `daily`, que serve o Tailscale):

   ```sh
   scripts/publish-apk.sh
   ```

No celular, com o **Tailscale ligado** na mesma tailnet: escaneie o QR code do
README ou abra o link acima; baixe e toque no APK (o Android pode pedir para
liberar "instalar de fontes desconhecidas"). Mudanças de UI/backend não exigem
reinstalar: o app carrega a Agenda do servidor.

## PWA (iPhone sem macOS — e qualquer celular)

Para usar a Agenda no iPhone sem app nativo (não precisa de macOS, Apple ID
nem assinatura), o `/mobile` também funciona como **PWA**:

1. No iPhone, abra `https://daily.taildfed10.ts.net/mobile` no Safari (com o
   Tailscale ligado).
2. Toque em **Compartilhar** (↑) → **Adicionar à Tela de Início**.
3. Confirme — o ícone do kangen aparece na home e abre em tela cheia, como um
   app (sem a barra do Safari). No Android/Chrome: menu ⋮ → **Instalar app**.

O que isso envolve:

- `frontend/public/mobile/manifest.webmanifest` — nome, ícones, cores e
  `start_url`/`scope` em `/mobile` (copiado pelo Vite para `dist/mobile/`).
- `frontend/public/mobile/sw.js` — service worker com escopo `/mobile`:
  navegações são rede-primeiro (a UI vem do servidor, como sempre) e os assets
  do Vite ficam em cache (offline abre a última versão boa).
- Rotas em `crates/server/src/routes/mod.rs` que servem esses arquivos com os
  cabeçalhos certos: `Service-Worker-Allowed: /mobile` permite o escopo sem a
  barra final, e `no-cache` faz o navegador revalidar o SW a cada abertura.
- Ícones em `frontend/public/mobile/icons/` (cópias dos ícones do Tauri).

Mudanças de UI continuam vindo do servidor: rode `scripts/build.sh` e reabra
(o SW revalida o shell a cada abertura). **O iOS retoma o PWA suspenso sem
recarregar a página** — o app contorna isso recarregando sozinho ao voltar do
segundo plano (depois de ~10 s fora; trocas rápidas de app não recarregam) e
lembrando a semana em que você estava. Se algo parecer velho, mate o app no
seletor (deslize para cima) e abra de novo, com o Tailscale ligado. Limitações
em relação ao app nativo: não há notificações push, e o iOS pode descartar
dados locais se o PWA ficar semanas sem uso.

> O PWA e o APK Android coexistem sem problema: o escopo do service worker é
> só `/mobile`, então o SPA do desktop não é afetado.

## iOS

> **Sem macOS?** Use o PWA (seção acima) — é o caminho recomendado para
> iPhone fora do ambiente Apple, sem custo e sem assinatura. O restante desta
> seção é para o app nativo.

```sh
cd frontend
KANGEN_URL=https://daily.taildfed10.ts.net npx tauri ios build
```

Para instalar num iPhone físico, o caminho mais simples é:

1. `npx tauri ios init --ci` (gera o projeto Xcode).
2. Abra `src-tauri/gen/apple` no Xcode.
3. Em *Signing & Capabilities*, selecione seu time/Apple ID.
4. Escolha o aparelho conectado e rode.

## CI

Dois workflows manuais geram os builds sem depender de máquina local:

- **Android app** (`ubuntu-latest`) → gera o APK assinado e o guarda na
  release `android-latest` (backup, já que o repo é privado e o download
  exige login). A distribuição pro celular é pelo **Tailscale**: o QR code do
  README aponta para `/kangen-android.apk` servido pelo kangen-server (veja
  "Instalar no celular" acima).
- **iOS app** (`macos-latest`) → compila para o **simulador** (`--target
  aarch64-sim`, que não exige time Apple) e publica o `.app` como *artifact*
  do workflow — valida o pipeline; para instalar num iPhone, assine no Xcode
  (não publica release).

Ambos usam `KANGEN_URL=https://daily.taildfed10.ts.net`. O workflow do Android
lê o keystore dos secrets do repositório (veja "Assinatura do release" acima) e
publica o APK **assinado**, instalável por sideload. Secrets necessários:

```text
ANDROID_KEYSTORE_BASE64    -> base64 do kangen-release.jks
ANDROID_KEYSTORE_PASSWORD  -> senha do keystore
ANDROID_KEY_ALIAS          -> alias da chave ("kangen")
ANDROID_KEY_PASSWORD       -> senha da chave
```

Para a Play Store é preciso gerar um keystore próprio (o mesmo serve) e subir
um bundle assinado (.aab) em vez do APK.

## Como o frontend mobile é servido

- O Vite compila **duas entradas**: `index.html` (desktop) e `mobile.html`
  (mobile), ambas reusando `frontend/src/lib` (store, api, tipos).
- O servidor entrega `/mobile` servindo `frontend/dist/mobile.html`
  (rota adicionada em `crates/server/src/routes/mod.rs`).
- As chamadas à API continuam relativas (`/api/v1`, `/ws`), então resolvem para
  a mesma origem do Tailscale automaticamente.

Depois de mexer em `frontend/src`, rode `scripts/update-all.sh` (ou
`npm run build`) para o servidor entregar a versão nova — o script cuida do
restart, da verificação dos endpoints e imprime o carimbo do build para
conferir no celular.
