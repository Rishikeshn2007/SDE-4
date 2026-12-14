"""Launcher for running the SDE 1 Voicebot backend application as a local sidecar."""

import logging
import sys
import threading
from pathlib import Path

import uvicorn


def main() -> None:
    """Run uvicorn server on configured host and port with clean shutdown."""
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    from app.config import settings

    # Give the app's own loggers (alexa.voice, alexa.brain, ...) a handler.
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(name)s %(levelname)s %(message)s",
    )
    config = uvicorn.Config(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=False,
        log_level=settings.log_level.lower(),
    )
    server = uvicorn.Server(config)
    if "--desktop-parent" in sys.argv:
        import psutil

        parent_pid = int(sys.argv[sys.argv.index("--desktop-parent") + 1])

        def watch_desktop() -> None:
            try:
                psutil.Process(parent_pid).wait()
            except psutil.NoSuchProcess:
                pass
            server.should_exit = True

        threading.Thread(target=watch_desktop, daemon=True).start()
    server.run()


if __name__ == "__main__":
    main()
