import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "../../helpers";
import { renderPrototype } from "../helpers";

async function open(path = "/app/settings") {
  const view = renderPrototype({ path });
  await screen.findByRole("heading", { level: 1 });
  return view;
}

const panel = (name = "Workspace") =>
  within(screen.getByRole("tabpanel", { name }));

async function tab(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("tab", { name }));
}

describe("settings screen", () => {
  // load the lazily imported page once, so the first test does not pay for the module transform
  beforeAll(async () => {
    await import("../../../src/prototype/features/settings/Page");
  }, 60_000);

  it("groups the settings in tabs and changes the theme through the existing appearance state", async () => {
    const user = userEvent.setup();
    await open();
    expect(
      screen.getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeInTheDocument();
    for (const name of [
      "Appearance",
      "Language",
      "Workspace",
      "Agents",
      "Connection",
      "Privacy",
      "Advanced",
    ])
      expect(screen.getByRole("tab", { name })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    await user.click(screen.getByRole("radio", { name: "Light" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("switches the language to Turkish and renders the title in Turkish", async () => {
    const user = userEvent.setup();
    await open();
    await tab(user, "Language");
    await user.click(screen.getByRole("radio", { name: "Türkçe" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Ayarlar" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Görünüm" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "English" }));
  });

  it("edits simulated workspace preferences, validates, and saves through the handler", async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await tab(user, "Workspace");
    const days = await screen.findByRole("textbox", {
      name: "Transcript retention (days)",
    });
    expect(panel().getByText("No unsaved changes.")).toBeInTheDocument();
    await user.clear(days);
    await user.type(days, "9999");
    expect(
      await screen.findByText("Enter a whole number of days from 1 to 365."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save preferences" }),
    ).toBeDisabled();
    await user.clear(days);
    await user.type(days, "45");
    expect(panel().getByText("You have unsaved changes.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() =>
      expect(panel().getByText("No unsaved changes.")).toBeInTheDocument(),
    );
    expect(days).toHaveValue("45");
    expect(router.state.location.pathname).toBe("/app/settings");
  });

  it("asks before leaving with unsaved preferences", async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await tab(user, "Workspace");
    await user.click(
      await screen.findByRole("switch", { name: "Capture session events" }),
    );
    await act(async () => {
      void router.navigate("/app/privacy");
    });
    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByText("Leave without saving?"),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Keep editing" }),
    );
    expect(router.state.location.pathname).toBe("/app/settings");
  });

  it("asks for confirmation before loosening an advanced safeguard", async () => {
    const user = userEvent.setup();
    await open();
    await tab(user, "Advanced");
    await user.click(
      await screen.findByRole("switch", {
        name: "Confirm destructive actions",
      }),
    );
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("switch", { name: "Confirm destructive actions" }),
    ).toBeChecked();
    expect(
      screen.getByText(
        "Simulated: these options do not change any real capture, trust or safety behaviour.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the bundled contract version and never a remote one", async () => {
    const user = userEvent.setup();
    await open();
    await tab(user, "Connection");
    expect(
      await screen.findByText(
        "Expected contract version (bundled with this build)",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Not available in the demo")).toBeInTheDocument();
    expect(screen.getByText(/^\d+\.\d+\.\d+$/)).toBeInTheDocument();
  });

  it("lists agents read-only and links to the agents and privacy screens", async () => {
    const user = userEvent.setup();
    await open();
    await tab(user, "Agents");
    expect(
      await screen.findByRole("list", { name: "Agents known to the demo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open the agents screen" }),
    ).toHaveAttribute("href", "/app/agents");
    await tab(user, "Privacy");
    expect(
      screen.getByRole("link", { name: "Open privacy and access" }),
    ).toHaveAttribute("href", "/app/privacy");
  });

  it("shows a restricted state for service preferences, but appearance still works", async () => {
    const user = userEvent.setup();
    await open("/app/settings?scenario=restricted");
    expect(screen.getByRole("radio", { name: "Dark" })).toBeInTheDocument();
    await tab(user, "Workspace");
    expect(await panel().findByText("Access restricted")).toBeInTheDocument();
  });

  it("shows an unavailable state, not empty preferences, when disconnected", async () => {
    const user = userEvent.setup();
    await open("/app/settings?scenario=disconnected");
    await tab(user, "Workspace");
    expect(
      await panel().findByText("The demo daemon is unreachable"),
    ).toBeInTheDocument();
    await tab(user, "Connection");
    expect(
      await screen.findByText(/Unavailable \(simulated outage\)/),
    ).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const user = userEvent.setup();
    await open();
    await expectNoA11yViolations();
    await tab(user, "Workspace");
    await screen.findByRole("switch", { name: "Capture session events" });
    await expectNoA11yViolations();
    await tab(user, "Connection");
    await expectNoA11yViolations();
  });
});
