import { z } from "zod";
import { MAIL_EVIDENCE_FILTER_IDS, mailEvidenceFilters, MAIL_SUBJECT_FILTER_IDS, MAIL_SUBJECT_FILTERS, MAIL_VIEW_SCOPES } from "./mail-views.js";

export const MCP_DEFAULT_SCOPES = [
  "promise.memory.read",
  "promise.evidence.read",
  "promise.capture.write",
  "promise.followup.write",
  "promise.draft.write",
] as const;

export const MCP_ALLOWED_SCOPES = [
  ...MCP_DEFAULT_SCOPES,
  "promise.mail.read",
  "promise.calendar.read",
  "promise.commerce.read",
] as const;
export type McpScope = typeof MCP_ALLOWED_SCOPES[number];

export const MCP_ORGANIZATION_CAPABILITY = "mailOrganization.capability";
export const MCP_READ_TOOL_NAMES = [
  "list_email_categories",
  "list_emails",
  "get_email",
  "get_email_thread",
  "get_calendar_today",
  "get_commerce_items",
  "get_relationship_context",
  "get_mail_organization",
  "preview_mail_organization",
] as const;
export type McpReadToolName = typeof MCP_READ_TOOL_NAMES[number];

const uuid = z.string().uuid();
const limit = z.number().int().min(1).max(50).default(20);
const cursor = z.string().min(1).max(512).optional();
const time = z.string().datetime({ offset: true });
const filterList = z.array(z.enum(MAIL_EVIDENCE_FILTER_IDS)).min(1).max(8);
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const domain = z.string().trim().toLowerCase().max(253).regex(domainPattern);
export const MCP_MAIL_STATES = {
  bill: ["outstanding", "overdue", "partial", "scheduled", "due-soon", "paid", "unknown"],
  order: ["confirmed", "refunded", "return-requested", "delivery-attempted", "ready-for-pickup",
    "collected", "delivered", "in-transit", "tracking-available", "completed", "unknown"],
  reservation: ["confirmed", "cancelled", "deposit-paid", "pending", "changed", "unknown"],
  subscription: ["cancelled", "expired", "renewed", "active", "trial-ending", "renewal-pending", "expiring", "unknown"],
} as const;
const statuses = ["conflicting", ...new Set(Object.values(MCP_MAIL_STATES).flat())] as const;
const confidenceLevels = ["low", "medium", "high"] as const;
export const mcpReadInputs = {
  list_email_categories: z.object({}).strict(),
  list_emails: z.object({
    category: z.enum(MAIL_VIEW_SCOPES).default("all"),
    subjectFilter: z.enum(MAIL_SUBJECT_FILTER_IDS).optional(),
    evidenceFilter: z.enum(MAIL_EVIDENCE_FILTER_IDS).optional(),
    evidenceFilters: filterList.optional(),
    evidenceMode: z.enum(["and", "or"]).optional(),
    excludeEvidenceFilters: filterList.optional(),
    merchant: domain.optional(),
    organization: domain.optional(),
    status: z.enum(statuses).optional(),
    excludeSettled: z.boolean().optional(),
    sortBy: z.enum(["receivedAt", "dueDate"]).optional(),
    minConfidence: z.enum(confidenceLevels).optional(),
    countsOnly: z.boolean().optional(),
    explain: z.boolean().optional(),
    query: z.string().trim().min(1).max(160).optional(),
    from: z.string().trim().min(1).max(254).optional(),
    after: time.optional(),
    before: time.optional(),
    hasAttachments: z.boolean().optional(),
    includeEvidence: z.boolean().optional(),
    limit,
    cursor,
  }).strict().refine(input => {
    const filters = [...(input.evidenceFilters ?? []), ...(input.excludeEvidenceFilters ?? [])];
    if (input.evidenceFilter) filters.push(input.evidenceFilter);
    const allowed = mailEvidenceFilters(input.category);
    return !(input.evidenceFilter && input.evidenceFilters) && (!input.evidenceMode || input.evidenceFilters)
      && !(input.subjectFilter && filters.length) && new Set(filters).size === filters.length
      && filters.every(filter => allowed.includes(filter));
  }, "Use distinct category evidence IDs, one positive filter form, and no subjectFilter with evidence filters")
    .refine(input => !(input.merchant && input.organization), "Choose merchant or organization")
    .refine(input => !input.countsOnly || !(input.cursor || input.explain || input.includeEvidence),
      "Counts do not accept a cursor or per-message evidence")
    .refine(input => !input.subjectFilter || MAIL_SUBJECT_FILTERS[input.subjectFilter].category === input.category,
    "Choose a subject filter for the selected category").refine((input) => !input.after || !input.before ||
    Date.parse(input.after) < Date.parse(input.before), "after must be earlier than before"),
  get_email: z.object({ id: uuid }).strict(),
  get_email_thread: z.object({ threadId: uuid, limit: limit.default(5), cursor }).strict(),
  get_calendar_today: z.object({
    limit, offset: z.number().int().min(0).max(5000).default(0),
  }).strict(),
  get_commerce_items: z.object({
    limit, offset: z.number().int().min(0).max(5000).default(0),
  }).strict(),
  get_relationship_context: z.object({ contactId: uuid }).strict(),
  get_mail_organization: z.object({ connectionId: uuid.optional() }).strict(),
  preview_mail_organization: z.object({ connectionId: uuid, limit: z.number().int().min(1).max(20).default(20) }).strict(),
};

