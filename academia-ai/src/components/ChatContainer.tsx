import { useEffect, useRef } from 'react';
import { ChatMessage } from './ChatMessage';
import type { ChatMessage as Message } from '../types';

interface Props {
  messages: Message[];
  busy: boolean;
  onSpeak: (text: string) => void;
  onCopy: (text: string) => void;
}

export function ChatContainer({ messages, busy, onSpeak, onCopy }: Props) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busy]);

  return (
    <div className="chat-container" aria-live="polite">
      {messages.map((m) => (
        <ChatMessage key={m.id} message={m} onSpeak={onSpeak} onCopy={onCopy} />
      ))}
      {busy && (
        <div className="typing" aria-label="Alexa is typing">
          <span /><span /><span />
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
