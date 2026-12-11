import { describe, it, expect, vi } from "vitest";
import { parseHTML } from "linkedom";
import { withThoughts } from "../extension/src/sync.ts";
import { renderPanel, type PanelState } from "../extension/src/ui.ts";

const note = "---\nurl_hash: abc\n---\n\n# T\n\nSum.\n\n[Read the original](https://n.example/a)\n";

describe("withThoughts (updating a note already in the vault)", () => {
  it("adds the section just before the Read the original link", () => {
    expect(withThoughts(note, "Mine.")).toBe("---\nurl_hash: abc\n---\n\n# T\n\nSum.\n\n## My thoughts\n\nMine.\n\n[Read the original](https://n.example/a)\n");
  });
  it("replaces an earlier My thoughts section, and removes it when emptied", () => {
    const once = withThoughts(note, "Old.");
    expect(withThoughts(once, "New.")).toBe(withThoughts(note, "New."));
    expect(withThoughts(once, "  ")).toBe(note);
  });
});

function root() {
  const { document } = parseHTML("<!doctype html><html><body><div id=r></div></body></html>");
  return document.getElementById("r") as unknown as HTMLElement;
}
const ready = (extra: Partial<PanelState> = {}): PanelState => ({
  status: "ready",
  article: { url: "https://n.example/a", title: "T", text: "" },
  result: { summary_md: "Sum.", model: "m", fell_back: false },
  saved: "yes",
  ...extra,
});

describe("My thoughts box", () => {
  it("sits below the Explain box and keeps what was written", () => {
    const r = root();
    renderPanel(r, ready({ thoughts: "So far <b>so</b> good" }), { summarise() {}, save() {}, openSettings() {}, explain() {}, setThoughts() {} });
    const html = r.innerHTML;
    expect(html.indexOf("form class=\"ex\"")).toBeLessThan(html.indexOf("class=\"thoughts\""));
    const ta = r.querySelector<HTMLTextAreaElement>("textarea.thoughts")!;
    expect(ta.value).toBe("So far <b>so</b> good");
    expect(r.querySelector(".thoughts b")).toBeNull();
  });
  it("reports edits and lets a saved note be saved again", () => {
    const r = root();
    const setThoughts = vi.fn();
    renderPanel(r, ready(), { summarise() {}, save() {}, openSettings() {}, setThoughts });
    const save = r.querySelector<HTMLButtonElement>('[data-act="save"]')!;
    expect(save.disabled).toBe(true);
    const ta = r.querySelector<HTMLTextAreaElement>("textarea.thoughts")!;
    ta.value = "New idea";
    ta.dispatchEvent(new (r.ownerDocument.defaultView as any).Event("input"));
    expect(setThoughts).toHaveBeenCalledWith("New idea");
    expect(save.disabled).toBe(false);
    expect(save.textContent).toBe("Save thoughts to note");
  });
});
