use parking_lot::{Condvar, Mutex};
use std::{
    collections::{BTreeMap, BTreeSet},
    future::IntoFuture,
    sync::{Arc, Weak},
    time::Duration,
};
use tokio_util::sync::CancellationToken;

use super::{
    access::{Authorization, Caller, ModuleGrant, ALL_MODULES},
    model::{
        McpCredentialInput, McpIssuedCredential, McpServiceState, McpServiceStatus, McpSnapshot,
    },
    repository::{invalid, Repository},
    runtime::McpRuntime,
    transport,
};
use crate::{
    core::{
        diagnostics::Diagnostics,
        execution::{run_blocking, Executor},
    },
    error::{AppError, AppResult, CustomErrorCode},
    storage::Storage,
};

#[derive(Default)]
struct State {
    task: Option<Task>,
    authorizations: BTreeMap<String, Arc<Authorization>>,
    retiring: BTreeSet<String>,
    status: McpServiceStatus,
}

struct Task {
    cancel: CancellationToken,
    done: Arc<Completion>,
}

#[derive(Default)]
struct Completion {
    done: Mutex<bool>,
    changed: Condvar,
}

struct Finished {
    server: Arc<Server>,
    done: Arc<Completion>,
    status: McpServiceStatus,
}

impl Drop for Finished {
    fn drop(&mut self) {
        {
            let mut state = self.server.state.lock();
            state.task = None;
            state.status = self.status.clone();
            *self.done.done.lock() = true;
        }
        self.done.changed.notify_all();
        (self.server.notify)();
    }
}

fn effective_grants(
    grants: &BTreeMap<String, ModuleGrant>,
    enabled: &[String],
) -> BTreeMap<String, ModuleGrant> {
    let global = grants.get(ALL_MODULES);
    enabled
        .iter()
        .filter_map(|module| {
            grants
                .get(module)
                .or(global)
                .map(|grant| (module.clone(), *grant))
        })
        .collect()
}

pub(crate) struct Server {
    runtime: Weak<McpRuntime>,
    repository: Repository,
    state: Mutex<State>,
    notify: Arc<dyn Fn() + Send + Sync>,
    pub(crate) diagnostics: Arc<Diagnostics>,
    pub(crate) executor: Executor,
}

impl Server {
    pub(crate) fn new(
        runtime: Weak<McpRuntime>,
        storage: Storage,
        diagnostics: Arc<Diagnostics>,
        executor: Executor,
        notify: Arc<dyn Fn() + Send + Sync>,
    ) -> Arc<Self> {
        Arc::new(Self {
            runtime,
            repository: Repository(storage),
            state: Mutex::new(State::default()),
            notify,
            diagnostics,
            executor,
        })
    }

    pub(crate) fn status(&self) -> McpServiceStatus {
        self.state.lock().status.clone()
    }

    pub(crate) fn runtime(&self) -> AppResult<Arc<McpRuntime>> {
        self.runtime.upgrade().ok_or_else(invalid)
    }

    pub(crate) fn is_busy(&self) -> bool {
        self.state.lock().task.is_some()
    }

    pub(crate) fn while_stopped<T>(
        &self,
        operation: impl FnOnce() -> AppResult<T>,
    ) -> AppResult<T> {
        let state = self.state.lock();
        if state.task.is_some() {
            return Err(crate::modules::maintenance::participants::busy_error(
                crate::modules::maintenance::participants::MCP,
            ));
        }
        operation()
    }

    pub(crate) fn snapshot(&self) -> AppResult<McpSnapshot> {
        let state = self.state.lock();
        let port = self.repository.port()?;
        let running = state.status.state == McpServiceState::Running;
        Ok(McpSnapshot {
            running,
            stopping: state.status.state == McpServiceState::Stopping,
            port,
            endpoint: running.then(|| format!("http://127.0.0.1:{port}/mcp")),
            enabled_modules: self.repository.enabled_modules()?,
            credentials: self.repository.list()?,
        })
    }

    pub(crate) fn configure(&self, port: u16) -> AppResult<()> {
        let state = self.state.lock();
        if state.task.is_some() {
            return Err(AppError::custom(CustomErrorCode::McpBusy));
        }
        self.repository.set_port(port)
    }

    pub(crate) fn authenticate(&self, token_digest: &str) -> AppResult<Caller> {
        let mut state = self.state.lock();
        if state.status.state != McpServiceState::Running {
            return Err(AppError::custom(CustomErrorCode::McpUnauthorized));
        }
        let credential = self.repository.authenticate(token_digest)?;
        if state.retiring.contains(&credential.id) {
            return Err(AppError::custom(CustomErrorCode::McpUnauthorized));
        }
        let authorization = state
            .authorizations
            .entry(credential.id.clone())
            .or_default()
            .clone();
        let enabled = self.repository.enabled_modules()?;
        Ok(Caller::authenticated(
            credential.id,
            effective_grants(&credential.grants, &enabled),
            authorization,
        ))
    }

