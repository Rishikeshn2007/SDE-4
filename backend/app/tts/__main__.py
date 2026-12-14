"""Convert one UTF-8 text chunk on stdin to a WAV on stdout for Electron."""

import sys

from app.tts.piper import PiperSynthesizer


if __name__ == "__main__":
    text = sys.stdin.buffer.read().decode("utf-8")
    sys.stdout.buffer.write(PiperSynthesizer().synthesize(text))
