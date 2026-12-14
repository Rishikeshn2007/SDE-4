import { AssistantHeader } from './AssistantHeader';
import { WelcomeScreen } from './WelcomeScreen';
import { QuickActions } from './QuickActions';
import { ChatContainer } from './ChatContainer';
import { ChatInput } from './ChatInput';
import type { ReactNode } from 'react';
import type { StatusState } from './StatusIndicator';
import type { ChatMessage as Message } from '../types';

interface Props {
  status: StatusState;
  statusLabel: string;
  pinned: boolean;
  onTogglePin: () => void;
  onMinimize: () => void;
  onClose: () => void;

  messages: Message[];
  busy: boolean;
  onCopy: (text: string) => void;
  onSpeak: (text: string) => void;

  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onPrefill: (text: string) => void;
  onAnalyzeScreen: () => void;
  onMoreTools: () => void;
  listening: boolean;
  voiceSupported: boolean;
  onToggleVoice: () => void;
  interim: string;
  focusSignal: number;

  connected: boolean;
  decisions: ReactNode;
  shortcutLabel?: string | null;
}

export function AssistantWindow(props: Props) {
  const hasMessages = props.messages.length > 0;

  return (
    <div className="assistant-window" role="dialog" aria-label="Alexa assistant">
      <AssistantHeader
        status={props.status}
        statusLabel={props.statusLabel}
        pinned={props.pinned}
        onTogglePin={props.onTogglePin}
        onMinimize={props.onMinimize}
        onClose={props.onClose}
      />

      <main className="assistant-body">
        {hasMessages ? (
          <ChatContainer messages={props.messages} busy={props.busy} onSpeak={props.onSpeak} onCopy={props.onCopy} />
        ) : (
          <>
            <WelcomeScreen shortcutLabel={props.shortcutLabel} />
            <QuickActions
              onPrefill={props.onPrefill}
              onAnalyzeScreen={props.onAnalyzeScreen}
              onMoreTools={props.onMoreTools}
            />
          </>
        )}
      </main>

      {props.decisions}

      <ChatInput
        value={props.input}
        onChange={props.onInputChange}
        onSend={props.onSend}
        listening={props.listening}
        voiceSupported={props.voiceSupported}
        onToggleVoice={props.onToggleVoice}
        interim={props.interim}
        sendDisabled={!props.connected || props.busy || !props.input.trim()}
        focusSignal={props.focusSignal}
      />
    </div>
  );
}
