export function InferenceXWordmark() {
  return (
    <span
      data-testid="inferencex-wordmark"
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-dialog-title leading-none font-bold tracking-tight text-foreground"
      role="img"
      aria-label="InferenceX"
    >
      <svg
        aria-hidden="true"
        width="1.125em"
        height="0.88em"
        viewBox="0 0 32 25"
        fill="none"
        strokeWidth="6"
      >
        <path d="M0 3C12 3 18 22 32 22" stroke="var(--ix-series-a)" />
        <path d="M0 22C12 22 18 3 32 3" stroke="var(--ix-signal)" />
      </svg>
      InferenceX
    </span>
  );
}
