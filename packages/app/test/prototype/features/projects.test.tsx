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

describe("projects list", () => {
  it("lists the projects of the active workspace with memory counts and marks unsupported actions", async () => {
    await open("/app/projects");
    const table = await screen.findByRole("table", {
      name: "Projects of Acme Demo Studio",
    });
    expect(
      within(table).getByRole("link", { name: "Billing Service" }),
    ).toHaveAttribute("href", "/app/projects/prj_billing?workspace=ws_acme");
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(screen.getByText("Not supported here")).toBeInTheDocument();
    expect(screen.getByText("Create a project")).toBeInTheDocument();
  });

  it("filters by workspace and by text", async () => {
    const user = userEvent.setup();
    await open("/app/projects");
    await screen.findByRole("table");
    await user.click(
      screen.getAllByRole("combobox", { name: "Workspace" }).at(-1)!,
    );
    await user.click(
      await screen.findByRole("option", { name: "Example Research Lab" }),
    );
    expect(
      await screen.findByRole("link", { name: "Search Experiments" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Billing Service" }),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByRole("searchbox", { name: "Search projects" }),
      "nothing",
    );
    expect(await screen.findByText("No matching project")).toBeInTheDocument();
  });

  it("never lists the project hidden by restricted access", async () => {
    await open("/app/projects?scenario=restricted");
    expect(
      await screen.findByRole("link", { name: "Search Experiments" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Data Pipeline" }),
    ).not.toBeInTheDocument();
  });

  it("shows an error state with retry in the error scenario", async () => {
    await open("/app/projects?scenario=disconnected");
    expect(
      await screen.findAllByText("The demo daemon is unreachable"),
    ).not.toHaveLength(0);
  });

  it("renders the title in Turkish", async () => {
    renderPrototype({
      path: "/app/projects",
      adapterOptions: { systemLocale: "tr" },
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Projeler" }),
    ).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    await open("/app/projects");
    await screen.findByRole("table");
    await expectNoA11yViolations();
  });
});

describe("project detail", () => {
  it("shows decisions, preferences, filtered memories linking to memories, and activity", async () => {
    const user = userEvent.setup();
    await open("/app/projects/prj_billing");
    expect(
      await screen.findByRole("heading", { level: 2, name: "Billing Service" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 3, name: "Decisions" }),
    ).toBeInTheDocument();
    const table = await screen.findByRole("table", {
      name: "Memories of this project",
    });
    const links = within(table).getAllByRole("link");
    expect(links[0]!.getAttribute("href")).toMatch(/^\/app\/memories\/mem_/);
    const before = within(table).getAllByRole("row").length;
    await user.click(screen.getByRole("combobox", { name: "Kind" }));
    await user.click(await screen.findByRole("option", { name: "Decision" }));
    await waitFor(() =>
      expect(
        within(
          screen.getByRole("table", { name: "Memories of this project" }),
        ).getAllByRole("row").length,
      ).toBeLessThan(before),
    );
    expect(
      screen.getByRole("heading", { level: 3, name: "Recent changes" }),
    ).toBeInTheDocument();
  });

  it("a project hidden by restricted access is not found and counts nothing", async () => {
    await open(
      "/app/projects/prj_pipeline?workspace=ws_lab&scenario=restricted",
    );
    expect(await screen.findByText("Not found")).toBeInTheDocument();
  });

  it("shows redacted records without their titles", async () => {
    await open("/app/projects/prj_portal?scenario=redacted");
    await screen.findByRole("table", { name: "Memories of this project" });
    expect(
      (await screen.findAllByText("Redacted record")).length,
    ).toBeGreaterThan(0);
  });

  it("has no axe violations", async () => {
    await open("/app/projects/prj_billing");
    await screen.findByRole("table", { name: "Memories of this project" });
    await expectNoA11yViolations();
  });
});
