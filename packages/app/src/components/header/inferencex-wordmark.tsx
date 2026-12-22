export function InferenceXWordmark({ christmas = false }: { christmas?: boolean }) {
  return (
    <span
      data-testid="inferencex-wordmark"
      className={`inferencex-wave-wordmark inline-block pr-1.5 text-lg font-bold tracking-tight${christmas ? ' inferencex-xmas-wordmark' : ''}`}
      role="img"
      aria-label="InferenceX"
    >
      {[...'InferenceX'].map((letter, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={christmas ? 'inferencex-xmas-letter' : 'inferencex-wave-letter'}
          style={{ animationDelay: `${index * (christmas ? -0.8 : -0.12)}s` }}
        >
          {letter}
        </span>
      ))}
      {christmas && (
        // Decorative Noto Emoji Santa (Apache-2.0); see public/decorative/santa/README.md.
        <img
          data-testid="inferencex-wordmark-santa"
          src="/decorative/santa/santa.svg"
          alt=""
          aria-hidden="true"
          width={22}
          height={22}
          className="inferencex-wordmark-santa"
        />
      )}
    </span>
  );
}
