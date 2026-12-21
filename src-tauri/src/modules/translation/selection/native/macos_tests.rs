use super::permission_reset_command;

#[test]
fn permission_reset_uses_runtime_identifier_without_shell() {
    let command = permission_reset_command("com.imehc.mftp.qa");
    assert_eq!(command.get_program(), "/usr/bin/tccutil");
    assert_eq!(
        command.get_args().collect::<Vec<_>>(),
        ["reset", "Accessibility", "com.imehc.mftp.qa"]
    );
}
