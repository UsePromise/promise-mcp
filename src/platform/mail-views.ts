export const MAIL_CATEGORY_SCOPES = ["people", "newsletters", "notifications", "promotions", "receipts", "travel"] as const;
export const MAIL_VIEW_SCOPES = ["all", ...MAIL_CATEGORY_SCOPES] as const;
export type MailViewScope = typeof MAIL_VIEW_SCOPES[number];
export type MailCategoryScope = typeof MAIL_CATEGORY_SCOPES[number];
// Topics are additive filters, never correction targets or filing destinations.
export const MAIL_TOPICS = ["action", "review", "security-check", "security", "finance", "shopping", "subscriptions", "events"] as const;
export type MailTopic = typeof MAIL_TOPICS[number];
export const MAIL_TOPIC_LABELS: Record<MailTopic, string> = {
  action: "Action", review: "Needs review", "security-check": "Security checks",
  security: "Security & access", finance: "Bills & payments", shopping: "Orders & deliveries",
  subscriptions: "Subscriptions & renewals", events: "Events & appointments",
};
export const MAIL_VIEW_LABELS: Record<MailViewScope, string> = {
  all: "All Mail", people: "People", newsletters: "Newsletters", notifications: "Notifications",
  promotions: "Promotions", receipts: "Receipts & orders", travel: "Travel",
};
export const MAIL_VIEW_DESCRIPTIONS: Record<MailViewScope, string> = {
  all: "All incoming conversations, including mail Promise has not organized yet.",
  people: "Human correspondence. Correct a message's view without changing its sender.",
  newsletters: "Mailing lists and recurring publications. Read here or manage subscriptions.",
  notifications: "Automated updates and alerts, including security and account messages.",
  promotions: "Offers and advertising, separate from purchases and confirmed bookings.",
  receipts: "Receipts, invoices, purchases, deliveries and subscription billing.",
  travel: "Mail linked to confirmed bookings, not travel advertisements.",
};
