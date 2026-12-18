// Dev-only iOS device harness for the Stage 2B STQ1_0 dotprod A/B benchmark.
// Links the CMake-installed static libs (bridge C ABI) directly; never shipped.
//
// Model path: MFTP_BENCH_MODEL (absolute, or a name resolved under $HOME/Documents).

#include "bridge.h"

#include <strings.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <time.h>
#include <unistd.h>

#define MAX_CASES 5
#define MAX_OUTPUT (64 * 1024)

static double now_ms(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (double)ts.tv_sec * 1000.0 + (double)ts.tv_nsec / 1e6;
}

static double peak_rss_mib(void) {
    struct rusage usage;
    if (getrusage(RUSAGE_SELF, &usage) != 0) {
        return 0.0;
    }
    return (double)usage.ru_maxrss / (1024.0 * 1024.0);
}

static double rate(int32_t tokens, double ms) {
    return (tokens > 0 && ms > 0.0) ? (double)tokens * 1000.0 / ms : 0.0;
}

struct run_state {
    double started_ms;
    double ttft_ms;
    size_t bytes;
    char text[MAX_OUTPUT];
    mftp_translation_perf perf;
    double total_ms;
};

static bool never_cancel(void *user) {
    (void)user;
    return false;
}

static bool on_output(void *user, const char *bytes, size_t length) {
    struct run_state *state = (struct run_state *)user;
    if (state->bytes == 0) {
        state->ttft_ms = now_ms() - state->started_ms;
    }
    if (length >= MAX_OUTPUT - state->bytes) return false;
    memcpy(state->text + state->bytes, bytes, length);
    state->bytes += length;
    return true;
}

struct case_spec {
    const char *name;
    char prompt[8192];
};

static const char *PARAGRAPH_EN =
    "Local offline translation keeps private drafts on the device without waiting for remote endpoints. "
    "When users switch between short lookups in a floating popup and longer technical paragraphs in the main workbench, "
    "both first-token latency and steady decoding throughput directly shape perceived responsiveness. "
    "Separating prompt evaluation threads from token generation threads helps balance memory bandwidth and compute across hybrid CPU cores.";
static const char *PARAGRAPH_ZH =
    "本地离线翻译将文档保留在设备端处理，无需依赖远程服务或担心网络波动。"
    "用户在日常使用时既会在划词浮窗里快速查询短句，也会在主工作台翻译较长的技术段落。"
    "因此模型加载耗时、首字延迟以及持续解码吞吐共同决定了整体体验，需要在不同线程配置和加速后端下以真实样本进行量化评估。";

static void build_cases(struct case_spec *cases, int *count) {
    char long_en[8192];
    snprintf(long_en, sizeof(long_en), "%s\n\n%s\n\n%s\n\n%s\n\n%s", PARAGRAPH_EN, PARAGRAPH_EN,
             PARAGRAPH_EN, PARAGRAPH_EN, PARAGRAPH_EN);

    snprintf(cases[0].prompt, sizeof(cases[0].prompt),
             "Translate the following segment from Chinese into English, without additional explanation.\n\n"
             "今天天气很好，我们一起去公园散步吧。");
    cases[0].name = "short_zh2en";
    snprintf(cases[1].prompt, sizeof(cases[1].prompt),
             "Translate the following segment from Japanese into Chinese, without additional explanation.\n\n"
             "こんにちは。最寄りの駅まで歩いてどのくらいかかりますか？");
    cases[1].name = "short_ja2zh";
    snprintf(cases[2].prompt, sizeof(cases[2].prompt),
             "Translate the following segment from English into Chinese, without additional explanation.\n\n%s",
             PARAGRAPH_EN);
    cases[2].name = "para_en2zh";
    snprintf(cases[3].prompt, sizeof(cases[3].prompt),
             "Translate the following segment from Chinese into English, without additional explanation.\n\n%s",
             PARAGRAPH_ZH);
    cases[3].name = "para_zh2en";
    snprintf(cases[4].prompt, sizeof(cases[4].prompt),
             "Translate the following segment from English into Chinese, without additional explanation.\n\n%s",
             long_en);
    cases[4].name = "long_en2zh";
    *count = MAX_CASES;
}

static bool run_once(const char *path, const char *prompt, const mftp_translation_params *params,
                     struct run_state *state) {
    char error[4096] = {0};
    memset(state, 0, sizeof(*state));
    state->started_ms = now_ms();
    int result = mftp_translate_profiled(path, prompt, params, never_cancel, on_output, state,
                                         error, sizeof(error), &state->perf);
    state->total_ms = now_ms() - state->started_ms;
    if (result != 0 || !state->bytes || state->perf.used_gpu) {
        fprintf(stderr, "translate failed (result=%d): %s\n", result, error);
        return false;
    }
    return true;
}

static bool stop_after_three(void *user, const char *bytes, size_t length) {
    (void)bytes;
    (void)length;
    size_t *callbacks = user;
    return ++(*callbacks) < 3;
}

