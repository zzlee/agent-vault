/**
 * Sanitizes messages and content before saving to the git-tracked data layer.
 * Masks sensitive API keys, tokens, and credentials.
 *
 * Draft expansion (2026-12-13), drop-in replacement for the current
 * src/core/sanitizer.ts in zzlee/agent-vault: same export, no new deps.
 * The original 6 fixed-format rules missed username/password pairs,
 * URL-embedded credentials, and keys for services not on the list
 * (e.g. Mem0), which is how transcripts leaked credentials into the vault.
 *
 * Design: mask the value, keep the surrounding context (field name, host)
 * so search over the vault still shows what kind of thing was there.
 * Over-masking a discussion snippet is acceptable; leaking is not.
 */

type Rule = { pattern: RegExp; replacement: string | ((...args: string[]) => string) };

// Values that are obviously placeholders, not secrets. Leave them readable.
const PLACEHOLDER =
  /^(?:\*+|x+|\.{3}|<[^>]*>|\$\{[^}]*\}|\{\{[^}]*\}\}|your[-_ ].*|example.*|placeholder.*|changeme|redacted.*|\[REDACTED[^\]]*\]?)$/i;

function maskValue(prefix: string, quote: string, value: string): string {
  if (PLACEHOLDER.test(value.trim())) return prefix + quote + value + quote;
  return `${prefix}${quote}[REDACTED]${quote}`;
}

// Rough entropy gate for unquoted generic assignments, so ordinary code
// like `token = getToken()` or `secret = config.secret` stays readable.
function looksSecret(value: string): boolean {
  if (value.length < 12) return false;
  if (/^[A-Za-z_$][\w$.]*(\(\))?$/.test(value)) return false; // identifier / call
  const classes =
    Number(/[a-z]/.test(value)) +
    Number(/[A-Z]/.test(value)) +
    Number(/[0-9]/.test(value)) +
    Number(/[^A-Za-z0-9]/.test(value));
  return classes >= 3 || (value.length >= 24 && classes >= 2);
}

