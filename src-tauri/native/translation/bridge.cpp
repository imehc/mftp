#include "bridge.h"
#include "llama.h"
#include "ggml-backend.h"
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <exception>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <vector>
#if defined(__APPLE__) || defined(__linux__)
#include <sys/resource.h>
#endif

namespace {
thread_local std::string diagnostic;
struct Callbacks {
    mftp_cancel cancelled;
    mftp_output output;
    void *user;
    bool stop() const { return cancelled(user); }
};

using Clock = std::chrono::steady_clock;

double elapsed_ms(Clock::time_point start) {
    return std::chrono::duration<double, std::milli>(Clock::now() - start).count();
}

uint64_t peak_rss_bytes() {
#if defined(__APPLE__)
    rusage usage{};
    if (getrusage(RUSAGE_SELF, &usage) == 0 && usage.ru_maxrss > 0) {
        return static_cast<uint64_t>(usage.ru_maxrss);
    }
#elif defined(__linux__)
    rusage usage{};
    if (getrusage(RUSAGE_SELF, &usage) == 0 && usage.ru_maxrss > 0) {
        return static_cast<uint64_t>(usage.ru_maxrss) * 1024ULL;
    }
#endif
    return 0;
}

// Kept between requests so only the first translation pays for loading. Guarded by engine_mutex.
struct Engine {
    std::string path;
    uint8_t format = 0;
    bool perf_enabled = false;
    int32_t requested_gpu_layers = 0;
    int32_t active_gpu_layers = 0;
    uint32_t context_size = 0;
    std::unique_ptr<llama_model, decltype(&llama_model_free)> model{nullptr, llama_model_free};
    std::unique_ptr<llama_context, decltype(&llama_free)> context{nullptr, llama_free};
    void release() {
        context.reset();
        model.reset();
        path.clear();
        perf_enabled = false;
        requested_gpu_layers = 0;
        active_gpu_layers = 0;
        context_size = 0;
    }
};
std::mutex engine_mutex;
// Intentionally leaked: freeing llama objects during static destruction can outlive ggml's globals.
Engine &engine = *new Engine;

// The cached context must not keep pointing at this request's stack-allocated callbacks.
struct AbortScope {
    llama_context *context;
    ~AbortScope() { llama_set_abort_callback(context, nullptr, nullptr); }
};

llama_model *load_model_with_layers(const char *path, uint8_t format, int32_t gpu_layers,
                                    Callbacks &callbacks) {
    auto mp = llama_model_default_params();
    mp.n_gpu_layers = gpu_layers;
    // Zero layers alone still allows opportunistic Metal operations on CPU tensors.
    static ggml_backend_dev_t cpu_only[] = {nullptr};
    if (gpu_layers == 0) mp.devices = cpu_only;
    mp.progress_callback = [](float, void *ptr) { return !static_cast<Callbacks *>(ptr)->stop(); };
    mp.progress_callback_user_data = &callbacks;
    llama_model_kv_override overrides[2] = {};
    if (format) {
        std::snprintf(overrides[0].key, sizeof(overrides[0].key), "mftp.stq_format");
        overrides[0].tag = LLAMA_KV_OVERRIDE_TYPE_INT;
        overrides[0].val_i64 = format;
        mp.kv_overrides = overrides;
    }
    return llama_model_load_from_file(path, mp);
}

llama_context *init_context(llama_model *model, const mftp_translation_params &p,
                            uint32_t threads_batch, bool want_perf) {
    auto cp = llama_context_default_params();
    cp.n_ctx = p.context;
    cp.n_batch = 512;
    cp.n_ubatch = 512;
    cp.n_threads = p.threads;
    cp.n_threads_batch = threads_batch;
    cp.no_perf = !want_perf;
    return llama_init_from_model(model, cp);
}

int generate(const char *path, const char *prompt, const mftp_translation_params &p,
             Callbacks &callbacks, mftp_translation_perf *perf) {
    static std::once_flag initialized;
    std::call_once(initialized, [] {
        llama_log_set([](ggml_log_level level, const char *text, void *) {
            // Bound native diagnostics; never print model metadata or input tokens.
            if (level == GGML_LOG_LEVEL_ERROR && text) {
                diagnostic.append(text, std::min<size_t>(std::char_traits<char>::length(text), 2048));
                if (diagnostic.size() > 4096) diagnostic.erase(0, diagnostic.size() - 4096);
            }
        }, nullptr);
        ggml_backend_load_all();
        llama_backend_init();
    });
    if (callbacks.stop()) return 1;
    std::lock_guard<std::mutex> lock(engine_mutex);
    const auto format = p.format;
    if (format > MFTP_STQ_MT3) { diagnostic = "Unknown model format"; return 4; }
    const uint32_t threads_batch = p.threads_batch ? p.threads_batch : p.threads;
    // STQ kernels are CPU-only; GPU offload also requires runtime backend support.
    const int32_t target_gpu_layers = (!format && llama_supports_gpu_offload()) ? p.gpu_layers : 0;
    const bool want_perf = perf != nullptr;

    auto ensure_model = [&](int32_t gpu_layers) -> int {
        engine.release();
        const auto load_start = Clock::now();
        engine.model.reset(load_model_with_layers(path, format, gpu_layers, callbacks));
        if (perf) perf->model_load_ms += elapsed_ms(load_start);
        if (!engine.model) return callbacks.stop() ? 1 : 4;
        engine.path = path;
        engine.format = format;
        engine.requested_gpu_layers = target_gpu_layers;
        engine.active_gpu_layers = gpu_layers;
        return 0;
    };

    if (!engine.model || engine.path != path || engine.format != format ||
        engine.requested_gpu_layers != target_gpu_layers) {
        int status = ensure_model(target_gpu_layers);
        if (status == 4 && target_gpu_layers != 0 && !callbacks.stop()) {
            // Automatic CPU fallback when GPU weight allocation or initialization fails.
            diagnostic.clear();
            status = ensure_model(0);
        }
        if (status != 0) return status;
    }
    auto *model = engine.model.get();
    const auto *vocab = llama_model_get_vocab(model);
    const auto *tmpl = llama_model_chat_template(model, nullptr);
    if (!tmpl) { diagnostic = "Model has no supported chat template"; return 4; }
    std::string formatted;
    bool add_special = true;
    const std::string_view model_template(tmpl);
    if (model_template.find("<｜hy_begin▁of▁sentence｜>") != std::string_view::npos &&
        model_template.find("<｜hy_User｜>{{ message['content'] }}") != std::string_view::npos &&
        model_template.find("<｜hy_place▁holder▁no▁8｜>") != std::string_view::npos) {
        // The pinned heuristic mistakes HY-MT for Hunyuan-VL, reversing the user prefix.
        // Render the model's single-user generation branch, including exactly one BOS.
        formatted = std::string("<｜hy_begin▁of▁sentence｜><｜hy_User｜>") + prompt + "<｜hy_Assistant｜>";
        add_special = false;
    } else {
        llama_chat_message message = {"user", prompt};
        int size = llama_chat_apply_template(tmpl, &message, 1, true, nullptr, 0);
        if (size <= 0 || size > 131072) { diagnostic = "Chat template rejected"; return 4; }
        std::vector<char> buffer(size + 1);
        if (llama_chat_apply_template(tmpl, &message, 1, true, buffer.data(), buffer.size()) != size)
            return 4;
        formatted.assign(buffer.data(), size);
    }
    int count = -llama_tokenize(vocab, formatted.data(), formatted.size(), nullptr, 0, add_special, true);
    if (count <= 0 || uint32_t(count) + p.output > p.context) return 2;
    std::vector<llama_token> tokens(count);
    if (llama_tokenize(vocab, formatted.data(), formatted.size(), tokens.data(), count, add_special, true) != count)
        return 4;
    if (!engine.context || engine.context_size != p.context || engine.perf_enabled != want_perf) {
        engine.context.reset();
        const auto init_start = Clock::now();
        engine.context.reset(init_context(model, p, threads_batch, want_perf));
        if (perf) perf->context_init_ms += elapsed_ms(init_start);
        if (callbacks.stop()) return 1;
        if (!engine.context && engine.active_gpu_layers != 0) {
            // Second-stage fallback: if GPU KV cache or compute buffer init fails, reload on CPU.
            diagnostic.clear();
            int status = ensure_model(0);
            if (status != 0) return status;
            model = engine.model.get();
            vocab = llama_model_get_vocab(model);
            const auto retry_start = Clock::now();
            engine.context.reset(init_context(model, p, threads_batch, want_perf));
            if (perf) perf->context_init_ms += elapsed_ms(retry_start);
            if (callbacks.stop()) return 1;
        }
        if (!engine.context) return 4;
        engine.context_size = p.context;
        engine.perf_enabled = want_perf;
    }
    auto *context = engine.context.get();
    if (perf) {
        perf->used_gpu = engine.active_gpu_layers != 0 ? 1 : 0;
        llama_perf_context_reset(context);
    }
    // Each request starts from an empty KV cache; earlier prompts never leak into this one.
    const auto clear_start = Clock::now();
    llama_memory_clear(llama_get_memory(context), true);
    if (perf) perf->kv_clear_ms = elapsed_ms(clear_start);
    llama_set_n_threads(context, p.threads, threads_batch);
    llama_set_abort_callback(context, [](void *ptr) { return static_cast<Callbacks *>(ptr)->stop(); },
                             &callbacks);
    AbortScope abort_scope{context};
    for (int start = 0; start < count; start += 512) {
        if (callbacks.stop()) return 1;
        auto batch = llama_batch_get_one(tokens.data() + start, std::min(512, count - start));
        if (llama_decode(context, batch)) return callbacks.stop() ? 1 : 4;
    }
    auto sp = llama_sampler_chain_default_params();
    sp.no_perf = !want_perf;
    auto sampler = std::unique_ptr<llama_sampler, decltype(&llama_sampler_free)>(
        llama_sampler_chain_init(sp), llama_sampler_free);
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_penalties(
        llama_vocab_n_tokens(vocab), 64, p.repeat_penalty, 0, 0));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_k(p.top_k));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_p(p.top_p, 1));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_temp(p.temperature));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_dist(p.seed));
    auto record_perf = [&] {
        if (!perf) return;
        const auto cp = llama_perf_context(context);
        const auto sp_perf = llama_perf_sampler(sampler.get());
        perf->prompt_eval_ms = cp.t_p_eval_ms;
        perf->eval_ms = cp.t_eval_ms;
        perf->sample_ms = sp_perf.t_sample_ms;
        perf->prompt_tokens = cp.n_p_eval;
        perf->eval_tokens = cp.n_eval;
        perf->sampled_tokens = sp_perf.n_sample;
        perf->peak_rss_bytes = peak_rss_bytes();
    };
    std::vector<char> piece(256);
    for (uint32_t generated = 0; generated < p.output; ++generated) {
        if (callbacks.stop()) { record_perf(); return 1; }
        auto token = llama_sampler_sample(sampler.get(), context, -1);
        if (llama_vocab_is_eog(vocab, token)) { record_perf(); return 0; }
        int bytes = llama_token_to_piece(vocab, token, piece.data(), piece.size(), 0, false);
        if (bytes < 0) {
            if (bytes < -65536) { record_perf(); return 4; }
            piece.resize(-bytes);
            bytes = llama_token_to_piece(vocab, token, piece.data(), piece.size(), 0, false);
        }
        if (bytes < 0) { record_perf(); return 4; }
        if (!callbacks.output(callbacks.user, piece.data(), bytes)) { record_perf(); return 1; }
        if (generated + 1 < p.output) {
            auto batch = llama_batch_get_one(&token, 1);
            if (llama_decode(context, batch)) { record_perf(); return callbacks.stop() ? 1 : 4; }
        }
    }
    record_perf();
    return 3;
}
}

