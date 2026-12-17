/** Product prototype strings: settings. Owned by the settings feature. */
export const settingsEn = {
  title: "Settings",
  description: "Appearance, language and behaviour of the application.",
  simulated: "Simulated",
  tabs: {
    label: "Settings sections",
    appearance: "Appearance",
    language: "Language",
    workspace: "Workspace",
    agents: "Agents",
    connection: "Connection",
    privacy: "Privacy",
    advanced: "Advanced",
  },
  appearance: {
    title: "Appearance",
    description:
      "Choose the colour theme. This is a local interface preference of the application.",
    theme: "Theme",
    persisted:
      "Theme and language are the only settings kept on this device. Everything else on this page lives in memory and resets with the demo.",
  },
  language: {
    title: "Language",
    description:
      "The language of the interface. Synthetic demo content stays in English.",
    label: "Interface language",
  },
  workspace: {
    title: "Workspace preferences",
    description:
      "Preferences that a real application would store in the service. Here they are simulated: they live in memory and reset with the demo.",
    note: "Simulated preferences: nothing is saved outside this demo session.",
    captureLabel: "Capture session events",
    captureHelp:
      "Whether agent session events may be recorded for this workspace (opt-in).",
    retentionLabel: "Transcript retention (days)",
    retentionHelp:
      "How long raw transcripts are kept. A whole number from 1 to 365.",
    retentionInvalid: "Enter a whole number of days from 1 to 365.",
    densityLabel: "Information density",
    densityHelp: "Spacing of lists and tables.",
    density: { comfortable: "Comfortable", compact: "Compact" },
    save: "Save preferences",
    saving: "Saving",
    discard: "Discard changes",
    unsaved: "You have unsaved changes.",
    clean: "No unsaved changes.",
    saved: "Preferences saved (simulated).",
    saveFailed: "The preferences were not saved. Try again.",
    saveFailedBody: "Nothing was applied. Error code: {{code}}.",
  },
  agents: {
    title: "Agent integration",
    description:
      "Read-only information. Connecting or disconnecting an agent changes client configuration and is done with the command-line tool, never from this interface.",
    cli: "Integration is managed with the connect and disconnect commands of the command-line tool, which show a dry-run first.",
    integration: "Integration",
    state: "State",
    connected: "Connected (simulated)",
    disconnected: "Not connected",
    verified: "Runtime hooks verified against a real client: no",
    open: "Open the agents screen",
    listLabel: "Agents known to the demo",
    empty: "No agents are known to the demo.",
  },
  connection: {
    title: "Connection information",
    description:
      "This is a demo environment on synthetic data. Nothing here is connected to a real daemon.",
    environment: "Environment",
    environmentValue: "Demo environment, synthetic data, no daemon",
    state: "Connection state",
    stateConnecting: "Connecting",
    stateConnected: "Connected to the simulated demo daemon",
    stateUnavailable: "Unavailable (simulated outage): {{reason}}",
    reasons: {
      not_running: "the daemon is not running",
      incompatible: "the daemon is incompatible",
      unauthorized: "not authorised",
      unknown: "unknown reason",
    },
    apiVersion: "API version reported by the demo",
    apiVersionUnknown: "Not available",
    expectedContract: "Expected contract version (bundled with this build)",
    expectedContractHelp:
      "The contract this application was built against. It is not evidence of what any daemon implements.",
    remoteContract: "Contract version reported by a daemon",
    remoteContractValue: "Not available in the demo",
  },
  privacy: {
    title: "Privacy",
    description:
      "Visibility, permissions, sharing policy, consent and redaction are owner-controlled policies. They are explained on their own screen and are not edited from settings.",
    open: "Open privacy and access",
    note: "The interface is never the security authority: the service enforces every policy.",
  },
  advanced: {
    title: "Advanced",
    description:
      "Simulated advanced options. Changing them only affects this demo session and loosening one asks for confirmation.",
    note: "Simulated: these options do not change any real capture, trust or safety behaviour.",
    trustLabel: "Trust level of captured text",
    trustHelp:
      "Raw agent text is always handled as untrusted data in the real product.",
    trust: { external: "External (untrusted)", trusted: "Trusted" },
    confirmLabel: "Confirm destructive actions",
    confirmHelp: "Ask before archiving, redacting or discarding.",
    experimental: "Experimental capabilities",
    experimentalBody:
      "Branches, historical retrieval and dense search are experimental in the daemon and cannot be switched on here.",
    confirmTitle: "Loosen this safeguard?",
    confirmTrustBody:
      "Treating captured text as trusted would let agent text be handled with more authority. This is simulated in the demo, but a real change should be made deliberately.",
    confirmDestructiveBody:
      "Without confirmation, destructive actions would run immediately. This is simulated in the demo.",
    confirmAction: "Apply the change",
    save: "Save advanced options",
    saved: "Advanced options saved (simulated).",
  },
};
