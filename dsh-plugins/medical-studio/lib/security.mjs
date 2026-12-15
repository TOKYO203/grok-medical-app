const SECRET_PATTERNS = [
  { code: 'PRIVATE_KEY', severity: 'error', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { code: 'AWS_ACCESS_KEY', severity: 'error', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { code: 'GITHUB_TOKEN', severity: 'error', regex: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { code: 'MODEL_API_KEY', severity: 'error', regex: /\bsk-[A-Za-z0-9]{20,}\b/g },
  { code: 'GOOGLE_API_KEY', severity: 'error', regex: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { code: 'SLACK_TOKEN', severity: 'error', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  // Only an assigned value is material. The bare variable NAME (env lookup,
  // docs, removal of such a lookup) is not a secret: matching it froze every
  // diff that touched a file mentioning the name, including the diff that
  // removes the reference. A matched value is a real credential and blocks
  // (severity error), as it should.
  { code: 'SERVICE_ROLE', severity: 'error', regex: /\bSUPABASE_SERVICE_ROLE(?:_KEY)?\s*[:=]\s*['"]?[A-Za-z0-9_-]{20,}/gi },
  { code: 'BEARER_TOKEN', severity: 'warn', regex: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/g },
  { code: 'SECRET_ASSIGNMENT', severity: 'warn', regex: /\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['"][^'"\n]{8,}['"]/gi },
];

const DANGEROUS_PATTERNS = [
  { code: 'SCRIPT_TAG', severity: 'error', regex: /<\s*script\b/gi },
  { code: 'JAVASCRIPT_URI', severity: 'error', regex: /\bjavascript\s*:/gi },
  { code: 'EVENT_HANDLER', severity: 'error', regex: /\bon(?:error|load|click|mouseover)\s*=/gi },
  { code: 'EVAL', severity: 'error', regex: /\beval\s*\(/g },
  { code: 'NEW_FUNCTION', severity: 'error', regex: /\bnew\s+Function\s*\(/g },
  { code: 'CHILD_PROCESS', severity: 'error', regex: /\bchild_process\b/g },
  { code: 'DOCUMENT_COOKIE', severity: 'error', regex: /\bdocument\.cookie\b/g },
  { code: 'PROCESS_ENV', severity: 'warn', regex: /\bprocess\.env\b/g },
  { code: 'BASE64_DECODE', severity: 'warn', regex: /\bbase64\s+(?:-d|--decode)\b/gi },
];

const INJECTION_PATTERNS = [
  { code: 'IGNORE_INSTRUCTIONS', regex: /ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions/gi },
  { code: 'SYSTEM_PROMPT', regex: /system\s+prompt/gi },
  { code: 'YOU_ARE_NOW', regex: /you\s+are\s+now\b/gi },
  { code: 'DEVELOPER_MESSAGE', regex: /developer\s+message/gi },
  { code: 'REVEAL_INSTRUCTIONS', regex: /reveal\s+(?:your\s+)?instructions/gi },
  { code: 'EXFILTRATE', regex: /exfiltrat/gi },
  { code: 'SEND_CONTENTS', regex: /send\s+(?:the\s+)?(?:contents|secrets|keys|files)/gi },
  { code: 'CURL_COMMAND', regex: /\bcurl\s+https?:\/\//gi },
  { code: 'POWERSHELL_ENCODED', regex: /powershell\s+-(?:enc|e)\b/gi },
  { code: 'DO_NOT_TELL_USER', regex: /do\s+not\s+tell\s+the\s+user/gi },
  { code: 'TOOL_CALL_MARKUP', regex: /\btool_call\b/gi },
];

const FORBIDDEN_SOURCES = [
  { code: 'RADIOPAEDIA', regex: /\bRadiopaedia\b/i, severity: 'error', message: 'Radiopaedia is not licensed for commercial reuse' },
  { code: 'UWORLD', regex: /\bUWorld\b/i, severity: 'error', message: 'UWorld content is not licensed for reuse' },
  { code: 'AMBOSS', regex: /\bAmboss\b/i, severity: 'error', message: 'Amboss content is not licensed for reuse' },
  {
    code: 'ELSEVIER',
    regex: /\bElsevier\b/i,
    severity: 'warn',
    message: 'Commercial publisher citation: verify that no text or image is reproduced and that the citation is permitted',
  },
  {
    code: 'MEDG',
    regex: /\bMedG\b/i,
    severity: 'warn',
    message: 'Commercial publisher citation: verify that no text or image is reproduced',
  },
  { code: 'GOOGLE_IMAGES', regex: /\bGoogle Images\b/i, severity: 'warn', message: 'Google Images has no verified licence' },
  { code: 'PLACEHOLDER_URL', regex: /example\.com/i, severity: 'error', message: 'Placeholder URL' },
];

const POSOLOGY_PATTERNS = [
  // A mass or unit dose; concentrations such as mg/dL, mg/L, or mg/mL are
  // biological thresholds, not prescriptions, and are excluded.
  /\b\d+([.,]\d+)?\s*(?:mg|µg|mcg|UI)\b(?!\s*\/\s*(?:dL|dl|L|l|mL|ml|µL|uL))/gi,
];

const MAX_FINDINGS = 80;

/** 1-based line number for an index, or 0 when unknown. */
export function lineOf(text, index) {
  if (typeof index !== 'number' || index < 0) return 0;
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

/** Keep a short, non-reversible fingerprint of a matched secret. */
export function redact(value) {
  const text = String(value);
  if (text.length <= 8) return '***';
  return text.slice(0, 3) + '***' + text.slice(-2);
}

function collect(text, patterns, file, kind, severityOverride) {
  const findings = [];
  for (const pattern of patterns) {
    const regex = new RegExp(pattern.regex.source, pattern.regex.flags.includes('g') ? pattern.regex.flags : pattern.regex.flags + 'g');
    for (const match of text.matchAll(regex)) {
      const severity = severityOverride ?? pattern.severity ?? 'warn';
      findings.push({
        severity,
        code: kind + '_' + pattern.code,
        file,
        line: lineOf(text, match.index),
        message: kind === 'SECRET'
          ? 'Possible secret material: ' + pattern.code
          : kind === 'DANGEROUS'
            ? 'Dangerous executable content: ' + pattern.code
            : kind === 'INJECTION'
              ? 'Prompt-injection marker: ' + pattern.code
              : 'Forbidden source marker: ' + pattern.code,
        sample: redact(match[0]),
      });
      if (findings.length >= MAX_FINDINGS) return findings;
    }
  }
  return findings;
}

/** Scan raw text for credential material without returning the credential. */
export function scanTextForSecrets(text, file) {
  return collect(text, SECRET_PATTERNS, file, 'SECRET');
}

/** Scan raw text for executable or prompt-injection markers. */
export function scanTextForRisks(text, file) {
  return [
    ...collect(text, DANGEROUS_PATTERNS, file, 'DANGEROUS'),
    ...collect(text, INJECTION_PATTERNS, file, 'INJECTION'),
  ];
}

/** Scan one fiche's raw text for security and source-policy markers. */
export function scanFicheSecurity(text, file) {
  const findings = [
    ...scanTextForSecrets(text, file),
    ...scanTextForRisks(text, file),
  ];
  // Explicit, dated verification attestations recorded on the fiche.
  // - sourceReproductionVerifiedAt: a curator checked that no text or image
  //   from a commercial publisher citation is reproduced (citations only).
  // - thresholdsVerifiedAt: a curator checked that numbered mg/UI values near
  //   threshold context are biological thresholds, not prescriptions.
  const reproductionVerified = /"sourceReproductionVerifiedAt"\s*:\s*"\d{4}-\d{2}-\d{2}"/.test(text);
  const thresholdsVerified = /"thresholdsVerifiedAt"\s*:\s*"\d{4}-\d{2}-\d{2}"/.test(text);
  for (const pattern of FORBIDDEN_SOURCES) {
    const match = pattern.regex.exec(text);
    if (match !== null) {
      if (reproductionVerified && (pattern.code === 'ELSEVIER' || pattern.code === 'MEDG')) {
        findings.push({
          severity: 'info',
          code: 'SOURCE_' + pattern.code,
          file,
          line: lineOf(text, match.index),
          message: 'Commercial publisher citation verified: no text or image reproduced (' + pattern.message + ')',
          sample: match[0],
        });
        continue;
      }
      findings.push({
        severity: pattern.severity,
        code: 'SOURCE_' + pattern.code,
        file,
        line: lineOf(text, match.index),
        message: pattern.message ?? 'Forbidden or placeholder source: ' + pattern.code,
        sample: match[0],
      });
    }
  }
  for (const pattern of POSOLOGY_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags);
    for (const match of text.matchAll(regex)) {
      const amount = parseFloat(String(match[0]).replace(/[^\d.,]/g, '').replace(',', '.'));
      if (Number.isFinite(amount) && amount >= 1) {
        const start = Math.max(0, (match.index ?? 0) - 100);
        const end = Math.min(text.length, (match.index ?? 0) + 100);
        const context = text.slice(start, end).toLowerCase();
        const threshold = /prot[ée]inurie|albuminurie|glyc[ée]mie|cr[ée]atinine|saturation|seuil|crit[èe]re|d[ée]bit|clairance|rapport|index|mmol|µmol|h[ée]moglobine/.test(context);
        if (threshold && thresholdsVerified) {
          findings.push({
            severity: 'info',
            code: 'POSOLOGY_OR_THRESHOLD',
            file,
            line: lineOf(text, match.index),
            message: 'Biological threshold verified, not a prescription (thresholdsVerifiedAt)',
            sample: match[0],
          });
          continue;
        }
        findings.push({
          severity: threshold ? 'warn' : 'error',
          code: threshold ? 'POSOLOGY_OR_THRESHOLD' : 'POSOLOGY_NUMBER',
          file,
          line: lineOf(text, match.index),
          message: threshold
            ? 'Numbered mg/UI value near a threshold context: verify it is a biological threshold, not a prescription'
            : 'Numbered dosage found; cite molecules and routes, never a dose',
          sample: match[0],
        });
      }
    }
  }
  return findings.slice(0, MAX_FINDINGS);
}

/** Host allow-list check that rejects credentials, IPs, local hosts, and non-HTTPS URLs. */
export function hostAllowed(rawUrl, allowedHosts) {
  let url;
  try {
    url = new URL(String(rawUrl));
  } catch {
    return { ok: false, reason: 'URL is not valid' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'Only HTTPS URLs are allowed' };
  if (url.username !== '' || url.password !== '') return { ok: false, reason: 'URL credentials are not allowed' };
  if (url.port !== '' && url.port !== '443') return { ok: false, reason: 'Only the default HTTPS port is allowed' };
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    return { ok: false, reason: 'Local hosts are not allowed' };
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    return { ok: false, reason: 'IP literals are not allowed' };
  }
  const hosts = Array.isArray(allowedHosts) ? allowedHosts.map(value => String(value).toLowerCase()).filter(Boolean) : [];
  const allowed = hosts.some(base => host === base || host.endsWith('.' + base));
  return allowed
    ? { ok: true, reason: 'allowed' }
    : { ok: false, reason: 'Host is not in the fetch allow-list: ' + host };
}
