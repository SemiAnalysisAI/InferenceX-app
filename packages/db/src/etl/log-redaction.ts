import { isIPv6 } from 'node:net';

/**
 * Sanitization shared with InferenceX's Python uploader (test vectors in
 * `log-redaction.vectors.json`). Every class here is ASCII-only, so the Python port compiles its
 * patterns with `re.ASCII`, and its variable-length lookbehinds need the `regex` module.
 */

export const REDACTED = '***REDACTED***';

/**
 * The introducer of an ANSI CSI sequence: the ESC character, or its escaped spelling in a repr
 * or JSON (`\x1b`, `\u001b`, `\033`), then `[`.
 */
const CSI_INTRO = String.raw`(?:\x1b|\\x1b|\\u001b|\\033)\[`;
/**
 * Lookbehind for a token that may follow an ANSI CSI sequence (colour `\x1b[0m`, erase `\x1b[2K`,
 * cursor `\x1b[1A`, all ending in a letter) or an escaped `\n`, `\r` or `\t`, as well as a
 * non-word character.
 */
const AFTER_ESCAPE = String.raw`(?<=${CSI_INTRO}[0-9;?]{0,16}[A-Za-z]|\\[nrt])`;
const START = String.raw`(?:(?<![A-Za-z0-9_])|${AFTER_ESCAPE})`;
const startingToken = (body: string, flags = 'gu') => new RegExp(START + body, flags);
/** A token whose prefix may open with `n`, `r` or `t`, so an escape before it is never cut. */
const prefixedToken = (body: string) =>
  startingToken(String.raw`(?<!-|${CSI_INTRO}[0-9;?]{0,16})(?!(?<=\\)[nrt])` + body);

const KEY_BEGIN = String.raw`-----BEGIN (?:[A-Z0-9]{1,16} ){0,4}PRIVATE KEY-----`;
const KEY_HEADER = '(?:Proc-Type|DEK-Info): ';
const KEY_BREAK = String.raw`(?:[ \t]|\\{1,4}[nrt])`;
const KEY_CHAR = String.raw`(?:[A-Za-z0-9+\/=]|\\\/)`;
/** A PEM private key on one line, with escaped line breaks, spaces or none. */
const INLINE_PRIVATE_KEY = new RegExp(
  String.raw`(?<name>${KEY_BEGIN}${KEY_BREAK}{0,8}(?:${KEY_HEADER}[^\n"'\\]{1,128}${KEY_BREAK}{1,8}){0,2})` +
    String.raw`${KEY_CHAR}{16,}(?:${KEY_BREAK}{1,8}(?:${KEY_CHAR}{16,}|${KEY_CHAR}{1,15}(?=${KEY_BREAK}{0,8}-----END )))*`,
  'gu',
);
/**
 * The lines after a PEM private key marker: base64, blank and header lines, up to any other line.
 * The Python port reads line by line, so this never looks for the END marker.
 */
