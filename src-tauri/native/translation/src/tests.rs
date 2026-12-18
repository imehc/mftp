use super::*;

fn parameters() -> Parameters {
    Parameters {
        context: 2048,
        output: 512,
        threads: 4,
        threads_batch: 4,
        gpu_layers: 0,
        seed: 42,
        top_k: 20,
        top_p: 0.6,
        temperature: 0.7,
        repeat_penalty: 1.05,
        format: ModelFormat::HyMt2Stq,
    }
}

#[test]
fn cancellation_before_loading_does_not_open_model() {
    assert_eq!(
        translate(
            Path::new("missing.gguf"),
            "hello",
            &parameters(),
            &AtomicBool::new(true),
            |_| true
        ),
        Err(Failure::Cancelled)
    );
}

#[test]
fn missing_model_returns_native_error() {
    assert!(matches!(
        translate(
            Path::new("missing.gguf"),
            "hello",
            &parameters(),
            &AtomicBool::new(false),
            |_| true
        ),
        Err(Failure::Engine(_))
    ));
}

#[test]
fn invalid_thread_bounds_are_rejected() {
    let mut bad_decode = parameters();
    bad_decode.threads = 0;
    assert!(matches!(
        translate(
            Path::new("missing.gguf"),
            "hello",
            &bad_decode,
            &AtomicBool::new(false),
            |_| true
        ),
        Err(Failure::Engine(_))
    ));

    let mut bad_batch = parameters();
    bad_batch.threads_batch = 17;
    assert!(matches!(
        translate(
            Path::new("missing.gguf"),
            "hello",
            &bad_batch,
            &AtomicBool::new(false),
            |_| true
        ),
        Err(Failure::Engine(_))
    ));
}

#[test]
#[ignore = "Requires an explicitly supplied, isolated official model file"]
fn official_model_translates_and_cancels() {
    let path = std::env::var("MFTP_TEST_TRANSLATION_MODEL").expect("isolated model path");
    let mut params = parameters();
    if std::env::var("MFTP_TEST_TRANSLATION_LEGACY").as_deref() == Ok("0") {
        params.format = ModelFormat::Standard;
    }
    let mut bytes = Vec::new();
    translate(Path::new(&path), "将以下文本翻译为英语，注意只需要输出翻译后的结果，不要额外解释：今天天气很好，我们一起去公园散步吧。",
        &params, &AtomicBool::new(false), |chunk| { bytes.extend_from_slice(chunk); true }).unwrap();
    let output = String::from_utf8(bytes).unwrap();
    assert!(output.contains("park"), "{output}");
    assert!(output.contains("weather"), "{output}");
    println!("{output}");
    let stopped = translate(Path::new(&path), "Translate the following segment into Chinese, without additional explanation.\n\nThe weather is lovely today.",
        &params, &AtomicBool::new(false), |_| false);
    assert_eq!(stopped, Err(Failure::Cancelled));
}

#[test]
#[ignore = "Requires an explicitly supplied official model; host performance only"]
fn multilingual_samples_and_limits() {
    let path = std::env::var("MFTP_TEST_TRANSLATION_MODEL").expect("isolated model path");
    let params = parameters();
    for (source, required) in [
        ("こんにちは。駅はどこですか？", "车站"),
        ("안녕하세요. 만나서 반갑습니다.", "高兴"),
        ("Line one: hello.\n第二行：明天见！", "明天"),
    ] {
        let prompt = format!("Translate the following segment into Chinese, without additional explanation.\n\n{source}");
        let started = std::time::Instant::now();
        let mut first = None;
        let mut bytes = Vec::new();
        translate(
            Path::new(&path),
            &prompt,
            &params,
            &AtomicBool::new(false),
            |chunk| {
                first.get_or_insert_with(|| started.elapsed());
                bytes.extend_from_slice(chunk);
                true
            },
        )
        .unwrap();
        let result = String::from_utf8(bytes).unwrap();
        assert!(result.contains(required), "{source} -> {result}");
        println!(
            "{source} -> {result}; first={first:?}, total={:?}",
            started.elapsed()
        );
    }
    let mut short = parameters();
    short.output = 1;
    assert_eq!(
        translate(
            Path::new(&path),
            "Translate into Chinese: The weather is lovely and we are going to the park.",
            &short,
            &AtomicBool::new(false),
            |_| true
        ),
        Err(Failure::OutputLimit)
    );
    assert_eq!(
        translate(
            Path::new(&path),
            &"hello world ".repeat(4096),
            &params,
            &AtomicBool::new(false),
            |_| true
        ),
        Err(Failure::InputLimit)
    );
}

struct BenchCase {
    name: &'static str,
    prompt: String,
}

