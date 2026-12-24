// Every visible text and accessible name the tests rely on. When a label of the
// shop changes, this is the file to adapt.
export const labels = {
  addToCart: "Add to cart",
  addedToCart: "Added to cart.",
  cartLink: (count: number) =>
    `Cart with ${count} ${count === 1 ? "item" : "items"}`,
  cartHeading: "Cart",
  consent: /I expressly agree that delivery/,
  checkout: "Checkout",
  checkoutPaused: "Checkout is paused right now. Please try again later.",
  maintenanceBanner:
    "The shop is under maintenance. Checkout is paused for now.",
  thankYou: "Thank you for your order",
  linksSent: "The download links have been sent by email.",

  name: "Name",
  email: "Email address",
  password: "Password",
  showPassword: "Show password",
  hidePassword: "Hide password",
  signUp: "Sign up",
  signIn: "Sign in",
  accountMenu: "Account",
  codeHeading: "Confirm your email",
  code: "6-digit code",
  confirmCode: "Confirm",
  resendCode: "Resend code",
  otherAddress: "Use a different address",
  wrongCode: "That code is not right. Check the latest email.",
  expiredCode: "This code has expired. Request a new one.",
  codeUsedUp: "Too many wrong attempts. Request a new code.",
  codeSubject: "Confirm your email for ASCII Shop",
  orderSubject: "Order confirmation and downloads",

  newScene: "New scene",
  slug: "Slug",
  price: "Price (EUR)",
  status: "Status",
  live: "Live",
  createScene: "Create scene",
  upload: "Upload files",
  uploaded: "Uploaded",
  saveChanges: "Save changes",
  saved: "Saved.",
  archiveScene: "Archive scene",
  archived: "Archived",
};

/** The screens of the second factor, see signInAsAdmin. */
export const twoFactorLabels = {
  start: "Start setup",
  code: "6-digit code",
  confirm: "Confirm",
  saved: "I have saved the backup codes",
  continue: "Continue",
  keyHint: "No camera? Enter this key by hand:",
};

export const customerPageLabels = {
  profile: "Profile",
  actions: "Actions",
  orders: "Orders",
  sessions: "Sessions",
  orderList: "Order list",
  sessionList: "Session list",
  status: "Account status",
  auditLog: "Audit log of this account",
  totalSpent: "Total spent",
  revoke: "Revoke all sessions",
  export: "Download GDPR export",
  ban: "Ban…",
  anonymize: "Anonymize…",
};
