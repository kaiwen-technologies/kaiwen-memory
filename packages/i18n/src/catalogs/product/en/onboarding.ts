/** Product prototype strings: onboarding. Owned by the onboarding feature. */
export const onboardingEn = {
  title: "Welcome",
  description:
    "A guided tour of the demo: what Kaiwen Memory remembers, and where.",
  stepper: "Tour steps",
  progress: "Step {{current}} of {{total}}",
  back: "Back",
  next: "Next",
  skip: "Skip the tour",
  finish: "Open the overview",
  steps: {
    welcome: {
      short: "Welcome",
      title: "Welcome to Kaiwen Memory",
      description:
        "This short tour explains what you are looking at. It takes about a minute.",
      points: {
        one: "This is an interactive demo of the application, running on made-up data.",
        two: "You can click through every screen, change things and break nothing.",
        three: "Nothing you do here is kept: reloading the page starts over.",
      },
    },
    intro: {
      short: "Introduction",
      title: "Local-first memory for AI agents",
      description: "What the product is for.",
      points: {
        memory:
          "Kaiwen Memory keeps what your AI tools learn about your work: decisions, preferences, findings and notes, each with its history.",
        agents:
          "Agents such as coding assistants can read relevant memory before they start and write new memory as they go.",
        control:
          "You stay in charge: every change is recorded, can be reviewed and can be undone, and every record says where it came from.",
      },
    },
    preferences: {
      short: "Preferences",
      title: "Language and theme",
      description:
        "Choose how the application looks and which language it speaks.",
      note: "These two choices are the only things this demo remembers on this device. They apply to the whole application immediately.",
    },
    workspace: {
      short: "Workspace",
      title: "Choose a demo workspace",
      description:
        "A workspace holds the memory of one body of work. Pick one to start with.",
      legend: "Demo workspace",
      created: "Created {{date}}",
      note: "Choosing a workspace switches the whole demo to it, exactly as the workspace selector in the header does. You can change it at any time.",
    },
    localFirst: {
      short: "Local-first",
      title: "How local-first works",
      description: "Where your memory lives and why that matters.",
      points: {
        device:
          "The product stores memory in a vault on your own device, not on a server run by someone else.",
        offline:
          "It works without an internet connection, and it never needs one to read or write memory.",
        noAccount:
          "There is no account to create and no service to sign in to.",
        export: "Your memory can be backed up and exported, so it stays yours.",
      },
    },
    privacy: {
      short: "Privacy",
      title: "Connection and privacy",
      description: "What this demo does and does not do.",
      points: {
        demo: "This is a demo environment. Every number, name and memory you see is synthetic.",
        daemon:
          "There is no daemon running: this page does not start or connect to any program.",
        device:
          "Nothing leaves your device. The demo makes no network requests for data and sends no telemetry.",
        credentials:
          "It asks for no password, key or token and has none to protect.",
        vault:
          "It creates no vault and writes no file. Closing the page discards everything except your language and theme.",
      },
    },
    finish: {
      short: "Finish",
      title: "You are ready",
      description: "Your choices for this session.",
      body: "Open the overview to see a summary of the workspace you picked. You can come back to this tour from the address /app/welcome.",
      workspace: "Workspace",
    },
  },
};
