import type { ReactNode } from 'react';

/** Wraps an image so that it opens its original file in a new tab. */
export function FullSizeLink({
  href,
  label,
  children,
}: {
  href?: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={label}
      className="block w-full rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&_img]:my-0"
    >
      {children}
    </a>
  );
}
