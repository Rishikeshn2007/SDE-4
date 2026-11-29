# Week 4 troubleshooting and operating contract

Run from the checkout root (this checkout is the voicebot project, without a nested projects/sde-4-voicebot directory).

Setup: `py -m venv .venv-clean`, then `.venv-clean\Scripts\python.exe -m pip install -r requirements-dev.txt` on Windows. On Unix use `python3 -m venv .venv-clean` and `.venv-clean/bin/python`.

Run all regressions: `python -m pytest -q`.
Run the manual demo and profiler: `python scripts/manual_week4_test.py --chunks 30000 --disconnects 25`.
Use the environment's Python executable in place of `python` if the Windows app alias is unavailable.

| Symptom | Action |
| --- | --- |
| No input devices | Enumerate adapter.list_devices(); handle AudioError during construction/start. The mock empty inventory deliberately raises INVALID_PARAMETER. Supply a supported inventory before retrying. |
| Permission denied | Check get_permission_state(); grant OS access for a future real adapter, then restart. Mock tests use set_permission_state. |
| Unsupported format/device | Select a supported device and AudioFormat; do not silently reinterpret PCM bytes. |
| Cable unplugged | Capture enters RECOVERING, releases queued chunks, and attempts reconnect up to max_reconnect_attempts per outage. Successful recovery resets the budget. |
| Persistent failure | UI shows stopped capture; cancel or explicitly recover_device with a fallback device. Automatic polling stops retrying after the budget. |
| Missing chunks | Inspect gaps_detected, late_chunks_detected and buffer.dropped_chunks. Consumer stalls intentionally drop oldest buffered chunks; input sequencing remains independently checked. |
| High latency | Repeat profiling without other workloads; measurements include Python tracing overhead. No real-time scheduling guarantee. |

UI integration: poll `pipeline.capture_indicator`, a JSON-serializable string: recording after start/resume, paused after pause, stopped initially/on stop/cancel/recovery. LifecycleState remains the detailed status API. This repository contains no frontend to wire directly.

Privacy: capture has no persistence path. The manual harness installs a Python audit hook that rejects write-capable opens (including os.open/pathlib) throughout normal and failure scenarios. No PCM fixtures or recordings are saved. This verifies Python application writes, not OS swap, native extensions or external sinks.

Memory contracts: audio queue defaults to 50 chunks; pipeline event history and transcription history retain the newest 256 events; mock transcript text retains 256 words. Event listeners still receive every event synchronously. Consumers needing full transcripts must consume events; historical getters are bounded windows. Caller-owned lists, run_steps results, generate_pcm, preloaded chunks and external transcription adapters are not bounded by this controller. Use streaming/step for long sessions. MockMicrophone.stream now generates a chunk at a time.

The profiler streams repeated deterministic synthetic silence/tone frames (16 kHz mono PCM16, 20 ms), through the adapter, VAD, normalization, events and mock transcription. It measures each step with perf_counter_ns and traced Python allocations with tracemalloc, checks growth after 1,000 warm-up chunks (<1 MiB) and peak (<8 MiB). It runs faster than real time; 30,000 chunks represent ten minutes of audio. Traced memory is not process RSS or native-device memory. Hardware, browser permissions, real transcription services and wall-clock soak behavior remain untested.

CI runs the entire pytest suite (including parametrized Week 4 regressions), Week 3 demo and 30,000-chunk Week 4 stress/demo. No credentials or physical microphone are required.
