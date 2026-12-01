import { describe, it, expect } from "vitest";
import { parseHTML } from "linkedom";
import { PANEL_CSS, renderPanel, type PanelState } from "../extension/src/ui.ts";

const noop = { summarise() {}, save() {}, openSettings() {} };
const ready = (saved: PanelState["saved"] = "no"): PanelState => ({
  status: "ready",
  article: { url: "https://n.example/a", title: "Budget agreed", text: "", source: "The Daily" },
  result: { summary_md: "First point.\n\n- one\n- two", model: "gemini", fell_back: false },
  saved,
});

function root() {
  const { document } = parseHTML("<!doctype html><html><body><div id=r></div></body></html>");
  return document.getElementById("r") as unknown as HTMLElement;
}

describe("panel animations", () => {
  it("animates a view in only when the panel moves to a new state", () => {
    const r = root();
    renderPanel(r, { status: "loading" }, noop);
    expect(r.querySelector(".view")!.classList.contains("enter")).toBe(true);
    renderPanel(r, ready(), noop);
    expect(r.querySelector(".view")!.classList.contains("enter")).toBe(true);
    // Saving re-draws the same summary: it must not slide in again.
    renderPanel(r, ready("saving"), noop);
    expect(r.querySelector(".view")!.classList.contains("enter")).toBe(false);
  });

  it("reveals the summary's paragraphs and list items one after another", () => {
    const r = root();
    renderPanel(r, ready(), noop);
    const items = [...r.querySelectorAll<HTMLElement>(".body > *, .body li")];
    expect(items.length).toBeGreaterThan(1);
    const delays = items.map((el) => el.style.getPropertyValue("--i"));
    expect(delays).toEqual(items.map((_, i) => String(i)));
  });

  it("gives the Saved button a small confirmation only at the moment it's saved", () => {
    const r = root();
    renderPanel(r, ready("saving"), noop);
    renderPanel(r, ready("yes"), noop);
    expect(r.querySelector('[data-act="save"]')!.classList.contains("done")).toBe(true);
    renderPanel(r, ready("yes"), noop);
    expect(r.querySelector('[data-act="save"]')!.classList.contains("done")).toBe(false);
  });

  it("shows a calm placeholder while loading instead of a spinner", () => {
    const r = root();
    renderPanel(r, { status: "loading" }, noop);
    expect(r.querySelectorAll(".skel").length).toBeGreaterThan(0);
  });

  it("turns all motion off for people who ask their system for less motion", () => {
    expect(PANEL_CSS).toMatch(/prefers-reduced-motion:\s*reduce/);
  });
});
