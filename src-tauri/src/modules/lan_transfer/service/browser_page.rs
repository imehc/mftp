use super::LanAppearance;

pub(super) fn browser_home(
    device_name: &str,
    security_mode: &str,
    appearance: &LanAppearance,
) -> String {
    let auth_block = match security_mode {
        "code" => {
            r#"<div id="auth" class="auth"><input id="code" placeholder="确认码" inputmode="numeric" maxlength="6" /><button id="authorize-access" class="button button-primary" type="button">授权</button></div>"#
        }
        "confirm" | "trusted" => {
            r#"<div id="auth" class="auth"><button id="request-access" class="button button-primary" type="button">请求访问</button></div>"#
        }
        _ => r#"<div id="auth"></div>"#,
    };
    let mut html_attrs = format!(
        r#"lang="zh-CN" data-mode="{}" data-appearance-version="{}""#,
        html_escape(&appearance.mode),
        appearance.version
    );
    if appearance.theme != "default" {
        html_attrs.push_str(&format!(
            r#" data-theme="{}""#,
            html_escape(&appearance.theme)
        ));
    }
    let template = super::browser_client::BROWSER_HTML;
    template
        .replace(r#"lang="zh-CN""#, &html_attrs)
        .replace("{{DEVICE_NAME}}", &html_escape(device_name))
        .replace("{{AUTH_BLOCK}}", auth_block)
}

fn html_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

#[cfg(test)]
#[path = "browser_page_tests.rs"]
mod tests;
