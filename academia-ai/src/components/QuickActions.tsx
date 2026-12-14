interface Props {
  onPrefill: (text: string) => void;
  onAnalyzeScreen: () => void;
  onMoreTools: () => void;
}

// Each action either prefills the input (so the user can add details and send)
// or calls a handler. None of them fabricate a response.
export function QuickActions({ onPrefill, onAnalyzeScreen, onMoreTools }: Props) {
  const actions: { label: string; icon: string; run: () => void }[] = [
    { label: 'Summarize', icon: '&#9776;', run: () => onPrefill('Summarize the following:\n\n') },
    { label: 'Analyze screen', icon: '&#9635;', run: onAnalyzeScreen },
    { label: 'Search', icon: '&#9906;', run: () => onPrefill('Search for: ') },
    { label: 'Code help', icon: '&#10094;&#10095;', run: () => onPrefill('Help me with this code:\n\n') },
    { label: 'Explain', icon: '&#10068;', run: () => onPrefill('Explain in simple terms: ') },
    { label: 'More tools', icon: '&#10010;', run: onMoreTools }
  ];

  return (
    <div className="quick-actions" role="group" aria-label="Quick actions">
      {actions.map((a) => (
        <button key={a.label} type="button" className="quick-action" onClick={a.run}>
          <span className="quick-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: a.icon }} />
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  );
}
