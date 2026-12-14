"""Run all audio Weeks 1-4 regressions and mock demonstrations.

Setup: python -m pip install -r requirements.txt -r requirements-dev.txt
Run:   python manual_test1to4.py --chunks 30000 --disconnects 25

No microphone, credentials, or recordings are required. The existing pytest
suite supplies Week 1 schema/chunker/error coverage and all later regressions.
Each stage runs in its own process so audit hooks and lifecycle state cannot
affect another stage. A failed stage does not prevent the others from running.
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parent


def integer_at_least(minimum: int):
    def parse(value: str) -> int:
        try:
            number = int(value)
        except ValueError as exc:
            raise argparse.ArgumentTypeError("must be an integer") from exc
        if number < minimum:
            raise argparse.ArgumentTypeError(f"must be at least {minimum}")
        return number
    return parse


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chunks", type=integer_at_least(1000), default=30000,
                        help="Week 4 stress chunks, minimum 1000 (default: 30000)")
    parser.add_argument("--disconnects", type=integer_at_least(1), default=25,
                        help="Week 4 reconnect cycles (default: 25)")
    args = parser.parse_args(argv)
    stages = [
        ("Weeks 1-4: complete unit/integration/regression suite",
         ["-m", "pytest", "-q", "-p", "no:cacheprovider", "-o", "pythonpath=. src", "tests"]),
        ("Week 1: deterministic mock audio CLI",
         ["-m", "academia_audio", "--duration", "0.1", "--json"]),
        ("Week 2: device, lifecycle, VAD, buffering and errors",
         ["manual_test_w2.py"]),
        ("Week 3: speech events, recovery, cancellation and transcription",
         ["scripts/manual_week3_test.py"]),
        ("Week 4: profiling, privacy, stress, indicators and failures",
         ["scripts/manual_week4_test.py", "--chunks", str(args.chunks),
          "--disconnects", str(args.disconnects)]),
    ]
    env = os.environ.copy()
    # Existing tests use assertions: never inherit optimization that disables them.
    env.pop("PYTHONOPTIMIZE", None)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"
    print("Weeks 1-4 | MOCK ONLY | no physical microphone or recordings", flush=True)
    print(f"Interpreter: {sys.executable}\nProject: {ROOT}", flush=True)
    print("Setup: python -m pip install -r requirements.txt -r requirements-dev.txt", flush=True)
    results = []
    try:
        for name, arguments in stages:
            print(f"\n{'=' * 72}\n{name}", flush=True)
            started = time.perf_counter()
            try:
                code = subprocess.run(
                    [sys.executable, "-B", *arguments], cwd=ROOT, env=env,
                    check=False,
                ).returncode
            except OSError as exc:
                print(f"FAIL: could not launch stage: {exc}", flush=True)
                code = 1
            elapsed = time.perf_counter() - started
            results.append((name, code, elapsed))
            print(f"{'PASS' if code == 0 else 'FAIL'} | exit={code} | {elapsed:.2f}s", flush=True)
    except KeyboardInterrupt:
        print("\nFAIL: interrupted; verification incomplete", flush=True)
        return 130

    print("\nCOMBINED RESULTS", flush=True)
    for name, code, elapsed in results:
        print(f"[{'PASS' if code == 0 else 'FAIL'}] {name} ({elapsed:.2f}s)")
    failures = sum(code != 0 for _, code, _ in results)
    print(f"Stages: {len(results)} | Passed: {len(results) - failures} | Failed: {failures}")
    print("OVERALL: FAIL" if failures else "OVERALL: PASS", flush=True)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