int run_benchmark(void) {
    const char *model = getenv("MFTP_BENCH_MODEL");
    if (model == NULL || model[0] == '\0') {
        fprintf(stderr, "Set MFTP_BENCH_MODEL to the model file (absolute or under $HOME/Documents)\n");
        return 2;
    }
    char model_path[1024];
    if (model[0] == '/') {
        snprintf(model_path, sizeof(model_path), "%s", model);
    } else {
        const char *home = getenv("HOME");
        snprintf(model_path, sizeof(model_path), "%s/Documents/%s", home ? home : "", model);
    }
    if (access(model_path, R_OK) != 0) {
        fprintf(stderr, "Model not readable: %s\n", model_path);
        return 2;
    }

    mftp_translation_params base = {
        .context = 2048,
        .output = 512,
        .threads = 4,
        .threads_batch = 4,
        .gpu_layers = 0,
        .seed = 42,
        .top_k = 20,
        .top_p = 0.6f,
        .temperature = 0.7f,
        .repeat_penalty = 1.05f,
        .format = MFTP_STQ_MT2,
    };

    static struct case_spec cases[MAX_CASES];
    int case_count = 0;
    build_cases(cases, &case_count);

    mftp_translation_set_arm_dotprod_override(-1);
    const bool hw_dotprod = mftp_translation_arm_dotprod_active() != 0;
    printf("=== Stage 2B ARM STQ1_0 Dotprod Benchmark (hw_dotprod=%s, cores=%ld) ===\n",
           hw_dotprod ? "true" : "false", sysconf(_SC_NPROCESSORS_ONLN));
    fflush(stdout);

    const bool repeat_short = getenv("MFTP_BENCH_REPEAT_SHORT") != NULL;
    static struct run_state reference, run;
    if (repeat_short) base.threads_batch = 6;
    for (int i = 0; i < 2; ++i) {
        mftp_translation_release();
        if (!run_once(model_path, cases[0].prompt, &base, &run)) return 4;
        printf("[%s] load=%.1fms init=%.1fms ttft=%.1fms total=%.1fms rss=%.1fMiB\n",
               i ? "reload" : "cold", run.perf.model_load_ms, run.perf.context_init_ms,
               run.ttft_ms, run.total_ms, peak_rss_mib());
        fflush(stdout);
    }

    // Rotate the order across prompts to reduce bias from sustained load.
    const struct { int mode; unsigned decode, batch; } configs[] = {
        {-1, 6, 6}, {-1, 4, 6}, {-1, 4, 4}, {0, 4, 4},
    };
    const size_t count = repeat_short ? 2 : sizeof(configs) / sizeof(configs[0]);
    for (int trial = 0; trial < (repeat_short ? 12 : case_count); ++trial) {
        int i = repeat_short ? trial % 2 : trial;
        for (size_t k = 0; k < count; ++k) {
            size_t j = (k + (repeat_short ? trial / 2 : i)) % count;
            mftp_translation_set_arm_dotprod_override(configs[j].mode);
            bool active = mftp_translation_arm_dotprod_active() != 0;
            if (active != (configs[j].mode == -1 && hw_dotprod)) return 3;
            base.threads = configs[j].decode;
            base.threads_batch = configs[j].batch;
            if (!run_once(model_path, cases[i].prompt, &base, &run)) return 4;
            if (k == 0) {
                reference = run;
            } else if (run.bytes != reference.bytes || memcmp(run.text, reference.text, run.bytes)) {
                fprintf(stderr, "Output mismatch: %s %u/%u\n", cases[i].name, base.threads, base.threads_batch);
                return 5;
            }
            printf("[%s %s %u/%u] p=%d %.1ft/s d=%d %.1ft/s ttft=%.1fms total=%.1fms rss=%.1fMiB\n",
                   cases[i].name, active ? "on" : "off", base.threads, base.threads_batch,
                   run.perf.prompt_tokens, rate(run.perf.prompt_tokens, run.perf.prompt_eval_ms),
                   run.perf.eval_tokens, rate(run.perf.eval_tokens, run.perf.eval_ms),
                   run.ttft_ms, run.total_ms, peak_rss_mib());
            fflush(stdout);
        }
        if (i == 0 && (!strcasestr(run.text, "park") || !strcasestr(run.text, "weather"))) return 5;
    }
    mftp_translation_set_arm_dotprod_override(-1);
    base.threads = 4;
    base.threads_batch = 6;
    size_t callbacks = 0;
    char error[4096] = {0};
    const int cancel_result = mftp_translate_profiled(
        model_path, cases[2].prompt, &base, never_cancel, stop_after_three,
        &callbacks, error, sizeof(error), NULL);
    if (cancel_result != 1 || callbacks != 3) {
        fprintf(stderr, "cancellation did not stop the request (result=%d): %s\n", cancel_result,
                error);
        return 5;
    }
    if (!run_once(model_path, cases[0].prompt, &base, &run) ||
        !strcasestr(run.text, "park") || !strcasestr(run.text, "weather")) return 5;
    mftp_translation_release();
    printf("benchmark complete: identical outputs, cancellation and recovery OK\n");
    return 0;
}
