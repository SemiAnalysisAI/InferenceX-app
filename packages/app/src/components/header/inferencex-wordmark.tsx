export function InferenceXWordmark({ santa = false }: { santa?: boolean }) {
  return (
    <span
      data-testid="inferencex-wordmark"
      className="inferencex-wave-wordmark inline-block pr-1.5 text-lg font-bold tracking-tight"
      role="img"
      aria-label="InferenceX"
    >
      {[...'InferenceX'].map((letter, index) => (
        <span
          key={index}
          aria-hidden="true"
          className="inferencex-wave-letter"
          style={{ animationDelay: `${index * -0.12}s` }}
        >
          {letter}
        </span>
      ))}
      {santa && (
        // Decorative Noto Emoji Santa (Apache-2.0); see public/decorative/santa/README.md.
        <img
          data-testid="inferencex-wordmark-santa"
          src="/decorative/santa/santa.svg"
          alt=""
          aria-hidden="true"
          width={22}
          height={22}
          className="inferencex-wordmark-santa"
          style={{ animationDelay: `${10 * -0.12}s` }}
        />
      )}
    </span>
  );
}
