use super::{catalog, device::Device, files, model::*};
use crate::core::operations::{OperationLease, Operations};
use crate::error::{AppError, AppResult, CustomErrorCode};
use parking_lot::{Condvar, Mutex};
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Arc,
};
use std::time::Duration;

/// Loaded weights stay in memory this long after the last translation.
const IDLE_RELEASE: Duration = Duration::from_secs(180);

struct Active {
    owner: String,
    cancel: Arc<AtomicBool>,
    task: TranslationTask,
}

pub(crate) struct TranslationService {
    pub(super) root: PathBuf,
    operations: Arc<Operations>,
    active: Mutex<Option<Active>>,
    idle: Condvar,
    device: Mutex<Option<Device>>,
    /// Bumped per translation so only the latest idle timer frees the engine.
    uses: AtomicU64,
}

pub(super) struct Worker {
    service: Arc<TranslationService>,
    pub cancel: Arc<AtomicBool>,
    pub id: String,
    _lease: OperationLease,
}

impl Drop for Worker {
    fn drop(&mut self) {
        let mut active = self.service.active.lock();
        if active
            .as_ref()
            .is_some_and(|job| job.task.request_id == self.id)
        {
            *active = None;
            self.service.idle.notify_all();
        }
    }
}

impl Worker {
    pub fn progress(&self, phase: TranslationPhase, completed: u64) {
        let mut active = self.service.active.lock();
        if let Some(active) = active.as_mut().filter(|job| job.task.request_id == self.id) {
            if !active.cancel.load(Ordering::Acquire) {
                active.task.phase = phase;
            }
            active.task.completed_bytes = completed as f64;
        }
    }
}

impl TranslationService {
    pub(crate) fn model_root(data: &std::path::Path) -> PathBuf {
        // Tauri's Android data path is Context.dataDir; Android automatically
        // excludes the no_backup child from cloud and device-transfer backups.
        #[cfg(target_os = "android")]
        let data = data.join("no_backup");
        data.join("translation-models")
    }

