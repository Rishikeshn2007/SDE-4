export type StatusState = 'ready' | 'demo' | 'busy' | 'error';

interface Props {
  state: StatusState;
  label: string;
}

export function StatusIndicator({ state, label }: Props) {
  return (
    <span className={`status-indicator status-${state}`} role="status">
      <span className="status-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
