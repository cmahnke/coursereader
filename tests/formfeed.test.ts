/* ==========================================================================
 * Continuous stationery tests
 * ========================================================================== */

import { beforeEach, describe, expect, it } from "vitest";

import {
  createCourseReaderFormFeed,
  createCourseReaderFormSheet,
  formSheet,
} from "../src/ts/formfeed.js";
import {
  FormFeedPresetRegistry,
  defaultFormFeedSettings,
  formFeedPresets,
} from "../src/ts/formfeed-presets.js";
import { createPlayground } from "../src/ts/playground.js";

function formDocument(id: string, markup: string): HTMLElement {
  const element = document.createElement("article");

  element.id = id;

  element.innerHTML = markup;

  document.body.append(element);

  return element;
}

describe("createCourseReaderFormFeed", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("wraps the source in the stationery structure", () => {
    const source = formDocument("ff-structure", "<p>Printed.</p>");

    const handle = createCourseReaderFormFeed(source);

    expect(handle.element.className).toBe("cr-formfeed");

    expect(handle.element.querySelector(".cr-formfeed-web")).not.toBeNull();

    expect(handle.element.querySelectorAll(".cr-formfeed-strip")).toHaveLength(
      2,
    );

    expect(
      handle.element.querySelectorAll(
        ".cr-formfeed-print, .cr-formfeed-ghost, .cr-formfeed-exposure, .cr-formfeed-fade",
      ),
    ).toHaveLength(4);

    expect(handle.element.querySelector(".cr-formfeed-body")).not.toBeNull();

    expect(handle.content).toBe(source);

    handle.destroy();
  });

  it("splits at hr markers into fan-fold segments", () => {
    const source = formDocument(
      "ff-split",
      "<p>One.</p><hr><p>Two.</p><hr><p>Three.</p>",
    );

    const handle = createCourseReaderFormFeed(source);

    const body = handle.element.querySelector(".cr-formfeed-body")!;

    expect(body.children).toHaveLength(3);

    expect(body.children[0]).toBe(source);

    expect(source.classList.contains("cr-formfeed-page")).toBe(true);

    expect(body.children[1]!.classList.contains("cr-formfeed-page")).toBe(true);

    expect(body.children[0]!.hasAttribute("data-perf")).toBe(false);

    expect(body.children[1]!.hasAttribute("data-perf")).toBe(true);

    expect(body.children[2]!.hasAttribute("data-perf")).toBe(true);

    handle.destroy();
  });

  it("marks the zigzag folds alternately", () => {
    const source = formDocument(
      "ff-fold",
      "<p>One.</p><hr><p>Two.</p><hr><p>Three.</p>",
    );

    const handle = createCourseReaderFormFeed(source);

    const body = handle.element.querySelector(".cr-formfeed-body")!;

    expect(body.children[0]!.getAttribute("data-fold")).toBe("down");

    expect(body.children[0]!.getAttribute("data-shade")).toBe("down");

    expect(body.children[1]!.getAttribute("data-fold")).toBe("up");

    expect(body.children[2]!.getAttribute("data-fold")).toBe("down");

    handle.destroy();
  });

  it("hides perforations and folds when disabled", () => {
    const source = formDocument("ff-no-perf", "<p>One.</p><hr><p>Two.</p>");

    const handle = createCourseReaderFormFeed(source, {
      overrides: {
        perforation: { enabled: false },
        fold: { depth: 0 },
      },
    });

    const body = handle.element.querySelector(".cr-formfeed-body")!;

    expect(body.children[1]!.hasAttribute("data-perf")).toBe(false);

    expect(body.children[1]!.hasAttribute("data-fold")).toBe(false);

    handle.destroy();
  });

  it("carries the variant on the pre-print layer", () => {
    const source = formDocument("ff-variant", "<p>Plain.</p>");

    const handle = createCourseReaderFormFeed(source);

    const print = handle.element.querySelector(".cr-formfeed-print")!;

    expect(print.getAttribute("data-variant")).toBe("plain");

    handle.update({ variant: "greenbar" });

    expect(print.getAttribute("data-variant")).toBe("greenbar");

    expect(handle.settings.variant).toBe("greenbar");

    handle.destroy();
  });

  it("disables the tractor margins", () => {
    const source = formDocument("ff-tractor", "<p>Feed.</p>");

    const handle = createCourseReaderFormFeed(source, {
      overrides: { tractor: { enabled: false } },
    });

    const strip = handle.element.querySelector(".cr-formfeed-strip")!;

    expect(strip.style.display).toBe("none");

    expect(handle.element.style.getPropertyValue("--ff-tractor-width")).toBe(
      "0px",
    );

    handle.destroy();
  });

  it("clips the margins raggedly when burst", () => {
    const source = formDocument("ff-burst", "<p>Burst.</p>");

    const handle = createCourseReaderFormFeed(source, {
      overrides: { tractor: { burst: 0.6 } },
    });

    for (const strip of handle.element.querySelectorAll(".cr-formfeed-strip")) {
      expect(strip.style.clipPath.startsWith("polygon(")).toBe(true);
    }

    handle.update({ tractor: { burst: 0 } });

    for (const strip of handle.element.querySelectorAll(".cr-formfeed-strip")) {
      expect(strip.style.clipPath).toBe("");
    }

    handle.destroy();
  });

  it("closes the burst clip along the outer edge", () => {
    const source = formDocument("ff-burst-corners", "<p>Burst.</p>");

    const handle = createCourseReaderFormFeed(source, {
      overrides: { tractor: { burst: 0.6 } },
    });

    /*
     * Every corner must belong to the polygon: the closing run
     * walks the straight outer edge, so the sprocket holes between
     * the tear line and the outer edge survive the burst. A
     * diagonal close would clip them away.
     */
    for (const strip of handle.element.querySelectorAll(".cr-formfeed-strip")) {
      const polygon = strip.style.clipPath;

      for (const corner of ["0% 0%", "100% 0%", "100% 100%", "0% 100%"]) {
        expect(polygon).toContain(corner);
      }
    }

    handle.destroy();
  });

  it("toggles the dot-matrix treatment", () => {
    const source = formDocument("ff-print", "<p>Print.</p>");

    const handle = createCourseReaderFormFeed(source);

    expect(handle.element.getAttribute("data-print")).toBe("dot");

    handle.update({ print: { dotMatrix: false } });

    expect(handle.element.hasAttribute("data-print")).toBe(false);

    handle.destroy();
  });

  it("spreads the printed ink", () => {
    const source = formDocument("ff-spread", "<p>Ink.</p>");

    const handle = createCourseReaderFormFeed(source);

    expect(handle.settings.print.spread).toBe(0.2);

    handle.update({ print: { spread: 0.6 } });

    expect(handle.settings.print.spread).toBe(0.6);

    handle.destroy();
  });

  it("styles the outer edges of the web", () => {
    const source = formDocument("ff-edges", "<p>One.</p><hr><p>Two.</p>");

    const handle = createCourseReaderFormFeed(source);

    const web = handle.element.querySelector(".cr-formfeed-web")!;

    const edgeOverlays = handle.element.querySelectorAll(".cr-formfeed-edge");

    expect(edgeOverlays).toHaveLength(2);

    expect(handle.element.getAttribute("data-edge-start")).toBe("clean");

    expect(handle.element.getAttribute("data-edge-end")).toBe("clean");

    expect(edgeOverlays[0]!.style.display).toBe("none");

    expect(web.style.clipPath).toBe("");

    handle.update({ edges: { start: "ripped", end: "perforated" } });

    expect(web.style.clipPath.startsWith("polygon(")).toBe(true);

    expect(edgeOverlays[0]!.style.display).toBe("none");

    expect(edgeOverlays[1]!.style.display).toBe("");

    handle.update({ edges: { start: "clean", end: "clean" } });

    expect(web.style.clipPath).toBe("");

    expect(edgeOverlays[1]!.style.display).toBe("none");

    handle.destroy();
  });

  it("clips the carbon ply with the same edge tear", () => {
    const source = formDocument("ff-edges-ply", "<p>Carbon.</p>");

    const handle = createCourseReaderFormFeed(source, {
      overrides: { carbon: { opacity: 0.4 } },
    });

    handle.update({ edges: { start: "ripped", end: "ripped" } });

    const web = handle.element.querySelector(".cr-formfeed-web")!;

    const ply = handle.element.querySelector(".cr-formfeed-ply")!;

    expect(ply.style.clipPath).toBe(web.style.clipPath);

    expect(ply.style.clipPath.startsWith("polygon(")).toBe(true);

    handle.destroy();
  });

  it("shows the second ply and ghost for carbon copies", () => {
    const source = formDocument("ff-carbon", "<p>Carbon.</p>");

    const handle = createCourseReaderFormFeed(source);

    const ply = handle.element.querySelector(".cr-formfeed-ply")!;

    expect(ply.style.visibility).toBe("hidden");

    handle.update({ carbon: { opacity: 0.4 } });

    expect(ply.style.visibility).toBe("visible");

    expect(
      Number(handle.element.style.getPropertyValue("--ff-carbon-ghost")),
    ).toBeGreaterThan(0);

    handle.destroy();
  });

  it("applies seeded feed jitter to the printed lines", () => {
    const source = formDocument(
      "ff-jitter",
      "<p>Line one.</p><p>Line two.</p>",
    );

    const handle = createCourseReaderFormFeed(source);

    const transformed = [...source.children].filter(
      (child) => child.style.transform !== "",
    );

    expect(transformed.length).toBeGreaterThan(0);

    handle.destroy();

    for (const child of source.children) {
      expect(child.style.transform).toBe("");
    }
  });

  it("resolves ranges deterministically from the seed", () => {
    const source = formDocument("ff-ranges", "<p>Ranges.</p>");

    const first = createCourseReaderFormFeed(source, {
      overrides: { tractor: { width: [30, 50] } },
      seed: "range-seed",
    });

    const width = first.settings.tractor.width;

    expect(width).toBeGreaterThanOrEqual(30);

    expect(width).toBeLessThanOrEqual(50);

    first.destroy();

    const second = createCourseReaderFormFeed(source, {
      overrides: { tractor: { width: [30, 50] } },
      seed: "range-seed",
    });

    expect(second.settings.tractor.width).toBe(width);

    second.destroy();
  });

  it("restores the original document on destroy", () => {
    const source = formDocument(
      "ff-restore",
      "<p>One.</p><hr><p>Two.</p><hr><p>Three.</p>",
    );

    const before = source.innerHTML;

    const handle = createCourseReaderFormFeed(source);

    handle.destroy();

    expect(source.innerHTML).toBe(before);

    expect(source.classList.contains("cr-formfeed-page")).toBe(false);

    expect(document.querySelectorAll(".cr-formfeed")).toHaveLength(0);

    expect(document.querySelectorAll(".cr-formfeed-page")).toHaveLength(0);
  });

  it("destroy is idempotent", () => {
    const source = formDocument("ff-idempotent", "<p>One.</p><hr><p>Two.</p>");

    const before = source.innerHTML;

    const handle = createCourseReaderFormFeed(source);

    handle.destroy();

    handle.destroy();

    expect(source.innerHTML).toBe(before);
  });

  it("throws for a missing or detached source", () => {
    expect(() => createCourseReaderFormFeed("#missing-printout")).toThrow(
      /source was not found/,
    );

    const detached = document.createElement("article");

    detached.innerHTML = "<p>Detached.</p>";

    expect(() => createCourseReaderFormFeed(detached)).toThrow(
      /must be attached/,
    );
  });

  it("accepts a custom preset registry", () => {
    const registry = new FormFeedPresetRegistry({
      "custom-listing": {
        variant: "ruled",
        fold: { depth: 0.9 },
      },
    });

    const source = formDocument("ff-custom", "<p>Custom.</p>");

    const handle = createCourseReaderFormFeed(source, {
      registry,
      preset: "custom-listing",
    });

    expect(handle.settings.variant).toBe("ruled");

    expect(handle.settings.fold.depth).toBe(0.9);

    handle.destroy();
  });
});

