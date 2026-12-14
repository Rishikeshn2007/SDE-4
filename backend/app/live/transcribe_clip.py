"""Transcribe an Electron microphone recording supplied on stdin."""

import io
import sys

import av
import numpy as np

from app.live.speech import transcribe


if __name__ == "__main__":
    recording = io.BytesIO(sys.stdin.buffer.read())
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    with av.open(recording) as container:
        frames = [
            output.to_ndarray().ravel()
            for frame in container.decode(audio=0)
            for output in resampler.resample(frame)
        ]
        frames.extend(output.to_ndarray().ravel() for output in resampler.resample(None))
    text = transcribe(np.concatenate(frames), language=sys.argv[1]) if frames else ""
    sys.stdout.buffer.write(text.encode("utf-8"))
