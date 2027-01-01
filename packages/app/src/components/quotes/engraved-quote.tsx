// Two stepped edges echo the copper fins on the InferenceX mark.
export function EngravedQuote() {
  return (
    <svg viewBox="0 0 98 76" aria-hidden="true" className="w-14 shrink-0 lg:w-28">
      <defs>
        <linearGradient id="quote-copper" x1="0" y1="0" x2=".95" y2=".4">
          <stop stopColor="#923013" />
          <stop offset=".23" stopColor="#dc5225" />
          <stop offset=".48" stopColor="#ffaf79" />
          <stop offset=".64" stopColor="#e66738" />
          <stop offset="1" stopColor="#ac3516" />
        </linearGradient>
        <pattern id="quote-grooves" width="6" height="3.6" patternUnits="userSpaceOnUse">
          <path d="M0 .4H6" fill="none" stroke="#451505" strokeOpacity=".45" strokeWidth=".8" />
          <path d="M0 1.2H6" fill="none" stroke="#fff2cc" strokeOpacity=".65" strokeWidth=".8" />
        </pattern>
      </defs>
      {[0, 52].map((offset) => (
        <g key={offset} transform={`translate(${offset})`}>
          <path d="M2 70L5 73H44V41L41 38V70Z" fill="#6e2815" />
          <path d="M42 2L45 5V15C32 19 26 28 24 38H20C21 25 29 16 42 12Z" fill="#973411" />
          {['quote-copper', 'quote-grooves'].map((fill) => (
            <path
              key={fill}
              d="M2 70V51C2 25 17 7 42 2V12C29 16 21 25 20 38H41V70Z"
              fill={`url(#${fill})`}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
