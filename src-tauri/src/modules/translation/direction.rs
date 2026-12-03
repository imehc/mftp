use super::model::{TranslationPreferences, TranslationRequest};

fn is_han(c: char) -> bool {
    matches!(c as u32,0x3400..=0x4dbf|0x4e00..=0x9fff|0xf900..=0xfaff|0x20000..=0x323af)
}

pub(super) fn detect(text: &str) -> &'static str {
    let han = text.chars().filter(|c| is_han(*c)).count();
    let latin_words = text
        .split(|c: char| !c.is_ascii_alphabetic())
        .filter(|word| !word.is_empty())
        .count();
    if text.chars().any(|c| matches!(c as u32, 0x3040..=0x30ff)) {
        return "ja";
    }
    if text.chars().any(|c| matches!(c as u32, 0xac00..=0xd7a3)) {
        return "ko";
    }
    if han > 0 && han >= latin_words {
        return "zh-CN";
    }
    if let Some(info) = whatlang::detect(text).filter(|info| info.is_reliable()) {
        use whatlang::Lang;
        return match info.lang() {
            Lang::Eng => "en",
            Lang::Cmn => "zh-CN",
            Lang::Fra => "fr",
            Lang::Deu => "de",
            Lang::Spa => "es",
            _ => "auto",
        };
    }
    if latin_words > 0
        && text
            .chars()
            .all(|c| !c.is_alphabetic() || c.is_ascii_alphabetic() || is_han(c))
    {
        "en"
    } else {
        "auto"
    }
}

pub(super) fn resolve(request: &mut TranslationRequest, prefs: &TranslationPreferences) {
    if request.source_language == "auto" {
        request.source_language = detect(&request.text).to_owned();
    }
    if request.target_language == "auto" {
        request.target_language = match request.source_language.as_str() {
            "zh-CN" => prefs.chinese_target.as_str(),
            "en" => prefs.english_target.as_str(),
            _ => "zh-CN",
        }
        .to_owned();
    }
}