extern "C" void mftp_translation_release(void) {
    std::lock_guard<std::mutex> lock(engine_mutex);
    engine.release();
}

#if defined(MFTP_ARM_DOTPROD_DISPATCH)
extern "C" int mftp_arm_has_dotprod(void);
extern "C" void mftp_arm_set_dotprod_override(int mode);
#endif

extern "C" int mftp_translation_arm_dotprod_active(void) {
#if defined(MFTP_ARM_DOTPROD_DISPATCH)
    return mftp_arm_has_dotprod();
#else
    return 0;
#endif
}

extern "C" void mftp_translation_set_arm_dotprod_override(int mode) {
#if defined(MFTP_ARM_DOTPROD_DISPATCH)
    mftp_arm_set_dotprod_override(mode);
#else
    (void)mode;
#endif
}

extern "C" int mftp_translate_profiled(const char *path, const char *prompt,
                                       const mftp_translation_params *p,
                                       mftp_cancel cancel, mftp_output output, void *user,
                                       char *error, size_t capacity,
                                       mftp_translation_perf *perf) {
    diagnostic.clear();
    if (perf) std::memset(perf, 0, sizeof(*perf));
    int result = 4;
    try {
        const uint32_t threads_batch = p && p->threads_batch ? p->threads_batch : (p ? p->threads : 0);
        if (!path || !prompt || !p || !cancel || !output || p->context < 512 ||
            p->context > 4096 || p->output == 0 || p->output >= p->context ||
            p->threads == 0 || p->threads > 16 || threads_batch == 0 || threads_batch > 16) {
            diagnostic = "Invalid translation engine parameters";
        } else {
            Callbacks callbacks{cancel, output, user};
            result = generate(path, prompt, *p, callbacks, perf);
        }
    } catch (const std::exception &exception) {
        diagnostic = exception.what();
    } catch (...) {
        diagnostic = "Unknown native translation failure";
    }
    if (error && capacity)
        std::snprintf(error, capacity, "%s", diagnostic.empty() ? "Native translation failed" : diagnostic.c_str());
    return result;
}

extern "C" int mftp_translate(const char *path, const char *prompt, const mftp_translation_params *p,
                              mftp_cancel cancel, mftp_output output, void *user,
                              char *error, size_t capacity) {
    return mftp_translate_profiled(path, prompt, p, cancel, output, user, error, capacity, nullptr);
}
