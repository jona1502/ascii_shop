// No imports on purpose, so the tests can load this file directly.
/**
 * Subject, preview line and heading of the account mails. Inboxes show subject
 * and preview next to each other, so the two must not say the same. Neither may
 * ever hold a code.
 */
export const authMails = {
  code: {
    title: "Confirm your email",
    subject: "Confirm your email for ASCII Shop",
    preview:
      "Enter this code to finish signing up. It is valid for 10 minutes.",
  },
  /** Link to the new address after a change of email. */
  verify: {
    title: "Confirm your new email address",
    subject: "Confirm your new email address for ASCII Shop",
    preview: "Open the link to start using this address.",
  },
  reset: {
    title: "Reset your password",
    subject: "Reset your password for ASCII Shop",
    preview: "Choose a new password with the link in this mail.",
  },
  delete: {
    title: "Confirm account deletion",
    subject: "Confirm account deletion at ASCII Shop",
    preview: "Your account is only deleted once you open the link.",
  },
  change: {
    title: "Confirm your email change",
    subject: "Confirm your email change for ASCII Shop",
    preview: "Nothing changes until you open the link.",
  },
};
