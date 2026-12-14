"""Executable mock regression and profiling harness; no recordings."""
import argparse
import gc
import json
import os
from pathlib import Path
import sys
import time
import tracemalloc
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from academia_audio import AudioPipeline, AudioChunk, AudioFormat, MockMicrophone, MockDeviceAdapter, AudioError, TranscriptionBridge, MockTranscriptionAdapter


def run(chunks=30000, disconnects=25):
    assert chunks >= 1000 and disconnects > 0
    # Audit all Python file opens, including pathlib and os.open, during capture.
    guard = [False]
    def audit(event, args):
        if guard[0] and event == 'open':
            mode, flags = args[1:3]
            if (isinstance(mode, str) and any(c in mode for c in 'wax+')) or (isinstance(flags, int) and flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC)):
                raise AssertionError('Unexpected disk write during capture')
    sys.addaudithook(audit)
    fmt = AudioFormat(16000, 1)
    pcm = MockMicrophone(duration_s=1).generate_pcm()
    class StreamingSource:
        def stream(self, realtime=False):
            for i in range(chunks + disconnects + 10):
                offset = (i % 50) * 640
                yield AudioChunk(i, i * .02, fmt, pcm[offset:offset+640])
    adapter = MockDeviceAdapter(mock_source=StreamingSource())
    pipeline = AudioPipeline(adapter=adapter, strict_gap_detection=True)
    bridge = TranscriptionBridge(transcriber=MockTranscriptionAdapter())
    pipeline.attach_transcription_sink(bridge)
    last = [-1]
    errors = []
    def ordered(event):
        if event.sequence_id != last[0] + 1:
            errors.append('event sequence')
        last[0] = event.sequence_id
    pipeline.add_event_listener(ordered)
    guard[0] = True
    tracemalloc.start()
    total_ns = maximum = 0
    baseline = 0
    try:
        assert pipeline.capture_indicator == 'stopped'
        pipeline.start()
        assert pipeline.capture_indicator == 'recording'
        pipeline.pause()
        assert pipeline.capture_indicator == 'paused' and pipeline.step() is None
        pipeline.resume()
        for i in range(chunks):
            start = time.perf_counter_ns()
            item = pipeline.step()
            elapsed = time.perf_counter_ns() - start
            total_ns += elapsed
            maximum = max(maximum, elapsed)
            assert item and item[0].sequence_id == i
            assert pipeline.buffer.size <= 50 and len(pipeline.events) <= 256
            if i == 999:
                gc.collect()
                baseline = tracemalloc.get_traced_memory()[0]
        gc.collect()
        current, peak = tracemalloc.get_traced_memory()
        assert current - baseline < 1024 * 1024, (baseline, current)
        assert peak < 8 * 1024 * 1024, peak
        for _ in range(disconnects):
            adapter.simulate_disconnect()
            assert pipeline.step() is not None
        assert pipeline.device_reconnections_successful == disconnects
        pipeline.stop()
        assert pipeline.capture_indicator == 'stopped' and pipeline.buffer.is_empty and not adapter.is_open
        assert not errors and pipeline.gaps_detected == pipeline.late_chunks_detected == 0
        try:
            MockDeviceAdapter(devices=[])
        except AudioError:
            pass
        else:
            raise AssertionError('No-device scenario accepted')
        # Permanent device failure must exhaust bounded retries and release buffers.
        adapter.reconnect = lambda device_id=None: False
        pipeline.start()
        pipeline.step()
        adapter.simulate_disconnect()
        for _ in range(10):
            assert pipeline.step() is None
        assert pipeline.is_recovering and pipeline.buffer.is_empty
        assert pipeline._reconnect_attempts == pipeline.max_reconnect_attempts
        pipeline.cancel()
        assert not adapter.is_open and pipeline.buffer.is_empty
    finally:
        guard[0] = False
        tracemalloc.stop()
    return dict(chunks=chunks, synthetic_seconds=chunks*.02, disconnects=disconnects,
                mean_latency_ms=total_ns/chunks/1e6, max_latency_ms=maximum/1e6,
                baseline_bytes=baseline, retained_bytes=current, peak_bytes=peak,
                python=sys.version, result='PASS: normal, indicator, privacy, stress, ordering, reconnect, unavailable, permanent failure, cleanup')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chunks', type=int, default=30000)
    parser.add_argument('--disconnects', type=int, default=25)
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.chunks, args.disconnects), indent=2))
    except Exception as exc:
        print(f'FAIL: {exc!r}')
        raise SystemExit(1)
