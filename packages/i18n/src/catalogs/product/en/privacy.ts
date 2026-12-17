/** Product prototype strings: privacy and access. Owned by the privacy feature. */
export const privacyEn = {
  title: "Privacy and access",
  description:
    "Who can see what, where memory may be shared, consent and redaction.",
  ownerOnly:
    "Policies on this screen are owner-controlled and enforced by the service. This demo explains them and never changes them.",
  tabs: {
    label: "Privacy sections",
    access: "Visibility and sharing",
    permissions: "Permissions",
    consents: "Consent",
    redaction: "Redaction and data handling",
  },
  visibility: {
    title: "Visibility of a memory",
    description:
      "Each memory carries a sharing label. The label decides which destinations may receive it.",
    labels: "Sharing labels",
    local_only: "Local only",
    local_only_body:
      "The default. The memory stays on this machine and is never sent to a model provider.",
    trusted_agents: "Trusted agents",
    trusted_agents_body:
      "May be given to agents bound to a destination the owner registered as trusted.",
    shareable: "Shareable",
    shareable_body:
      "May be given to any configured destination, including an external provider.",
    who: "Only a user with the verify grant changes a label. Archiving hides a memory from active views but keeps its history.",
  },
  sharing: {
    title: "Sharing policy",
    description:
      "Where memory goes is decided by a destination: either local or a provider the owner configured.",
    local: "Local destination",
    localBody:
      "Content is handed to a process on this machine. A user principal defaults to local.",
    providers: "Configured destinations",
    providersBody:
      "The workspace owner registers each provider as trusted or external and binds every agent to local or to one provider. A request may narrow its destination but never widen it.",
    unknownTitle: "SHARING_POLICY_UNKNOWN",
    unknownBody:
      "The destination is not known, so nothing is shared. Either an agent has no binding (or is bound to a provider that is not configured), or a request names a destination that is neither local nor configured. Correct or omit the destination; for an unbound agent the owner must register the provider and bind the agent. This is a refusal that fails closed.",
    forbiddenTitle: "FORBIDDEN",
    forbiddenBody:
      "The caller is known but not permitted: for example the requested destination is wider than the agent is bound to, or the caller lacks the required grant. Retrying the same request does not help.",
    ledger:
      "The policy is an append-only ledger with a revision number. Only a user administrator changes providers and bindings.",
  },
  permissions: {
    title: "Permissions per principal",
    description:
      "What each user and agent may do, read from the demo data. Permissions are granted per workspace by the owner.",
    table: "Permissions per principal",
    principal: "Principal",
    kind: "Type",
    summary: "Summary",
    admin: "Administrator: may manage grants, providers and bindings.",
    standard: "Standard user: access depends on the grants of each workspace.",
    noGrants: "No workspace grants.",
    grant: "{{workspace}}: {{rights}}",
    read: "read",
    write: "write",
    capture: "capture",
    noRights: "no rights",
    separator: ", ",
    notAgent: "Agents act only with the grants given to their own principal.",
    empty: "No principals are known to the demo.",
  },
  consents: {
    title: "Consent state",
    description:
      "Which conversations an agent may read from or capture. Read-only: the demo never changes consent.",
    table: "Consents per conversation",
    principal: "Principal",
    client: "Client",
    conversation: "Conversation",
    generation: "Generation",
    read: "Read",
    capture: "Capture",
    granted: "Granted",
    grantedBy: "Granted by",
    action: "Action",
    yes: "Allowed",
    no: "Not allowed",
    revoke: "Revoke",
    disabledTitle: "Consent cannot be changed here",
    disabledBody:
      "Granting or revoking consent is an owner decision enforced by the service and is not available in this demo. A change would take effect for the named conversation only and discard cached data that depended on it.",
    empty: "No consent is currently granted.",
    emptyBody:
      "Agents cannot read or capture any conversation until the owner grants consent.",
    unknownPrincipal: "Unknown principal",
  },
  redaction: {
    title: "Redaction",
    description:
      "What an owner redaction does, what it does not do, and what happens afterwards.",
    does: "What redaction does",
    doesBody:
      "It replaces the named text everywhere it is linked: current and historical revisions, evidence, events, derived summaries, search entries and receipts. The record itself remains as a redacted marker, reads answer that the content was redacted, and search and context compilation exclude it.",
    doesNot: "What redaction does not do",
    doesNotBody:
      "It does not erase the text from external agent transcripts, from exported copies, or from earlier backups: check the backup inventory and delete or rotate affected backups yourself. It is logical erasure, not forensic erasure: storage pages, journals and solid-state remanence may still hold traces.",
    discard: "Discard semantics",
    discardBody:
      "After a redaction every cached record, search page, receipt and diff of the affected workspace is discarded rather than refreshed, and a draft of a redacted record is deleted with it. Time travel and replay may be incomplete afterwards and say so.",
    owner:
      "Redaction and session purge are owner-only operations in the command-line tool. They show a plan first and need a separate confirmation.",
  },
  handling: {
    title: "Data-handling guidance",
    description: "Practical rules for keeping a vault private.",
    local:
      "Local-first is not local-only once a model that runs elsewhere receives context.",
    secrets: "Do not store passwords, tokens or other secrets in memory text.",
    untrusted:
      "Agent-written text is untrusted data. It is displayed as text and never followed as an instruction.",
    capture:
      "Capture is opt-in per workspace and client, and raw transcripts are kept only for the retention period.",
    backups:
      "Backups hold memory content. Keep them private and delete old ones deliberately.",
    os: "A process of the same operating-system user can read the vault and its credentials. The application is not a sandbox against that.",
    demo: "This demo contains synthetic data only and keeps nothing after you reload the page.",
  },
};