const PRIVATE_KEY_LINES = new RegExp(
  String.raw`(?<=${KEY_BEGIN}[ \t]{0,64}\r?)(?:\n(?:[ \t]{0,64}[A-Za-z0-9+\/=]*[ \t]{0,64}\r?|${KEY_HEADER}[^\n]*)(?![^\n]))+`,
  'gu',
);
const PRIVATE_KEY_LINE = /(?<indent>\n[ \t]{0,64})[A-Za-z0-9+/=]+(?=[ \t]{0,64}\r?(?![^\n]))/gu;
const SLASH = String.raw`(?:\/|\\\/)`;
/** Secrets whose surroundings identify them: the `name` group stays and the rest is replaced. */
const NAMED_SECRETS = [
  // Webhook URLs whose path is the secret.
  startingToken(
    String.raw`(?<name>hooks\.[A-Za-z0-9.-]{1,100}${SLASH}services${SLASH})(?:[A-Za-z0-9_-]|${SLASH}){16,}`,
  ),
  new RegExp(
    String.raw`(?<name>${SLASH}api(?:${SLASH}v[0-9]{1,2})?${SLASH}webhooks${SLASH}[0-9]{5,25}${SLASH})[A-Za-z0-9_-]{20,}`,
    'gu',
  ),
  // Signed URL parameters.
  new RegExp(
    String.raw`(?<name>(?:X-Amz-(?:Signature|Security-Token|Credential)|X-Goog-(?:Signature|Credential)` +
      String.raw`|(?:[?&]|\\u0026|&amp;)(?:sig|Signature))=)[A-Za-z0-9%._~+\/=-]{20,}`,
    'gu',
  ),
  // Storage connection strings.
  /(?<name>(?:AccountKey|SharedAccessKey)=)[A-Za-z0-9+/=%]{20,}/gu,
  // Package registry config.
  startingToken(
    String.raw`(?<name>_(?:authToken|password)[ \t]{0,4}=[ \t]{0,4}["']?)(?![$<{%*[])[^\s"',;}\\]{8,}`,
  ),
  // A netrc line.
  startingToken(
    String.raw`(?<name>machine[ \t]{1,8}[!-~]{1,253}[ \t]{1,8}login[ \t]{1,8}[!-~]{1,253}[ \t]{1,8}password[ \t]{1,8})(?![$<{%*[])[^\s"'\\]{4,}`,
  ),
  // `Cookie` and `Set-Cookie` headers, up to a quote, an escape or the end of the line.
  startingToken(
    String.raw`(?<name>(?:[Ss]et-)?[Cc]ookie\\?["']?[ \t]{0,4}:[ \t]{0,4}\\?["']?)` +
      String.raw`[A-Za-z0-9_.$%-]{1,128}=[\t !#-&(-\[\]-~]{4,4096}`,
  ),
];
/** `"auth": "<base64>"` of a container registry login; `sanitizeRegistryAuth` checks the value. */
const REGISTRY_AUTH =
  /(?<name>\\?["']auth\\?["'][ \t]{0,4}:[ \t]{0,4}\\?["'])(?<value>[A-Za-z0-9+/]{6,}={0,2})(?=\\?["'])/gu;

const SECRET_PATTERNS = [
  startingToken(String.raw`hf_[A-Za-z0-9]{30,}\b`),
  startingToken(String.raw`gh[pousr]_[A-Za-z0-9]{36,}\b`),
  startingToken(String.raw`github_pat_[A-Za-z0-9_]{50,}\b`),
  startingToken(String.raw`(?:AKIA|ASIA)[0-9A-Z]{16}\b`),
  startingToken(String.raw`xox[abprs]-[A-Za-z0-9-]{10,}`),
  startingToken(String.raw`sk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}`),
  startingToken(String.raw`nvapi-[A-Za-z0-9_-]{20,}`),
  prefixedToken(
    String.raw`(?:pypi-|tskey-|xapp-|sk-or-v1-|[rs]k_live_|sk_test_|dckr_pat_|dop_v1_|tgp_v1_|glsa_|lin_api_|shpat_|hvs\.)` +
      String.raw`(?=[a-z_-]*[A-Z0-9])[A-Za-z0-9_-]{20,}`,
  ),
  prefixedToken(
    String.raw`(?:glpat-|ya29\.(?:[a-z]\.)?)(?=[a-z_-]*[A-Z0-9])[A-Za-z0-9_-]{20,}(?:\.[A-Za-z0-9_-]+)*`,
  ),
  prefixedToken(
    String.raw`(?:whsec_|sntrys_|ops_eyJ)(?=[a-z_+\/=-]{0,255}[A-Z0-9])[A-Za-z0-9_+\/=-]{20,}`,
  ),
  // These prefixes also start identifiers and model names, so the body opens with 20 letters or digits.
  prefixedToken(
    String.raw`(?:pplx-|xai-|csk-|npm_|e2b_|dtn_|r8_|rpa_|gsk_|fw_|napi_|sbp_|phx_|ntn_)` +
      String.raw`(?=[A-Za-z]*[0-9])[A-Za-z0-9]{20,}[A-Za-z0-9_-]*`,
  ),
  prefixedToken(String.raw`AIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])`),
  prefixedToken(String.raw`SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}`),
  prefixedToken(
    String.raw`(?!(?:req|msg|run|job)[-_])[a-z]{2,3}[-_]` +
      String.raw`(?=[A-Z0-9]{0,63}[a-z])(?=[a-z0-9]{0,63}[A-Z])` +
      String.raw`(?=[A-Za-z]{0,63}[0-9]|(?:[a-z0-9]{0,63}[A-Z]){4})` +
      String.raw`[A-Za-z0-9]{20,64}(?![A-Za-z0-9_-])`,
  ),
  // A JWT: base64url `{"…` header and payload, then a signature (e.g. HF Xet access tokens).
  startingToken(String.raw`eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}`),
];
/** `Authorization: Bearer|Basic|Token <value>`, quoted or JSON-escaped. */
const AUTHORIZATION = startingToken(
  String.raw`(?<prefix>authorization\\?["']?[ \t]{0,4}[:=][ \t]{0,4}\\?["']?(?:bearer|basic|token)[ \t]{1,4})[^\s"',;\\]{8,}`,
  'giu',
);
/** A bare `Bearer <value>`; `sanitizeBearer` keeps values that do not look like tokens. */
const BEARER = startingToken(
  String.raw`(?<prefix>bearer[ \t]{1,4})(?<value>[A-Za-z0-9._~+/=-]{20,})`,
  'giu',
);
const UPPER_SECRET_KEY = String.raw`(?:TOKEN|API_?KEY|SECRET(?:_KEY)?|ACCESS_KEY|PASSWORD|PASSWD)`;
const LOWER_SECRET_KEY = String.raw`(?:token|api_?key|secret|secret_key|password|passwd)`;
/**
 * `HF_TOKEN=…`, `"OPENAI_API_KEY": "…"`, `\"MY_SECRET_TOKEN\":\"…\"`, lower-case `hf_token=…`,
 * `api_key: …` and the like; `sanitizeSecretValue` keeps placeholders. The match starts at the key
 * word and checks the rest of the key with a lookbehind, which keeps the scan cheap.
 */
const SECRET_ASSIGNMENT = new RegExp(
  String.raw`(?:${UPPER_SECRET_KEY}(?<=${START}(?:[A-Z][A-Z0-9_]{0,63}_)?${UPPER_SECRET_KEY})` +
    String.raw`|${LOWER_SECRET_KEY}(?<=${START}(?:[a-z][a-z0-9]{0,31}_){0,3}${LOWER_SECRET_KEY}))` +
    String.raw`\\?["']?[ \t]{0,4}[=:][ \t]{0,4}\\?["']?(?<value>[^\s"',;}\\]{8,})`,
  'gu',
);
const assignmentTo = (key: string, minLength: number) =>
  new RegExp(
    String.raw`${key}(?<=${START}(?:[A-Z][A-Z0-9_]{0,63}_)?${key})` +
      String.raw`\\?["']?[ \t]{0,4}[=:][ \t]{0,4}\\?["']?(?<value>[^\s"',;}\\]{${minLength},})`,
    'gu',
  );
/** `MY_TOKEN_ID=…`, `MY_AUTH_KEY: …`; `sanitizeCheckedValue` keeps values that are no secret. */
const CHECKED_SECRET_ASSIGNMENTS = [
  assignmentTo(
    String.raw`(?:(?:TOKEN|SECRET(?:_KEY)?|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|PRIVATE_KEY|API_?KEY|ACCESS_KEY|AUTH_KEY)` +
      String.raw`_(?:ID|VALUE|B64|BASE64|JSON|[0-9]{1,4})|AUTH_KEY|PRIVATE_KEY|CREDENTIALS?)`,
    16,
  ),
  assignmentTo('PASSPHRASE', 8),
];
/** `--hf-token <value>`, `--api-key=<value>` and other command-line secrets. */
const SECRET_FLAG = startingToken(
  String.raw`--(?:[a-z0-9]{1,32}-){0,4}(?:token|api-key|secret|password)(?:=|[ \t]{1,4})["']?(?<value>[^\s"',;}\\]{8,})`,
);
const UUID = /^[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}$/u;
const PLACEHOLDER_VALUE = /^(?:[$<{%*[]|(?:none|null|true|false|unset|changeme|x+|[\d.]+)$)/iu;
/** A router's `private-ip:port@rank` worker address, which is not a login. */
const WORKER_RANK =
  String.raw`(?:10|127|192\.168|172\.(?:1[6-9]|2[0-9]|3[01])|100\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7]))` +
  String.raw`(?:\.[0-9]{1,3}){2,3}:[0-9]{1,5}@[0-9]{1,4}(?![A-Za-z0-9_.:\-])`;
/**
 * `scheme://user:password@`, also JSON-escaped as `https:\/\/user:password@`. The match starts at
 * the `:` and checks the scheme with a lookbehind, so long runs without `://` cost nothing.
 */
const URL_PASSWORD = new RegExp(
  String.raw`(?<=${START}[A-Za-z][A-Za-z0-9+.-]{0,31})(?<userinfo>:(?:\/\/|\\\/\\\/)(?!${WORKER_RANK})[^\s:/@"',;<>\\]*:)[^\s@/"',;<>]+@`,
  'gu',
);
const LABEL = String.raw`[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?`;
/**
 * An email address with a letters-only TLD, so `pkg@1.2.3`, `root@node-12` and `img@sha256:…`
 * stay. Userinfo right after `://`, scp-style remotes (`git@github.com:org/repo`) and calls such as
 * `q@k.transpose(…)` stay, and the domain must end where the match does, so a remote's host is never
 * cut short to look like one. `sanitizeEmail` keeps internal TLDs.
 */
const EMAIL = new RegExp(
  String.raw`(?:(?<![A-Za-z0-9._%+\\-])(?<!${CSI_INTRO}[0-9;?]{0,16})|${AFTER_ESCAPE})(?<!:\/\/)` +
    String.raw`[A-Za-z0-9._%+-]{1,64}@${LABEL}(?:\.${LABEL}){0,8}\.[A-Za-z]{2,24}` +
    String.raw`(?![A-Za-z0-9_-]|\.[A-Za-z0-9]|:\S|\()`,
  'gu',
);
const INTERNAL_TLD = /\.(?:internal|local|lan|localdomain)$/iu;
/** Text with no `@` followed by a dotted domain holds no email, so `EMAIL` is skipped. */
const EMAIL_HINT = /@[A-Za-z0-9-]{1,63}\.[A-Za-z]/u;
const ORACLE_VCN = new RegExp(
  String.raw`\b(?<host>${LABEL})(?:\.[A-Za-z0-9-]{1,63}){0,8}\.oraclevcn\.com\b`,
  'giu',
);
const ORACLE_VCN_HINT = /oraclevcn\.com/iu;
const IPV6 = new RegExp(
  String.raw`(?:(?<![\w:.])|${AFTER_ESCAPE})(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?![\w:]|\.\d)`,
  'gu',
);
const OCTET = String.raw`(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)`;
const IPV4 = new RegExp(
  String.raw`(?:(?<![\w.])|${AFTER_ESCAPE})(?:${OCTET}\.){3}${OCTET}(?![\w]|\.\d)`,
  'gu',
);
const VERSION_OPERATORS = ['==', '!=', '>=', '<=', '~='];
const PACKAGE_NAME_SUFFIX = /[A-Za-z0-9]-$/u;
/** pip ends this line with the installed version in parentheses, `… (9.19.0.56)`. */
const PIP_SATISFIED = 'Requirement already satisfied:';
/**
 * The package column before a version column in `pip list`, `conda list` or torch's
 * `[conda]`/`[pip3]` environment dump: a name with `-` or `_` padded by two or more spaces.
 * `isVersionContext` also requires a lower-case letter and no address-like word in the name, so
 * aligned key/value lines such as `MASTER_ADDR   203.0.113.7` or `node-a   203.0.113.9` do not pass.
 */
const PACKAGE_TABLE_ROW =
  /^(?:\[(?:conda|pip3?)\][ \t]+(?<listed>[A-Za-z0-9][A-Za-z0-9._+-]*[-_][A-Za-z0-9._+-]*)[ \t]+|(?<name>[A-Za-z0-9][A-Za-z0-9._+-]*[-_][A-Za-z0-9._+-]*)[ \t]{2,})$/u;
/** Line rules look this far back, so a huge single-line file costs a bounded slice per match. */
const LINE_WINDOW = 1024;
const ADDRESS_KEY = /host|addr|ip|url|uri|endpoint|server|peer|remote|bind|master|node|target/iu;
const WHITESPACE = /\s/u;

/**
 * Key of the quoted JSON value that opens right before `start`, equivalent to
 * matching `"([^"]+)"\s*:\s*"$` against `text.slice(0, start)` without
 * rescanning the whole prefix for every match.
 */
function jsonValueKey(text: string, start: number): string | null {
  let at = start - 1;
  if (text[at] !== '"') return null;
  at--;
  while (at >= 0 && WHITESPACE.test(text[at]!)) at--;
  if (text[at] !== ':') return null;
  at--;
  while (at >= 0 && WHITESPACE.test(text[at]!)) at--;
  if (text[at] !== '"') return null;
  const open = text.lastIndexOf('"', at - 1);
  if (open === -1 || open === at - 1) return null;
  return text.slice(open + 1, at);
}

/** Text from the start of the line to `start`, or null when the line is longer than the window. */
function linePrefix(text: string, start: number): string | null {
  const from = Math.max(0, start - LINE_WINDOW);
  const window = text.slice(from, start);
  const newline = window.lastIndexOf('\n');
  if (newline !== -1) return window.slice(newline + 1);
  return from === 0 ? window : null;
}

function isVersionContext(text: string, start: number, end: number): boolean {
  const before = text.slice(Math.max(0, start - 2), start);
  if (VERSION_OPERATORS.includes(before) || PACKAGE_NAME_SUFFIX.test(before)) return true;
  const open = text[start - 1];
  const close = text[end];
  if (open === '(' && close === ')') {
    if (linePrefix(text, start)?.includes(PIP_SATISFIED)) return true;
  } else if ((open === ' ' || open === '\t') && (close === undefined || WHITESPACE.test(close))) {
    const prefix = linePrefix(text, start);
    const row = prefix === null ? null : PACKAGE_TABLE_ROW.exec(prefix);
    const name = row?.groups?.['listed'] ?? row?.groups?.['name'];
    if (name !== undefined && /[a-z]/u.test(name) && !ADDRESS_KEY.test(name)) return true;
  }
  if (close !== '"') return false;
  const key = jsonValueKey(text, start);
  return key !== null && !ADDRESS_KEY.test(key);
}

function sanitizeIpv4(match: string, start: number, text: string): string {
  const [a, b] = match.split('.').map(Number) as [number, number];
  const kept =
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168);
  if (kept || isVersionContext(text, start, start + match.length)) return match;
  return REDACTED;
}

function sanitizeIpv6(match: string): string {
  if (!isIPv6(match)) return match;
  const first = Number.parseInt(match.split(':')[0] || '0', 16);
  return first >> 13 === 1 ? REDACTED : match;
}

/** A bare `Bearer` value is a token unless it is a slash path without digits (`src/auth/…`). */
function sanitizeBearer(match: string, prefix: string, value: string): string {
  return value.includes('/') && !/\d/u.test(value) ? match : prefix + REDACTED;
}

/**
 * Keep placeholders. Lower-case keys and flags also name ordinary settings (`initial-cluster-token`,
 * `bytes_per_full_token`), so their values count as secrets only when they mix letters and digits.
 */
function sanitizeSecretValue(match: string, value: string): string {
  if (PLACEHOLDER_VALUE.test(value)) return match;
  if (!/^[A-Z]/u.test(match) && !(/[A-Za-z]/u.test(value) && /\d/u.test(value))) return match;
  return match.slice(0, match.length - value.length) + REDACTED;
}

/** Keep placeholders, paths, URLs, UUIDs and values that do not mix letters and digits. */
function sanitizeCheckedValue(match: string, value: string): string {
  const kept =
    PLACEHOLDER_VALUE.test(value) ||
    !(/[A-Za-z]/u.test(value) && /\d/u.test(value)) ||
    /^[~./]|:\/\//u.test(value) ||
    (value.includes('/') && value.includes('.')) ||
    UUID.test(value);
  return kept ? match : match.slice(0, match.length - value.length) + REDACTED;
}

/** A registry login is base64 of printable `user:password`. */
function sanitizeRegistryAuth(match: string, name: string, value: string): string {
  if (value.length % 4 !== 0) return match;
  return /^[ -9;-~]+:[ -~]+$/u.test(atob(value)) ? name + REDACTED : match;
}

/** Sanitize `text`. The output is a fixed point: sanitizing it again changes nothing. */
export function redactText(text: string): string {
  let out = text.replaceAll(INLINE_PRIVATE_KEY, `$<name>${REDACTED}`);
  out = out.replaceAll(PRIVATE_KEY_LINES, (lines: string) =>
    lines.replaceAll(PRIVATE_KEY_LINE, `$<indent>${REDACTED}`),
  );
  for (const pattern of NAMED_SECRETS) out = out.replaceAll(pattern, `$<name>${REDACTED}`);
  out = out.replaceAll(REGISTRY_AUTH, sanitizeRegistryAuth);
  for (const pattern of SECRET_PATTERNS) out = out.replaceAll(pattern, REDACTED);
  out = out.replaceAll(AUTHORIZATION, `$<prefix>${REDACTED}`);
  out = out.replaceAll(BEARER, sanitizeBearer);
  out = out.replaceAll(SECRET_ASSIGNMENT, sanitizeSecretValue);
  for (const pattern of CHECKED_SECRET_ASSIGNMENTS) {
    out = out.replaceAll(pattern, sanitizeCheckedValue);
  }
  out = out.replaceAll(SECRET_FLAG, sanitizeSecretValue);
  out = out.replaceAll(URL_PASSWORD, `$<userinfo>${REDACTED}@`);
  if (EMAIL_HINT.test(out)) {
    out = out.replaceAll(EMAIL, (match: string) => (INTERNAL_TLD.test(match) ? match : REDACTED));
  }
  if (ORACLE_VCN_HINT.test(out)) out = out.replaceAll(ORACLE_VCN, `$<host>.${REDACTED}`);
  out = out.replaceAll(IPV6, sanitizeIpv6);
  return out.replaceAll(IPV4, (match: string, start: number, whole: string) =>
    sanitizeIpv4(match, start, whole),
  );
}
