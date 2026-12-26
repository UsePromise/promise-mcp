export const MAIL_CATEGORY_SCOPES = ["people", "newsletters", "notifications", "promotions", "receipts", "travel"] as const;
export const MAIL_VIEW_SCOPES = ["all", ...MAIL_CATEGORY_SCOPES] as const;
export type MailViewScope = typeof MAIL_VIEW_SCOPES[number];
export type MailCategoryScope = typeof MAIL_CATEGORY_SCOPES[number];
export const MAIL_SUBJECT_FILTERS = {
  orders: { category: "receipts", label: "Order confirmations" },
  deliveries: { category: "receipts", label: "Shipping & pickup" },
  refunds: { category: "receipts", label: "Returns & refunds" },
  accounts: { category: "notifications", label: "Account updates" },
  feedback: { category: "notifications", label: "Feedback requests" },
  jobs: { category: "notifications", label: "Job alerts" },
  digests: { category: "newsletters", label: "Digests & roundups" },
  editions: { category: "newsletters", label: "Numbered editions" },
  discounts: { category: "promotions", label: "Discounts & sales" },
  carts: { category: "promotions", label: "Cart reminders" },
} as const satisfies Record<string, { category: MailCategoryScope; label: string }>;
export type MailSubjectFilter = keyof typeof MAIL_SUBJECT_FILTERS;
export const MAIL_SUBJECT_FILTER_IDS = Object.keys(MAIL_SUBJECT_FILTERS) as [MailSubjectFilter, ...MailSubjectFilter[]];
export function mailSubjectFilters(scope: MailViewScope) {
  return MAIL_SUBJECT_FILTER_IDS.filter(id => MAIL_SUBJECT_FILTERS[id].category === scope);
}
export const MAIL_EVIDENCE_FILTERS = {
  ...MAIL_SUBJECT_FILTERS,
  payments: { category: "receipts", label: "Receipts & payment confirmations" },
  invoices: { category: "receipts", label: "Invoices & billing notices" },
  bookings: { category: "receipts", label: "Bookings & reservations" },
  renewals: { category: "receipts", label: "Subscriptions & renewals" },
  rewards: { category: "receipts", label: "Points & rewards" },
  security: { category: "notifications", label: "Security & access" },
  activity: { category: "notifications", label: "Social & collaboration" },
  service: { category: "notifications", label: "Service & system alerts" },
  reminders: { category: "notifications", label: "Appointments & reminders" },
  publications: { category: "newsletters", label: "Recurring publications" },
  highlights: { category: "newsletters", label: "Reading highlights" },
  offers: { category: "promotions", label: "Special offers" },
  limited: { category: "promotions", label: "Limited-time offers" },
  listings: { category: "promotions", label: "Listings & auctions" },
  launches: { category: "promotions", label: "New releases & collections" },
  giveaways: { category: "promotions", label: "Draws & giveaways" },
  invitations: { category: "promotions", label: "Events & tickets" },
  tax: { category: "receipts", label: "Tax documents" },
  statements: { category: "receipts", label: "Financial statements" },
  creditNotes: { category: "receipts", label: "Credit notes" },
  warranties: { category: "receipts", label: "Warranties" },
  donations: { category: "receipts", label: "Donation records" },
  paymentFailures: { category: "notifications", label: "Payment failures" },
  social: { category: "notifications", label: "Social activity" },
  developer: { category: "notifications", label: "Developer alerts" },
  sharedFiles: { category: "notifications", label: "Document sharing" },
  accountChanges: { category: "notifications", label: "Account changes" },
  savedSearches: { category: "notifications", label: "Saved searches" },
  editorial: { category: "newsletters", label: "Editorial & opinion" },
  industry: { category: "newsletters", label: "Industry news" },
  research: { category: "newsletters", label: "Research" },
  creators: { category: "newsletters", label: "Creator publications" },
  community: { category: "newsletters", label: "Community updates" },
  property: { category: "promotions", label: "Property" },
  auctions: { category: "promotions", label: "Auctions" },
  fundraising: { category: "promotions", label: "Fundraising" },
  recommendations: { category: "promotions", label: "Product recommendations" },
  browsing: { category: "promotions", label: "Recently viewed" },
  family: { category: "people", label: "Family" },
  school: { category: "people", label: "School" },
  professional: { category: "people", label: "Professional correspondence" },
  introductions: { category: "people", label: "Introductions" },
  support: { category: "people", label: "Support conversations" },
  tickets: { category: "receipts", label: "Ticket attachments" },
  contracts: { category: "notifications", label: "Contract attachments" },
} as const satisfies Record<string, { category: MailCategoryScope; label: string }>;
export type MailEvidenceFilter = keyof typeof MAIL_EVIDENCE_FILTERS;
export const MAIL_EVIDENCE_FILTER_IDS = Object.keys(MAIL_EVIDENCE_FILTERS) as [MailEvidenceFilter, ...MailEvidenceFilter[]];
// A sale can appear in a newsletter, or a listing in a saved-search notification.
const overlappingFilters: Partial<Record<MailViewScope, readonly MailEvidenceFilter[]>> = {
  newsletters: ["discounts", "listings", "fundraising", "property", "auctions"],
  promotions: ["publications", "rewards", "savedSearches"],
  receipts: ["paymentFailures"],
  notifications: ["listings", "rewards", "deliveries", "invoices", "giveaways", "statements", "tax", "support", "property", "auctions"],
};
export function mailEvidenceFilters(scope: MailViewScope) {
  if (scope === "all") return [...MAIL_EVIDENCE_FILTER_IDS];
  return MAIL_EVIDENCE_FILTER_IDS.filter(id => MAIL_EVIDENCE_FILTERS[id].category === scope || overlappingFilters[scope]?.includes(id));
}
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
