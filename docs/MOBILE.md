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

- Abre direto no calendário (agenda) dos próximos 30 dias.
- Mostra os **cards** com vencimento de todos os projetos visíveis do perfil
  ativo (com a cor do projeto).
- Seção **Atrasadas** no topo com os cards vencidos ainda em aberto.
- Criar card num dia (com seletor de projeto) e editar/concluir/reabrir.
- Alternar entre os perfis (Lindo/Linda) e mostrar/ocultar concluídas.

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

## Instalar pelo GitHub (Android)

Igual ao instalador do Windows: o workflow **Android app** publica o APK numa
release do GitHub, e você baixa direto no celular.

O APK é publicado sob a tag fixa `android-latest`, então o link (e o QR code do
README) é sempre o mesmo, apontando para a versão mais recente:

```text
https://github.com/lafco/kangen/releases/download/android-latest/kangen-android.apk
```

Fluxo para publicar uma nova versão:

1. Aumente `version` em `frontend/src-tauri/tauri.conf.json` — o CLI do Tauri
   deriva o `versionCode` dele durante o build (ex.: `0.1.0` → `1000`), que o
   Android exige crescente para permitir atualizar.
2. Rode o workflow **Android app** em Actions.
3. A release `android-latest` é atualizada com o novo `kangen-android.apk`.

No celular, escaneie o QR code do README ou abra o link acima; depois é só
baixar e tocar no APK (o Android pode pedir para liberar "instalar de fontes
desconhecidas"). Mudanças de UI/backend não exigem reinstalar: o app carrega a
Agenda do servidor.

## iOS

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

- **Android app** (`ubuntu-latest`) → produz o APK e **publica na release**
  `android-latest` (tag fixa, igual ao fluxo do Windows), junto com o asset
  `qr-android.png`.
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

Depois de mexer em `frontend/src`, rode `scripts/build.sh` (ou
`npm run build`) para o servidor entregar a versão nova.
