# QA sweep config for mp-dsp

Read by the `/qa-sweep` skill and the `qa-reviewer` agent, which are synced
from [stillwater-sc/claude-plugins](https://github.com/stillwater-sc/claude-plugins/tree/main/plugins/qa-sweep).
This file is mp-dsp's own; edit it here.

## Repository

`stillwater-sc/mp-dsp`

## Project

mp-dsp is a C++20 header-only mixed-precision DSP library under
`include/sw/dsp/` (namespace `sw::dsp`). It covers IIR and FIR filter design and
processing, windows, FFT and spectral estimation, multirate and acquisition
chains, an SDR toolkit, spectrum-analyzer and oscilloscope instrument blocks,
Kalman estimation and image processing. Every processing algorithm is
parameterized on three scalars: `CoeffScalar`, `StateScalar` and
`SampleScalar`. Each one can be a native type or a Universal number type
(posit, cfloat, fixpnt, lns, ...). Universal and MTL5 are pulled in by
FetchContent. `CLAUDE.md` states the conventions and the testing rules, and
the findings should be judged against it.

## Build and test

At most `-j4`. Build directories: `build-ci/` and `build-asan/`.

```bash
cmake --preset ci
cmake --build build-ci -j4
ctest --test-dir build-ci -j4 --output-on-failure
```

The `ci` preset is a Release build with the tests and the demo applications
under `applications/`, the same as CI's main job. The first configure fetches
Universal and MTL5, so it needs network access.

A test's name is its source's stem (`tests/test_<stem>.cpp`). Every unit test
carries the label `unit` plus a module label, which is the first folder segment
lowercased: `filter`, `spectral`, `spectrum`, `sdr`, and so on. The full list
is in `CLAUDE.md`. The one regression test, `regression_fft_roundtrip`, is off
by default (`DSP_BUILD_REGRESSION_TESTS`) and is read but not run.

## Docs-only paths

`docs/`, `docs-site/`, and Markdown files and images outside `.claude/`.

## Areas

| # | Area | Headers | Test selection |
|---|---|---|---|
| 0 | IIR filters and the design pipeline | `include/sw/dsp/filter/`: `iir/`, `biquad/`, `layout/`, `transform/`, `filter.hpp`, `filtfilt.hpp`; `include/sw/dsp/math/` | `-R '^test_(biquad\|butterworth\|chebyshev\|bessel\|elliptic\|rbj_coefficients\|no_exceptions\|filtfilt)$'` |
| 1 | FIR filters and multirate | `include/sw/dsp/filter/fir/`, `include/sw/dsp/multirate/` | `-R '^test_(fir\|fir_multirate\|remez\|multirate_fractional_delay)$'` |
| 2 | Windows, FFT and spectral estimation | `include/sw/dsp/spectral/`, `include/sw/dsp/windows/` | `-L '^(spectral\|windows)$'` |
| 3 | Spectrum analyzer | `include/sw/dsp/spectrum/` | `-L '^spectrum$'` |
| 4 | Acquisition | `include/sw/dsp/acquisition/` | `-L '^acquisition$'` |
| 5 | SDR | `include/sw/dsp/sdr/` | `-L '^sdr$'` |
| 6 | Instrument and probe | `include/sw/dsp/instrument/`, `include/sw/dsp/probe/` | `-L '^(instrument\|probe)$'` |
| 7 | Conditioning and quantization | `include/sw/dsp/conditioning/`, `include/sw/dsp/quantization/` | `-L '^(conditioning\|quantization)$'` |
| 8 | Analysis, transfer functions and estimation | `include/sw/dsp/analysis/`, `transfer_function/`, `estimation/` | `-L '^(analysis\|transferfunction\|estimation)$'` |
| 9 | Foundations, signals, image and I/O | `include/sw/dsp/concepts/`, `types/`, `signals/`, `image/`, `io/`, `viz/` | `-L '^(foundation\|signals\|image)$'` |

The `\|` in the patterns is Markdown escaping: the regex alternation is a plain
`|`, as in `-L '^(instrument|probe)$'`. Areas 0 and 1 split the `filter` label
by test name. The other areas select by label and anchor it, so `spectral`
doesn't match `spectrum`. Every unit test falls in exactly one area.
`test_sdr_precision` carries the `analysis` label, so it belongs to area 8.

`test_no_exceptions` builds with `-fno-exceptions -Werror` on GCC and Clang.
It guards the biquad design path's firmware build (#217), so an exception or
`throw` that reaches that path is a finding.

## Sanitizers

AddressSanitizer and UndefinedBehaviorSanitizer, over the area's unit tests:

```bash
cmake -S . -B build-asan -DCMAKE_BUILD_TYPE=Debug -DCMAKE_CXX_STANDARD=20 \
  -DDSP_BUILD_TESTS=ON -DDSP_BUILD_APPLICATIONS=OFF \
  -DCMAKE_CXX_FLAGS="-fsanitize=address,undefined -fno-omit-frame-pointer -fno-sanitize-recover=undefined"
ctest --test-dir build-asan -N <selection>   # lists the area's tests, which are the targets to build
cmake --build build-asan -j4 --target <the listed names>
ctest --test-dir build-asan <selection> --output-on-failure
```

The first frame to report is the first one inside `include/sw/dsp/`. A report
whose frames are all inside Universal or MTL5 is still a finding, but it
belongs upstream, so say which library it is in.

The sanitizer build is a Debug build, so it is also the sweep's only run with
`assert()` and the standard library's debug checks enabled. A test that
passes in `build-ci` but aborts here is a finding, even without a sanitizer
report.

## Review focus

- **The three scalars:** state accumulated in `SampleScalar` instead of
  `StateScalar`. Coefficients rounded to the sample type before they are used.
  A silent round trip through `double` inside the processing path, which hides
  the precision the caller chose. Design math is the exception: it may run in
  `double` when the header says so.
- **Generic scalars:** code that takes any scalar but assumes `float`/`double`.
  Look for `std::abs`, `std::sqrt` and the like instead of the ADL forms
  (`using std::sqrt; sqrt(x)`), and for `std::complex<T>` where `CLAUDE.md`
  requires `complex_for_t<T>`. `numeric_limits` taken as meaningful for posits,
  LNS and other Universal types is also a defect, and so is a `double`
  literal that forces a conversion. `DenormalPrevention<T>` must stay a no-op
  for types without denormals.
- **Filter design at the edges:** order 1 and odd orders. Cutoffs near 0 and
  near Nyquist. Band edges that cross. Ripple or attenuation of 0. A design
  that returns poles outside the unit circle, or NaN coefficients, without
  saying so.
- **Streaming state:** `reset()` that leaves state behind. Block processing
  that disagrees with sample-by-sample processing. Decimators and
  interpolators that drop or repeat a sample at a block boundary. A ring
  buffer or delay line indexed off by one when it wraps.
- **Numerics:** FFT sizes that aren't powers of two, and the Bluestein path.
  Scaling conventions that differ between forward and inverse transforms.
  Window normalizations that differ from what the docs state.
  `std::normal_distribution` or another RNG built with a parameter that isn't
  positive (a stddev of 0 is undefined behaviour and aborts in Debug).
- **Performance:** an allocation per sample, or a container copied per call,
  in a processing loop. A full recompute where an incremental update is
  documented.
- **Tests:** `CLAUDE.md` forbids `assert()` in tests, because CI builds Release
  and strips it, so any `assert(` under `tests/` is a finding. Also report a
  tolerance so loose that the test can't fail, a public function, overload or
  `if constexpr` branch that no test reaches, and an algorithm documented for
  Universal types that is only ever tested with `float`/`double`.