    fn validate(&self, input: &McpCredentialInput) -> AppResult<()> {
        if input.name.trim().is_empty()
            || input.name.chars().count() > 80
            || input.grants.is_empty()
        {
            return Err(invalid());
        }
        let catalog = self.runtime()?.registry.catalog();
        for (module, grant) in &input.grants {
            if module == ALL_MODULES
                || !catalog.iter().any(|entry| &entry.id == module)
                || !grant.read
                || (grant.delete && !grant.write)
            {
                return Err(invalid());
            }
        }
        Ok(())
    }

    pub(crate) fn set_module_enabled(&self, module_id: &str, enabled: bool) -> AppResult<()> {
        let runtime = self.runtime()?;
        if !runtime
            .registry
            .catalog()
            .iter()
            .any(|entry| entry.id == module_id)
        {
            return Err(invalid());
        }
        let authorizations = {
            let mut state = self.state.lock();
            let was_enabled = self
                .repository
                .enabled_modules()?
                .iter()
                .any(|id| id == module_id);
            if enabled == was_enabled {
                return Ok(());
            }
            self.repository.set_module_enabled(module_id, enabled)?;
            let authorizations = std::mem::take(&mut state.authorizations);
            for authorization in authorizations.values() {
                authorization.disable();
            }
            // Prevent new authentication until cancellation has targeted the old scope.
            runtime.registry.cancel_all();
            authorizations
        };
        for authorization in authorizations.values() {
            authorization.drain();
        }
        Ok(())
    }

    pub(crate) fn issue(&self, input: McpCredentialInput) -> AppResult<McpIssuedCredential> {
        self.validate(&input)?;
        let _state = self.state.lock();
        self.repository.issue(input, None)
    }

    fn retire<T>(
        &self,
        id: &str,
        operation: impl FnOnce(&Repository) -> AppResult<T>,
    ) -> AppResult<T> {
        let (result, authorization) = {
            let mut state = self.state.lock();
            if state.retiring.contains(id) {
                return Err(AppError::custom(CustomErrorCode::McpBusy));
            }
            let result = operation(&self.repository)?;
            state.retiring.insert(id.into());
            let authorization = state.authorizations.remove(id);
            if let Some(authorization) = &authorization {
                authorization.disable();
            }
            (result, authorization)
        };
        let runtime = self.runtime()?;
        runtime.registry.cancel_subject(id);
        if let Some(authorization) = authorization {
            authorization.drain();
        }
        runtime.registry.close_subject(id)?;
        self.state.lock().retiring.remove(id);
        Ok(result)
    }

    pub(crate) fn rotate(
        &self,
        id: &str,
        input: McpCredentialInput,
    ) -> AppResult<McpIssuedCredential> {
        self.validate(&input)?;
        self.retire(id, |repository| repository.issue(input, Some(id)))
    }

    pub(crate) fn update(&self, id: &str, input: McpCredentialInput) -> AppResult<()> {
        self.validate(&input)?;
        self.retire(id, |repository| repository.update(id, input))
    }

    pub(crate) fn revoke(&self, id: &str) -> AppResult<()> {
        self.retire(id, |repository| repository.delete(id))
    }

    pub(crate) async fn start(self: &Arc<Self>) -> AppResult<()> {
        self.start_with(Self::bind).await
    }

