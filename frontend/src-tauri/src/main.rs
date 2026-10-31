//! Binário desktop do kangen. A lógica vive em `lib.rs` (compartilhada com o
//! mobile, que compila o crate como biblioteca).

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    kangen_desktop::run();
}
