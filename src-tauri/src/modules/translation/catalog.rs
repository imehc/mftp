use super::model::{TranslationModel, TranslationTier};
use crate::error::{AppError, AppResult, CustomErrorCode};
use mftp_translation_engine::ModelFormat;

// Profiles describe language/prompt/sampling behavior independently of weights.
#[derive(Clone, Copy)]
pub(super) enum Profile {
    HyMt2,
    HyMt3,
}

#[derive(Clone, Copy)]
pub(super) struct ModelSpec {
    pub id: &'static str,
    pub name: &'static str,
    pub quantization: &'static str,
    pub profile: Profile,
    pub bytes: u64,
    pub sha256: &'static str,
    pub url: &'static str,
    pub format: ModelFormat,
    pub license: Option<&'static str>,
}

pub(super) const CATALOG: &[ModelSpec] = &[
    ModelSpec {
        id: "hy-mt3-1.8b-q4-k-m",
        name: "HY-MT3 1.8B · Q4_K_M",
        quantization: "Q4_K_M",
        profile: Profile::HyMt3,
        bytes: 1_348_432_160,
        sha256: "bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942",
        url: "https://modelscope.cn/models/Tencent-Hunyuan/Hy-MT3-1.8B-GGUF/resolve/d90a5d2b61c8598c9cc313464bd74930f526fb2b/Hy-MT3-1.8B-Q4_K_M.gguf",
        format: ModelFormat::Standard,
        license: Some("Apache-2.0"),
    },
    #[cfg(any(mobile,test))]
    ModelSpec {
        id: "hy-mt3-1.8b-stq-1.25",
        name: "HY-MT3 1.8B · 1.25-bit",
        quantization: "STQ1_0",
        profile: Profile::HyMt3,
        bytes: 461_860_960,
        sha256: "ee49647762285b7febad4cfa91b00ad0dcce08de7adc4e4645acb2740cf326cf",
        url: "https://modelscope.cn/models/AngelSlim/Hy-MT3-1.8B-1.25bit-GGUF/resolve/521369d226b8c0e93182dca69ba68dcf4b74b87f/Hy-MT3-1.8B-1.25bit.gguf",
        format: ModelFormat::HyMt3Stq,
        license: None,
    },
    #[cfg(any(mobile,test))]
    ModelSpec {
        id: "hy-mt2-1.8b-stq-1.25",
        name: "HY-MT2 1.8B · 1.25-bit",
        quantization: "STQ1_0",
        profile: Profile::HyMt2,
        bytes: 461_860_800,
        sha256: "cc497fe8f033b52b3b8b00a7669e9661435432f9d4cd43f7ed24400c01507a93",
        url: "https://modelscope.cn/models/Tencent-Hunyuan/Hy-MT2-1.8B-1.25bit-GGUF/resolve/a1ba5a8101d7b257d42c0980e0d6415d0bd9e1cf/Hy-MT2-1.8B-1.25Bit.gguf",
        format: ModelFormat::HyMt2Stq,
        license: Some("Apache-2.0"),
    },
    ModelSpec {
        id: "hy-mt2-1.8b-q4-k-m",
        name: "HY-MT2 1.8B · Q4_K_M",
        quantization: "Q4_K_M",
        profile: Profile::HyMt2,
        bytes: 1_133_080_448,
        sha256: "dc5f44fcf1fa496ee7ad725982c0c8c553a4de00259b53af84c4b89fb0c06699",
        url: "https://modelscope.cn/models/Tencent-Hunyuan/Hy-MT2-1.8B-GGUF/resolve/ef1d40b8b315575d30d1eb6579996130b8fc0bb2/Hy-MT2-1.8B-Q4_K_M.gguf",
        format: ModelFormat::Standard,
        license: Some("Apache-2.0"),
    },
];

pub(super) fn find(id: &str) -> AppResult<&'static ModelSpec> {
    available()
        .find(|spec| spec.id == id)
        .ok_or_else(|| AppError::custom(CustomErrorCode::TranslationModelUnknown))
}

pub(super) fn available() -> impl Iterator<Item = &'static ModelSpec> {
    CATALOG
        .iter()
        .filter(|spec| cfg!(mobile) || spec.format == ModelFormat::Standard)
}

impl ModelSpec {
    pub fn tier(&self) -> TranslationTier {
        match self.format {
            ModelFormat::Standard => TranslationTier::Balanced,
            _ => TranslationTier::Light,
        }
    }

    pub fn view(&self, installed: bool, downloaded: u64) -> TranslationModel {
        TranslationModel {
            id: self.id.into(),
            name: self.name.into(),
            family: self.profile.family().into(),
            quantization: self.quantization.into(),
            bytes: self.bytes as f64,
            license: self.license.map(String::from),
            source_url: self
                .url
                .split_once("/resolve/")
                .map_or(self.url, |(url, _)| url)
                .into(),
            installed,
            downloaded_bytes: downloaded as f64,
            tier: self.tier(),
            restriction: None,
            recommendation: None,
        }
    }
}

impl Profile {
    pub fn family(self) -> &'static str {
        match self {
            Self::HyMt2 => "HY-MT2",
            Self::HyMt3 => "HY-MT3",
        }
    }

    pub fn prompt(self, source: &str, target: &str, text: &str) -> AppResult<String> {
        let language = |code: &str| match code {
            "zh-CN" => Some("Chinese"),
            "en" => Some("English"),
            "ja" => Some("Japanese"),
            "ko" => Some("Korean"),
            "fr" => Some("French"),
            "de" => Some("German"),
            "es" => Some("Spanish"),
            _ => None,
        };
        let target = language(target)
            .ok_or_else(|| AppError::custom(CustomErrorCode::TranslationInputInvalid))?;
        if source != "auto" && language(source).is_none() {
            return Err(AppError::custom(CustomErrorCode::TranslationInputInvalid));
        }
        let source = language(source).map_or(String::new(), |name| format!(" from {name}"));
        match self {
            Self::HyMt2 | Self::HyMt3 => Ok(format!("Translate the following segment{source} into {target}, without additional explanation.\n\n{text}")),
        }
    }

    pub fn parameters(self, format: ModelFormat) -> mftp_translation_engine::Parameters {
        let parallel = std::thread::available_parallelism().map_or(2, |count| count.get());
        // More prefill workers help on Android and dotprod-capable iPhones.
        // Keep decode at four to avoid latency spikes on short inputs.
        #[cfg(target_os = "ios")]
        let fast_batch = super::device::dotprod();
        #[cfg(not(target_os = "ios"))]
        let fast_batch = cfg!(target_os = "android");
        let (max_threads, max_threads_batch) = if fast_batch {
            (4, 6)
        } else if cfg!(mobile) {
            (4, 4)
        } else {
            (8, 8)
        };
        let threads = parallel.clamp(1, max_threads) as u32;
        let threads_batch = parallel.clamp(1, max_threads_batch) as u32;
        // Enable full Metal offload on Apple Silicon macOS for non-STQ models;
        // native bridge automatically falls back to CPU if Metal init fails.
        let gpu_layers = if format == ModelFormat::Standard
            && cfg!(all(target_os = "macos", target_arch = "aarch64"))
        {
            -1
        } else {
            0
        };
        match self {
            Self::HyMt2 | Self::HyMt3 => mftp_translation_engine::Parameters {
                context: 2048,
                output: 512,
                threads,
                threads_batch,
                gpu_layers,
                seed: 42,
                top_k: 20,
                top_p: 0.6,
                temperature: 0.7,
                repeat_penalty: 1.05,
                format,
            },
        }
    }
}
