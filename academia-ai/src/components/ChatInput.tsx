import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { VoiceButton } from './VoiceButton';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  listening: boolean;
  voiceSupported: boolean;
  onToggleVoice: () => void;
  interim: string;
  sendDisabled: boolean;
  focusSignal: number;
}

export function ChatInput(props: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, [props.focusSignal]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    if (props.value) {
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    }
  }, [props.value, props.focusSignal]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!props.sendDisabled) props.onSend();
    }
  };

  return (
    <div className="chat-input-wrap">
      {props.interim && <div className="interim">{props.interim}</div>}
      <div className="chat-input">
        <textarea
          ref={ref}
          maxLength={2000}
          rows={1}
          value={props.value}
          placeholder="Ask anything..."
          aria-label="Message"
          onChange={(e) => props.onChange(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <VoiceButton listening={props.listening} supported={props.voiceSupported} onToggle={props.onToggleVoice} />
        <button
          type="button"
          className="send-btn"
          onClick={props.onSend}
          disabled={props.sendDisabled}
          aria-label="Send"
        >
          Send
        </button>
      </div>
    </div>
  );
}
