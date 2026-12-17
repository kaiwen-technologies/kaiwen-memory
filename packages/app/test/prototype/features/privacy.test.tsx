import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "../../helpers";
import { renderPrototype } from "../helpers";

async function open(path = "/app/privacy") {
  const view = renderPrototype({ path });
  await screen.findByRole("heading", { level: 1 });
  return view;
}
const tab = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(await screen.findByRole("tab", { name }));
const panel = (name = "Visibility and sharing") =>
  within(screen.getByRole("tabpanel", { name }));

describe("privacy screen", () => {
  beforeAll(async () => {
    await import("../../../src/prototype/features/privacy/Page");
  }, 60_000);

  it("explains visibility labels and the sharing policy semantics", async () => {
    await open();
    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy and access" }),
    ).toBeInTheDocument();
    const p = panel();
    expect(p.getByText("Local only")).toBeInTheDocument();
    expect(p.getByText("SHARING_POLICY_UNKNOWN")).toBeInTheDocument();
    expect(p.getByText("FORBIDDEN")).toBeInTheDocument();
    expect(p.getByText(/fails closed/)).toBeInTheDocument();
  });

  it("summarises permissions per principal from the fixtures", async () => {
    const user = userEvent.setup();
    await open();
    await tab(user, "Permissions");
    const table = await screen.findByRole("table", {
      name: "Permissions per principal",
    });
    expect(
      within(table).getByRole("columnheader", { name: "Principal" }),
    ).toBeInTheDocument();
    expect(within(table).getByText("Demo Owner")).toBeInTheDocument();
    expect(within(table).getByText(/Administrator/)).toBeInTheDocument();
    expect(within(table).getByText("Claude Code (demo)")).toBeInTheDocument();
  });

  it("lists consents read-only with every change action disabled and explained", async () => {
    const user = userEvent.setup();
    await open();
    await tab(user, "Consent");
    const table = await screen.findByRole("table", {
      name: "Consents per conversation",
    });
    const buttons = within(table).getAllByRole("button", { name: "Revoke" });
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) expect(b).toBeDisabled();
    expect(
      screen.getByText("Consent cannot be changed here"),
    ).toBeInTheDocument();
  });

  it("explains redaction limits and data handling", async () => {
    const user = userEvent.setup();
    await open();
    await tab(user, "Redaction and data handling");
    const p = panel("Redaction and data handling");
    expect(p.getByText("What redaction does not do")).toBeInTheDocument();
    expect(p.getByText("Discard semantics")).toBeInTheDocument();
    expect(
      p.getByRole("heading", { level: 2, name: "Data-handling guidance" }),
    ).toBeInTheDocument();
  });

  it("shows a restricted state without hidden data for principals and consents", async () => {
    const user = userEvent.setup();
    await open("/app/privacy?scenario=restricted");
    await tab(user, "Permissions");
    expect(
      await panel("Permissions").findByText("Access restricted"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Demo Owner")).not.toBeInTheDocument();
    await tab(user, "Consent");
    expect(
      await panel("Consent").findByText("Access restricted"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows an unavailable state when disconnected", async () => {
    const user = userEvent.setup();
    await open("/app/privacy?scenario=disconnected");
    await tab(user, "Consent");
    expect(
      await panel("Consent").findByText("The demo daemon is unreachable"),
    ).toBeInTheDocument();
  });

  it("renders the title in Turkish", async () => {
    renderPrototype({
      path: "/app/privacy",
      adapterOptions: { systemTheme: "light", systemLocale: "tr" },
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Gizlilik ve erişim",
      }),
    ).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const user = userEvent.setup();
    await open();
    await expectNoA11yViolations();
    await tab(user, "Permissions");
    await screen.findByRole("table");
    await expectNoA11yViolations();
    await tab(user, "Consent");
    await screen.findByRole("table", { name: "Consents per conversation" });
    await expectNoA11yViolations();
  });
});
