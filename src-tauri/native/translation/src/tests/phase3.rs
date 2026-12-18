use super::*;

fn quality_issue(case: &BenchCase, text: &str) -> Option<&'static str> {
    let (_, source) = case.prompt.split_once("\n\n")?;
    if text.trim() == source.trim() {
        return Some("source copied verbatim");
    }
    if case.name == "short_ja2zh"
        && text
            .chars()
            .any(|ch| matches!(ch, 'ぁ'..='ゖ' | 'ァ'..='ヶ'))
    {
        return Some("Japanese kana in Chinese output");
    }
    None
}

#[test]
fn benchmark_flags_untranslated_text_and_kana() {
    let cases = benchmark_cases();
    let english = cases.iter().find(|c| c.name == "para_en2zh").unwrap();
    let japanese = cases.iter().find(|c| c.name == "short_ja2zh").unwrap();
    let (_, source) = english.prompt.split_once("\n\n").unwrap();
    assert!(quality_issue(english, source).is_some());
    assert!(quality_issue(japanese, "到最近的车站まで步行需要多长时间？").is_some());
    assert!(quality_issue(japanese, "步行到最近的车站需要多久？").is_none());
}

#[test]
fn stq_block_matches_all_ternary_patterns() {
    #[repr(C)]
    struct Block {
        slots: [u8; 32],
        signs: [u8; 8],
        scale: u16,
    }
    unsafe extern "C" {
        fn dequantize_row_stq1_0(block: *const Block, output: *mut f32, count: i64);
    }
    // Each slot encodes the zero position and the signs of the last two
    // nonzero lanes. The separate sign bit negates the entire group.
    let block = Block {
        slots: std::array::from_fn(|i| ((i % 8) * 0x22 + 0x10) as u8),
        signs: [0, 0, 255, 255, 0, 0, 255, 255],
        scale: 0x3800, // FP16 0.5
    };
    let mut output = [0.0; 256];
    assert_eq!(std::mem::size_of::<Block>(), 42);
    // One aligned packed block expands into exactly 256 float values.
    unsafe { dequantize_row_stq1_0(&block, output.as_mut_ptr(), 256) };
    for (index, value) in output.into_iter().enumerate() {
        let slot = index % 16;
        let lane = (index / 16) % 4;
        let zero = slot / 4;
        let scale = if index & 64 == 0 { 0.5 } else { -0.5 };
        let ordinal = lane - usize::from(lane > zero);
        let expected = if lane == zero {
            0.0
        } else if ordinal != 0 && slot & (1 << (ordinal - 1)) != 0 {
            -scale
        } else {
            scale
        };
        assert_eq!(value, expected, "index {index}");
    }
}

#[test]
#[ignore = "Run once per SHA-256 verified isolated model"]
fn phase3_compare() {
    let path = std::env::var("MFTP_TEST_TRANSLATION_MODEL").unwrap();
    let path = Path::new(&path);
    let mut params = parameters();
    params.format = match std::env::var("MFTP_TEST_FORMAT").unwrap().as_str() {
        "mt2stq" => ModelFormat::HyMt2Stq,
        "mt3stq" => ModelFormat::HyMt3Stq,
        "q4" => ModelFormat::Standard,
        _ => panic!("invalid test format"),
    };
    params.threads = 8;
    params.threads_batch = 8;
    if std::env::var_os("MFTP_TEST_METAL").is_some() {
        params.gpu_layers = -1;
    }
    if params.format != ModelFormat::Standard {
        let mut mismatch = params;
        mismatch.format = if params.format == ModelFormat::HyMt3Stq {
            ModelFormat::HyMt2Stq
        } else {
            ModelFormat::HyMt3Stq
        };
        assert!(matches!(
            translate(path, "hello", &mismatch, &AtomicBool::new(false), |_| true),
            Err(Failure::Engine(_))
        ));
    }
    let mut cases = benchmark_cases();
    cases.push(BenchCase {
        name: "technical",
        prompt: "Translate the following segment from English into Chinese, without additional explanation.\n\nRetry SSH after 12 seconds. Keep {host} and %s unchanged.".into(),
    });
    for label in ["cold", "reload"] {
        release();
        let result = run_once(path, &cases[0].prompt, &params, true);
        let p = result.perf;
        println!(
            "{label} load={:.1} gpu={} rss={}",
            p.model_load_ms + p.context_init_ms,
            p.used_gpu,
            p.peak_rss_bytes
        );
    }
    assert_eq!(
        translate(
            path,
            &cases[0].prompt,
            &params,
            &AtomicBool::new(false),
            |_| false
        ),
        Err(Failure::Cancelled)
    );
    let mut issues = Vec::new();
    for case in cases {
        for round in 0..3 {
            let start = std::time::Instant::now();
            let mut first = None;
            let mut bytes = Vec::new();
            let perf = translate_profiled(
                path,
                &case.prompt,
                &params,
                &AtomicBool::new(false),
                |chunk| {
                    first.get_or_insert_with(|| start.elapsed());
                    bytes.extend_from_slice(chunk);
                    true
                },
            )
            .unwrap();
            let total = start.elapsed().as_secs_f64() * 1000.;
            let text = String::from_utf8(bytes).unwrap();
            assert!(!text.trim().is_empty() && !text.contains('�'));
            if let Some(issue) = quality_issue(&case, &text) {
                issues.push((case.name, round, issue));
            }
            if case.name == "technical" {
                for token in ["SSH", "12", "{host}", "%s"] {
                    assert!(text.contains(token), "{text}");
                }
            }
            assert_eq!(
                perf.used_gpu != 0,
                params.gpu_layers != 0 && params.format == ModelFormat::Standard
            );
            println!(
                "decode {} {} {:.2}",
                case.name,
                perf.eval_tokens,
                f64::from(perf.eval_tokens) * 1000.0 / perf.eval_ms
            );
            println!(
                "sample {} {:.1} {:.1} {} {}",
                case.name,
                first.unwrap().as_secs_f64() * 1000.,
                total,
                perf.peak_rss_bytes,
                perf.used_gpu
            );
            if round == 0 {
                println!("output {} {text:?}", case.name);
            }
        }
    }
    release();
    assert!(issues.is_empty(), "Quality checks failed: {issues:?}");
}
