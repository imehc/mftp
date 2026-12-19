//! Orchestrates official CLI session mutations with scan exclusivity and index refresh.
use std::sync::atomic::AtomicBool;

use super::cli::{self, CliCapabilities};
use super::model::{AgentSessionAction, AgentSessionActionResult};
use super::service::{error, AgentSessionService};
use crate::core::diagnostics::Diagnostics;
use crate::error::{AppResult, CustomErrorCode};

impl AgentSessionService {
    pub(super) fn cli_capabilities(&self, refresh: bool) -> CliCapabilities {
        let mut cached = self.cli.lock();
        if !refresh {
            if let Some(value) = cached.as_ref() {
                return value.clone();
            }
        }
        let probed = cli::probe(&self.home, &self.cli_mode);
        *cached = Some(probed.clone());
        probed
    }

    pub(super) fn mutate(
        &self,
        generation: &str,
        key: &str,
        action: AgentSessionAction,
        diagnostics: Option<&Diagnostics>,
    ) -> AppResult<AgentSessionActionResult> {
        let _scan = self
            .scan_gate
            .try_lock()
            .ok_or_else(|| error(CustomErrorCode::AgentSessionBusy))?;

        let old = self.index.lock().clone();
        let current_generation = old
            .snapshot
            .as_ref()
            .map(|snapshot| snapshot.generation.as_str());
        if current_generation != Some(generation) {
            return Err(error(CustomErrorCode::AgentSessionChanged));
        }

        let target = old
            .entries
            .iter()
            .find(|entry| entry.summary.key == key)
            .cloned()
            .ok_or_else(|| error(CustomErrorCode::AgentSessionMissing))?;

        let capabilities = self.cli_capabilities(false);
        let spec = cli::build_command(
            &self.home,
            &target.resource,
            &target.summary,
            action,
            &capabilities,
        )?;

        cli::execute(&spec, action, self.cli_mode.action_timeout(), diagnostics)?;

        let cancel = AtomicBool::new(false);
        let snapshot = self.build_index(&old, &cancel, false, |_| {})?;
        let session_key = if action == AgentSessionAction::Delete {
            None
        } else {
            let refreshed = self.index.lock().clone();
            let target_agent = target.summary.agent;
            let target_id = target.summary.session_id.as_deref();
            refreshed
                .entries
                .iter()
                .find(|entry| {
                    entry.summary.agent == target_agent
                        && target_id.is_some()
                        && entry.summary.session_id.as_deref() == target_id
                })
                .or_else(|| {
                    refreshed
                        .entries
                        .iter()
                        .find(|entry| entry.summary.key == key)
                })
                .map(|entry| entry.summary.key.clone())
        };

        Ok(AgentSessionActionResult {
            snapshot,
            session_key,
        })
    }
}
