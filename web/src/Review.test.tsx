import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Review } from "./Review";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function fillReport() {
  fireEvent.click(screen.getByText("Private review for wedding professionals"));
  for (const select of screen.getAllByRole("combobox")) {
    fireEvent.change(select, { target: { value: (select as HTMLSelectElement).options[1].value } });
  }
  fireEvent.change(screen.getByLabelText(/What would you change first/), { target: { value: "Bigger labels" } });
  return screen.getByRole("button", { name: "Download private review" }) as HTMLButtonElement;
}

it("keeps private review details out of the GitHub link and clipboard preview", () => {
  render(<Review/>);
  const download = fillReport();
  const draft = (screen.getByLabelText("Feedback preview") as HTMLTextAreaElement).value;
  const github = screen.getByRole("link", { name: "Open GitHub draft" }) as HTMLAnchorElement;
  expect(new URL(github.href).searchParams.get("body")).toBe(draft);
  expect(draft).not.toMatch(/Bigger labels|Phone|Very hard/);
  expect(download.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/I have managed/));
  expect(download.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/If I share/));
  expect(download.disabled).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Start" }));
  expect(download.disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  expect(download.disabled).toBe(false);
  fireEvent.click(screen.getByLabelText(/If I share/));
  expect(download.disabled).toBe(true);
});

it("drops private answers and consent when switching tracks", () => {
  render(<Review/>);
  fillReport();
  screen.getAllByRole("checkbox").forEach(box => fireEvent.click(box));
  fireEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
  expect(screen.queryByText("Private review for wedding professionals")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Wedding planner" }));
  fireEvent.click(screen.getByText("Private review for wedding professionals"));
  expect(screen.queryByDisplayValue("Bigger labels")).toBeNull();
  expect(screen.getAllByRole("checkbox", { checked: false })).toHaveLength(2);
  expect(screen.queryByLabelText("Feedback preview")).toBeNull();
});
