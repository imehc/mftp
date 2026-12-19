cmake_minimum_required(VERSION 3.22)
project(mftp_translation LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
foreach(option ACCELERATE BLAS OPENMP CPU_KLEIDIAI CUDA VULKAN RPC AVX512)
  set(GGML_${option} OFF CACHE BOOL "" FORCE)
endforeach()
# Metal defaults to OFF so non-target builds (including iOS/x86_64 macOS) never
# pull it via ggml's Apple default; build.rs opts in explicitly for macOS arm64.
set(GGML_METAL OFF CACHE BOOL "")
set(GGML_METAL_EMBED_LIBRARY OFF CACHE BOOL "")
# x86 SIMD defaults to the portable baseline; build.rs opts in per target.
foreach(option AVX AVX2 FMA F16C BMI2)
  set(GGML_${option} OFF CACHE BOOL "")
endforeach()
foreach(option COMMON TESTS TOOLS EXAMPLES SERVER APP)
  set(LLAMA_BUILD_${option} OFF CACHE BOOL "" FORCE)
endforeach()
add_subdirectory("${MFTP_LLAMA_SOURCE}" llama)
option(MFTP_ARM_DOTPROD_DISPATCH "Enable runtime dotprod kernel dispatch on armv8-a targets" OFF)
if(MFTP_ARM_DOTPROD_DISPATCH)
  # Build the dotprod kernels in a dedicated OBJECT target so they do not inherit
  # ggml-cpu's -march=armv8-a flag, then pack the object directly into libggml-cpu.a.
  add_library(mftp-arm-dotprod OBJECT "${CMAKE_CURRENT_SOURCE_DIR}/arm_dotprod_kernels.c")
  target_compile_options(mftp-arm-dotprod PRIVATE -march=armv8.2-a+dotprod)
  target_include_directories(mftp-arm-dotprod PRIVATE
    "${MFTP_LLAMA_SOURCE}/ggml/src"
    "${MFTP_LLAMA_SOURCE}/ggml/src/ggml-cpu"
    "${MFTP_LLAMA_SOURCE}/ggml/include"
  )
  target_sources(ggml-cpu PRIVATE $<TARGET_OBJECTS:mftp-arm-dotprod>)
  target_compile_definitions(ggml-cpu PRIVATE MFTP_ARM_DOTPROD_DISPATCH=1)
endif()
add_library(mftp-translation STATIC bridge.cpp)
target_link_libraries(mftp-translation PRIVATE llama)
if(MFTP_ARM_DOTPROD_DISPATCH)
  target_compile_definitions(mftp-translation PRIVATE MFTP_ARM_DOTPROD_DISPATCH=1)
endif()
set(MFTP_INSTALL_TARGETS mftp-translation llama ggml ggml-cpu ggml-base)
if(GGML_METAL)
  list(APPEND MFTP_INSTALL_TARGETS ggml-metal)
endif()
install(TARGETS ${MFTP_INSTALL_TARGETS} ARCHIVE DESTINATION lib)
