# Week 4 measured report

Executed 2026-11-29 on Windows AMD64, CPython 3.14.8. Command from project root:

`venv\Scripts\python.exe scripts/manual_week4_test.py --chunks 30000 --disconnects 25`

Final implementation, including mock transcription:

| Measurement | Actual result |
| --- | ---: |
| Synthetic duration | 600 seconds |
| Chunks | 30,000 |
| Mean step latency | 0.335423 ms |
| Maximum step latency | 22.7603 ms |
| Traced memory after warm-up | 507,582 bytes |
| Retained memory after stress | 508,655 bytes |
| Retained growth | 1,073 bytes |
| Peak traced memory | 517,504 bytes |
| Successful repeated recoveries | 25 |

PASS: normal path; recording/paused/stopped; write audit; bounded queue/history/memory; chunk and event ordering; repeated reconnect; unavailable inventory; permanent recovery failure; stop/cancel cleanup. Maximum latency exceeded one 20 ms frame; this is a measurement, not a hard real-time guarantee.

Configuration/method and limitations are in week4-troubleshooting.md. No real audio was captured. Fixture PCM is generated in memory. The measured interval includes tracing overhead, adapter read, VAD, normalization, event delivery and mock transcription; initial fixture generation is outside it.

Verification: all 115 pytest tests passed (Weeks 1–4); Week 2 manual 16/16; Week 3 manual 8/8; Week 4 manual returned zero. CI configuration includes the regressions and stress command; hosted CI itself has not been executed here.

Fixed defects: unbounded audio event history; unbounded mock transcript word/event retention; whole-session allocation in mock streaming; reconnect budget not reset on success; retry limit ignored during recovery polling; queued audio retained during recovery. Histories now have explicit bounded-window semantics documented for consumers.

Fresh-environment verification: `.venv-clean\Scripts\python.exe scripts/manual_week4_test.py --chunks 30000 --disconnects 25` passed without installing dependencies. Mean 0.275368 ms, max 7.716 ms, peak 517,472 bytes, retained growth 1,105 bytes. Full pytest suite ran in the original environment after installing requirements-dev.txt; it was not repeated in the fresh environment.
