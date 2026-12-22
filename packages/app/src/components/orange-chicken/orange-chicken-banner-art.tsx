'use client';

import { foodDataUri } from './orange-chicken-art';

/** The hand-drawn panda with the takeout bowl (restored from the first version of the theme). */
export function PandaTakeout() {
  const chicken = foodDataUri('chicken');
  return (
    <svg className="orange-chicken-banner-art oc-b-panda" viewBox="0 0 260 156" aria-hidden="true">
      <ellipse cx="134" cy="143" rx="91" ry="7" fill="#7e3617" opacity=".12" />
      <circle cx="75" cy="33" r="18" fill="#25211f" />
      <circle cx="144" cy="31" r="18" fill="#25211f" />
      <ellipse cx="110" cy="61" rx="49" ry="43" fill="#fffdf6" stroke="#38281e" strokeWidth="2" />
      <ellipse cx="89" cy="56" rx="12" ry="15" fill="#25211f" transform="rotate(24 89 56)" />
      <ellipse cx="130" cy="56" rx="12" ry="15" fill="#25211f" transform="rotate(-24 130 56)" />
      <circle cx="92" cy="53" r="3.5" fill="#fffdf6" />
      <circle cx="127" cy="53" r="3.5" fill="#fffdf6" />
      <path d="M104 69q6-4 12 0l-6 6Z" fill="#25211f" />
      <path
        d="M101 80q9 8 18 0"
        fill="none"
        stroke="#25211f"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="m159 96 62-81m-50 86 67-71" stroke="#945024" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="136" cy="100" rx="78" ry="20" fill="#9b3611" />
      <image href={chicken} x="65" y="66" width="52" height="52" transform="rotate(-18 91 92)" />
      <image href={chicken} x="102" y="56" width="53" height="53" />
      <image href={chicken} x="140" y="66" width="52" height="52" transform="rotate(20 166 92)" />
      <image href={chicken} x="91" y="80" width="50" height="50" />
      <image href={chicken} x="131" y="83" width="47" height="47" />
      <path
        d="M57 100q79 31 158 0l-19 37q-59 19-118 0Z"
        fill="#fff9e8"
        stroke="#b3421c"
        strokeWidth="2"
      />
      <path d="M65 113q71 26 142 0" fill="none" stroke="#ce4c20" strokeWidth="5" />
      <path d="M122 130h27" stroke="#ce4c20" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="65" cy="93" rx="15" ry="10" fill="#25211f" transform="rotate(24 65 93)" />
    </svg>
  );
}
