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
  signUp: "Sign up",
  signIn: "Sign in",
  accountMenu: "Account",
  confirmationPending:
    "If a confirmation is pending for this address, you'll receive a link by email.",
  confirmed: "Your email address has been confirmed.",
  confirmSubject: "Confirm your email address",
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

export const settingsPageLabels = {
  panels: ["Shop status", "Orders and mail", "Discounts", "System"],
  healthPanels: ["Payments", "Services", "Shop and operations"],
  healthRows: [
    "Database",
    "Payments",
    "Payment methods",
    "Stripe",
    "Storage (R2)",
    "Email (Resend)",
    "Settings",
    "Seller details",
    "Tax mode",
    "Legal texts in mail",
    "Last webhook",
    "Last backup",
    "Data cleanup",
    "App",
  ],
  cleanupPanels: ["Due now", "Try a period"],
  health: "System health",
  cleanup: "Data cleanup",
  maintenance: /Maintenance mode/,
  banner: /Banner message/,
  save: "Save settings",
  unsaved: "Unsaved changes.",
  saved: "Settings saved.",
};
