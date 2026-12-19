import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "../../helpers";
import { renderPrototype } from "../helpers";

async function open(
  path = "/app/welcome",
  options: Parameters<typeof renderPrototype>[0] = {},
) {
  const view = renderPrototype({ ...options, path });
  await screen.findByRole("heading", {
    level: 1,
    name: /Welcome|Hoş geldiniz/,
  });
  return view;
}

const next = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Next" }));

describe("onboarding tour", () => {
  it("walks through every step with a progress indicator and ends at the overview", async () => {
    const user = userEvent.setup();
    const { router } = await open();
    expect(screen.getByText("Step 1 of 7")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
    const titles = [
      "Welcome to Kaiwen Memory",
      "Local-first memory for AI agents",
      "Language and theme",
      "Choose a demo workspace",
      "How local-first works",
      "Connection and privacy",
      "You are ready",
    ];
    for (let i = 0; i < titles.length; i++) {
      expect(
        screen.getByRole("heading", { level: 2, name: titles[i] }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("listitem", { current: "step" }),
      ).toBeInTheDocument();
      expect(screen.getAllByText(`Step ${i + 1} of 7`).length).toBeGreaterThan(
        0,
      );
      if (i < titles.length - 1) await next(user);
    }
    await user.click(screen.getByRole("button", { name: "Open the overview" }));
    expect(router.state.location.pathname).toBe("/app");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  it("moves focus to the new step heading and can go back", async () => {
    const user = userEvent.setup();
    await open();
    await next(user);
    await waitFor(() =>
      expect(
        screen.getByRole("heading", {
          level: 2,
          name: "Local-first memory for AI agents",
        }),
      ).toHaveFocus(),
    );
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Welcome to Kaiwen Memory",
      }),
    ).toBeInTheDocument();
  });

  it("the language choice uses the real appearance state and switches the page to Turkish", async () => {
    const user = userEvent.setup();
    await open();
    await next(user);
    await next(user);
    const own = screen
      .getAllByRole("combobox", { name: "Language" })
      .find((el) => el.id === "onb-locale");
    await user.click(own!);
    await user.click(await screen.findByRole("option", { name: "Türkçe" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Dil ve tema" }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("tr");
    expect(
      screen.getByRole("heading", { level: 1, name: "Hoş geldiniz" }),
    ).toBeInTheDocument();
  });

  it("selecting the demo workspace switches the shell workspace", async () => {
    const user = userEvent.setup();
    await open();
    for (let i = 0; i < 3; i++) await next(user);
    const group = await screen.findByRole("radiogroup", {
      name: "Demo workspace",
    });
    await user.click(
      within(group).getByRole("radio", { name: /Example Research Lab/ }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", { name: "Workspace" }),
      ).toHaveTextContent("Example Research Lab"),
    );
    for (let i = 0; i < 3; i++) await next(user);
    expect(
      screen.getByText("Example Research Lab", { selector: "dd" }),
    ).toBeInTheDocument();
  });

  it("states plainly: demo, no daemon, nothing leaves the device, no credentials, no vault", async () => {
    const user = userEvent.setup();
    await open();
    for (let i = 0; i < 5; i++) await next(user);
    expect(screen.getByText(/This is a demo environment/)).toBeInTheDocument();
    expect(screen.getByText(/There is no daemon running/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing leaves your device/)).toBeInTheDocument();
    expect(
      screen.getByText(/asks for no password, key or token/),
    ).toBeInTheDocument();
    expect(screen.getByText(/creates no vault/)).toBeInTheDocument();
    expect(document.querySelector("input[type=password]")).toBeNull();
  });

  it("lets the visitor skip the tour", async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(screen.getByRole("link", { name: "Skip the tour" }));
    expect(router.state.location.pathname).toBe("/app");
  });

  it("shows the workspace step in the restricted scenario with the one visible workspace only", async () => {
    const user = userEvent.setup();
    await open("/app/welcome?scenario=restricted");
    for (let i = 0; i < 3; i++) await next(user);
    const group = await screen.findByRole("radiogroup", {
      name: "Demo workspace",
    });
    expect(within(group).getAllByRole("radio")).toHaveLength(1);
    expect(
      within(group).getByRole("radio", { name: /Example Research Lab/ }),
    ).toBeInTheDocument();
  });

  it("shows the simulated outage on the workspace step when disconnected", async () => {
    const user = userEvent.setup();
    await open("/app/welcome?scenario=disconnected");
    for (let i = 0; i < 3; i++) await next(user);
    expect(
      await screen.findByText("The demo daemon is unreachable"),
    ).toBeInTheDocument();
  });

  it("renders in Turkish", async () => {
    renderPrototype({
      path: "/app/welcome",
      adapterOptions: { systemLocale: "tr" },
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Hoş geldiniz" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Adım 1 / 7")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "İleri" })).toBeInTheDocument();
  });

  it("has no axe violations on the first, preferences and workspace steps", async () => {
    const user = userEvent.setup();
    await open();
    await expectNoA11yViolations();
    await next(user);
    await next(user);
    await expectNoA11yViolations();
    await next(user);
    await screen.findByRole("radiogroup", { name: "Demo workspace" });
    await expectNoA11yViolations();
  });
});