describe("createCourseReaderFormSheet", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("styles the element as one sheet without paginating", () => {
    const source = formDocument("ff-sheet", "<p>One.</p><hr><p>Two.</p>");

    const handle = createCourseReaderFormSheet(source);

    expect(handle.element.getAttribute("data-mode")).toBe("sheet");

    const body = handle.element.querySelector(".cr-formfeed-body")!;

    expect(body.children).toHaveLength(1);

    expect(body.children[0]).toBe(source);

    expect(source.querySelectorAll("hr")).toHaveLength(1);

    expect(handle.element.querySelectorAll(".cr-formfeed-strip")).toHaveLength(
      2,
    );

    handle.destroy();
  });

  it("marks the web and sheet modes apart", () => {
    const source = formDocument("ff-mode-web", "<p>Web.</p><hr><p>Two.</p>");

    const web = createCourseReaderFormFeed(source);

    expect(web.element.getAttribute("data-mode")).toBe("web");

    web.destroy();

    const sheet = createCourseReaderFormSheet(source);

    expect(sheet.element.getAttribute("data-mode")).toBe("sheet");

    sheet.destroy();
  });

  it("defaults to clean edges on a flat sheet", () => {
    const source = formDocument("ff-sheet-perf", "<p>Sheet.</p>");

    const handle = createCourseReaderFormSheet(source);

    expect(handle.element.getAttribute("data-edge-start")).toBe("clean");

    expect(handle.element.getAttribute("data-edge-end")).toBe("clean");

    expect(source.hasAttribute("data-perf")).toBe(false);

    expect(
      handle.element.querySelector(".cr-formfeed-edge")!.style.display,
    ).toBe("none");

    expect(
      handle.element.querySelector(".cr-formfeed-web")!.style.clipPath,
    ).toBe("");

    handle.update({ perforation: { enabled: false } });

    expect(source.hasAttribute("data-perf")).toBe(false);

    handle.destroy();
  });

  it("draws the perforated detach edges when selected", () => {
    const source = formDocument("ff-sheet-edges", "<p>Torn.</p>");

    const handle = createCourseReaderFormSheet(source);

    handle.update({ edges: { start: "perforated", end: "perforated" } });

    for (const edge of handle.element.querySelectorAll(".cr-formfeed-edge")) {
      expect(edge.style.display).toBe("");
    }

    expect(
      handle.element
        .querySelector(".cr-formfeed-web")!
        .style.clipPath.startsWith("polygon("),
    ).toBe(true);

    handle.destroy();
  });

  it("composes the sheet crease from the perforated edges", () => {
    const source = formDocument("ff-sheet-crease", "<p>Crease.</p>");

    const handle = createCourseReaderFormSheet(source, {
      overrides: { fold: { depth: 0.5 } },
    });

    const crease = (): string =>
      handle.element.style.getPropertyValue("--ff-sheet-crease");

    expect(crease()).toBe("none");

    handle.update({ edges: { start: "perforated", end: "clean" } });

    expect(crease()).toContain("linear-gradient");

    handle.update({ edges: { start: "clean", end: "perforated" } });

    expect(crease()).toContain("linear-gradient");

    handle.update({ edges: { start: "clean", end: "clean" } });

    expect(crease()).toBe("none");

    handle.destroy();
  });

  it("applies no zigzag fold marks on a flat sheet", () => {
    const source = formDocument("ff-sheet-fold", "<p>Flat.</p>");

    const handle = createCourseReaderFormSheet(source, {
      overrides: { fold: { depth: 0.8 } },
    });

    expect(source.hasAttribute("data-fold")).toBe(false);

    expect(source.hasAttribute("data-shade")).toBe(false);

    expect(
      Number(handle.element.style.getPropertyValue("--ff-fold")),
    ).toBeGreaterThan(0);

    handle.destroy();
  });

  it("shares the variants and updates with the web", () => {
    const source = formDocument("ff-sheet-variant", "<p>Sheet.</p>");

    const handle = createCourseReaderFormSheet(source, {
      preset: "endlos-greenbar",
    });

    expect(handle.settings.variant).toBe("greenbar");

    const print = handle.element.querySelector(".cr-formfeed-print")!;

    expect(print.getAttribute("data-variant")).toBe("greenbar");

    handle.update({ variant: "ruled" });

    expect(print.getAttribute("data-variant")).toBe("ruled");

    handle.destroy();
  });

  it("restores the sheet untouched on destroy", () => {
    const source = formDocument(
      "ff-sheet-restore",
      "<p>One.</p><hr><p>Two.</p><hr><p>Three.</p>",
    );

    const before = source.innerHTML;

    const handle = createCourseReaderFormSheet(source);

    handle.destroy();

    expect(source.innerHTML).toBe(before);

    expect(source.classList.contains("cr-formfeed-page")).toBe(false);

    for (const child of source.children) {
      expect(child.style.transform).toBe("");
    }

    expect(document.querySelectorAll(".cr-formfeed")).toHaveLength(0);

    const again = createCourseReaderFormSheet(source);

    again.destroy();

    expect(source.innerHTML).toBe(before);
  });

  it("throws for a missing source", () => {
    expect(() => createCourseReaderFormSheet("#missing-sheet")).toThrow(
      /source was not found/,
    );
  });

  it("exposes the formSheet alias", () => {
    expect(formSheet).toBe(createCourseReaderFormSheet);
  });
});

