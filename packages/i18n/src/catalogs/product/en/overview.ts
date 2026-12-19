/** Product prototype strings: overview. Owned by the overview feature. */
export const overviewEn = {
  title: "Overview",
  description: "The state of the selected workspace at a glance.",
  syntheticBadge: "Synthetic demo values",
  syntheticNote:
    "Every number on this page is a synthetic demo value produced by the demo data, not a measurement of a real system.",
  unknown: "Unknown",
  yes: "Yes",
  no: "No",
  partial: "Counts include only the {{count}} most recently updated memories.",
  redactedTitle: "Redacted record",
  noMemoriesTitle: "No memories yet",
  noMemoriesBody:
    "This workspace or project holds no memories. Counts and charts appear once it does.",
  noActivityTitle: "No activity yet",
  noActivityBody: "Nothing has happened in this workspace yet.",
  context: {
    title: "Active workspace and project",
    projects: "Projects in this workspace",
  },
  counts: {
    title: "Memories",
    description:
      "Counts by status for the active workspace and project (synthetic).",
    total: "Total",
    pinned: "Pinned",
  },
  chart: {
    view: "Show as",
    asChart: "Chart",
    asTable: "Table",
    loading: "Loading the chart",
  },
  kindChart: {
    title: "Memories by kind",
    description:
      "Number of memories of each kind in {{workspace}}, project: {{project}} (synthetic).",
    series: "Memories",
    category: "Kind",
  },
  activityChart: {
    title: "Activity over time",
    description:
      "Events per day among the latest {{count}} events (synthetic).",
    series: "Events",
    category: "Day",
  },
  recent: {
    title: "Recent memory changes",
    description: "The most recently updated memories.",
    open: "Open all memories",
  },
  agents: {
    title: "Agent activity",
    description: "Events by agent among the latest events of the workspace.",
    events: "{{count}} recent events",
    noActivity: "Planned, no activity",
  },
  storage: {
    title: "Storage",
    description: "Size and integrity of the demo vault (synthetic).",
    database: "Database",
    wal: "Write-ahead log",
    integrity: "Integrity",
    integrityOk: "Passed",
    schema: "Schema version",
    memories: "Memories in the vault",
    commits: "Commits in the vault",
    restrictedNote:
      "Vault-wide totals are hidden because your access is restricted.",
  },
  indexing: {
    title: "Retrieval and indexing",
    description: "State of the search index (synthetic).",
    enabled: "Indexing enabled",
    pending: "Pending jobs",
    failed: "Failed jobs",
    stored: "Indexed records",
    state: {
      building: "Building",
      active: "Active",
      retired: "Retired",
    },
  },
  operations: {
    title: "Recent operations",
    description: "The latest writes recorded in the workspace.",
    unrecorded: "Not recorded",
    open: "Open operations and recovery",
  },
  system: {
    title: "System status",
    description: "Health of the demo daemon (simulated).",
    healthy: "Healthy",
    degraded: "Needs attention",
    versions: "API {{api}}, schema {{schema}}",
    checks: "Diagnostic checks",
    demoNote:
      "Demo environment: no daemon is running and no outside system is reached.",
  },
};
