use super::{
    catalog::{ModelSpec, Profile},
    model::{
        TranslationModel, TranslationRecommendation as Reason, TranslationRestriction as Limit,
        TranslationTier as Tier,
    },
};
use crate::error::{AppError, AppResult, CustomErrorCode};
use std::{path::Path, sync::OnceLock};

const GIB: u64 = 1024 * 1024 * 1024;
pub(super) const STORAGE_MARGIN: u64 = 16 * 1024 * 1024;

#[derive(Clone, Copy)]
pub(super) struct Device {
    pub mobile: bool,
    pub physical: Option<u64>,
    pub available: Option<u64>,
    pub free_disk: Option<u64>,
    pub q4_validated: bool,
    pub mt3_validated: bool,
    pub prefer_mt3: bool,
}

impl Device {
    pub fn detect(root: &Path) -> Self {
        static PHYSICAL: OnceLock<Option<u64>> = OnceLock::new();
        Self {
            mobile: cfg!(mobile),
            physical: *PHYSICAL.get_or_init(physical_memory),
            available: available_memory(),
            free_disk: root
                .ancestors()
                .find_map(|dir| fs2::available_space(dir).ok()),
            // Gate each new target on native validation. Keep the proven MT2 default.
            q4_validated: cfg!(desktop),
            mt3_validated: cfg!(all(target_os = "macos", target_arch = "aarch64")),
            prefer_mt3: false,
        }
    }

    pub fn restriction(self, spec: &ModelSpec) -> Option<Limit> {
        if spec.license.is_none() {
            return Some(Limit::LicenseReview);
        }
        if self.mobile && spec.tier() == Tier::Balanced {
            if self.physical.is_none_or(|bytes| bytes <= 4 * GIB) {
                return Some(Limit::PhysicalMemory);
            }
            if !self.q4_validated {
                return Some(Limit::PendingValidation);
            }
            // Reserve space for the context and working buffers in addition to the weights.
            if self
                .available
                .is_none_or(|bytes| bytes < spec.bytes + GIB / 2)
            {
                return Some(Limit::MemoryPressure);
            }
        }
        if matches!(spec.profile, Profile::HyMt3) && !self.mt3_validated {
            return Some(Limit::PendingValidation);
        }
        None
    }

    pub fn require(self, spec: &ModelSpec) -> AppResult<()> {
        if self.restriction(spec).is_some() {
            return Err(AppError::custom(
                CustomErrorCode::TranslationModelRestricted,
            ));
        }
        Ok(())
    }

    pub fn view(self, spec: &ModelSpec, installed: bool, partial: u64) -> TranslationModel {
        let mut view = spec.view(installed, partial);
        view.restriction = self.restriction(spec).or_else(|| {
            let needed = spec.bytes.saturating_sub(partial) + STORAGE_MARGIN;
            (!installed && self.free_disk.is_some_and(|space| space < needed))
                .then_some(Limit::Storage)
        });
        view
    }

    pub fn choose(self, models: &mut [TranslationModel], preference: Option<&str>) -> String {
        for model in models.iter_mut() {
            model.recommendation = None;
        }
        let balanced = !self.mobile
            || (self.q4_validated && self.physical.is_some_and(|bytes| bytes >= 8 * GIB));
        let priority = |model: &TranslationModel| {
            (
                (model.tier == Tier::Balanced) == balanced,
                (model.family == Profile::HyMt3.family()) == self.prefer_mt3,
            )
        };
        if let Some(best) = models
            .iter_mut()
            .filter(|model| model.restriction.is_none())
            .max_by_key(|model| priority(model))
        {
            best.recommendation = Some(match best.tier {
                Tier::Light => Reason::LowMemory,
                Tier::Balanced => Reason::Balanced,
            });
        }
        // A missing v1 preference is normal on upgrades from a single-model catalog.
        models
            .iter()
            .filter(|model| model.installed && model.restriction.is_none())
            .max_by_key(|model| (Some(model.id.as_str()) == preference, priority(model)))
            .map(|model| model.id.clone())
            .unwrap_or_default()
    }
}

#[cfg(target_os = "ios")]
pub(super) fn dotprod() -> bool {
    static ACTIVE: OnceLock<bool> = OnceLock::new();
    *ACTIVE.get_or_init(mftp_translation_engine::arm_dotprod_active)
}

#[cfg(any(target_os = "android", target_os = "linux"))]
fn meminfo(field: &str) -> Option<u64> {
    std::fs::read_to_string("/proc/meminfo")
        .ok()?
        .lines()
        .find_map(|line| {
            line.strip_prefix(field)?
                .split_whitespace()
                .next()?
                .parse::<u64>()
                .ok()?
                .checked_mul(1024)
        })
}

#[cfg(any(target_os = "android", target_os = "linux"))]
fn physical_memory() -> Option<u64> {
    meminfo("MemTotal:")
}

#[cfg(target_vendor = "apple")]
fn physical_memory() -> Option<u64> {
    Some(objc2_foundation::NSProcessInfo::processInfo().physicalMemory())
}

#[cfg(windows)]
fn physical_memory() -> Option<u64> {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetPhysicallyInstalledSystemMemory(kib: *mut u64) -> i32;
    }
    let mut kib = 0;
    // Windows writes one ULONGLONG to this stack slot on success.
    (unsafe { GetPhysicallyInstalledSystemMemory(&mut kib) } != 0)
        .then_some(kib)?
        .checked_mul(1024)
}

#[cfg(not(any(
    windows,
    target_vendor = "apple",
    target_os = "android",
    target_os = "linux"
)))]
fn physical_memory() -> Option<u64> {
    None
}

#[cfg(target_os = "android")]
fn available_memory() -> Option<u64> {
    meminfo("MemAvailable:")
}

#[cfg(target_os = "ios")]
fn available_memory() -> Option<u64> {
    unsafe extern "C" {
        fn os_proc_available_memory() -> usize;
    }
    // iOS reports the remaining allocation budget of the calling process.
    Some(unsafe { os_proc_available_memory() } as u64)
}

#[cfg(desktop)]
fn available_memory() -> Option<u64> {
    None
}