const SENSITIVE_PATTERNS: Rule[] = [
  // PEM private key blocks (whole block, not just the header line)
  {
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  // Anthropic API keys (must precede the generic sk- rule, which also matches)
  {
    pattern: /sk-ant-[A-Za-z0-9_-]{20,}/g,
    replacement: '[REDACTED_ANTHROPIC_KEY]',
  },
  // OpenAI & generic sk- tokens
  {
    pattern: /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
    replacement: '[REDACTED_API_KEY]',
  },
  // Mem0 API keys (leaked 2026-12-04; not covered by the original rules)
  {
    pattern: /\bm0-[A-Za-z0-9_-]{20,}\b/g,
    replacement: '[REDACTED_MEM0_KEY]',
  },
  // Other well-known key prefixes
  {
    pattern:
      /\b(?:xai-[A-Za-z0-9]{20,}|gsk_[A-Za-z0-9]{20,}|pplx-[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{15,}|npm_[A-Za-z0-9]{20,}|pypi-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|shpat_[A-Fa-f0-9]{20,}|dop_v1_[A-Fa-f0-9]{32,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  // GitHub tokens (classic + fine-grained)
  {
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9_]{30,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
    replacement: '[REDACTED_GITHUB_TOKEN]',
  },
  // Google API keys
  {
    pattern: /AIza[0-9A-Za-z\-_]{35}/g,
    replacement: '[REDACTED_GOOGLE_API_KEY]',
  },
  // AWS Access Key ID
  {
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED_AWS_KEY_ID]',
  },
  // JWTs
  {
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replacement: '[REDACTED_JWT]',
  },
  // Bearer tokens
  {
    pattern: /Bearer\s+([A-Za-z0-9\-_.~+/]{25,}=*)/gi,
    replacement: 'Bearer [REDACTED_BEARER_TOKEN]',
  },
  // Basic auth header
  {
    pattern: /(Authorization\s*:\s*Basic\s+)[A-Za-z0-9+/]{8,}={0,2}/gi,
    replacement: '$1[REDACTED_BASIC_AUTH]',
  },
  // URL-embedded credentials: keep scheme and host, mask userinfo
  {
    pattern: /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi,
    replacement: '$1[REDACTED]@',
  },
  // CLI credential forms
  {
    pattern: /(\bsshpass\s+-p\s*)(\S+)/g,
    replacement: (_m, prefix, value) => maskValue(prefix, '', value),
  },
  {
    pattern: /(\bcurl\b[^\n]*?\s(?:-u|--user)\s+)([^\s:]+):(\S+)/g,
    replacement: '$1$2:[REDACTED]',
  },
  {
    pattern: /(\s--(?:password|passwd|pwd)(?:=|\s+))(\S+)/gi,
    replacement: (_m, prefix, value) => maskValue(prefix, '', value),
  },
  {
    pattern: /(\bcmdkey\b[^\n]*?\/pass:)(\S+)/gi,
    replacement: '$1[REDACTED]',
  },
  // Password-like fields, quoted: "password": "...", password = '...', 密碼: "..."
  {
    pattern:
      /((?:"|')?(?:password|passwd|passphrase|pwd|密碼|口令)(?:"|')?\s*[:=]\s*)("|\')((?:(?!\2).)+)\2/gi,
    replacement: (_m, prefix, quote, value) => maskValue(prefix, quote, value),
  },
  // Password-like fields, unquoted (env / YAML / assignment): PASSWORD=..., password: ...
  {
    pattern:
      /\b((?:[A-Z0-9_]*(?:PASSWORD|PASSWD|PASSPHRASE|PWD)[A-Z0-9_]*|password|passwd|passphrase|pwd)\s*[:=]\s*)([^\s"',}\]]+)/g,
    replacement: (_m, prefix, value) => maskValue(prefix, '', value),
  },
  // Generic secret assignments, quoted: api_key = "...", "secret": "...", token: '...'
  {
    pattern:
      /((?:"|')?(?:api[_-]?key|access[_-]?key|secret(?:[_-]?key)?|auth[_-]?token|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key)(?:"|')?\s*[:=]\s*)("|\')((?:(?!\2).)+)\2/gi,
    replacement: (_m, prefix, quote, value) =>
      value.length >= 8 ? maskValue(prefix, quote, value) : `${prefix}${quote}${value}${quote}`,
  },
  // Generic secret assignments, unquoted, only when the value looks secret
  {
    pattern:
      /\b((?:[A-Z0-9_]*(?:API[_-]?KEY|SECRET|TOKEN)[A-Z0-9_]*)\s*=\s*)([^\s"',}\]]+)/g,
    replacement: (_m, prefix, value) =>
      !PLACEHOLDER.test(value) && looksSecret(value)
        ? `${prefix}[REDACTED]`
        : `${prefix}${value}`,
  },
  // Chinese labelled forms: 密碼：xxx / 密碼是 xxx / 帳密 xxx / 密碼 xxx
  {
    pattern: /((?:密碼|口令|帳密)(?:\s*(?:是|為|:|：|=)\s*|\s+))([^\s，。；、）)]{4,})/g,
    replacement: (_m, prefix, value) => maskValue(prefix, '', value),
  },
  // Bare credential pair as a whole line: username/password
  // (the form that leaked on 2026-12-10). Guards keep dates (2026/12/13),
  // fractions, paths and words like and/or readable: the password side
  // must be 6+ chars with a digit, symbol, or mixed case.
  {
    pattern: /^(\s*)([A-Za-z][A-Za-z0-9._-]{2,31})\/([^\s/]{6,64})(\s*)$/gm,
    replacement: (match, lead, user, pass, trail) => {
      const strong =
        /[0-9]/.test(pass) || /[^A-Za-z0-9]/.test(pass) || (/[a-z]/.test(pass) && /[A-Z]/.test(pass));
      return strong ? `${lead}${user}/[REDACTED]${trail}` : match;
    },
  },
];

export function sanitizeText(text: string): string {
  if (!text) return '';
  let sanitized = text;
  for (const { pattern, replacement } of SENSITIVE_PATTERNS) {
    sanitized = sanitized.replace(pattern, replacement as string);
  }
  return sanitized;
}
