# Alexa desktop assistant

The Electron companion uses one live Python backend session for typed messages, microphone transcripts, screen questions, notes, browser and desktop requests, and follow-up confirmations. OpenRouter receives the prompts and any screenshots or context used by the requested model operation. Whisper transcription and Piper playback run locally.

## Run on Windows

From the project root, copy `backend/.env.example` to `backend/.env` and set `OPENROUTER_API_KEY` there. Alternatively, set the key in the PowerShell environment before launching Electron. Keep the key in the backend environment.

```powershell
cd academia-ai
npm.cmd run build
npm.cmd run electron
```

Electron connects to the live server on 127.0.0.1:8000 or starts it using the sibling `venv` and `backend` directories. Closing Electron ends its session and shuts down a server it started. For an independently launched server, set `ALEXA_LIVE=1` and run `..\venv\Scripts\python.exe -m app` from `backend`. If using a custom `VOICEBOT_PORT` or `VOICEBOT_LAUNCH_TOKEN`, supply the same values to both processes.

## Use the assistant

- Type a request and press Enter. Click the microphone, speak, and click again to transcribe. Auto-send submits the transcript. Speak replies reads the backend's spoken summary.
- Use **Tools** for system usage, notes, screen analysis, browser questions, code help, application control and desktop tasks. Review the action details before choosing **Confirm** or **Decline**. Follow-up requests use the same session.
- **Start hands-free** enables the backend microphone and Alexa wake word. **Stop hands-free** releases it. The selected language applies to button-initiated dictation. The hands-free loop uses English.
- **Stop activity** stops speech playback and signals the backend to stop its screen-control loop. **New chat** closes the current session and clears its history from the panel.
- Open or minimize the panel with Ctrl+Shift+Space. Drag the icon or header to reposition it. The toolbar shortcut control lets you assign another shortcut.
- Notes use the Documents/Notes folder by default. Set `ALEXA_NOTES_DIRS` on the backend for other locations. Reading the DOM of an existing browser tab requires a connected compatible extension and a shared launch token. The backend also supports screen-based operation and its managed browser.

## Development

For Vite hot reload, run `npm.cmd run dev`, then set `ELECTRON_DEV_URL=http://127.0.0.1:5179` in a second terminal before running Electron. The desktop bridge connects the renderer to the backend and keeps backend credentials in the main process.

The backend declares optional dependency groups in `backend/pyproject.toml`. A fresh Windows checkout needs the project virtual environment, the audio, STT, TTS, browser and system dependencies, the multilingual Whisper model in `venv/whisper-base`, the Piper voice in `venv/piper-voices`, and the openWakeWord Alexa model for hands-free listening.
