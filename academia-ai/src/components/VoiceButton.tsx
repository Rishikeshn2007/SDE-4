interface Props {
  listening: boolean;
  supported: boolean;
  onToggle: () => void;
}

export function VoiceButton({ listening, supported, onToggle }: Props) {
  return (
    <button
      type="button"
      className={`icon-btn voice-btn ${listening ? 'listening' : ''}`}
      onClick={onToggle}
      disabled={!supported}
      aria-pressed={listening}
      aria-label={listening ? 'Stop listening' : 'Speak'}
      title={supported ? (listening ? 'Stop listening' : 'Speak') : 'Speech input not supported here'}
    >
      &#127908;
    </button>
  );
}