describe("formFeedPresets", () => {
  it("ships the four built-in stationery presets", () => {
    for (const name of [
      "endlos-plain",
      "endlos-ruled",
      "endlos-greenbar",
      "endlos-carbon",
    ]) {
      expect(formFeedPresets.has(name)).toBe(true);
    }
  });

  it("resolves the carbon preset through its inheritance", () => {
    const settings = formFeedPresets.resolve("endlos-carbon");

    expect(settings.variant).toBe("plain");

    expect(settings.carbon.opacity).toBe(0.34);

    expect(settings.carbon).not.toHaveProperty("offset");

    expect(settings.tractor.burst).toBe(0.55);

    expect(settings.print.spread).toBe(0.12);

    expect(settings.tone.threshold).toBe(0.72);

    expect(settings.exposure.contrast).toBe(1.28);
  });

  it("keeps the stationery defaults separate from the scan defaults", () => {
    expect(defaultFormFeedSettings.variant).toBe("plain");

    expect(defaultFormFeedSettings.tractor.enabled).toBe(true);

    expect(defaultFormFeedSettings.print.spread).toBe(0.2);

    expect(defaultFormFeedSettings.tone.threshold).toBe(0.7);
  });

  it("throws for unknown presets", () => {
    expect(() => formFeedPresets.resolve("endlos-missing")).toThrow(
      /Unknown form feed preset/,
    );
  });
});

