# Alexa desktop assistant

Alexa is a Windows desktop assistant built for the SDE internship project. You can type a request, dictate it, or use the hands-free wake word. The Electron panel displays the conversation and activity. A local Python service decides how to answer and operates the computer. OpenRouter supplies the language and vision models for tasks that need them.

Three requests illustrate how the parts fit together. “How much RAM is VS Code using?” reads Windows process counters. “Open YouTube and search for Mr. Beast” builds a search URL and opens it. “Play the first video on my screen” depends on the current page or screenshot. That last request can take several model calls as Alexa identifies the target, acts, and checks the result.

## Architecture

```mermaid
flowchart TD
    UI["React panel in Electron"] -->|Typed text or transcript| IPC["Electron preload and main process"]
    UI -->|Microphone clip| STT["Python helper · faster-whisper"]
    STT -->|Transcript via Electron| UI
    IPC -->|Loopback HTTP| API["FastAPI session service"]
    Voice["Hands-free microphone and wake word"] -->|Transcribed turn| API
    API --> Brain["Live request router"]
    Brain --> Local["Windows tools, process counters and notes"]
    Brain --> Browser["Browser navigation and extension bridge"]
    Brain --> Screen["Capture, locate, act and verify"]
    Brain <-->|Chat and intent classification| AI["OpenRouter"]
    Screen <-->|Screenshot and proposed action| AI
    Screen --> Desktop["Windows desktop input"]
    API -->|Turn result, events and activity via Electron| UI
    UI -->|Speak reply via Electron| TTS["Local Piper speech synthesis"]
```

### What happens during a turn

1. **Input.** Press Enter to send text. The microphone button records an audio clip, and Electron passes it to a Python helper. The helper decodes it into 16 kHz mono audio and runs faster-whisper locally. The transcript appears in the input box, or **Auto-send** submits it. **Start hands-free** uses a separate backend microphone loop with openWakeWord and English transcription.
2. **Session.** The Electron main process connects to the local server, creates or reuses a session, and submits the text to `POST /api/sessions/{session_id}/turns`. The session ID associates history, follow-up answers and pending approvals. The renderer accesses the backend through the preload bridge.
3. **Routing.** In live mode, the session service passes the turn to `Brain`. Recognized requests can go directly to a local tool. For other requests, the router can ask OpenRouter to classify the intent using the text and recent context. It also has a rule-based fallback. Compound requests such as “open X and search for Y” separate the destination from the follow-up action.
4. **Execution.** A tool reads data or performs an action. For a proposed PowerShell command, Alexa shows the command and waits for confirmation. Other paths can return an answer immediately, ask which target the user meant, or report an error.
5. **Feedback.** The panel renders the response, available source labels and approval controls. It polls session events and desktop activity so hands-free turns and screen actions also appear. **Speak** plays an individual response. **Speak replies** enables automatic playback using the local Piper voice.

## Screen intelligence and browser control

**Screen questions** capture the desktop and send an image with the question to the configured vision model. **Screen actions** run a loop in `screen.py`. On each step, the model proposes a structured action such as clicking a visible target, typing into a field, scrolling, asking a question or finishing. The Windows adapter translates screenshot coordinates into desktop coordinates and sends the input. The next capture shows the resulting state. A double-click requires a located target, and a claimed completion gets a separate visual check. The loop defaults to 15 steps. **Stop activity** signals cancellation and stops speech.

**Browser requests** have several paths. A known search destination such as YouTube can open directly at its results URL. A compatible connected extension can provide the active tab’s URL, page text and element references through `/api/bridge`. Alexa can then address an element or answer a page question using that snapshot. Without the extension, supported requests can use the visible browser and screen controls. The backend also includes a Playwright-managed browser with its own profile. The extension bridge is included in this repository; using it requires a separately supplied compatible extension.

Screen interpretation depends on what is visible. For a playback request, keep the intended tab and results in view. A sign-in prompt, human verification page or target that cannot be located can stop the task. Some consequential actions ask for confirmation before continuing.

## Tools and their sources

| Request | How Alexa handles it |
| --- | --- |
| “Which process uses the most RAM?” | Reads working sets with `psutil` and returns the largest readable individual process, its PID and memory size. A named-app question totals matching processes, including the `Code.exe` processes for VS Code. Shared pages can be counted more than once in that total. |
| “What files did I download yesterday?” | Checks local Chromium browser histories for completed downloads in the local calendar day. The fallback lists files created in the Windows Downloads folder and labels that distinction. |
| “Open Notepad and type Hello” | Resolves Windows Notepad, locates a blank native editor, enters text and reads it back before reporting success. Other applications can use the general desktop path. |
| “Search my notes for the deployment checklist” | Ranks chunks from local text and Markdown-style notes. Relevant excerpts can supply context for an answer. New notes are saved in the configured notes directory. |
| “Propose a command to …” | The model proposes a command and explanation. On Windows, the command path uses PowerShell. The backend checks the proposal, asks for approval and can use the exit code and output to propose a next step. |
| “Help me fix this error” | The code-help tool can gather error text from the clipboard or screen, locate a file using VS Code workspace information and propose a change for review. |

## AI, data and usage

