import { useCallback, useEffect, useRef, useState } from 'react';
import { FloatingIcon } from './components/FloatingIcon';
import { AssistantWindow } from './components/AssistantWindow';
import { LANGUAGES } from './config';
import { backend, replyMessage } from './services/session';
import OpenRouterUsage from './components/OpenRouterUsage';
import type { SessionEvent } from './services/session';
import type { Activity, Approval, BackendTurn } from './types';
import { canRecognize, canSynthesize, createRecognizer, speak, stopSpeaking } from './services/speech';
import type { Recognizer } from './services/speech';
import type { ChatMessage, ContentPart } from './types';
import type { StatusState } from './components/StatusIndicator';

const hasElectron = Boolean(window.academia?.isElectron);
const isMac = /mac/i.test(navigator.platform);

const MODIFIER_CODES = new Set([
  'ControlLeft', 'ControlRight',
  'ShiftLeft', 'ShiftRight',
  'AltLeft', 'AltRight',
  'MetaLeft', 'MetaRight'
]);

const CODE_TO_KEY: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Return',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/'
};

function formatShortcut(accelerator: string | null): string | null {
  if (!accelerator) return null;
  return accelerator
    .replace(/CommandOrControl/g, isMac ? 'Cmd' : 'Ctrl')
    .replace(/CmdOrCtrl/g, isMac ? 'Cmd' : 'Ctrl');
}

function keyEventToAccelerator(e: KeyboardEvent): { accelerator: string } | { error: string } | null {
  if (MODIFIER_CODES.has(e.code)) return null;

  let key: string | null = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(e.code)) key = e.code;
  else if (CODE_TO_KEY[e.code]) key = CODE_TO_KEY[e.code];

  if (!key) {
    return { error: 'Unsupported key. Try a letter, number, Space, or F1-F12.' };
  }

  const isFunctionKey = /^F([1-9]|1[0-2])$/.test(key);
  const parts: string[] = [];
  if (e.ctrlKey || (isMac && e.metaKey)) parts.push('CommandOrControl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  // Require Ctrl or Alt unless it's a function key so normal typing is never hijacked.
  const hasPrimaryModifier = e.ctrlKey || e.altKey || (isMac && e.metaKey);
  if (!hasPrimaryModifier && !isFunctionKey) {
    return { error: 'Include Ctrl or Alt in your shortcut (or use F1-F12).' };
  }

  parts.push(key);
  return { accelerator: parts.join('+') };
}

function newMessage(role: ChatMessage['role'], content: ContentPart[], error = false): ChatMessage {
  return { id: crypto.randomUUID(), role, content, createdAt: Date.now(), error };
}