fn benchmark_cases() -> Vec<BenchCase> {
    let paragraph_en = "Local offline translation keeps private drafts on the device without waiting for remote endpoints. \
When users switch between short lookups in a floating popup and longer technical paragraphs in the main workbench, \
both first-token latency and steady decoding throughput directly shape perceived responsiveness. \
Separating prompt evaluation threads from token generation threads helps balance memory bandwidth and compute across hybrid CPU cores.";
    let paragraph_zh = "本地离线翻译将文档保留在设备端处理，无需依赖远程服务或担心网络波动。\
用户在日常使用时既会在划词浮窗里快速查询短句，也会在主工作台翻译较长的技术段落。\
因此模型加载耗时、首字延迟以及持续解码吞吐共同决定了整体体验，需要在不同线程配置和加速后端下以真实样本进行量化评估。";
    let long_en = format!(
        "{paragraph_en}\n\n{paragraph_en}\n\n{paragraph_en}\n\n{paragraph_en}\n\n{paragraph_en}"
    );
    vec![
        BenchCase {
            name: "short_zh2en",
            prompt: "Translate the following segment from Chinese into English, without additional explanation.\n\n今天天气很好，我们一起去公园散步吧。".into(),
        },
        BenchCase {
            name: "short_ja2zh",
            prompt: "Translate the following segment from Japanese into Chinese, without additional explanation.\n\nこんにちは。最寄りの駅まで歩いてどのくらいかかりますか？".into(),
        },
        BenchCase {
            name: "para_en2zh",
            prompt: format!(
                "Translate the following segment from English into Chinese, without additional explanation.\n\n{paragraph_en}"
            ),
        },
        BenchCase {
            name: "para_zh2en",
            prompt: format!(
                "Translate the following segment from Chinese into English, without additional explanation.\n\n{paragraph_zh}"
            ),
        },
        BenchCase {
            name: "long_en2zh",
            prompt: format!(
                "Translate the following segment from English into Chinese, without additional explanation.\n\n{long_en}"
            ),
        },
    ]
}

struct RunSummary {
    ttft_ms: f64,
    total_ms: f64,
    callbacks: usize,
    output_bytes: usize,
    perf: PerfMetrics,
}

fn run_once(path: &Path, prompt: &str, params: &Parameters, utf8_consumer: bool) -> RunSummary {
    let started = std::time::Instant::now();
    let mut ttft_ms = 0.0;
    let mut callbacks = 0usize;
    let mut output_bytes = 0usize;
    let mut pending = Vec::new();
    let mut complete = String::new();
    let perf = translate_profiled(path, prompt, params, &AtomicBool::new(false), |chunk| {
        if callbacks == 0 {
            ttft_ms = started.elapsed().as_secs_f64() * 1000.0;
        }
        callbacks += 1;
        output_bytes += chunk.len();
        if utf8_consumer {
            pending.extend_from_slice(chunk);
            let count = match std::str::from_utf8(&pending) {
                Ok(text) => text.len(),
                Err(error) if error.error_len().is_none() => error.valid_up_to(),
                Err(_) => return false,
            };
            if count > 0 {
                complete.push_str(&String::from_utf8_lossy(&pending[..count]));
                pending.drain(..count);
            }
        }
        true
    })
    .expect("benchmark translation should succeed");
    let total_ms = started.elapsed().as_secs_f64() * 1000.0;
    RunSummary {
        ttft_ms,
        total_ms,
        callbacks,
        output_bytes,
        perf,
    }
}

fn rate(tokens: i32, ms: f64) -> f64 {
    if tokens > 0 && ms > 0.0 {
        (tokens as f64) * 1000.0 / ms
    } else {
        0.0
    }
}

