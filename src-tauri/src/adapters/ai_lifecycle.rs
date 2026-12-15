//! Synchronous Activity lifecycle bridge. ProcessLifecycleOwner debounces
//! pauses, so Tauri's process events cannot enforce immediate cache invalidation.

use jni::{
    objects::JClass,
    sys::{jboolean, JNI_TRUE},
    EnvUnowned,
};
use parking_lot::Mutex;
use std::sync::{Arc, Weak};

use super::{android::AndroidKeychain, cache::CachedCredentials};
use crate::storage::secrets::SecretCipher;

struct Lifecycle {
    foreground: bool,
    cache: Weak<CachedCredentials<AndroidKeychain>>,
    secret_cipher: Option<SecretCipher>,
}

static LIFECYCLE: Mutex<Lifecycle> = Mutex::new(Lifecycle {
    foreground: false,
    cache: Weak::new(),
    secret_cipher: None,
});

pub(super) fn register(cache: &Arc<CachedCredentials<AndroidKeychain>>) {
    let mut lifecycle = LIFECYCLE.lock();
    lifecycle.cache = Arc::downgrade(cache);
    // Keep registration ordered with native callbacks, including an onResume
    // that arrives before Tauri finishes installing application services.
    cache.set_foreground(lifecycle.foreground);
}

pub(super) fn register_secret_cache(cipher: &SecretCipher) {
    let mut lifecycle = LIFECYCLE.lock();
    lifecycle.secret_cipher = Some(cipher.clone());
    if !lifecycle.foreground {
        cipher.clear_cache();
    }
}

#[no_mangle]
pub extern "system" fn Java_com_imehc_mftp_AiCredentialLifecycle_setForeground(
    _env: EnvUnowned<'_>,
    _class: JClass<'_>,
    foreground: jboolean,
) {
    let mut lifecycle = LIFECYCLE.lock();
    lifecycle.foreground = foreground == JNI_TRUE;
    if let Some(cache) = lifecycle.cache.upgrade() {
        cache.set_foreground(lifecycle.foreground);
    }
    if !lifecycle.foreground {
        if let Some(cipher) = &lifecycle.secret_cipher {
            cipher.clear_cache();
        }
    }
}