export default function App() {
  // In Electron the window starts as the icon. In a plain browser there is no icon, so the panel is open.
  const [open, setOpen] = useState(!hasElectron);
  const [pinned, setPinned] = useState(true);
  const [shortcut, setShortcut] = useState<string | null>(hasElectron ? 'CommandOrControl+Shift+Space' : null);
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastError, setLastError] = useState(false);
  const [language, setLanguage] = useState(LANGUAGES[0].code);
  const [autoSend, setAutoSend] = useState(true);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [session, setSession] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [activity, setActivity] = useState<Activity>();
  const [capture, setCapture] = useState('idle');
  const [taskStep, setTaskStep] = useState('');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [voicePending, setVoicePending] = useState(false);
  const [paused, setPaused] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);

  const ownRequests = useRef(new Set<string>());
  const previousSession = useRef('');
  const busyRef = useRef(false);
  const inputRef = useRef('');
  const recognizerRef = useRef<Recognizer | null>(null);
  const autoSendRef = useRef(autoSend);
  const languageRef = useRef(language);
  const recordingRef = useRef(recordingShortcut);
  const shortcutRef = useRef(shortcut);
  const sendRef = useRef<() => void>(() => {});

  useEffect(() => {
    let active = true;
    setConnectionError('');
    backend<string>('connect').then(id => {
      if (!active) return;
      if (previousSession.current !== id) {
        setMessages([]); setPaused(false); setActivity(undefined);
        setCapture('idle'); setTaskStep('');
        ownRequests.current.clear();
      }
      previousSession.current = id;
      setSession(id);
    })
      .catch(error => { if (active) setConnectionError(error.message); });
    return () => { active = false; };
  }, [connectionAttempt]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    let cursor = 0;
    let timer: number;
    async function poll() {
      try {
        const [page, state] = await Promise.all([
          backend<{ events: SessionEvent[]; has_more: boolean }>('events', { session, cursor }),
          backend<Activity>('activity', { session })
        ]);
        if (!active) return;
        setActivity(state);
        setConnectionError('');
        for (const event of page.events) {
          if (event.event_type === 'audio.capture') setCapture(event.payload.state);
          if (event.event_type === 'browser.action') setTaskStep(event.payload.action.kind + (event.payload.ok ? '' : ' failed'));
          if (event.event_type === 'workflow.audit') setTaskStep(event.payload.kind);
          if (event.event_type !== 'assistant.turn') continue;
          const turn = event.payload;
          if (ownRequests.current.delete(event.correlation_id)) continue;
          const additions: ChatMessage[] = [];
          if (turn.user_text) additions.push(newMessage('user', [{ type: 'text', text: turn.user_text }]));
          additions.push(replyMessage(turn));
          setMessages(prev => prev.some(m => m.id === turn.turn_id) ? prev : [...prev, ...additions]);
        }
        cursor += page.events.length;
        timer = window.setTimeout(poll, page.has_more ? 50 : 2500);
      } catch (error) {
        if (!active) return;
        setConnectionError((error as Error).message);
        timer = window.setTimeout(poll, 5000);
      }
    }
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, [session]);
  useEffect(() => { inputRef.current = input; }, [input]);
  useEffect(() => { autoSendRef.current = autoSend; }, [autoSend]);
  useEffect(() => { languageRef.current = language; }, [language]);
  useEffect(() => { recordingRef.current = recordingShortcut; }, [recordingShortcut]);
  useEffect(() => { shortcutRef.current = shortcut; }, [shortcut]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((current) => (current === text ? null : current)), 2800);
  }, []);

  // Load the active global shortcut from Electron.
  useEffect(() => {
    if (!hasElectron || !window.academia?.getShortcut) return;
    void window.academia.getShortcut().then((s) => setShortcut(s));
  }, []);

  // Keep the Electron window size in step with the open state.
  useEffect(() => {
    if (!hasElectron) return;
    window.academia?.setMode(open ? 'panel' : 'icon');
    if (open) setFocusSignal((n) => n + 1);
    else setRecordingShortcut(false);
  }, [open]);

  useEffect(() => {
    window.academia?.setPinned(pinned);
  }, [pinned]);

  // Global keyboard shortcut events from the Electron main process.
  useEffect(() => {
    if (!window.academia) return;
    const unsubToggle = window.academia.onToggle(() => {
      if (recordingRef.current) {
        setRecordingShortcut(false);
        const label = formatShortcut(shortcutRef.current);
        if (label) showToast(`Kept shortcut ${label}`);
        return;
      }
      setOpen((o) => !o);
    });
    const unsubOpen = window.academia.onOpen(() => {
      setOpen(true);
      setFocusSignal((n) => n + 1);
    });
    const unsubFocus = window.academia.onFocusInput(() => {
      setFocusSignal((n) => n + 1);
    });
    return () => {
      unsubToggle();
      unsubOpen();
      unsubFocus();
    };
  }, [showToast]);

  // Record a new global keyboard shortcut when the user clicks the shortcut chip.
  useEffect(() => {
    if (!recordingShortcut || !hasElectron) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingShortcut(false);
        return;
      }

      const parsed = keyEventToAccelerator(e);
      if (!parsed) return; // Wait until a non-modifier key is pressed.
      if ('error' in parsed) {
        showToast(parsed.error);
        return;
      }

      setRecordingShortcut(false);
      void window.academia?.setShortcut(parsed.accelerator).then((res) => {
        if (!res) return;
        setShortcut(res.shortcut);
        if (res.ok) {
          showToast(`Open shortcut set to ${formatShortcut(res.shortcut)}`);
        } else {
          showToast(res.error ?? 'Could not register that shortcut.');
        }
      });
    };

    const onBlur = () => setRecordingShortcut(false);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [recordingShortcut, showToast]);

  // Escape minimizes when the assistant has focus (unless recording a shortcut).
  useEffect(() => {
    if (!open || !hasElectron || recordingShortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, recordingShortcut]);

  const sendMessage = useCallback(async (command?: string) => {
    const text = (command ?? inputRef.current).trim();
    if (!text || busyRef.current || !session || paused || connectionError) return;
    busyRef.current = true;

    const userMsg = newMessage('user', [{ type: 'text', text }]);
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    inputRef.current = '';
    setBusy(true);
    setLastError(false);

    const correlation = crypto.randomUUID();
    ownRequests.current.add(correlation);
    try {
      const turn = await backend<BackendTurn>('turn', { session, correlation, text });
      const assistantMsg = replyMessage(turn);
      setMessages((prev) => [...prev, assistantMsg]);
      setLastError(turn.kind === 'error');
      if (speakReplies && canSynthesize && turn.spoken_text) speak(turn.spoken_text, languageRef.current, showToast);
    } catch (err) {
      ownRequests.current.delete(correlation);
      if ((err as Error).name !== 'AbortError') {
        setMessages((prev) => [
          ...prev,
          newMessage('assistant', [{ type: 'text', text: `Something went wrong: ${(err as Error).message}` }], true)
        ]);
        setLastError(true);
      }
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }, [session, paused, connectionError, speakReplies, showToast]);

  sendRef.current = () => { void sendMessage(); };

  const stopListening = useCallback(() => {
    recognizerRef.current?.stop();
  }, []);

  const toggleVoice = useCallback(() => {
    if (listening) {
      stopListening();
      return;
    }
    stopSpeaking();
    let heardSpeech = false;
    const rec = createRecognizer(languageRef.current, {
      onInterim: (text) => { if (recognizerRef.current === rec) setInterim(text); },
      onFinal: (text) => {
        if (recognizerRef.current !== rec) return;
        heardSpeech = Boolean(text.trim());
        setInput(text);
        inputRef.current = text;
      },
      onEnd: () => {
        if (recognizerRef.current !== rec) return;
        setListening(false);
        setInterim('');
        recognizerRef.current = null;
        if (autoSendRef.current && heardSpeech && inputRef.current.trim()) sendRef.current();
        else setFocusSignal((n) => n + 1);
      },
      onError: (error) => { if (recognizerRef.current === rec) showToast(`Microphone error: ${error}`); }
    });
    if (!rec) {
      showToast('Speech input needs Chrome, Edge, or a build with speech recognition enabled.');
      return;
    }
    recognizerRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      showToast('Could not start the microphone.');
    }
  }, [listening, showToast, stopListening]);

  const handleCopy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied');
    } catch {
      showToast('Copy failed');
    }
  }, [showToast]);

  const handleSpeak = useCallback((text: string) => {
    if (!canSynthesize) {
      showToast('Speech output is not supported here.');
      return;
    }
    speak(text, languageRef.current, showToast);
  }, [showToast]);

  const clearConversation = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    setListening(false);
    stopSpeaking();
    try {
      await backend('disconnect');
      setSession('');
      setPaused(false);
      setMessages([]);
      setActivity(undefined);
      setCapture('idle');
      setTaskStep('');
      ownRequests.current.clear();
      setConnectionAttempt(n => n + 1);
    } catch (error) { showToast((error as Error).message); }
    finally { busyRef.current = false; setBusy(false); }
    setInput('');
    setInterim('');
    setLastError(false);
  };

  const status: { state: StatusState; label: string } = busy
    ? { state: 'busy', label: 'Thinking...' }
    : lastError
      ? { state: 'error', label: 'Error' }
      : connectionError ? { state: 'error', label: 'Disconnected' }
      : paused ? { state: 'busy', label: 'Paused' }
      : session ? { state: 'ready', label: 'Live' } : { state: 'busy', label: 'Connecting…' };

  const shortcutLabel = formatShortcut(shortcut);
  const lastMessage = messages[messages.length - 1];
  const online = Boolean(session && !connectionError && !paused);
  const voiceAction = async (action: 'start' | 'stop' | 'talk') => {
    setVoicePending(true);
    try {
      const result = await backend<{ state: string }>('listen', { session, action });
      setCapture(result.state);
      setActivity(await backend<Activity>('activity', { session }));
    } catch (error) { showToast((error as Error).message); }
    finally { setVoicePending(false); }
  };
  const decide = async (approval: Approval, decision: 'approve' | 'reject') => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const updated = await backend<Approval>('decision', { session, id: approval.approval_id, decision });
      setMessages(prev => prev.map(message => ({ ...message, approvals: message.approvals?.map(
        a => a.approval_id === updated.approval_id ? updated : a) })));
    } catch (error) { showToast((error as Error).message); }
    finally { busyRef.current = false; setBusy(false); }
  };

  if (!open && hasElectron) {
    return <FloatingIcon onOpen={() => setOpen(true)} shortcutLabel={shortcutLabel} />;
  }

  return (
    <>
      <div className="panel-shell">
        <div className="panel-toolbar">
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value);
              if (listening) stopListening();
            }}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
          <label className="toggle small">
            <input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} />
            <span>Auto-send</span>
          </label>
          <label className="toggle small">
            <input type="checkbox" checked={speakReplies} onChange={(e) => setSpeakReplies(e.target.checked)} />
            <span>Speak replies</span>
          </label>
          <button type="button" className="chip" onClick={() => {
            stopSpeaking();
            if (online) void backend('stop', { session }).catch(e => showToast(e.message));
          }}>Stop activity</button>
          <button type="button" className="chip" disabled={busy} onClick={clearConversation}>New chat</button>
          <button type="button" className="chip" aria-expanded={toolsOpen} onClick={() => setToolsOpen(v => !v)}>Tools</button>
          {hasElectron && (
            <button
              type="button"
              className={`chip shortcut-btn ${recordingShortcut ? 'recording' : ''}`}
              onClick={() => setRecordingShortcut((r) => !r)}
              title="Click to change the global keyboard shortcut to open Alexa"
            >
              {recordingShortcut ? 'Press keys... (Esc cancels)' : `Open: ${shortcutLabel ?? 'Set shortcut'}`}
            </button>
          )}
        </div>

        {connectionError && <div className="connection-note" role="alert">{connectionError}
          <button className="chip" onClick={() => { setSession(''); setConnectionAttempt(n => n+1); }}>Reconnect</button>
        </div>}
        {session && !connectionError && <OpenRouterUsage key={session} session={session} />}
        {toolsOpen && <section className="live-tools" aria-label="Live tools">
          <button className="chip" disabled={busy || listening || !session || !!connectionError} onClick={async () => {
            setBusy(true);
            try {
              const state = await backend<{ state: string }>(paused ? 'resume' : 'pause', { session });
              setPaused(state.state === 'paused');
            } catch (error) { showToast((error as Error).message); }
            finally { setBusy(false); }
          }}>{paused ? 'Resume session' : 'Pause session'}</button>
          {[
            ['Screen', 'Describe what is on my screen.'], ['System usage', 'What is using the most RAM?'],
            ['Search notes', 'Search my notes for '], ['Save a note', 'Save a note: '],
            ['Browser', 'Summarize the current browser page.'], ['Code help', 'Help me fix the error on my screen.'],
            ['Open an app', 'Open '], ['Desktop task', 'Help me do this on my computer: '],
            ['Command', 'Propose a command to ']
          ].map(([label, prompt]) => <button key={label} className="chip" onClick={() => {
            setInput(prompt); inputRef.current = prompt; setFocusSignal(n => n + 1); setToolsOpen(false);
          }}>{label}</button>)}
          <button className="chip" disabled={!online || voicePending || listening}
            onClick={() => voiceAction(activity?.voice_running ? 'stop' : 'start')}>
            {activity?.voice_running ? 'Stop hands-free' : 'Start hands-free'}
          </button>
          <small>Browser extension {activity?.browser_connected ? 'connected' : 'disconnected'}
            {activity?.voice_running && ` · Hands-free: ${capture}`}</small>
          {activity?.voice_error && <small role="alert">{activity.voice_error}</small>}
        </section>}
        {activity?.activity.active && <div className="connection-note" role="status">
          {activity.activity.kind} · {activity.activity.text || `(${activity.activity.x}, ${activity.activity.y})`}
        </div>}
        {taskStep && toolsOpen && <small>Latest action: {taskStep}</small>}
        <AssistantWindow
          status={status.state}
          statusLabel={status.label}
          pinned={pinned}
          onTogglePin={() => setPinned((p) => !p)}
          onMinimize={() => setOpen(false)}
          onClose={() => (hasElectron ? window.academia?.close() : showToast('Close is available in the desktop app.'))}
          messages={messages}
          busy={busy}
          onCopy={handleCopy}
          onSpeak={handleSpeak}
          input={input}
          onInputChange={(v) => {
            setInput(v);
            inputRef.current = v;
          }}
          onSend={() => sendRef.current()}
          onPrefill={(text) => {
            setInput(text);
            inputRef.current = text;
            setFocusSignal((n) => n + 1);
          }}
          onAnalyzeScreen={() => { void sendMessage('Describe what is on my screen.'); }}
          onMoreTools={() => setToolsOpen(true)}
          listening={listening}
          voiceSupported={online && !busy && (canRecognize || Boolean(activity?.voice_running))}
          onToggleVoice={() => activity?.voice_running ? void voiceAction('talk') : toggleVoice()}
          interim={interim}
          focusSignal={focusSignal}
          connected={online}
          decisions={<>
            {lastMessage?.confirmation && <div className="decision-bar">
              <button disabled={busy || !online} className="chip" onClick={() => sendMessage('yes')}>Confirm</button>
              <button disabled={busy || !online} className="chip" onClick={() => sendMessage('no')}>Decline</button>
            </div>}
            {messages.flatMap(m => m.approvals ?? []).filter(a => a.status === 'pending').map(a =>
              <div className="decision-bar" key={a.approval_id}>{a.step_id}
                <button disabled={busy || !online} className="chip" onClick={() => decide(a, 'approve')}>Approve</button>
                <button disabled={busy || !online} className="chip" onClick={() => decide(a, 'reject')}>Reject</button>
              </div>)}
          </>}
          shortcutLabel={shortcutLabel}
        />
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
