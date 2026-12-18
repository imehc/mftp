//! Official CLI probing, per-session capability checks and bounded process execution.
use std::collections::HashSet;
use std::ffi::OsStr;
use std::fs;
use std::io::Read;
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::ExitStatusExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use super::discovery::Candidate;
use super::model::{AgentSessionAction, AgentSessionActions, AgentSessionSummary, SessionAgent};
use crate::core::diagnostics::Diagnostics;
use crate::error::{AppError, AppResult, CustomErrorCode};

const PROBE_TIMEOUT: Duration = Duration::from_secs(6);
const ACTION_TIMEOUT: Duration = Duration::from_secs(20);
const OUTPUT_LIMIT: usize = 64 * 1024;
const POLL_INTERVAL: Duration = Duration::from_millis(25);
const DRAIN_GRACE: Duration = Duration::from_millis(150);
const OPENCODE_APP_CLI: &str = "/Applications/OpenCode.app/Contents/Resources/opencode-cli";

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(super) struct CodexCli {
    pub path: PathBuf,
    pub archive: bool,
    pub unarchive: bool,
    pub delete: bool,
}

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(super) struct CliCapabilities {
    pub codex: Option<CodexCli>,
    pub opencode_delete: Option<PathBuf>,
    pub antigravity_delete: Option<PathBuf>,
}

#[derive(Debug, Clone)]
pub(super) enum CliProbeMode {
    #[cfg_attr(test, allow(dead_code))]
    System,
    #[cfg(test)]
    Disabled,
    #[cfg(test)]
    SearchDirs {
        dirs: Vec<PathBuf>,
        action_timeout: Duration,
    },
}

impl Default for CliProbeMode {
    fn default() -> Self {
        #[cfg(test)]
        {
            Self::Disabled
        }
        #[cfg(not(test))]
        {
            Self::System
        }
    }
}

impl CliProbeMode {
    pub(super) fn action_timeout(&self) -> Duration {
        match self {
            Self::System => ACTION_TIMEOUT,
            #[cfg(test)]
            Self::Disabled => ACTION_TIMEOUT,
            #[cfg(test)]
            Self::SearchDirs { action_timeout, .. } => *action_timeout,
        }
    }
}

#[derive(Debug, Clone)]
pub(super) struct CommandSpec {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub display: String,
    pub target: String,
}

struct ProcessOutput {
    stdout: Vec<u8>,
    stderr: Vec<u8>,
    exit_code: Option<i32>,
    signal: Option<String>,
    timed_out: bool,
}

pub(super) fn probe(home: &Path, mode: &CliProbeMode) -> CliCapabilities {
    let (search_dirs, extra_opencode) = match mode {
        CliProbeMode::System => (system_search_dirs(home), Some(PathBuf::from(OPENCODE_APP_CLI))),
        #[cfg(test)]
        CliProbeMode::Disabled => return CliCapabilities::default(),
        #[cfg(test)]
        CliProbeMode::SearchDirs { dirs, .. } => (dirs.clone(), None),
    };

    let codex = find_executable("codex", &search_dirs, None).and_then(probe_codex);
    let opencode_delete =
        find_executable("opencode", &search_dirs, extra_opencode.as_deref()).and_then(probe_opencode);
    let antigravity_delete =
        find_executable("agy", &search_dirs, None).and_then(probe_antigravity);

    CliCapabilities {
        codex,
        opencode_delete,
        antigravity_delete,
    }
}

pub(super) fn session_actions(
    home: &Path,
    resource: &Candidate,
    summary: &AgentSessionSummary,
    cli: &CliCapabilities,
) -> AgentSessionActions {
    let Some(session_id) = summary.session_id.as_deref() else {
        return AgentSessionActions::default();
    };
    match resource.agent {
        SessionAgent::Codex => {
            let Some(codex) = &cli.codex else {
                return AgentSessionActions::default();
            };
            if uuid::Uuid::parse_str(session_id).is_err() {
                return AgentSessionActions::default();
            }
            AgentSessionActions {
                archive: !summary.archived && codex.archive,
                unarchive: summary.archived && codex.unarchive,
                delete: codex.delete,
            }
        }
        SessionAgent::Opencode => AgentSessionActions {
            archive: false,
            unarchive: false,
            delete: cli.opencode_delete.is_some() && is_safe_session_id(session_id),
        },
        SessionAgent::Antigravity => AgentSessionActions {
            archive: false,
            unarchive: false,
            delete: cli.antigravity_delete.is_some()
                && is_safe_session_id(session_id)
                && is_default_antigravity_path(home, &resource.path),
        },
        _ => AgentSessionActions::default(),
    }
}

