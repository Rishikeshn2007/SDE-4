# Academia AI Voice Bot - Audio & VAD Pipeline

Foundation audio contracts, deterministic mock sources, device adapter, lifecycle state machine, Voice Activity Detection (VAD), bounded buffering, speech event streaming, device-loss recovery, session cancellation, and speech-to-text integration for the Academia AI Voice Bot.

Built strictly with Python standard library components for maximum reliability and portability.

---

## Quick Start

```bash
# 1. Activate virtual environment
# Windows PowerShell:
.\venv\Scripts\Activate.ps1
# Linux/macOS:
source venv/bin/activate

# 2. Run all unit & integration tests (112 passed)
python -m pytest -v

# 3. Run Week 3 standalone manual test script (mock mode)
python scripts/manual_week3_test.py
# or:
python manual_test_w3.py

# 4. Run Week 3 CLI demo
python -m academia_audio --demo3
```

---

## Documentation by Week

- [Week 1 Audio Foundation](README_W1_SECTION.md): Audio schemas (`AudioFormat`, `AudioChunk`, `AudioError`), deterministic `MockMicrophone`, chunker, and CLI demo.
- [Week 2 Audio & VAD Pipeline](README_W2_SECTION.md): Device adapter (`DeviceAdapter`, `MockDeviceAdapter`), lifecycle controller (`AudioPipeline`), Voice Activity Detection (`MockVAD`), bounded buffer (`BoundedAudioBuffer`), and mock test runner (`manual_test_w2.py`).
- [Week 3 Speech Events & Transcription](README_W3_SECTION.md): Speech events (`SpeechStartEvent`, `SpeechEndEvent`, `AudioChunkEvent`), device-loss recovery, session cancellation, audio normalization, transcription bridge, and mock test runner (`scripts/manual_week3_test.py`).

---

## Core Architecture

```
academia_audio/
├── schemas.py         # Audio contracts & Week 3 event schemas (single source of truth)
├── chunker.py         # Deterministic chunking: raw PCM -> AudioChunk
├── mock_source.py     # Deterministic fake microphone generator
├── device.py          # DeviceAdapter, MockDeviceAdapter, DeviceInfo, PermissionState, device disconnect/reconnect
├── buffer.py          # BoundedAudioBuffer, OverflowStrategy, dropped-chunk tracking
├── vad.py             # BaseVAD, MockVAD, VADResult, compute_rms
├── lifecycle.py       # AudioPipeline, LifecycleState (start, pause, resume, stop, cancel, device recovery)
├── normalization.py   # Audio PCM normalization & peak scaling
├── transcription.py   # Speech-to-Text integration: TranscriptionBridge, MockTranscriptionAdapter
├── cli.py             # CLI demonstration tool (--demo, --demo3)
├── __init__.py        # Unified public interface
└── __main__.py        # Package entrypoint (python -m academia_audio)

scripts/
└── manual_week3_test.py # Standalone manual test script (100% mock mode)
```

## Week 4 profiling, privacy and stress checks

See [troubleshooting and operating contracts](docs/week4-troubleshooting.md) and [measured profiling report](docs/week4-profile.md).

Create an environment first: `py -m venv venv` (Windows) or `python3 -m venv venv` (Unix), activate it as above, then `python -m pip install -r requirements-dev.txt`.

Run `python scripts/manual_week4_test.py --chunks 30000 --disconnects 25` for the mock normal/failure demo, profiling, privacy verification and stress checks. Failures return nonzero. Run `python -m pytest -q` for all Weeks 1�4 regressions. CI uses both commands.

## Combined Weeks 1-4 manual verification

Install dependencies with `python -m pip install -r requirements.txt -r requirements-dev.txt`.
Run `python manual_test1to4.py` (Windows: `.\venv\Scripts\python.exe manual_test1to4.py`).
The runner executes the complete regression suite, Week 1 mock CLI, Weeks 2-3 manual checks and Week 4 profiling/stress/privacy checks, then prints a combined PASS/FAIL summary. It needs no microphone or credentials and returns nonzero if any stage fails. It can be launched from any directory using its absolute path.

Defaults are 30,000 chunks and 25 disconnect/reconnect cycles. Customize with `python manual_test1to4.py --chunks 60000 --disconnects 50`; minimum values are 1,000 chunks and one disconnect. Python allocation and latency measurements appear in the Week 4 output. The runner uses the same Python interpreter for every stage and keeps assertions enabled.
