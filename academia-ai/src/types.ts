// Content parts are typed so images or audio can be added later without changing the UI.
export type ContentPart = { type: 'text'; text: string };

export type Role = 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  role: Role;
  content: ContentPart[];
  createdAt: number;
  error?: boolean;
  sources?: string[];
  confirmation?: boolean;
  approvals?: Approval[];
}

export interface Approval {
  approval_id: string;
  step_id: string;
  status: 'pending' | 'approved' | 'rejected';
}
export interface BackendTurn {
  turn_id: string;
  kind: 'answer' | 'clarify' | 'proposal' | 'error';
  answer?: string;
  clarify?: string;
  spoken_text?: string;
  user_text?: string;
  error_code?: string;
  source_ids: string[];
  requires_confirmation: boolean;
  approvals: Approval[];
  proposal?: { summary: string; steps: { tool_name: string; arguments: Record<string, string> }[] };
}
export interface Activity {
  model_configured: boolean;
  browser_connected: boolean;
  voice_running: boolean;
  voice_error: string | null;
  activity: { active: boolean; kind: string; text: string; x: number; y: number };
}

export interface LanguageOption {
  code: string;
  label: string;
}

export interface ShortcutUpdateResult {
  ok: boolean;
  shortcut: string | null;
  error?: string;
}

export interface AcademiaBridge {
  isElectron: boolean;
  backend: (action: string, data?: Record<string, unknown>) => Promise<unknown>;
  transcribe: (clip: Uint8Array, language: string) => Promise<string>;
  synthesize: (text: string) => Promise<Uint8Array>;
  stopSpeech: () => void;
  setMode: (mode: 'icon' | 'panel') => void;
  dragPrepare: () => void;
  dragStart: () => void;
  dragMove: () => void;
  dragEnd: () => void;
  setPinned: (pinned: boolean) => void;
  close: () => void;
  getShortcut: () => Promise<string | null>;
  setShortcut: (accelerator: string) => Promise<ShortcutUpdateResult>;
  onToggle: (callback: () => void) => () => void;
  onOpen: (callback: () => void) => () => void;
  onFocusInput: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    academia?: AcademiaBridge;
  }
}
