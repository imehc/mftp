#[cfg(any(windows, test))]
mod selection_text;
#[cfg(windows)]
mod windows_probe;

#[cfg(windows)]
fn main() -> windows::core::Result<()> {
    windows_probe::run()
}

#[cfg(not(windows))]
fn main() {
    eprintln!("mftp-windows-selection-probe requires Windows");
    std::process::exit(1);
}