#[test]
#[ignore = "Requires an explicitly supplied, isolated official model file; Stage 0 benchmark"]
fn stage0_profile_baseline() {
    let path_str = std::env::var("MFTP_TEST_TRANSLATION_MODEL").expect("isolated model path");
    let path = Path::new(&path_str);
    let legacy = std::env::var("MFTP_TEST_TRANSLATION_LEGACY").as_deref() != Ok("0");
    let mut base = parameters();
    if !legacy {
        base.format = ModelFormat::Standard;
    }
    let cases = benchmark_cases();

    println!(
        "=== Stage 0 Benchmark (format={:?}, parallel={:?}) ===",
        base.format,
        std::thread::available_parallelism().ok()
    );

    // 1. Cold load and post-release reload (measuring mmap + CPU repack / context init).
    release();
    let cold = run_once(path, &cases[0].prompt, &base, true);
    println!(
        "[load:cold]   model_load={:.1}ms ctx_init={:.1}ms kv_clear={:.2}ms ttft={:.1}ms total={:.1}ms rss={:.1}MiB",
        cold.perf.model_load_ms,
        cold.perf.context_init_ms,
        cold.perf.kv_clear_ms,
        cold.ttft_ms,
        cold.total_ms,
        cold.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
    );
    release();
    let reload = run_once(path, &cases[0].prompt, &base, true);
    println!(
        "[load:reload] model_load={:.1}ms ctx_init={:.1}ms kv_clear={:.2}ms ttft={:.1}ms total={:.1}ms rss={:.1}MiB",
        reload.perf.model_load_ms,
        reload.perf.context_init_ms,
        reload.perf.kv_clear_ms,
        reload.ttft_ms,
        reload.total_ms,
        reload.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
    );

    // 2. Warm breakdown across representative cases (baseline 4/4 threads).
    println!("--- Warm samples (threads=4/4) ---");
    for case in &cases {
        let r = run_once(path, &case.prompt, &base, true);
        println!(
            "[{:<11}] p={:4}t ({:6.1}ms {:6.1}t/s) d={:3}t ({:6.1}ms {:5.1}t/s) sample={:5.2}ms kv_clr={:4.2}ms ttft={:6.1}ms total={:6.1}ms cb={} bytes={}",
            case.name,
            r.perf.prompt_tokens,
            r.perf.prompt_eval_ms,
            rate(r.perf.prompt_tokens, r.perf.prompt_eval_ms),
            r.perf.eval_tokens,
            r.perf.eval_ms,
            rate(r.perf.eval_tokens, r.perf.eval_ms),
            r.perf.sample_ms,
            r.perf.kv_clear_ms,
            r.ttft_ms,
            r.total_ms,
            r.callbacks,
            r.output_bytes,
        );
    }

    // 3. Callback overhead: noop callback vs UTF-8 decoder/buffer callback on paragraph.
    println!("--- Callback overhead (para_en2zh, 4/4) ---");
    let noop = run_once(path, &cases[2].prompt, &base, false);
    let utf8 = run_once(path, &cases[2].prompt, &base, true);
    println!(
        "[cb:noop] total={:.1}ms d={:.1}ms ({:.1}t/s) cb={}",
        noop.total_ms,
        noop.perf.eval_ms,
        rate(noop.perf.eval_tokens, noop.perf.eval_ms),
        noop.callbacks,
    );
    println!(
        "[cb:utf8] total={:.1}ms d={:.1}ms ({:.1}t/s) cb={}",
        utf8.total_ms,
        utf8.perf.eval_ms,
        rate(utf8.perf.eval_tokens, utf8.perf.eval_ms),
        utf8.callbacks,
    );

    // 4. Thread scaling matrix: (decode_threads, batch_threads) on para_en2zh and long_en2zh.
    println!("--- Thread matrix (decode/batch) ---");
    let configs = [(4, 4), (4, 6), (4, 8), (6, 6), (6, 8), (8, 8)];
    for case in [&cases[2], &cases[4]] {
        for (t_dec, t_batch) in configs {
            let mut p = base;
            p.threads = t_dec;
            p.threads_batch = t_batch;
            let r = run_once(path, &case.prompt, &p, true);
            println!(
                "[{:<11} {:>2}/{:<2}] p={:4}t ({:6.1}ms {:6.1}t/s) d={:3}t ({:6.1}ms {:5.1}t/s) ttft={:6.1}ms total={:6.1}ms rss={:.1}MiB",
                case.name,
                t_dec,
                t_batch,
                r.perf.prompt_tokens,
                r.perf.prompt_eval_ms,
                rate(r.perf.prompt_tokens, r.perf.prompt_eval_ms),
                r.perf.eval_tokens,
                r.perf.eval_ms,
                rate(r.perf.eval_tokens, r.perf.eval_ms),
                r.ttft_ms,
                r.total_ms,
                r.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
            );
        }
    }

    release();
}

