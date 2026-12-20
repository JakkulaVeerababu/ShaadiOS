import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AddGuestForm, MemberEditor } from "./GuestEditor";
import { SplitDialog } from "./GuestPanel";
import { pairParts } from "./logic";
import type { Guest } from "./types";

afterEach(cleanup);

const guest: Guest = {
  id: "G01", label: "Mira", groupId: "FAMILY", confirmed: true, table: "T01",
  locked: false, needsWarmth: false, needsWheelchair: false, prefersWarmth: false,
};

function editor(member: Guest, onCommand = vi.fn(async () => false)) {
  return <MemberEditor guest={member} guests={[member]} names={{}} pairs={[]}
    busy={false} onCommand={onCommand} onClose={vi.fn()} />;
}

it("applies newer guest needs after a reverted edit and saves only outstanding local changes", () => {
  const save = vi.fn(async () => false);
  const { rerender } = render(editor(guest, save));
  const wheel = screen.getByLabelText("Requires a wheelchair place") as HTMLInputElement;
  fireEvent.click(wheel);
  fireEvent.click(wheel);
  fireEvent.change(screen.getByLabelText("Guest name"), { target: { value: "Meera" } });
  rerender(editor({ ...guest, needsWheelchair: true }, save));
  expect(wheel.checked).toBe(true);
  fireEvent.click(screen.getByLabelText("Requires warmth"));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(save).toHaveBeenCalledWith({ type: "updateGuest", guestId: guest.id,
    label: "Meera", needsWarmth: true });
});

it("retires a pending preference when another organiser saves it, then follows later changes", () => {
  const { rerender } = render(editor(guest));
  const pref = screen.getByLabelText(/Prefers warmth/) as HTMLInputElement;
  fireEvent.click(pref);
  rerender(editor({ ...guest, prefersWarmth: true }));
  rerender(editor({ ...guest, needsWarmth: true }));
  expect(pref.disabled).toBe(true);
  rerender(editor(guest));
  expect(pref.checked).toBe(false);
  expect((screen.getByRole("button", { name: "Save needs" }) as HTMLButtonElement).disabled).toBe(true);
});

it.each([false, true])("saves optional warmth on walk-ins unless warmth is required (%s)", (required) => {
  const save = vi.fn(async () => false);
  render(<AddGuestForm groupId={guest.groupId} names={{}} busy={false} onCommand={save} onDone={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Priya" } });
  const pref = screen.getByLabelText(/Prefers warmth/) as HTMLInputElement;
  fireEvent.click(pref);
  if (required) fireEvent.click(screen.getByLabelText("Requires warmth"));
  expect(pref.disabled).toBe(required);
  expect(pref.checked).toBe(!required);
  fireEvent.click(screen.getByRole("button", { name: "Add guest" }));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    type: "addGuest", groupId: guest.groupId, needsWarmth: required, prefersWarmth: !required,
  }));
});

it.each([3, 4, 5])("describes a %i-person split accurately and requires permission", size => {
  const ids = Array.from({ length: size }, (_, i) => "G" + i);
  const onConfirm = vi.fn();
  render(<SplitDialog groupId="FAMILY" parts={pairParts(ids)} labels={{}} onCancel={vi.fn()} onConfirm={onConfirm} />);
  expect(screen.getByRole("dialog").textContent).toContain(size % 2 ? "in smaller groups?" : "in pairs?");
  expect(screen.getAllByText(/^Pair [0-9]+$/)).toHaveLength(Math.floor(size / 2));
  if (size % 2) expect(screen.getByText("One guest").parentElement?.textContent).toContain(ids[size - 1]);
  else expect(screen.queryByText("One guest")).toBeNull();
  const save = screen.getByRole("button", { name: "Save split" }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(save);
  expect(onConfirm).toHaveBeenCalledOnce();
});
