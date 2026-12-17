import { describe, it, expect, vi } from "vitest";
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

describe("key points", () => {
  const withPoints = (): PanelState => ({
    ...ready(),
    result: { summary_md: "S.", model: "m", fell_back: false, highlights: ["First key sentence here.", "Second key sentence here.", "Third one the page lacks."] },
    highlighted: 2, foundIdx: [0, 1], highlightsOn: true,
  });

  it("lists the key points, linking only the ones found in the article", () => {
    const r = root();
    renderPanel(r, withPoints(), noop);
    expect([...r.querySelectorAll("[data-kp]")].map((a) => a.textContent)).toEqual(["First key sentence here.", "Second key sentence here."]);
    expect(r.querySelector(".kps li.missing")!.textContent).toBe("Third one the page lacks.");
    expect(r.querySelector(".hl-text")!.textContent).toContain("2 key passages highlighted");
  });

  it("hovering a point shows its sentence in the article after a short pause", () => {
    vi.useFakeTimers();
    const seen: [number, boolean][] = [];
    const r = root();
    renderPanel(r, withPoints(), { ...noop, focusPoint: (i: number, s: boolean) => seen.push([i, s]) });
    const link = r.querySelector('[data-kp="1"]')!;
    link.dispatchEvent(new (link.ownerDocument.defaultView as any).Event("mouseenter"));
    vi.advanceTimersByTime(100);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(seen).toEqual([[1, true]]);
    vi.useRealTimers();
  });

  it("moving the mouse straight past a point doesn't jump the page", () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const r = root();
    renderPanel(r, withPoints(), { ...noop, focusPoint: (i: number) => seen.push(i) });
    const link = r.querySelector('[data-kp="0"]')!;
    const Ev = (link.ownerDocument.defaultView as any).Event;
    link.dispatchEvent(new Ev("mouseenter"));
    vi.advanceTimersByTime(100);
    link.dispatchEvent(new Ev("mouseleave"));
    vi.advanceTimersByTime(500);
    expect(seen).toEqual([]);
    vi.useRealTimers();
  });

  it("offers to turn highlights back on when they're off", () => {
    const r = root();
    renderPanel(r, { ...withPoints(), highlightsOn: false }, noop);
    expect(r.querySelector('[data-act="hl-toggle"]')!.textContent).toBe("Show");
    expect(r.querySelector("[data-kp]")).toBeNull();
  });
});

describe("local summary progress", () => {
  it("shows what the local model is doing while it works", () => {
    const r = root();
    renderPanel(r, { status: "loading", progress: "Checking sentence 2 of 4" }, noop);
    expect(r.textContent).toContain("Checking sentence 2 of 4");
    renderPanel(r, { status: "loading" }, noop);
    expect(r.textContent).toContain("Reading and summarising");
  });
});
