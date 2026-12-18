#pragma once
#include <stddef.h>
#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif
enum { MFTP_STANDARD = 0, MFTP_STQ_MT2 = 1, MFTP_STQ_MT3 = 2 };
typedef struct {
    uint32_t context;
    uint32_t output;
    uint32_t threads;
    uint32_t threads_batch;
    int32_t gpu_layers;
    uint32_t seed;
    int32_t top_k;
    float top_p;
    float temperature;
    float repeat_penalty;
    uint8_t format;
} mftp_translation_params;
typedef struct {
    double model_load_ms;
    double context_init_ms;
    double kv_clear_ms;
    double prompt_eval_ms;
    double eval_ms;
    double sample_ms;
    int32_t prompt_tokens;
    int32_t eval_tokens;
    int32_t sampled_tokens;
    uint64_t peak_rss_bytes;
    uint8_t used_gpu;
} mftp_translation_perf;
typedef bool (*mftp_cancel)(void *);
typedef bool (*mftp_output)(void *, const char *, size_t);
// 0: complete, 1: cancelled, 2: input budget, 3: output limit, 4: engine error.
int mftp_translate(const char *, const char *, const mftp_translation_params *,
                   mftp_cancel, mftp_output, void *, char *, size_t);
// Runs a translation with optional perf counters (for isolated benchmarks only).
int mftp_translate_profiled(const char *, const char *, const mftp_translation_params *,
                            mftp_cancel, mftp_output, void *, char *, size_t,
                            mftp_translation_perf *);
// Frees the model and context kept between requests; waits for a running request.
void mftp_translation_release(void);
// Reports whether runtime ARM dotprod dispatch is active.
int mftp_translation_arm_dotprod_active(void);
// Test-only override for isolated A/B benchmarks.
void mftp_translation_set_arm_dotprod_override(int mode);
#ifdef __cplusplus
}
#endif
