/** Product prototype strings: projects. Owned by the projects feature. */
export const projectsEn = {
  title: "Projects",
  description:
    "The projects inside a workspace and what the memory knows about them.",
  backToList: "All projects",
  caption: "Projects of {{name}}",
  activeProject: "Active project",
  setActive: "Use {{name}} as the active project",
  countUnknown: "Unknown",
  partialCounts:
    "Counts include only the {{count}} most recently updated memories of the workspace.",
  redactedTitle: "Redacted record",
  noMatchTitle: "No matching project",
  noMatchBody: "Change the search or choose another workspace.",
  col: {
    name: "Project",
    workspace: "Workspace",
    memories: "Memories",
    created: "Created",
    actions: "Actions",
  },
  filters: {
    label: "Project filters",
    workspace: "Workspace",
    search: "Search projects",
    searchPlaceholder: "Search by name or identifier",
    clear: "Clear search",
    reset: "Reset filters",
    summary: "Showing the projects of {{name}}",
  },
  unsupported: {
    title: "Not supported here",
    body: "This prototype only reads projects. The daemon API can create a project, but this demo does not serve it; renaming, archiving and moving have no API operation at all.",
    items: {
      create: "Create a project",
      rename: "Rename a project",
      archive: "Archive a project",
      move: "Move memories between projects",
    },
  },
  detail: {
    id: "Identifier",
    many: "{{count}} or more",
  },
  rules: {
    title: "Constraints and decisions",
    description:
      "The active decisions and preferences recorded for this project.",
    decision: "Decisions",
    preference: "Preferences and rules",
    none: "None recorded.",
    note: "The memory model has no separate constraint kind: preferences are shown as the closest equivalent.",
  },
  memories: {
    title: "Memories of this project",
    description:
      "Filter by kind, status or text. The list is loaded in small pages.",
    filters: "Memory filters",
    search: "Search these memories",
    kind: "Kind",
    status: "Status",
    allKinds: "All kinds",
    allStatuses: "All statuses",
    summary: "{{count}} memories shown",
    caption: "Memories of this project",
    emptyTitle: "No matching memories",
    emptyBody: "This project has no memories for the current filters.",
    capped:
      "Only the first {{count}} matching memories are shown. Narrow the filters to see others.",
    col: { title: "Title", updated: "Updated" },
  },
  activity: {
    title: "Recent activity",
    description: "Latest changes, sessions and agents working on this project.",
    changes: "Recent changes",
    noChanges: "No changes yet.",
    sessions: "Sessions",
    noSessions: "No sessions for this project.",
    agents: "Associated agents",
    noAgents: "No agents have worked on this project.",
  },
  toast: {
    active: "{{name}} is now the active project",
  },
};
