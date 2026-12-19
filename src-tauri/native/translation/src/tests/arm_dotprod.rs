use super::*;

#[test]
#[ignore = "Requires an explicitly supplied, isolated STQ 1.25-bit model; Stage 2B ARM dotprod A/B benchmark"]
fn stage2b_arm_dotprod_benchmark() {
    let path_str = std::env::var("MFTP_TEST_TRANSLATION_MODEL").expect("isolated model path");
    let path = Path::new(&path_str);
    let cases = benchmark_cases();

    let mut base = parameters();
    base.format = ModelFormat::HyMt2Stq;
    base.gpu_layers = 0;
    base.threads = 4;
    base.threads_batch = 4;

    set_arm_dotprod_override(-1);
    let hw_dotprod = arm_dotprod_active();
    println!(
        "=== Stage 2B ARM STQ1_0 Dotprod Benchmark (hw_dotprod={}, parallel={:?}) ===",
        hw_dotprod,
        std::thread::available_parallelism().ok()
    );

    // 1. Baseline A: force dotprod OFF (armv8-a fallback, matches pre-optimization behavior).
    set_arm_dotprod_override(0);
    assert!(!arm_dotprod_active());
    release();
    let cold_a = run_once(path, &cases[0].prompt, &base, true);
    println!(
        "[A:off:cold]   model_load={:.1}ms ctx_init={:.1}ms kv_clear={:.2}ms ttft={:.1}ms total={:.1}ms rss={:.1}MiB",
        cold_a.perf.model_load_ms,
        cold_a.perf.context_init_ms,
        cold_a.perf.kv_clear_ms,
        cold_a.ttft_ms,
        cold_a.total_ms,
        cold_a.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
    );
    release();
    let reload_a = run_once(path, &cases[0].prompt, &base, true);
    println!(
        "[A:off:reload] model_load={:.1}ms ctx_init={:.1}ms kv_clear={:.2}ms ttft={:.1}ms total={:.1}ms rss={:.1}MiB",
        reload_a.perf.model_load_ms,
        reload_a.perf.context_init_ms,
        reload_a.perf.kv_clear_ms,
        reload_a.ttft_ms,
        reload_a.total_ms,
        reload_a.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
    );

    println!("--- Baseline A: dotprod OFF (armv8-a, threads=4/4) ---");
    let mut baseline_runs = Vec::with_capacity(cases.len());
    for case in &cases {
        let r = run_once(path, &case.prompt, &base, true);
        println!(
            "[A:{:<11}] p={:4}t ({:6.1}ms {:6.1}t/s) d={:3}t ({:6.1}ms {:5.1}t/s) sample={:5.2}ms kv_clr={:4.2}ms ttft={:6.1}ms total={:6.1}ms rss={:.1}MiB",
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
        baseline_runs.push(r);
    }

    // 2. Experiment B: restore runtime detection.
    set_arm_dotprod_override(-1);
    assert_eq!(arm_dotprod_active(), hw_dotprod);
    println!(
        "--- Experiment B: dotprod AUTO (active={}, threads=4/4) ---",
        arm_dotprod_active()
    );
    for (case, base_r) in cases.iter().zip(&baseline_runs) {
        let r = run_once(path, &case.prompt, &base, true);
        let p_base = rate(base_r.perf.prompt_tokens, base_r.perf.prompt_eval_ms);
        let p_new = rate(r.perf.prompt_tokens, r.perf.prompt_eval_ms);
        let d_base = rate(base_r.perf.eval_tokens, base_r.perf.eval_ms);
        let d_new = rate(r.perf.eval_tokens, r.perf.eval_ms);
        let p_pct = if p_base > 0.0 {
            (p_new / p_base - 1.0) * 100.0
        } else {
            0.0
        };
        let d_pct = if d_base > 0.0 {
            (d_new / d_base - 1.0) * 100.0
        } else {
            0.0
        };
        let tot_pct = if base_r.total_ms > 0.0 {
            (r.total_ms / base_r.total_ms - 1.0) * 100.0
        } else {
            0.0
        };
        println!(
            "[B:{:<11}] p={:4}t ({:6.1}ms {:6.1}t/s {:+5.1}%) d={:3}t ({:6.1}ms {:5.1}t/s {:+5.1}%) sample={:5.2}ms ttft={:6.1}ms total={:6.1}ms ({:+5.1}%) rss={:.1}MiB",
            case.name,
            r.perf.prompt_tokens,
            r.perf.prompt_eval_ms,
            p_new,
            p_pct,
            r.perf.eval_tokens,
            r.perf.eval_ms,
            d_new,
            d_pct,
            r.perf.sample_ms,
            r.ttft_ms,
            r.total_ms,
            tot_pct,
            r.perf.peak_rss_bytes as f64 / (1024.0 * 1024.0),
        );
    }

    // 3. Sanity & cancellation under dotprod ON.
    let mut out_bytes = Vec::new();
    translate(
        path,
        &cases[0].prompt,
        &base,
        &AtomicBool::new(false),
        |chunk| {
            out_bytes.extend_from_slice(chunk);
            true
        },
    )
    .expect("dotprod sanity translation");
    let out_text = String::from_utf8(out_bytes).expect("valid utf-8");
    assert!(
        out_text.to_lowercase().contains("park") && out_text.to_lowercase().contains("weather"),
        "unexpected dotprod output: {out_text}"
    );
    let mut emitted = 0usize;
    let stopped = translate(
        path,
        &cases[2].prompt,
        &base,
        &AtomicBool::new(false),
        |_| {
            emitted += 1;
            emitted < 3
        },
    );
    assert_eq!(stopped, Err(Failure::Cancelled));
    println!("[B:sanity+cancel] ok (bytes={})", out_text.len());

    // 4. Thread scaling matrix under dotprod ON (para_en2zh and long_en2zh).
    println!("--- Thread matrix (dotprod AUTO, decode/batch) ---");
    for case in [&cases[2], &cases[4]] {
        for (t_dec, t_batch) in [(2, 4), (4, 4), (4, 6), (6, 6), (4, 8), (6, 8)] {
            let mut p = base;
            p.threads = t_dec;
            p.threads_batch = t_batch;
            let r = run_once(path, &case.prompt, &p, true);
            println!(
                "[{:<11} {:>2}/{:<2}] p={:4}t ({:6.1}ms {:6.1}t/s) d={:3}t ({:6.1}ms {:5.1}t/s) ttft={:6.1}ms total={:6.1}ms",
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
            );
        }
    }

    set_arm_dotprod_override(-1);
    release();
}
