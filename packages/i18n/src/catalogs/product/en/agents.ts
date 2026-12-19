/** Product prototype strings: agents. Owned by the agents feature. */
export const agentsEn = {
  title: "Agents",
  description: "The AI tools that read and write memory.",
  notVerifiedTitle: "No integration is runtime-verified",
  notVerifiedBody:
    "Integration status shows what is supported or planned in the documentation. None of these integrations has been verified against a real client runtime, and this demo connects to nothing.",
  notVerified: "Not verified",
  simulatedNote:
    "Connection states are simulated in memory. Nothing here installs, edits or configures any client.",
  simulatedBadge: "Simulated",
  listCaption:
    "Agents, their integration status and simulated connection state",
  col: {
    name: "Agent",
    integration: "Integration",
    verified: "Runtime verification",
    connection: "Connection (simulated)",
    workspaces: "Workspaces",
    lastSeen: "Last seen",
  },
  connection: {
    connected: "Connected (simulated)",
    disconnected: "Disconnected (simulated)",
    unavailable: "Not available (planned)",
  },
  never: "Never",
  backToList: "All agents",
  principal: "Principal",
  noPrincipal: "None (planned integration)",
  connectSwitch: "Simulated connection",
  connectNote:
    "This switch only changes the demo state in memory. It does not install, configure or start anything.",
  connectPlanned:
    "This integration is planned. It cannot be connected, even in the demo.",
  status: {
    description: "Integration and simulated connection state of this agent.",
  },
  allowed: "Allowed",
  notAllowed: "Not allowed",
  permissions: {
    title: "Permissions (synthetic summary)",
    description:
      "Which workspaces this agent may read, write and capture from. These are demo values for display; the demo enforces nothing.",
    caption: "Permissions of this agent per workspace",
    workspace: "Workspace",
    read: "Read",
    write: "Write",
    capture: "Capture",
    noneTitle: "No workspace access",
    noneBody: "This agent has no grants in the demo.",
  },
  recent: {
    title: "Recent activity",
    description: "Sessions and events of this agent in the active workspace.",
    sessions: "Sessions",
    activity: "Events",
    noSessions: "No sessions of this agent in the active workspace.",
    noActivity: "No recent events of this agent in the active workspace.",
  },
  guidance: {
    title: "Connection guidance",
    description:
      "The documented command-line steps. Read them; run them yourself if you choose.",
    instructionsOnly: "Instructions only",
    instructionsOnlyBody:
      "This application never installs or configures anything. The commands below are text for you to copy and run in your own terminal, after reading the dry-run output.",
    step1: "Preview the change with the dry-run command.",
    step2: "Connect the project when the preview looks right.",
    step3: "Check the result with the integration doctor.",
    step4: "Disconnect later with the matching command.",
    codeTitle: "Terminal",
    copy: "Copy the commands",
    copied: "Commands copied",
    placeholder:
      "Replace the project directory placeholder with your own path. The client integration has not been verified against a real client runtime.",
    planned:
      "This integration is planned. There is no documented connection command yet.",
    eventsTitle: "Documented lifecycle events",
    eventsNote:
      "Display only. The events come from the client documentation, not from a verified run.",
  },
  toast: {
    connected: "{{name}} is now connected (simulated)",
    disconnected: "{{name}} is now disconnected (simulated)",
    simulated:
      "Only the demo state changed. Nothing was installed or configured.",
    failed: "The simulated change failed",
  },
};