The live client uses `OPENROUTER_MODEL` for text and routing. Screen intelligence uses `OPENROUTER_VISION_MODEL` when set and otherwise inherits the text model. The project defaults to `openrouter/free`. A vision override must support image input. The live configuration works without running a local vision-language model on the laptop.

Microphone transcription, Piper synthesis, Windows input and process measurements run locally. Model-assisted requests send the context needed for the task to OpenRouter. Depending on the request, that can include conversation text, screenshots, browser content, note excerpts, code or command output.

The **OpenRouter** meter refreshes about once per minute while the panel has a session. The backend queries key metadata and sends the UI the spending cap and remaining amount, or lifetime key spend for an uncapped key. It also shows the daily free-model request count when available. The key stays in the backend. The free-request count measures API requests, so one screen task can consume several. HTTP 401 indicates an authentication problem, 402 a credit or budget problem, and 429 a rate limit.

## Run on Windows

Use PowerShell from the repository root. The backend declares Python 3.12 or later and the project pins 3.12 for development. The desktop build also needs Node.js and npm. Electron looks specifically for the root-level `venv` directory.

### First-time setup

```powershell
py -3.12 -m venv venv
.\venv\Scripts\python.exe -m pip install -e ".\backend[system,browser,stt,tts,audio,dev]"
if (!(Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
cd academia-ai
npm.cmd ci
cd ..
```

Set `OPENROUTER_API_KEY` in `backend/.env`. The launcher loads that file at startup. Restart the backend after changing the key or model. For typed requests the speech assets are optional. To prepare voice on a fresh checkout, run the commands below from the root for the features you want. An existing installation can reuse its downloaded files.

```powershell
# Microphone button: the Electron helper opens this multilingual Whisper model offline.
.\venv\Scripts\python.exe -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-base', local_dir='venv/whisper-base')"

# Speak replies: installs the voice and its matching configuration.
.\venv\Scripts\python.exe -m piper.download_voices --download-dir venv/piper-voices en_US-lessac-medium

# Hands-free listening: installs the openWakeWord model assets.
.\venv\Scripts\python.exe -c "from openwakeword.utils import download_models; download_models(model_names=['alexa'])"
```

### Launch the desktop app

```powershell
cd academia-ai
npm.cmd run build
npm.cmd run electron
```

Electron connects to the backend at `127.0.0.1:8000`. If the port refuses the connection, Electron can start the server with the project venv, live mode and a local launch token. The server it starts watches the Electron parent and shuts down when that process exits. **Ctrl+Shift+Space** toggles the assistant panel by default.

To see backend logs in a separate terminal, start the server first using the following commands from the root, then launch Electron. If you set a custom `VOICEBOT_PORT` or `VOICEBOT_LAUNCH_TOKEN`, use matching values for both processes.

```powershell
$env:ALEXA_LIVE = "1"
cd backend
..\venv\Scripts\python.exe -m app
```

Check a running server with `Invoke-RestMethod http://127.0.0.1:8000/api/health`. FastAPI serves its interactive API reference at `http://127.0.0.1:8000/docs`. A 404 at the server root is expected. If a manually launched server gives mock responses, check that `ALEXA_LIVE` was set in the terminal that launched it.

## Where to find the implementation

| Area | Entry points |
| --- | --- |
| Electron UI and process boundary | [React panel](academia-ai/src/App.tsx), [preload bridge](academia-ai/electron/preload.cjs), [Electron main process](academia-ai/electron/main.cjs), [session HTTP client](academia-ai/electron/backend.cjs) |
| API and lifecycle | [FastAPI endpoints](backend/app/main.py), [session service](backend/app/sessions/service.py), [typed API contracts](backend/app/contracts) |
| Live AI and routing | [Request router](backend/app/live/brain.py), [OpenRouter client](backend/app/live/llm.py), [usage meter](academia-ai/src/components/OpenRouterUsage.tsx) |
| Screen and browser | [Screen action loop](backend/app/live/screen.py), [Windows adapter](backend/app/live/desktop_win.py), [extension actions](backend/app/live/extbrowser.py), [managed browser](backend/app/live/browser.py) |
| Local tools | [Windows queries](backend/app/live/windows_queries.py), [notes](backend/app/live/notes.py), [code fixes](backend/app/live/codefix.py) |
| Voice | [Electron recording and playback](academia-ai/src/services/speech.ts), [clip decoder](backend/app/live/transcribe_clip.py), [hands-free loop](backend/app/live/voice.py), [Piper helper](backend/app/tts/__main__.py) |
| Workflow and provider infrastructure | [Reasoning and grounding](backend/app/reasoning), [workflow executor and approvals](backend/app/agent), [audio pipeline](backend/app/audio), [transcription adapters](backend/app/transcription). These also support mock-mode development and testing. |

The four `AIVC-*` PDFs at the repository root cover the product requirements, system design, technical architecture and API contracts. The editable desktop application is in `academia-ai/`. Its [companion README](academia-ai/README.md) covers UI controls and Vite hot reload.

To run backend tests from the repository root, use `.\venv\Scripts\python.exe -m pytest backend/tests`. To type-check and bundle the UI, run `npm.cmd run build` from `academia-ai/`.
