import { z } from 'zod';

// Global Zod setup, applied as soon as anything imports `@jotia/shared` (frontend AND backend).
//
// 1. jitless: Zod would otherwise test `new Function(...)`, which our Content Security Policy forbids
//    (and the browser would log a console error).
// 2. customError: every validation problem becomes a short CODE instead of an English sentence.
//    The server sends codes, the frontend translates them (validation.<CODE> in the i18n files).
//    Format: "CODE" or "CODE:limit", e.g. "TOO_SHORT:8" → "At least 8 characters".
z.config({
  jitless: true,
  customError: (issue) => {
    switch (issue.code) {
      case 'invalid_type':
        return issue.input === undefined ? 'REQUIRED' : 'INVALID_TYPE';
      case 'too_small':
        if (issue.origin === 'string') return `TOO_SHORT:${issue.minimum}`;
        if (issue.origin === 'array' || issue.origin === 'set') return `TOO_FEW:${issue.minimum}`;
        return `TOO_SMALL:${issue.minimum}`;
      case 'too_big':
        if (issue.origin === 'string') return `TOO_LONG:${issue.maximum}`;
        if (issue.origin === 'array' || issue.origin === 'set') return `TOO_MANY:${issue.maximum}`;
        return `TOO_BIG:${issue.maximum}`;
      case 'invalid_format':
        return issue.format === 'email' ? 'INVALID_EMAIL' : 'INVALID_FORMAT';
      case 'unrecognized_keys':
        return 'UNKNOWN_FIELD';
      case 'invalid_value':
        return 'INVALID_VALUE';
      case 'not_multiple_of':
        return 'INVALID_VALUE';
      case 'custom':
        return issue.message ?? 'INVALID_VALUE';
      default:
        return 'INVALID_VALUE';
    }
  },
});

export { z };