    async fn start_with(
        self: &Arc<Self>,
        bind: impl FnOnce(&Server) -> AppResult<(std::net::TcpListener, u16)> + Send + 'static,
    ) -> AppResult<()> {
        let cancel = CancellationToken::new();
        let done = Arc::new(Completion::default());
        {
            let mut state = self.state.lock();
            if state.task.is_some() {
                return Err(AppError::custom(CustomErrorCode::McpBusy));
            }
            state.authorizations.clear();
            state.task = Some(Task {
                cancel: cancel.clone(),
                done: done.clone(),
            });
            state.status = McpServiceStatus::starting();
        }
        (self.notify)();
        let mut finished = Finished {
            server: self.clone(),
            done,
            status: McpServiceStatus::error(AppError::custom(CustomErrorCode::McpTransport)),
        };
        let server = self.clone();
        let (ready, result) = tokio::sync::oneshot::channel();
        tauri::async_runtime::spawn(async move {
            let binding_server = server.clone();
            let bound = server
                .executor
                .blocking_unlogged(move || bind(&binding_server))
                .await
                .and_then(|(listener, port)| {
                    tokio::net::TcpListener::from_std(listener)
                        .map(|listener| (listener, port))
                        .map_err(|error| {
                            AppError::custom(CustomErrorCode::McpTransport).context(error)
                        })
                });
            let (listener, port) = match bound {
                Ok(bound) => bound,
                Err(error) => {
                    finished.status = McpServiceStatus::error(error.clone());
                    drop(finished);
                    let _ = ready.send(Err(error));
                    return;
                }
            };
            if !server.mark_running(&cancel) {
                drop(listener);
                finished.status = McpServiceStatus::stopped();
                drop(finished);
                let _ = ready.send(Ok(()));
                return;
            }
            let _ = ready.send(Ok(()));
            let router = transport::router(server.clone(), cancel.clone(), port);
            let listener = super::listener::Listener::new(listener, server.diagnostics.clone());
            let serve = axum::serve(listener, router)
                .with_graceful_shutdown(cancel.clone().cancelled_owned())
                .into_future();
            tokio::pin!(serve);
            let mut expiry = tokio::time::interval(Duration::from_secs(30));
            let mut failure = None;
            loop {
                tokio::select! {
                    result = &mut serve => {
                        if let Err(error) = result {
                            server.record_failure(&error);
                            failure = Some(AppError::custom(CustomErrorCode::McpTransport));
                        }
                        break;
                    }
                    _ = expiry.tick(), if !cancel.is_cancelled() => {
                        let runtime = server.runtime();
                        if let Ok(runtime) = runtime {
                            let _ = run_blocking(move || runtime.registry.busy().map(|_|())).await;
                        }
                    }
                }
            }
            server.request_stop();
            let cleanup = server.clone();
            if let Err(error) = run_blocking(move || cleanup.drain()).await {
                server.record_failure(&error);
                if failure.is_none() {
                    failure = Some(error);
                }
            }
            finished.status = match failure {
                Some(error) => McpServiceStatus::error(error),
                None => McpServiceStatus::stopped(),
            };
            drop(finished);
        });
        result
            .await
            .map_err(|_| AppError::custom(CustomErrorCode::McpTransport))?
    }

    fn bind(&self) -> AppResult<(std::net::TcpListener, u16)> {
        let port = self.repository.port()?;
        let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, port))
            .map_err(|error| AppError::custom(CustomErrorCode::McpTransport).context(error))?;
        listener
            .set_nonblocking(true)
            .map_err(|error| AppError::custom(CustomErrorCode::McpTransport).context(error))?;
        self.runtime()?.registry.reopen()?;
        Ok((listener, port))
    }

    fn mark_running(&self, cancel: &CancellationToken) -> bool {
        {
            let mut state = self.state.lock();
            if cancel.is_cancelled() {
                return false;
            }
            state.status = McpServiceStatus::running();
        }
        (self.notify)();
        true
    }

    fn record_failure(&self, error: &dyn std::fmt::Display) {
        if let Some(mut recorder) = self.diagnostics.begin("mcp", "server", "127.0.0.1") {
            recorder.transport_error(error);
            recorder.finish(Some(&AppError::custom(CustomErrorCode::McpTransport)));
        }
    }

    fn drain(&self) -> AppResult<()> {
        let authorizations = {
            let mut state = self.state.lock();
            for authorization in state.authorizations.values() {
                authorization.disable();
            }
            std::mem::take(&mut state.authorizations)
        };
        let runtime = self.runtime()?;
        runtime.registry.cancel_all();
        for authorization in authorizations.values() {
            authorization.drain();
        }
        runtime.registry.shutdown()
    }

    fn request_stop(&self) -> Option<Arc<Completion>> {
        let (done, changed) = {
            let mut state = self.state.lock();
            if let Some(task) = &state.task {
                let done = task.done.clone();
                task.cancel.cancel();
                for authorization in state.authorizations.values() {
                    authorization.disable();
                }
                let changed = state.status.state != McpServiceState::Stopping;
                if changed {
                    state.status = McpServiceStatus::stopping();
                    if let Ok(runtime) = self.runtime() {
                        runtime.registry.cancel_all();
                    }
                }
                (Some(done), changed)
            } else {
                (None, false)
            }
        };
        if changed {
            (self.notify)();
        }
        done
    }

    pub(crate) fn stop_blocking(&self) {
        if let Some(done) = self.request_stop() {
            let mut finished = done.done.lock();
            while !*finished {
                done.changed.wait(&mut finished);
            }
        }
    }
}

#[cfg(test)]
#[path = "server_tests.rs"]
mod tests;