pub(super) fn build_command(
    home: &Path,
    resource: &Candidate,
    summary: &AgentSessionSummary,
    action: AgentSessionAction,
    cli: &CliCapabilities,
) -> AppResult<CommandSpec> {
    let supported = session_actions(home, resource, summary, cli);
    let allowed = match action {
        AgentSessionAction::Archive => supported.archive,
        AgentSessionAction::Unarchive => supported.unarchive,
        AgentSessionAction::Delete => supported.delete,
    };
    if !allowed {
        return Err(AppError::custom(CustomErrorCode::AgentSessionActionUnsupported));
    }
    let session_id = summary
        .session_id
        .as_deref()
        .ok_or_else(|| AppError::custom(CustomErrorCode::AgentSessionActionUnsupported))?;
    let target = format!("{}:{}", resource.agent.slug(), session_id);

    match (resource.agent, action) {
        (SessionAgent::Codex, AgentSessionAction::Archive) => {
            let codex = cli
                .codex
                .as_ref()
                .ok_or_else(|| AppError::custom(CustomErrorCode::AgentSessionActionUnsupported))?;
            Ok(CommandSpec {
                program: codex.path.clone(),
                args: vec!["archive".into(), session_id.to_owned()],
                display: format!("codex archive {session_id}"),
                target,
            })
        }
        (SessionAgent::Codex, AgentSessionAction::Unarchive) => {
            let codex = cli
                .codex
                .as_ref()
                .ok_or_else(|| AppError::custom(CustomErrorCode::AgentSessionActionUnsupported))?;
            Ok(CommandSpec {
                program: codex.path.clone(),
                args: vec!["unarchive".into(), session_id.to_owned()],
                display: format!("codex unarchive {session_id}"),
                target,
            })
        }
        (SessionAgent::Codex, AgentSessionAction::Delete) => {
            let codex = cli
                .codex
                .as_ref()
                .ok_or_else(|| AppError::custom(CustomErrorCode::AgentSessionActionUnsupported))?;
            Ok(CommandSpec {
                program: codex.path.clone(),
                args: vec!["delete".into(), "--force".into(), session_id.to_owned()],
                display: format!("codex delete --force {session_id}"),
                target,
            })
        }
        (SessionAgent::Opencode, AgentSessionAction::Delete) => {
            let program = cli
                .opencode_delete
                .clone()
                .ok_or_else(|| AppError::custom(CustomErrorCode::AgentSessionActionUnsupported))?;
            Ok(CommandSpec {
                program,
                args: vec!["session".into(), "delete".into(), session_id.to_owned()],
                display: format!("opencode session delete {session_id}"),
                target,
            })
        }
        (SessionAgent::Antigravity, AgentSessionAction::Delete) => {
            let program = cli
                .antigravity_delete
                .clone()
                .ok_or_else(|| AppError::custom(CustomErrorCode::AgentSessionActionUnsupported))?;
            Ok(CommandSpec {
                program,
                args: vec![
                    "conversations".into(),
                    "clean".into(),
                    "--yes".into(),
                    session_id.to_owned(),
                ],
                display: format!("agy conversations clean --yes {session_id}"),
                target,
            })
        }
        _ => Err(AppError::custom(CustomErrorCode::AgentSessionActionUnsupported)),
    }
}

pub(super) fn execute(
    spec: &CommandSpec,
    action: AgentSessionAction,
    timeout: Duration,
    diagnostics: Option<&Diagnostics>,
) -> AppResult<()> {
    let action_label = match action {
        AgentSessionAction::Archive => "session.archive",
        AgentSessionAction::Unarchive => "session.unarchive",
        AgentSessionAction::Delete => "session.delete",
    };
    let mut recorder = diagnostics.and_then(|d| d.begin("agent_sessions", action_label, &spec.target));
    let cmd_index = recorder
        .as_mut()
        .and_then(|rec| rec.command(&spec.display, true));

    let output = match run_bounded(&spec.program, &spec.args, timeout) {
        Ok(output) => output,
        Err(err) => {
            if let Some(rec) = recorder.as_mut() {
                if let Some(index) = cmd_index {
                    rec.command_end(index, None, None);
                }
                rec.finish(Some(&err));
            }
            return Err(err);
        }
    };

    if let Some(rec) = recorder.as_mut() {
        if let Some(index) = cmd_index {
            if !output.stdout.is_empty() {
                rec.command_bytes(index, false, &output.stdout);
            }
            if !output.stderr.is_empty() {
                rec.command_bytes(index, true, &output.stderr);
            }
            rec.command_end(index, output.exit_code, output.signal.as_deref());
        }
    }

    let result = if output.timed_out {
        Err(AppError::custom(CustomErrorCode::AgentSessionActionTimeout))
    } else if output.exit_code == Some(0) {
        Ok(())
    } else {
        Err(AppError::custom(CustomErrorCode::AgentSessionActionFailed))
    };

    if let Some(rec) = recorder.as_mut() {
        rec.finish(result.as_ref().err());
    }
    result
}

fn system_search_dirs(home: &Path) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let mut seen = HashSet::new();
    let mut push = |dir: PathBuf| {
        if !dir.as_os_str().is_empty() && seen.insert(dir.clone()) {
            dirs.push(dir);
        }
    };
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            push(dir);
        }
    }
    push(PathBuf::from("/opt/homebrew/bin"));
    push(PathBuf::from("/usr/local/bin"));
    push(home.join(".local/bin"));
    push(home.join(".opencode/bin"));
    push(home.join(".cargo/bin"));
    dirs
}

