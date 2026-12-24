// No imports on purpose, so the tests can load this file directly.
/**
 * HTTP endpoints of the admin plugin, all switched off. The admin area calls
 * /api/admin/* instead, where every action is origin checked and audited.
 * The plugin is only here for its ban state and the sign-in check.
 */
export const adminPluginPaths = [
  "/admin/set-role",
  "/admin/get-user",
  "/admin/create-user",
  "/admin/update-user",
  "/admin/list-users",
  "/admin/list-user-sessions",
  "/admin/unban-user",
  "/admin/ban-user",
  "/admin/impersonate-user",
  "/admin/stop-impersonating",
  "/admin/revoke-user-session",
  "/admin/revoke-user-sessions",
  "/admin/remove-user",
  "/admin/set-user-password",
  "/admin/has-permission",
];

/**
 * Better Auth's own session endpoints, all switched off. The shop does not call
 * them: `list-sessions` hands session tokens to browser code, and the others
 * end sessions without an audit entry. Signing out, changing and resetting the
 * password do not go through them.
 */
export const unusedSessionPaths = [
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
];

/**
 * Endpoints of the email code plugin that the shop does not use, all switched
 * off: sign-in, password reset and email change by code. Only sending and
 * checking the code that confirms an address stay.
 */
export const unusedCodePaths = [
  "/sign-in/email-otp",
  "/email-otp/check-verification-otp",
  "/email-otp/request-password-reset",
  "/forget-password/email-otp",
  "/email-otp/reset-password",
  "/email-otp/request-email-change",
  "/email-otp/change-email",
];
