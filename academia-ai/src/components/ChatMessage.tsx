import type { ChatMessage as Message } from '../types';

interface Props {
  message: Message;
  onSpeak?: (text: string) => void;
  onCopy: (text: string) => void;
}

export function ChatMessage({ message, onSpeak, onCopy }: Props) {
  const text = message.content.map((part) => part.text).join('\n');
  const isUser = message.role === 'user';

  return (
    <article className={`message ${isUser ? 'message-user' : 'message-assistant'} ${message.error ? 'message-error' : ''}`}>
      <div className="message-text">{text}</div>
      {Boolean(message.sources?.length) && <small>Sources: {message.sources!.join(', ')}</small>}
      {!isUser && (
        <div className="message-actions">
          <button type="button" className="chip" onClick={() => onCopy(text)}>Copy</button>
          {onSpeak && <button type="button" className="chip" onClick={() => onSpeak(text)}>Speak</button>}
        </div>
      )}
    </article>
  );
}
