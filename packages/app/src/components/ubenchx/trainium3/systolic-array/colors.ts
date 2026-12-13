import type { Trainium3Theme } from '../palette';

/**
 * The three roles of the systolic-array diagram keep one colour each in every state: the
 * stationary x is green, the moving y orange, the output z purple. A role has four tokens: `fill`
 * and `stroke` draw its cells, `text` is the label inside a cell, and `ink` is the role's name in
 * running text and in an active wire. `text` on `fill` and `ink` on the card surface both keep at
 * least 4.5:1 contrast in each theme (checked in colors.test.ts).
 */
export const SYSTOLIC_ROLES = ['x', 'y', 'z'] as const;
export const SYSTOLIC_TOKENS = ['fill', 'stroke', 'text', 'ink'] as const;

export type SystolicRole = (typeof SYSTOLIC_ROLES)[number];
export type SystolicToken = (typeof SYSTOLIC_TOKENS)[number];
export type SystolicRoleColor = Record<SystolicToken, string>;

const THEMES = ['light', 'dark'] as const;

const ROLE_COLORS: Record<Trainium3Theme, Record<SystolicRole, SystolicRoleColor>> = {
  light: {
    x: { fill: '#e1f5ee', stroke: '#1d9e75', text: '#085041', ink: '#0f7a5a' },
    y: { fill: '#faece7', stroke: '#d85a30', text: '#712b13', ink: '#b6461f' },
    z: { fill: '#eeedfe', stroke: '#7f77dd', text: '#3c3489', ink: '#5b52c4' },
  },
  dark: {
    x: { fill: '#04342c', stroke: '#5dcaa5', text: '#9fe1cb', ink: '#5dcaa5' },
    y: { fill: '#4a1b0c', stroke: '#f0997b', text: '#f5c4b3', ink: '#f0997b' },
    z: { fill: '#26215c', stroke: '#afa9ec', text: '#cecbf6', ink: '#afa9ec' },
  },
};

/** The card surface each theme draws the diagram on (`--card` in globals.css). */
export const SYSTOLIC_SURFACE: Record<Trainium3Theme, string> = {
  light: '#ffffff',
  dark: '#18191c',
};

/** The colour values of one theme. */
export function systolicRoleColors(theme: Trainium3Theme): Record<SystolicRole, SystolicRoleColor> {
  return ROLE_COLORS[theme];
}

const property = (role: SystolicRole, token: SystolicToken) => `--systolic-${role}-${token}`;

/**
 * Inline custom properties that carry both themes' values (`--systolic-x-fill-light`,
 * `--systolic-x-fill-dark`, ...). Put them on the element that also takes
 * `SYSTOLIC_ROLE_CLASSES`.
 */
export const SYSTOLIC_ROLE_STYLE: Readonly<Record<string, string>> = Object.fromEntries(
  THEMES.flatMap((theme) =>
    SYSTOLIC_ROLES.flatMap((role) =>
      SYSTOLIC_TOKENS.map((token) => [
        `${property(role, token)}-${theme}`,
        ROLE_COLORS[theme][role][token],
      ]),
    ),
  ),
);

/**
 * Points each `--systolic-<role>-<token>` at its light value, or at its dark value under a dark
 * theme. The theme is resolved in CSS, so the server-rendered drawing already has the right
 * colours and does not repaint when the page hydrates. The classes are written out because
 * Tailwind only generates classes it can read in the source; colors.test.ts checks that every
 * role and token is covered.
 */
export const SYSTOLIC_ROLE_CLASSES = [
  '[--systolic-x-fill:var(--systolic-x-fill-light)] dark:[--systolic-x-fill:var(--systolic-x-fill-dark)]',
  '[--systolic-x-stroke:var(--systolic-x-stroke-light)] dark:[--systolic-x-stroke:var(--systolic-x-stroke-dark)]',
  '[--systolic-x-text:var(--systolic-x-text-light)] dark:[--systolic-x-text:var(--systolic-x-text-dark)]',
  '[--systolic-x-ink:var(--systolic-x-ink-light)] dark:[--systolic-x-ink:var(--systolic-x-ink-dark)]',
  '[--systolic-y-fill:var(--systolic-y-fill-light)] dark:[--systolic-y-fill:var(--systolic-y-fill-dark)]',
  '[--systolic-y-stroke:var(--systolic-y-stroke-light)] dark:[--systolic-y-stroke:var(--systolic-y-stroke-dark)]',
  '[--systolic-y-text:var(--systolic-y-text-light)] dark:[--systolic-y-text:var(--systolic-y-text-dark)]',
  '[--systolic-y-ink:var(--systolic-y-ink-light)] dark:[--systolic-y-ink:var(--systolic-y-ink-dark)]',
  '[--systolic-z-fill:var(--systolic-z-fill-light)] dark:[--systolic-z-fill:var(--systolic-z-fill-dark)]',
  '[--systolic-z-stroke:var(--systolic-z-stroke-light)] dark:[--systolic-z-stroke:var(--systolic-z-stroke-dark)]',
  '[--systolic-z-text:var(--systolic-z-text-light)] dark:[--systolic-z-text:var(--systolic-z-text-dark)]',
  '[--systolic-z-ink:var(--systolic-z-ink-light)] dark:[--systolic-z-ink:var(--systolic-z-ink-dark)]',
].join(' ');

/** What the drawing and the readout use: references that resolve to the current theme's values. */
export const SYSTOLIC_ROLE_COLORS = Object.fromEntries(
  SYSTOLIC_ROLES.map((role) => [
    role,
    Object.fromEntries(SYSTOLIC_TOKENS.map((token) => [token, `var(${property(role, token)})`])),
  ]),
) as Record<SystolicRole, SystolicRoleColor>;