describe("playground stationery tab", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders the third section with its own web", () => {
    const host = document.createElement("div");

    host.id = "ff-playground-host";

    document.body.append(host);

    const playground = createPlayground(host, {
      sections: { playground: true, viewer: true, formfeed: true },
    });

    const tab = document.querySelector<HTMLButtonElement>("#tab-formfeed")!;

    const section = document.querySelector<HTMLElement>("#section-formfeed")!;

    expect(tab).not.toBeNull();

    expect(section.classList.contains("is-hidden")).toBe(true);

    tab.click();

    expect(section.classList.contains("is-hidden")).toBe(false);

    expect(
      document
        .querySelector("#section-playground")!
        .classList.contains("is-hidden"),
    ).toBe(true);

    expect(
      document.querySelector("#formfeed-desk .cr-formfeed"),
    ).not.toBeNull();

    playground.destroy();

    expect(document.querySelectorAll(".cr-formfeed")).toHaveLength(0);
  });

  it("can omit the stationery section", () => {
    const host = document.createElement("div");

    host.id = "ff-playground-no-formfeed";

    document.body.append(host);

    const playground = createPlayground(host, {
      sections: { playground: true, viewer: true, formfeed: false },
    });

    expect(document.querySelector("#tab-formfeed")).toBeNull();

    expect(document.querySelector("#section-formfeed")).toBeNull();

    playground.destroy();
  });

  it("switches between web and single sheet", () => {
    const host = document.createElement("div");

    host.id = "ff-playground-sheet-host";

    document.body.append(host);

    const playground = createPlayground(host, {
      sections: { playground: true, viewer: true, formfeed: true },
    });

    document
      .querySelector("#tab-formfeed")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const web = document.querySelector(".cr-formfeed")!;

    expect(web.getAttribute("data-mode")).toBe("web");

    const sheetToggle =
      document.querySelector<HTMLInputElement>("#formfeed-sheet")!;

    sheetToggle.checked = true;

    sheetToggle.dispatchEvent(new Event("change", { bubbles: true }));

    const sheet = document.querySelector(".cr-formfeed")!;

    expect(sheet.getAttribute("data-mode")).toBe("sheet");

    const body = sheet.querySelector(".cr-formfeed-body")!;

    expect(body.children).toHaveLength(1);

    sheetToggle.checked = false;

    sheetToggle.dispatchEvent(new Event("change", { bubbles: true }));

    expect(
      document.querySelector(".cr-formfeed")!.getAttribute("data-mode"),
    ).toBe("web");

    playground.destroy();
  });

  it("switches the edge style from the panel", () => {
    const host = document.createElement("div");

    host.id = "ff-playground-edges-host";

    document.body.append(host);

    const playground = createPlayground(host, {
      sections: { playground: true, viewer: true, formfeed: true },
    });

    document
      .querySelector("#tab-formfeed")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const edgesSelect =
      document.querySelector<HTMLSelectElement>("#formfeed-edges")!;

    edgesSelect.value = "ripped";

    edgesSelect.dispatchEvent(new Event("change", { bubbles: true }));

    const web = document.querySelector(".cr-formfeed")!;

    expect(web.getAttribute("data-edge-start")).toBe("ripped");

    expect(web.getAttribute("data-edge-end")).toBe("ripped");

    edgesSelect.value = "perforated";

    edgesSelect.dispatchEvent(new Event("change", { bubbles: true }));

    expect(web.getAttribute("data-edge-end")).toBe("perforated");

    expect(web.querySelector(".cr-formfeed-edge")!.style.display).toBe("");

    playground.destroy();
  });
});