#[test]
#[ignore = "Requires an explicitly supplied, isolated official Q4_K_M model; Stage 2 Metal PoC"]
fn stage2_metal_poc_benchmark() {
    let path_str = std::env::var("MFTP_TEST_TRANSLATION_MODEL").expect("isolated model path");
    let path = Path::new(&path_str);
    let cases = benchmark_cases();

    let mut cpu_best = parameters();
    cpu_best.format = ModelFormat::Standard;
    cpu_best.threads = 8;
    cpu_best.threads_batch = 8;
    cpu_best.gpu_layers = 0;

    let mut metal = cpu_best;
    metal.threads = 4;
    metal.threads_batch = 4;
    metal.gpu_layers = -1;

    println!("=== Stage 2 Metal PoC Benchmark (Q4_K_M) ===");

    // 1. Cold load (includes first-time Metal shader compile or OS cache load) & post-release reload.
    release();
    let cold = run_once(path, &cases[0].prompt, &metal, true);
    println!(
        "[metal:cold]   used_gpu={} model_load={:.1}ms ctx_init={:.1}ms kv_clear={:.2}ms ttft={:.1}ms total={:.1}ms rss={:.1}MiB",
        cold.perf.used_gpu,
        cold.perf.model_load_ms,
        cold.perf.context_init_ms,
        cold.perf.kv_clear_ms,
        cold.ttft_ms,
        cold.total_ms,
        cold.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
    );
    assert_eq!(
        cold.perf.used_gpu,
        u8::from(cfg!(all(target_os = "macos", target_arch = "aarch64"))),
        "macOS arm64 PoC should offload to Metal"
    );

    release();
    let reload = run_once(path, &cases[0].prompt, &metal, true);
    println!(
        "[metal:reload] used_gpu={} model_load={:.1}ms ctx_init={:.1}ms kv_clear={:.2}ms ttft={:.1}ms total={:.1}ms rss={:.1}MiB",
        reload.perf.used_gpu,
        reload.perf.model_load_ms,
        reload.perf.context_init_ms,
        reload.perf.kv_clear_ms,
        reload.ttft_ms,
        reload.total_ms,
        reload.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
    );

    // 2. Warm samples on Metal across all 5 cases.
    println!("--- Warm samples (Metal gpu_layers=-1) ---");
    for case in &cases {
        let r = run_once(path, &case.prompt, &metal, true);
        println!(
            "[{:<11}] p={:4}t ({:6.1}ms {:7.1}t/s) d={:3}t ({:6.1}ms {:6.1}t/s) sample={:5.2}ms kv_clr={:4.2}ms ttft={:6.1}ms total={:6.1}ms cb={} rss={:.1}MiB",
            case.name,
            r.perf.prompt_tokens,
            r.perf.prompt_eval_ms,
            rate(r.perf.prompt_tokens, r.perf.prompt_eval_ms),
            r.perf.eval_tokens,
            r.perf.eval_ms,
            rate(r.perf.eval_tokens, r.perf.eval_ms),
            r.perf.sample_ms,
            r.perf.kv_clear_ms,
            r.ttft_ms,
            r.total_ms,
            r.callbacks,
            r.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
        );
    }

    // 3. Cancellation on Metal mid-generation.
    let mut emitted = 0usize;
    let cancelled = translate(
        path,
        &cases[2].prompt,
        &metal,
        &AtomicBool::new(false),
        |_| {
            emitted += 1;
            emitted < 3
        },
    );
    assert_eq!(cancelled, Err(Failure::Cancelled));
    assert_eq!(emitted, 3);
    println!("[metal:cancel] ok (stopped after 3 callbacks)");

    // 4. Same-process head-to-head comparison against CPU 8/8 (switches cached model to CPU).
    println!("--- Head-to-head CPU best (8/8, gpu_layers=0) ---");
    for case in [&cases[0], &cases[2], &cases[4]] {
        let r = run_once(path, &case.prompt, &cpu_best, true);
        assert_eq!(r.perf.used_gpu, 0);
        println!(
            "[{:<11}] p={:4}t ({:6.1}ms {:7.1}t/s) d={:3}t ({:6.1}ms {:6.1}t/s) sample={:5.2}ms kv_clr={:4.2}ms ttft={:6.1}ms total={:6.1}ms rss={:.1}MiB",
            case.name,
            r.perf.prompt_tokens,
            r.perf.prompt_eval_ms,
            rate(r.perf.prompt_tokens, r.perf.prompt_eval_ms),
            r.perf.eval_tokens,
            r.perf.eval_ms,
            rate(r.perf.eval_tokens, r.perf.eval_ms),
            r.perf.sample_ms,
            r.perf.kv_clear_ms,
            r.ttft_ms,
            r.total_ms,
            r.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
        );
    }

    // 5. Output sanity check on Metal (deterministic seed).
    let mut metal_bytes = Vec::new();
    translate(
        path,
        &cases[0].prompt,
        &metal,
        &AtomicBool::new(false),
        |chunk| {
            metal_bytes.extend_from_slice(chunk);
            true
        },
    )
    .expect("metal sanity translation");
    let metal_out = String::from_utf8(metal_bytes).expect("valid utf-8");
    assert!(
        metal_out.to_lowercase().contains("park") && metal_out.to_lowercase().contains("weather"),
        "unexpected metal output: {metal_out}"
    );
    println!("[metal:sanity] ok (bytes={})", metal_out.len());

    release();
}

mod arm_dotprod;

mod phase3;
