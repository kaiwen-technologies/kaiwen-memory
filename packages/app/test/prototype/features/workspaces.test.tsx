import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "../../helpers";
import { renderPrototype } from "../helpers";

async function open(path: string) {
  const view = renderPrototype({ path });
  await screen.findByRole("heading", { level: 1 });
  return view;
}

describe("workspaces list", () => {
  it("lists the workspaces, marks the active one and filters by search", async () => {
    const user = userEvent.setup();
    await open("/app/workspaces");
    const table = await screen.findByRole("table", { name: "Workspaces" });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(within(table).getByText("Active")).toBeInTheDocument();
    await user.type(
      screen.getByRole("searchbox", { name: "Search workspaces" }),
      "sandbox",
    );
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
      2,
    );
    expect(
      screen.getByRole("link", { name: "Sandbox Personal" }),
    ).toBeInTheDocument();
    await user.clear(
      screen.getByRole("searchbox", { name: "Search workspaces" }),
    );
    await user.type(
      screen.getByRole("searchbox", { name: "Search workspaces" }),
      "zzz",
    );
    expect(
      await screen.findByText("No matching workspace"),
    ).toBeInTheDocument();
  });

  it("selecting a workspace as active switches the shell workspace", async () => {
    const user = userEvent.setup();
    await open("/app/workspaces");
    await user.click(
      await screen.findByRole("button", {
        name: "Select Example Research Lab as active",
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", { name: "Workspace" }),
      ).toHaveTextContent("Example Research Lab"),
    );
    expect(
      await screen.findByText(
        "Example Research Lab is now the active workspace",
      ),
    ).toBeInTheDocument();
  });

  it("validates the simulated create form, then adds a simulated workspace that cannot be activated", async () => {
    const user = userEvent.setup();
    await open("/app/workspaces");
    await user.click(
      await screen.findByRole("button", { name: "New workspace (simulated)" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/Simulated: the result is kept in memory/),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Create (simulated)" }),
    );
    expect(
      await within(dialog).findByText("Enter a name."),
    ).toBeInTheDocument();
    await user.type(
      within(dialog).getByRole("textbox", { name: /Name/ }),
      "acme demo studio",
    );
    expect(
      await within(dialog).findByText(
        "Another workspace already has this name.",
      ),
    ).toBeInTheDocument();
    await user.clear(within(dialog).getByRole("textbox", { name: /Name/ }));
    await user.type(
      within(dialog).getByRole("textbox", { name: /Name/ }),
      "Scratch Pad",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Create (simulated)" }),
    );
    expect(
      await screen.findByText("Workspace Scratch Pad created (simulated)"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    const row = screen.getByRole("row", { name: /Scratch Pad/ });
    expect(within(row).getByText("Simulated")).toBeInTheDocument();
    expect(
      within(row).getByRole("button", { name: "Select Scratch Pad as active" }),
    ).toBeDisabled();
  });

  it("edits a workspace name in simulation only", async () => {
    const user = userEvent.setup();
    await open("/app/workspaces");
    await user.click(
      await screen.findByRole("button", {
        name: "Edit Sandbox Personal (simulated)",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: /Name/ });
    await user.clear(name);
    await user.type(name, "Renamed Sandbox");
    await user.click(
      within(dialog).getByRole("button", { name: "Save (simulated)" }),
    );
    expect(
      await screen.findByRole("link", { name: "Renamed Sandbox" }),
    ).toBeInTheDocument();
  });

  it("shows only the visible workspace when access is restricted", async () => {
    await open("/app/workspaces?scenario=restricted");
    await screen.findByRole("table", { name: "Workspaces" });
    expect(
      screen.getByRole("link", { name: "Example Research Lab" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Acme Demo Studio" }),
    ).not.toBeInTheDocument();
  });

  it("shows a simulated outage when disconnected", async () => {
    await open("/app/workspaces?scenario=disconnected");
    expect(
      await screen.findByText("The demo daemon is unreachable"),
    ).toBeInTheDocument();
  });

  it("renders the title in Turkish", async () => {
    renderPrototype({
      path: "/app/workspaces",
      adapterOptions: { systemLocale: "tr" },
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Çalışma alanları",
      }),
    ).toBeInTheDocument();
  });

  it("has no axe violations, with and without the dialog open", async () => {
    const user = userEvent.setup();
    await open("/app/workspaces");
    await screen.findByRole("table");
    await expectNoA11yViolations();
    await user.click(
      screen.getByRole("button", { name: "New workspace (simulated)" }),
    );
    await screen.findByRole("dialog");
    await expectNoA11yViolations();
  });
});

describe("workspace detail", () => {
  it("shows metadata, projects, memory counts and principals", async () => {
    await open("/app/workspaces/ws_acme");
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Acme Demo Studio",
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "Billing Service" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("table", { name: "Memories by kind" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("table", { name: "Memories by project" }),
    ).toBeInTheDocument();
    expect((await screen.findAllByText("Demo Owner")).length).toBeGreaterThan(
      0,
    );
  });

  it("a workspace hidden by restricted access is the same not-found answer", async () => {
    await open("/app/workspaces/ws_acme?scenario=restricted");
    expect(await screen.findByText("Not found")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 2, name: "Acme Demo Studio" }),
    ).not.toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    await open("/app/workspaces/ws_acme");
    await screen.findByRole("table", { name: "Memories by kind" });
    await expectNoA11yViolations();
  });
});
