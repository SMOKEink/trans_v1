// Error codes sent by the server: { error: { code, message, fields? } }.
// The frontend translates `errors.<code>`; `message` is only for developers reading the API.
// Features ADD their codes here (small, additive changes).

export const ERROR_CODES = [
  // Generic (used by the central error handler)
  'VALIDATION_FAILED', // 400, details in `fields`
  'INVALID_JSON', // 400
  'UNAUTHENTICATED', // 401
  'FORBIDDEN', // 403: role too low
  'ORIGIN_NOT_ALLOWED', // 403: cross-site write refused (CSRF protection)
  'NOT_FOUND', // 404: does not exist OR is someone else's private resource
  'CONFLICT', // 409: state changed meanwhile (e.g. listing already sold)
  'PAYLOAD_TOO_LARGE', // 413
  'UNSUPPORTED_MEDIA_TYPE', // 415
  'RATE_LIMITED', // 429, with Retry-After
  'SERVICE_UNAVAILABLE', // 503: database busy after the automatic retry, or 42 unreachable
  'INTERNAL_ERROR', // 500: a real bug
  // Accounts (F01)
  'EMAIL_TAKEN', // 409, also as a field error on `email`
  'USERNAME_TAKEN', // 409, also as a field error on `username`
  'INVALID_CREDENTIALS', // 401: unknown email OR wrong password (never says which)
  'ACCOUNT_BANNED', // 403, `details.reason` = the ban reason
  'WRONG_PASSWORD', // 400, field error on `currentPassword`
  'NOT_AN_EMAIL_ACCOUNT', // 403: password / email actions on a 42 account
  // Files and profiles (F03); PAYLOAD_TOO_LARGE and UNSUPPORTED_MEDIA_TYPE above are reused too
  'FILE_REQUIRED', // 400: no file in the upload
  'UNEXPECTED_FILE', // 400: two files, wrong field name or an extra field
  'INVALID_UPLOAD', // 400: the multipart body itself is broken
  // Friends and blocks (F04)
  'ALREADY_FRIENDS', // 409
  'REQUEST_ALREADY_SENT', // 409
  'CANNOT_TARGET_SELF', // 400: friend request / block on yourself
  // Listings (F05)
  'LISTING_NOT_EDITABLE', // 409: only AVAILABLE / RESERVED listings can be edited
  'INVALID_LISTING_STATE', // 409: the listing is not in a state this change starts from
  'PHOTO_LIMIT', // 409: a listing holds at most 5 photos
  'INVALID_BUYER', // 400: the buyer never chatted about this listing
  'CANNOT_FAVORITE_OWN', // 400
  // Chat (F09)
  'CANNOT_CHAT_OWN_LISTING', // 400: you cannot start a conversation on your own listing
  'LISTING_NOT_AVAILABLE', // 409: a new conversation needs an AVAILABLE or RESERVED listing
  'CANNOT_SEND', // 403: the conversation is read-only, `details.reason` says why
  // Public API (F06)
  'API_KEY_LIMIT', // 409: at most 3 active API keys per user
  'INVALID_API_KEY', // 401: missing, unknown or revoked key, or its owner is banned / deleted
  // Two-factor authentication (F12)
  'INVALID_TWO_FACTOR_CODE', // 400: wrong code (pending login: `details.attemptsLeft`)
  'TWO_FACTOR_ALREADY_ENABLED', // 409: setup while 2FA is already on
  'TWO_FACTOR_NOT_ENABLED', // 409: setup not started / 2FA is off
  'TWO_FACTOR_CANCELLED', // 401: 5 wrong codes or 5 minutes: log in again
  // Roles, admin and account deletion (F11)
  'ALREADY_BANNED', // 409
  'NOT_BANNED', // 409
  'ROLE_UNCHANGED', // 409: the user already has this role
  'CANNOT_DELETE_SUPER_ADMIN', // 403: super admins cannot delete themselves through the app
  'TWO_FACTOR_REQUIRED', // 400: a 42 account with 2FA must send its code to delete the account
  'WRONG_CONFIRMATION', // 400: the typed username does not match (field error on `confirmUsername`)
  // 42 login (F13): shown on the login page as `?error=<CODE>`
  'OAUTH_STATE_INVALID', // missing / wrong `state` or broken callback (possible CSRF)
  'OAUTH_DENIED', // the user pressed Cancel on 42
  'FORTY_TWO_UNAVAILABLE', // 42 did not answer in 5 s, or answered nonsense (page status 503)
  // Reports and moderation (F14)
  'CANNOT_REPORT_OWN', // 400: you cannot report yourself or your own listing
  'ALREADY_REPORTED', // 409: you already have an open report on this target
  'REPORT_ALREADY_HANDLED', // 409: another moderator handled it first
  // Ratings (F16)
  'CANNOT_RATE', // 409: the listing was not sold to a jotia buyer (not sold, or sold outside jotia)
  'NOT_THE_BUYER', // 403: only the recorded buyer may rate
  'ALREADY_RATED', // 409: one rating per listing
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type FieldErrors = Record<string, string>;

export interface ApiErrorBody {
  error: {
    code: ErrorCode | string;
    message: string;
    fields?: FieldErrors;
    details?: Record<string, string>; // extra facts for some codes (ACCOUNT_BANNED → { reason })
  };
}