const page = {
  limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
  cursor: { type: "string", minLength: 1, maxLength: 512, description: "Opaque nextCursor from the preceding page. Keep the same filters." },
};
const offsetPage = {
  limit: page.limit,
  offset: { type: "integer", minimum: 0, maximum: 5000, default: 0 },
};
const uuidProperty = { type: "string", format: "uuid" };
const evidenceArray = {
  type: "array", minItems: 1, maxItems: 8, uniqueItems: true,
  items: { type: "string", enum: [...MAIL_EVIDENCE_FILTER_IDS] },
};
const domainProperty = { type: "string", maxLength: 253, description: "Exact indexed sender domain, e.g. shop.example. Use merchant or organization, not both." };
function object(properties: Record<string, unknown>, required: string[] = []) {
  return { type: "object", properties, required, additionalProperties: false };
}
type ReadTool = {
  title: string;
  description: string;
  procedure: string;
  scopes: readonly McpScope[];
  inputSchema: Record<string, unknown>;
};

export const mcpReadTools = {
  get_mail_organization: {
    title: "Get inbox organization status",
    description: "List owned Gmail/Outlook mailbox connection IDs, Premium eligibility, inbox organization status, recent filing receipts and a Promise review link. Optionally select one connectionId. Enable, pause, undo and historical cleanup require review and confirmation in Promise; this tool never changes mail.",
    procedure: "mailOrganization.agentStatus",
    scopes: ["promise.mail.read"],
    inputSchema: object({ connectionId: uuidProperty }),
  },
  preview_mail_organization: {
    title: "Preview inbox organization",
    description: "Preview up to 20 stored candidate emails for Premium inbox organization. Use a connectionId from get_mail_organization. Keep the platform's reasons for people, actions, sensitive or uncertain mail staying in Inbox. This is not a full mailbox scan; actual Inbox location is verified before any later move. No folders or messages are changed. Direct the user to the Promise review link to enable, pause, undo or separately confirm historical cleanup.",
    procedure: "mailOrganization.preview",
    scopes: ["promise.mail.read"],
    inputSchema: object({
      connectionId: uuidProperty, limit: { type: "integer", minimum: 1, maximum: 20, default: 20 },
    }, ["connectionId"]),
  },
  list_email_categories: {
    title: "List email categories",
    description: "Discover Promise's canonical email category IDs and descriptions before listing mail. Reports whether stored-mail reading is enabled.",
    procedure: "agentMail.categories",
    scopes: ["promise.mail.read"],
    inputSchema: object({}),
  },
  list_emails: {
    title: "List or search stored emails",
    description: "List or count incoming stored Gmail/Outlook messages by Promise category, newest first by default. Indexed evidence and full-text search can miss unprocessed mail; this is not live or exhaustive. Returns bounded previews, message/thread IDs and nextCursor unless countsOnly. Use get_email or get_email_thread for content.",
    procedure: "agentMail.list",
    scopes: ["promise.mail.read"],
    inputSchema: object({
      category: { type: "string", enum: [...MAIL_VIEW_SCOPES], default: "all" },
      evidenceFilter: { type: "string", enum: [...MAIL_EVIDENCE_FILTER_IDS],
        description: "Match indexed subject, authored text or structured markup. Use category all across folders or one of the category's evidenceFilters from list_email_categories. Not a verified state. Older unprocessed mail can be missing. Do not combine with subjectFilter." },
      evidenceFilters: { ...evidenceArray, description: "Category evidence IDs instead of evidenceFilter. Do not combine with subjectFilter." },
      evidenceMode: { type: "string", enum: ["and", "or"], description: "With evidenceFilters only. Match all (and, default) or any (or)." },
      excludeEvidenceFilters: { ...evidenceArray, description: "Exclude indexed messages matching any listed category evidence ID. No overlap with positives; no subjectFilter." },
      merchant: domainProperty,
      organization: domainProperty,
      status: { type: "string", enum: [...statuses], description: "Latest reported lifecycle state of any indexed kind, not verified current status. Unknown requires explicit unknown evidence. Outstanding requires an explicit outstanding report." },
      excludeSettled: { type: "boolean", description: "Omit bills last reported paid. Unknown, missing and conflicting reports are not proof of outstanding debt." },
      sortBy: { type: "string", enum: ["receivedAt", "dueDate"], description: "Newest received first, or earliest indexed due date per message (YYYY-MM-DD) first with undated messages last. A reported date does not establish a current obligation." },
      minConfidence: { type: "string", enum: [...confidenceLevels], description: "Minimum indexed message evidence strength (low < medium < high), not accuracy, probability or lifecycle certainty. Excludes unscored messages." },
      countsOnly: { type: "boolean", description: "Total matching stored messages, not transactions. No messages, cursor, explain or includeEvidence. Limit ignored." },
      explain: { type: "boolean", description: "Include matched evidence IDs and includeEvidence details, up to 10 messages per page. evidence.candidate compares the versioned shadow classifier with the stored signal baseline. evidence.senderShadow explains sender, template or layout history. A null candidate view means abstention. These estimates never change categories and are not filing instructions." },
      subjectFilter: { type: "string", enum: [...MAIL_SUBJECT_FILTER_IDS],
        description: `Match subject wording, not verified state. Requires the corresponding category: ${MAIL_SUBJECT_FILTER_IDS.map(id => `${id} (${MAIL_SUBJECT_FILTERS[id].category})`).join(", ")}.` },
      query: { type: "string", minLength: 1, maxLength: 160 },
      from: { type: "string", minLength: 1, maxLength: 254, description: "Literal sender name or email substring." },
      after: { type: "string", format: "date-time", description: "Inclusive UTC instant (ISO 8601 with offset)." },
      before: { type: "string", format: "date-time", description: "Exclusive UTC instant (ISO 8601 with offset)." },
      hasAttachments: { type: "boolean" },
      includeEvidence: { type: "boolean", description: "Review per-message lifecycle, template evidence, suggestions and linkedLifecycle events for matching bill, order, subscription or reservation references. Latest reported state is historical, not verified payment or a current obligation. Up to 10 messages per page; follow nextCursor. Missing evidence is inconclusive. No bodies returned or classifications changed." },
      ...page,
    }),
  },
  get_email: {
    title: "Get stored email",
    description: "Read a stored email by Promise message UUID without marking it read. Returns bounded plain text, truncation status and source coordinates; no HTML, attachments, provider tokens or live provider fetches.",
    procedure: "agentMail.get",
    scopes: ["promise.mail.read"],
    inputSchema: object({ id: uuidProperty }, ["id"]),
  },
  get_email_thread: {
    title: "Get stored email thread",
    description: "Read a page of a stored conversation, newest first, including sent replies. Does not mark messages read. Use nextCursor for older messages; each body is bounded and may be truncated.",
    procedure: "agentMail.thread",
    scopes: ["promise.mail.read"],
    inputSchema: object({ threadId: uuidProperty, ...page, limit: { ...page.limit, default: 5 } }, ["threadId"]),
  },
  get_calendar_today: {
    title: "Get calendar preparation context",
    description: "Read Promise's existing selected-calendar context: ongoing/upcoming meetings in the next 24 hours and recently ended meetings, with relevant promises when available. Not a complete provider calendar history. Preserve status/freshness and pagination. Does not connect calendars, refresh providers or change events.",
    procedure: "calendar.today",
    scopes: ["promise.calendar.read", "promise.memory.read", "promise.evidence.read"],
    inputSchema: object(offsetPage),
  },
  get_commerce_items: {
    title: "Get timely commerce items",
    description: "Read source-backed, timely invoice/payment reminders and confirmed bookings from Promise. This is not a full purchase ledger. Preserve source evidence, uncertainty and pagination; never pay, book or cancel.",
    procedure: "commerce.getTimelyItems",
    scopes: ["promise.commerce.read"],
    inputSchema: object(offsetPage),
  },
  get_relationship_context: {
    title: "Get relationship context",
    description: "Read Promise's existing relationship brief, remembered facts, open promises and source evidence for a contact UUID from get_person_context. Preserve confidence and distinguish stored facts from suggestions.",
    procedure: "people.getMemory",
    scopes: ["promise.memory.read", "promise.evidence.read"],
    inputSchema: object({ contactId: uuidProperty }, ["contactId"]),
  },
} as const satisfies Record<McpReadToolName, ReadTool>;
