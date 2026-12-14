interface Props {
  shortcutLabel?: string | null;
}

export function WelcomeScreen({ shortcutLabel }: Props) {
  return (
    <section className="welcome">
      <h1 className="welcome-title">Hey! How can I help you today?</h1>
      <p className="welcome-sub">Type a message, or tap the mic and speak.</p>
      {shortcutLabel && (
        <p className="welcome-shortcuts">
          <span>Open: <kbd>{shortcutLabel}</kbd></span>
          <span aria-hidden="true">&middot;</span>
          <span>Minimize: <kbd>Esc</kbd></span>
        </p>
      )}
    </section>
  );
}