fn find_executable(name: &str, search_dirs: &[PathBuf], fallback: Option<&Path>) -> Option<PathBuf> {
    for dir in search_dirs {
        let candidate = dir.join(name);
        if is_executable(&candidate) {
            return Some(candidate);
        }
    }
    fallback.filter(|path| is_executable(path)).map(Path::to_path_buf)
}

fn is_executable(path: &Path) -> bool {
    fs::metadata(path)
        .map(|meta| meta.is_file() && (meta.permissions().mode() & 0o111 != 0))
        .unwrap_or(false)
}

fn probe_codex(path: PathBuf) -> Option<CodexCli> {
    let help = probe_help(&path, &["--help"])?;
    let archive = has_subcommand(&help, "archive");
    let unarchive = has_subcommand(&help, "unarchive");
    let delete = has_subcommand(&help, "delete")
        && probe_help(&path, &["delete", "--help"]).is_some_and(|text| text.contains("--force"));
    (archive || unarchive || delete).then_some(CodexCli {
        path,
        archive,
        unarchive,
        delete,
    })
}

fn probe_opencode(path: PathBuf) -> Option<PathBuf> {
    let help = probe_help(&path, &["session", "--help"])?;
    has_subcommand(&help, "delete").then_some(path)
}

fn probe_antigravity(path: PathBuf) -> Option<PathBuf> {
    let help = probe_help(&path, &["conversations", "clean", "--help"])?;
    help.contains("--yes").then_some(path)
}

fn probe_help(program: &Path, args: &[&str]) -> Option<String> {
    let owned: Vec<String> = args.iter().map(|arg| (*arg).to_owned()).collect();
    let output = run_bounded(program, &owned, PROBE_TIMEOUT).ok()?;
    if output.timed_out || output.exit_code != Some(0) {
        return None;
    }
    let mut combined = String::from_utf8_lossy(&output.stdout).into_owned();
    if !output.stderr.is_empty() {
        combined.push('\n');
        combined.push_str(&String::from_utf8_lossy(&output.stderr));
    }
    Some(combined)
}

fn has_subcommand(help_text: &str, name: &str) -> bool {
    help_text
        .lines()
        .any(|line| line.trim_start().split_whitespace().next() == Some(name))
}

fn is_safe_session_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 256
        && !id.starts_with('-')
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.' | b':' | b'@'))
}

fn is_default_antigravity_path(home: &Path, path: &Path) -> bool {
    let default_root = home.join(".gemini/antigravity-cli/conversations");
    let Ok(canonical_root) = default_root.canonicalize() else {
        return false;
    };
    let Ok(canonical_path) = path.canonicalize() else {
        return false;
    };
    canonical_path.starts_with(&canonical_root)
}

fn run_bounded(
    program: &Path,
    args: &[String],
    timeout: Duration,
) -> AppResult<ProcessOutput> {
    let mut child = Command::new(program)
        .args(args.iter().map(OsStr::new))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| AppError::custom(CustomErrorCode::AgentSessionActionFailed))?;

    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();
    let (out_tx, out_rx) = std::sync::mpsc::channel();
    let (err_tx, err_rx) = std::sync::mpsc::channel();
    let stdout_handle = std::thread::spawn(move || {
        let _ = out_tx.send(read_limited(stdout_pipe, OUTPUT_LIMIT));
    });
    let stderr_handle = std::thread::spawn(move || {
        let _ = err_tx.send(read_limited(stderr_pipe, OUTPUT_LIMIT));
    });

    let started = Instant::now();
    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) => {
                if started.elapsed() >= timeout {
                    timed_out = true;
                    let _ = child.kill();
                    break child.wait().ok();
                }
                std::thread::sleep(POLL_INTERVAL);
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                break None;
            }
        }
    };

    let (stdout, stderr) = if timed_out {
        (
            out_rx.recv_timeout(DRAIN_GRACE).unwrap_or_default(),
            err_rx.recv_timeout(DRAIN_GRACE).unwrap_or_default(),
        )
    } else {
        let _ = stdout_handle.join();
        let _ = stderr_handle.join();
        (
            out_rx.try_recv().unwrap_or_default(),
            err_rx.try_recv().unwrap_or_default(),
        )
    };
    let exit_code = status.and_then(|s| s.code());
    let signal = status.and_then(|s| s.signal().map(|sig| format!("SIG{sig}")));

    Ok(ProcessOutput {
        stdout,
        stderr,
        exit_code,
        signal,
        timed_out,
    })
}

fn read_limited<R: Read>(pipe: Option<R>, limit: usize) -> Vec<u8> {
    let Some(mut reader) = pipe else {
        return Vec::new();
    };
    let mut buffer = Vec::new();
    let mut chunk = [0_u8; 4096];
    loop {
        match reader.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(n) => {
                if buffer.len() < limit {
                    let take = n.min(limit - buffer.len());
                    buffer.extend_from_slice(&chunk[..take]);
                }
            }
        }
    }
    buffer
}
