// The one source of the terms and the withdrawal information: the pages show
// them and the order mail can append them. Drafts of 2026-12-23, written from
// what the shop does, not yet checked by a lawyer (issue #35). Until then keep
// ORDER_MAIL_LEGAL_TEXTS off. Change `version` with every change of a text.
//
// Tokens, filled in by lib/legal-rules.ts:
// "{seller}": name, address and contact from the environment. A text that
//   needs them stays unpublished while they are missing.
// "{withdrawalFunction}": a paragraph of its own, only there while the
//   electronic withdrawal function is switched on.

export type LegalText = {
  /** Shown with the text, e.g. the date it applies from. */
  version: string;
  sections: { heading?: string; paragraphs: string[] }[];
};

export const legalTexts: {
  terms: LegalText | null;
  withdrawal: LegalText | null;
} = {
  terms: {
    version: "2026-12-23",
    sections: [
      {
        heading: "1. Scope and seller",
        paragraphs: [
          "These terms apply to all purchases of digital content in the ASCII Shop. The seller and your contracting party is: {seller}.",
          "A consumer is any natural person who enters into a contract for purposes that are mainly outside their trade, business or profession.",
        ],
      },
      {
        heading: "2. What you buy",
        paragraphs: [
          "The shop sells wallpaper packs: video and image files for download. The product page lists the files of each pack with their format and resolution. Nothing is shipped.",
          "To use the files you need a device and software that can play MP4 videos (H.264) and show PNG images. An animated wallpaper also needs a program or an operating system that can show a video as the desktop background. The page “How to install” names examples. Such programs come from other providers and are not part of the purchase.",
        ],
      },
      {
        heading: "3. How the contract is made",
        paragraphs: [
          "The product pages are not a binding offer. You put scenes into the cart, confirm the statement on immediate delivery and go on to the payment page of our payment provider Stripe. Until you pay you can go back, change the cart or cancel, and correct your entries on the payment page.",
          "By completing the payment you make a binding offer to buy the content of your cart. The contract is made when we accept the offer by sending the order confirmation with the download links by email.",
          "The contract is concluded in English. We store the order data and send you the details of the contract by email. With an account you also find your orders there.",
        ],
      },
      {
        heading: "4. Prices and payment",
        paragraphs: [
          "The prices shown are total prices in euros and include any value added tax that applies. There are no delivery costs.",
          "Payment is due immediately. The payment page shows the available payment methods. Stripe processes the payment.",
        ],
      },
      {
        heading: "5. Delivery",
        paragraphs: [
          "After the payment is confirmed we send the download links to the email address given at checkout, normally within a few minutes. Please make sure that the address is correct.",
          "Each link is valid for 7 days and for a limited number of downloads. If a link has expired, you can request new links on the help page with your order number and email address. Please save the files on your own device.",
        ],
      },
      {
        heading: "6. Right of use",
        paragraphs: [
          "With the purchase you receive a simple, permanent right to use the files for private purposes on all your own devices. You may make copies for this and adapt the files for your own use.",
          "You may not resell, give away, publish or offer the files for download, or use them commercially, whether changed or not. Showing your own desktop in pictures and videos, for example on social media, is allowed. Rights that the law gives you regardless of our consent are not affected.",
        ],
      },
      {
        heading: "7. Right of withdrawal",
        paragraphs: [
          "Consumers have a right of withdrawal. The page “Right of Withdrawal” explains it and when it expires early for digital content.",
        ],
      },
      {
        heading: "8. Defects",
        paragraphs: [
          "The statutory rights for defects of digital products apply. If a file is damaged, missing or does not match its description, write to us so that we can put it right.",
        ],
      },
      {
        heading: "9. Liability",
        paragraphs: [
          "We are liable without limit for intent and gross negligence, for injury to life, body or health, under the German Product Liability Act and where we have given a guarantee or fraudulently concealed a defect.",
          "In cases of slight negligence we are otherwise liable only for the breach of an essential obligation, that is one which makes the proper performance of the contract possible in the first place and on which you may regularly rely. This liability is limited to the damage that is typical for the contract and foreseeable. Any further liability for slight negligence is excluded.",
          "The same applies to those who act on our behalf. Your statutory rights for defects are not affected.",
        ],
      },
      {
        heading: "10. Final provisions",
        paragraphs: [
          "German law applies, excluding the UN Convention on Contracts for the International Sale of Goods. If you are a consumer, you keep the protection of the mandatory provisions of the country in which you have your habitual residence.",
          "We are neither willing nor obliged to take part in dispute resolution proceedings before a consumer arbitration board.",
          "If a provision of these terms is invalid, the rest remains in force. The statutory provisions take its place.",
        ],
      },
    ],
  },
  // Follows the model instructions and the model form in Annex I of Directive
  // 2011/83/EU, without the parts about goods.
  withdrawal: {
    version: "2026-12-23",
    sections: [
      {
        heading: "Right of withdrawal",
        paragraphs: [
          "If you are a consumer, the following applies.",
          "You have the right to withdraw from this contract within 14 days without giving any reason.",
          "The withdrawal period will expire after 14 days from the day of the conclusion of the contract.",
          "To exercise the right of withdrawal, you must inform us ({seller}) of your decision to withdraw from this contract by an unequivocal statement (e.g. a letter sent by post or e-mail). You may use the model withdrawal form below, but it is not obligatory.",
          "{withdrawalFunction}",
          "To meet the withdrawal deadline, it is sufficient for you to send your communication concerning your exercise of the right of withdrawal before the withdrawal period has expired.",
        ],
      },
      {
        heading: "Effects of withdrawal",
        paragraphs: [
          "If you withdraw from this contract, we shall reimburse to you all payments received from you without undue delay and in any event not later than 14 days from the day on which we are informed about your decision to withdraw from this contract. We will carry out such reimbursement using the same means of payment as you used for the initial transaction, unless you have expressly agreed otherwise; in any event, you will not incur any fees as a result of such reimbursement.",
        ],
      },
      {
        heading: "Early expiry for digital content",
        paragraphs: [
          "The right of withdrawal expires before the end of the period once we have begun to perform the contract, if you expressly agreed that we begin before the withdrawal period ends, if you confirmed that you know you lose your right of withdrawal when we begin, and if we have sent you a confirmation of the contract on a durable medium, for example by email.",
          "We ask for this agreement in the cart, before you pay.",
        ],
      },
      {
        heading: "Model withdrawal form",
        paragraphs: [
          "(Complete and return this form only if you wish to withdraw from the contract.)",
          "To {seller}:",
          "I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract for the supply of the following digital content:",
          "Ordered on:",
          "Order number (optional):",
          "Name of consumer(s):",
          "Address of consumer(s):",
          "Signature of consumer(s) (only if this form is notified on paper):",
          "Date:",
          "(*) Delete as appropriate.",
        ],
      },
    ],
  },
};