    pub(crate) fn clear(&self) -> AppResult<()> {
        let active = self.active.lock();
        if active.is_some() {
            return Err(AppError::custom(CustomErrorCode::TranslationBusy));
        }
        mftp_translation_engine::release();
        drop(active);
        match std::fs::remove_dir_all(&self.root) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error.into()),
        }
    }

    pub(crate) fn new(root: PathBuf, operations: Arc<Operations>) -> Self {
        Self {
            root,
            operations,
            active: Mutex::new(None),
            idle: Condvar::new(),
            device: Mutex::new(None),
            uses: AtomicU64::new(0),
        }
    }

    pub(super) fn begin(
        self: &Arc<Self>,
        owner: String,
        id: String,
        model_id: &str,
    ) -> AppResult<Worker> {
        let model = catalog::find(model_id)?;
        if uuid::Uuid::parse_str(&id).is_err() {
            return Err(AppError::custom(CustomErrorCode::TranslationInputInvalid));
        }
        let lease = self.operations.begin()?;
        let mut active = self.active.lock();
        if active.is_some() {
            return Err(AppError::custom(CustomErrorCode::TranslationBusy));
        }
        let cancel = Arc::new(AtomicBool::new(false));
        *active = Some(Active {
            owner,
            cancel: cancel.clone(),
            task: TranslationTask {
                request_id: id.clone(),
                model_id: model.id.into(),
                phase: TranslationPhase::Preparing,
                completed_bytes: 0.0,
                total_bytes: model.bytes as f64,
            },
        });
        Ok(Worker {
            service: self.clone(),
            cancel,
            id,
            _lease: lease,
        })
    }

    pub(crate) fn cancel(&self, owner: &str, id: &str) {
        if let Some(active) = self
            .active
            .lock()
            .as_mut()
            .filter(|job| job.owner == owner && job.task.request_id == id)
        {
            active.cancel.store(true, Ordering::Release);
            active.task.phase = TranslationPhase::Stopping;
        }
    }

    #[cfg(desktop)]
    pub(crate) fn cancel_owner(&self, owner: &str) -> Option<String> {
        let mut active = self.active.lock();
        let job = active.as_mut().filter(|job| job.owner == owner)?;
        job.cancel.store(true, Ordering::Release);
        job.task.phase = TranslationPhase::Stopping;
        Some(job.task.request_id.clone())
    }

    #[cfg(desktop)]
    pub(crate) fn cancel_prefix(&self, prefix: &str) -> bool {
        let mut active = self.active.lock();
        let Some(job) = active.as_mut().filter(|job| job.owner.starts_with(prefix)) else {
            return false;
        };
        job.cancel.store(true, Ordering::Release);
        job.task.phase = TranslationPhase::Stopping;
        true
    }

    #[cfg(desktop)]
    pub(crate) fn is_owner_active(&self, prefix: &str) -> bool {
        self.active
            .lock()
            .as_ref()
            .is_some_and(|job| job.owner.starts_with(prefix))
    }

    pub(crate) fn is_busy(&self) -> bool {
        self.active.lock().is_some()
    }

    pub(crate) fn shutdown(&self) {
        let mut active = self.active.lock();
        if let Some(active) = active.as_mut() {
            active.cancel.store(true, Ordering::Release);
            active.task.phase = TranslationPhase::Stopping;
        }
        while active.is_some() {
            self.idle.wait(&mut active);
        }
        mftp_translation_engine::release();
    }

    fn schedule_release(self: Arc<Self>) {
        let generation = self.uses.fetch_add(1, Ordering::AcqRel) + 1;
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(IDLE_RELEASE).await;
            // Holding `active` keeps a new request from starting while weights are freed.
            let active = self.active.lock();
            if active.is_none() && self.uses.load(Ordering::Acquire) == generation {
                mftp_translation_engine::release();
            }
        });
    }

    pub(super) fn snapshot(&self) -> AppResult<TranslationSnapshot> {
        // Busy snapshots are polled every 500 ms. Reuse the last idle probe.
        let busy = self.is_busy();
        let device = {
            let mut cached = self.device.lock();
            if !busy {
                *cached = None;
            }
            *cached.get_or_insert_with(|| Device::detect(&self.root))
        };
        self.snapshot_for(device)
    }

    pub(super) fn snapshot_for(&self, device: Device) -> AppResult<TranslationSnapshot> {
        let preference = files::preference(&self.root)?;
        let mut models = catalog::available()
            .map(|spec| {
                let installed =
                    files::size(&files::model_path(&self.root, spec))? == Some(spec.bytes);
                let partial = files::size(&files::partial_path(&self.root, spec))?.unwrap_or(0);
                Ok(device.view(spec, installed, partial))
            })
            .collect::<AppResult<Vec<_>>>()?;
        let selected_id = device.choose(&mut models, preference.as_deref());
        Ok(TranslationSnapshot {
            models,
            selected_id,
            task: self
                .active
                .lock()
                .as_ref()
                .map(|active| active.task.clone()),
        })
    }

    // Preserve explicit preferences during temporary memory pressure. Pin the
    // implicit fallback before a second installation can change its ranking.
    pub(super) fn pin_selection(&self, device: Device) -> AppResult<()> {
        let preference = files::preference(&self.root)?;
        let snapshot = self.snapshot_for(device)?;
        if !snapshot.selected_id.is_empty()
            && !snapshot
                .models
                .iter()
                .any(|model| model.installed && Some(model.id.as_str()) == preference.as_deref())
        {
            files::select(&self.root, &snapshot.selected_id)?;
        }
        Ok(())
    }

    pub(super) fn remove(&self, worker: &Worker, model_id: &str, device: Device) -> AppResult<()> {
        files::cancelled(&worker.cancel)?;
        let model = catalog::find(model_id)?;
        let current = self.snapshot_for(device)?.selected_id;
        // Mapped weights must be unloaded before deletion (required on Windows).
        mftp_translation_engine::release();
        let path = files::model_path(&self.root, model);
        let partial = files::partial_path(&self.root, model);
        for file in [
            files::verified_path(&path),
            partial.with_extension("etag"),
            partial,
            path,
        ] {
            if files::size(&file)?.is_some() {
                std::fs::remove_file(file)?;
            }
        }
        if current == model.id {
            self.pin_selection(device)?;
        }
        Ok(())
    }

    pub(super) fn select(&self, worker: &Worker, id: &str) -> AppResult<()> {
        let model = catalog::find(id)?;
        Device::detect(&self.root).require(model)?;
        let path = files::model_path(&self.root, model);
        if files::size(&path)?.is_none() {
            return Err(AppError::custom(CustomErrorCode::TranslationNotInstalled));
        }
        worker.progress(TranslationPhase::Verifying, 0);
        files::verify_once(&path, model, &worker.cancel)?;
        files::cancelled(&worker.cancel)?;
        files::select(&self.root, id)?;
        mftp_translation_engine::release();
        Ok(())
    }

    pub(super) fn generate(
        &self,
        worker: &Worker,
        request: &TranslationRequest,
        emit: impl FnMut(TranslationOutput) -> AppResult<()>,
    ) -> AppResult<String> {
        self.generate_with(worker, request, true, emit)
    }

    pub(super) fn generate_installed(
        &self,
        worker: &Worker,
        request: &TranslationRequest,
        emit: impl FnMut(TranslationOutput) -> AppResult<()>,
    ) -> AppResult<String> {
        self.generate_with(worker, request, false, emit)
    }

    fn generate_with(
        &self,
        worker: &Worker,
        request: &TranslationRequest,
        require_selected: bool,
        mut emit: impl FnMut(TranslationOutput) -> AppResult<()>,
    ) -> AppResult<String> {
        let model = catalog::find(&request.model_id)?;
        let device = Device::detect(&self.root);
        device.require(model)?;
        let path = files::model_path(&self.root, model);
        if files::size(&path)?.is_none() {
            return Err(AppError::custom(CustomErrorCode::TranslationNotInstalled));
        }
        if require_selected && self.snapshot_for(device)?.selected_id != request.model_id {
            return Err(AppError::custom(CustomErrorCode::TranslationModelChanged));
        }
        let prompt = model.profile.prompt(
            &request.source_language,
            &request.target_language,
            &request.text,
        )?;
        worker.progress(TranslationPhase::Verifying, 0);
        // STQ tensor remapping is enabled only after checking this exact official artifact.
        files::verify_once(&path, model, &worker.cancel)?;
        worker.progress(TranslationPhase::Loading, model.bytes);
        let mut pending = Vec::new();
        let mut sequence = 0;
        let mut generating = false;
        let mut output_error = None;
        let mut complete_text = String::new();
        let result = mftp_translation_engine::translate(
            &path,
            &prompt,
            &model.profile.parameters(model.format),
            &worker.cancel,
            |chunk| {
                if !generating {
                    generating = true;
                    worker.progress(TranslationPhase::Generating, model.bytes);
                }
                pending.extend_from_slice(chunk);
                let count = match std::str::from_utf8(&pending) {
                    Ok(text) => text.len(),
                    Err(error) if error.error_len().is_none() => error.valid_up_to(),
                    Err(_) => {
                        output_error = Some(AppError::custom(CustomErrorCode::TranslationEngine));
                        return false;
                    }
                };
                if count == 0 {
                    return true;
                }
                let text = String::from_utf8_lossy(&pending[..count]).into_owned();
                complete_text.push_str(&text);
                pending.drain(..count);
                sequence += 1;
                match emit(TranslationOutput {
                    request_id: worker.id.clone(),
                    sequence,
                    text,
                }) {
                    Ok(()) => true,
                    Err(error) => {
                        output_error = Some(error);
                        false
                    }
                }
            },
        );
        worker.service.clone().schedule_release();
        if let Some(error) = output_error {
            return Err(error);
        }
        if result.is_ok() && !pending.is_empty() {
            return Err(AppError::custom(CustomErrorCode::TranslationEngine));
        }
        result.map_err(|failure| {
            use mftp_translation_engine::Failure;
            match failure {
                Failure::Cancelled => AppError::custom(CustomErrorCode::TranslationCancelled),
                Failure::InputLimit => AppError::custom(CustomErrorCode::TranslationInputLimit),
                Failure::OutputLimit => AppError::custom(CustomErrorCode::TranslationOutputLimit),
                Failure::Engine(error) => {
                    AppError::custom(CustomErrorCode::TranslationEngine).context(error)
                }
            }
        })?;
        Ok(complete_text)
    }
}
