# xattr 0.2.3 com patch local

Cópia do crate [`xattr` 0.2.3](https://crates.io/crates/xattr/0.2.3) com **uma**
mudança: em Linux/Android, `ENOATTR` passa a valer `libc::ENODATA`.

O `gpui` puxa `xattr` por `zed-async-tar` → `gpui_http_client`. A versão 0.2.3
usa `libc::ENOATTR`, que o `libc` moderno removeu no Linux; sem o patch a
compilação para em `error[E0425]: cannot find value ENOATTR in crate libc`.

Entra por `[patch.crates-io]` no `Cargo.toml` do cliente. Quando o
`zed-async-tar` passar a usar `xattr` 1.x (ou o `libc` reintroduzir a
constante), apagar este diretório e o patch.
