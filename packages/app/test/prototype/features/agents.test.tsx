import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "../../helpers";
import { renderPrototype } from "../helpers";

async function open(
  path: string,
  options: Parameters<typeof renderPrototype>[0] = {},
) {
  const view = renderPrototype({ ...options, path });
  await screen.findByRole("heading", { level: 1 });
  return view;
}

describe("agents list", () => {
  it("lists every agent with its integration status and says none is runtime-verified", async () => {
    await open("/app/agents");
    const table = await screen.findByRole("table", {
      name: /Agents, their integration status/,
    });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(
      within(table).getByRole("link", { name: "Claude Code" }),
    ).toHaveAttribute("href", "/app/agents/agt_claude");
    expect(within(table).getAllByText("Not verified")).toHaveLength(3);
    expect(within(table).getAllByText("Supported")).toHaveLength(2);
    expect(within(table).getByText("Planned")).toBeInTheDocument();
    expect(
      screen.getByText("No integration is runtime-verified"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Connection states are simulated in memory/),
    ).toBeInTheDocument();
  });

  it("shows a restricted state without any agent names in the restricted scenario", async () => {
    await open("/app/agents?scenario=restricted");
    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
    expect(screen.queryByText("Claude Code")).not.toBeInTheDocument();
  });

  it("shows a simulated outage, not an empty list, when disconnected", async () => {
    await open("/app/agents?scenario=disconnected");
    expect(
      await screen.findByText("The demo daemon is unreachable"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("renders the page title in Turkish", async () => {
    renderPrototype({
      path: "/app/agents",
      adapterOptions: { systemLocale: "tr" },
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Ajanlar" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Hiçbir entegrasyon çalışma zamanında doğrulanmadı",
      ),
    ).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    await open("/app/agents");
    await screen.findByRole("table");
    await expectNoA11yViolations();
  });
});

describe("agent detail", () => {
  it("toggles the simulated connection through the handler and announces it", async () => {
    const user = userEvent.setup();
    await open("/app/agents/agt_claude");
    const toggle = await screen.findByRole("switch", {
      name: "Simulated connection",
    });
    expect(toggle).toBeChecked();
    expect(
      screen.getByText(/does not install, configure or start anything/),
    ).toBeInTheDocument();
    await user.click(toggle);
    await waitFor(() =>
      expect(
        screen.getByRole("switch", { name: "Simulated connection" }),
      ).not.toBeChecked(),
    );
    expect(
      await screen.findByText("Claude Code is now disconnected (simulated)"),
    ).toBeInTheDocument();
  });

  it("shows the synthetic permission summary per workspace", async () => {
    await open("/app/agents/agt_claude");
    const table = await screen.findByRole("table", {
      name: /Permissions of this agent per workspace/,
    });
    const lab = within(table).getByRole("row", {
      name: /Example Research Lab/,
    });
    expect(within(lab).getAllByText("Allowed")).toHaveLength(1);
    expect(within(lab).getAllByText("Not allowed")).toHaveLength(2);
  });

  it("shows the documented CLI steps as text, never as an action, and a copy button", async () => {
    await open("/app/agents/agt_claude");
    expect(await screen.findByText("Instructions only")).toBeInTheDocument();
    await waitFor(() =>
      expect(document.body.textContent).toContain(
        "kaiwen-memory connect claude-code --project-dir <PROJECT_DIR> --dry-run",
      ),
    );
    expect(
      screen.getByRole("button", { name: "Copy the commands" }),
    ).toBeInTheDocument();
    expect(screen.getByText("SessionStart")).toBeInTheDocument();
  });

  it("a planned integration cannot be connected and has no command", async () => {
    await open("/app/agents/agt_antigravity");
    const toggle = await screen.findByRole("switch", {
      name: "Simulated connection",
    });
    expect(toggle).toHaveAttribute("aria-disabled", "true");
    expect(toggle).not.toBeChecked();
    expect(
      screen.getByText(
        /This integration is planned\. There is no documented connection command yet/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Copy the commands" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("No workspace access")).toBeInTheDocument();
  });

  it("an unknown agent is the same not-found answer as a hidden one", async () => {
    await open("/app/agents/agt_missing");
    expect(await screen.findByText("Not found")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    await open("/app/agents/agt_claude");
    await screen.findByRole("switch", { name: "Simulated connection" });
    await screen.findByText("Instructions only");
    await expectNoA11yViolations();
  });
});
