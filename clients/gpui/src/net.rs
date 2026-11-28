//! Ponte entre o tokio (rede) e o executor do gpui.
//!
//! O gpui tem o próprio executor, que não é o tokio; `reqwest` e
//! `tokio-tungstenite` precisam de um runtime tokio. Então as chamadas de rede
//! rodam num runtime dedicado e o resultado volta por um `oneshot`, que
//! qualquer executor sabe esperar.

use std::future::Future;
use std::sync::OnceLock;

use anyhow::Result;

static RUNTIME: OnceLock<tokio::runtime::Runtime> = OnceLock::new();

pub fn runtime() -> &'static tokio::runtime::Runtime {
    RUNTIME.get_or_init(|| {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .thread_name("kangen-net")
            .build()
            .expect("runtime tokio do cliente")
    })
}

/// Dispara `future` no runtime tokio e devolve um `oneshot` para o gpui
/// esperar. Se a tarefa for abortada, o canal fecha e `await` devolve `Err`.
pub fn spawn<F, T>(future: F) -> futures::channel::oneshot::Receiver<Result<T>>
where
    F: Future<Output = Result<T>> + Send + 'static,
    T: Send + 'static,
{
    let (sender, receiver) = futures::channel::oneshot::channel();
    runtime().spawn(async move {
        let result = future.await;
        // O receptor pode ter sido descartado (tela trocou): não é erro.
        let _ = sender.send(result);
    });
    receiver
}
