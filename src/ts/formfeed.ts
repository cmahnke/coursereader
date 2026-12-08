/* ==========================================================================
 * Continuous stationery renderer
 *
 * Wraps a document in a fan-fold web of tractor-feed paper — one
 * connected strip of pages joined at micro-perforations — or styles
 * a single element as one burst sheet. Both are printed by a
 * dot-matrix printer. The content stays selectable and interactive;
 * everything is built from HTML, CSS and the shared SVG filter
 * pipeline. It shares no reproduction settings with the archive
 * scan pages — the stationery presets live in their own registry.
 * ========================================================================== */

import { buildContentFilter, buildSvgFilter } from "./filters.js";
import { formFeedPresets } from "./formfeed-presets.js";
import { installFormFeedStyles } from "./formfeed-styles.js";
import { createNoiseImage, createTextureAlphaTable } from "./noise.js";
import { splitBook } from "./book.js";
import type {
  CourseReaderFormFeed,
  CourseReaderFormFeedOptions,
  DeepPartial,
  FormFeedEdge,
  FormFeedSettings,
  FormFeedSettingsWithRanges,
  ScanSettings,
} from "./types.js";
import {
  clamp,
  clone,
  createRandom,
  deepMerge,
  hashSeed,
  resolveElement,
  resolveNumericRanges,
  supportsSvgFilters,
} from "./utils.js";

let instanceCounter = 0;

function createOverlay(className: string): HTMLDivElement {
  const element = document.createElement("div");

  element.className = className;

  element.setAttribute("aria-hidden", "true");

  return element;
}

/**
 * The tone pipeline shared with the scan pages works on scan
 * settings; the stationery settings map onto the stages it needs —
 * grayscale, exposure, ink spread, dither and tone reduction — with
 * every scan concept the web does not have pinned to neutral.
 */
function filterSettings(settings: FormFeedSettings): ScanSettings {
  return {
    paper: { tone: 1, texture: 0 },

    exposure: {
      brightness: settings.exposure.brightness,
      contrast: settings.exposure.contrast,
      gamma: 1,
      unevenness: 0,
      blownHighlights: 0,
      crushedShadows: 0,
    },

    ink: { spread: settings.print.spread, erosion: 0, blur: 0 },

    tone: { ...settings.tone },

    artifacts: {
      grain: 0,
      dust: 0,
      scratches: 0,
      bleedThrough: 0,
      shineThrough: 0,
      verticalStreaks: 0,
      horizontalBands: 0,
      edgeNoise: 0,
    },

    capture: {
      grayscale: settings.print.grayscale,
      rotation: 0,
      perspective: 0,
      rotationJitter: 0,
    },

    border: {
      enabled: false,
      darkness: 0,
      thickness: 0,
      roughness: 0,
      sides: { top: true, right: true, bottom: true, left: true },
    },

    selection: { background: "auto", color: "auto" },
  };
}

/**
 * Mirrored carbon impression of the content: a clone without ids,
 * hidden from assistive tech and interaction, mirrored and blurred
 * by the stylesheet.
 */
function createCarbonGhost(source: HTMLElement): HTMLDivElement {
  const ghost = document.createElement("div");

  ghost.className = "cr-formfeed-ghost";

  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");

  const mirror = source.cloneNode(true) as HTMLElement;

  mirror.removeAttribute("id");
  mirror.style.background = "transparent";

  for (const element of mirror.querySelectorAll("[id]")) {
    element.removeAttribute("id");
  }

  ghost.append(mirror);

  return ghost;
}

/**
 * Ragged clip polygon for a burst tractor margin. The outer edge —
 * the side that ran against the printer platen — stays straight,
 * the inner edge tears. `side` mirrors the tear for the right
 * margin.
 *
 * The polygon is traced as one closed loop: the tear line runs
 * between the two inner corners and the closing run walks back
 * along the straight outer edge. Closing the shape any other way
 * would cut a diagonal across the strip and clip away the sprocket
 * holes, which sit between the tear line and the outer edge.
 */
function createBurstClip(
  random: () => number,
  side: "left" | "right",
  amount: number,
): string {
  const reach = clamp(amount) * 42;

  const steps = 24;

  const points: string[] = [];

  if (side === "left") {
    points.push("0% 0%", "100% 0%");

    for (let index = 1; index < steps; index += 1) {
      const y = (index / steps) * 100;

      const tear = 100 - reach * (0.35 + random() * 0.65);

      points.push(`${tear.toFixed(2)}% ${y.toFixed(2)}%`);
    }

    points.push("100% 100%", "0% 100%");
  } else {
    points.push("0% 0%", "100% 0%", "100% 100%", "0% 100%");

    for (let index = steps - 1; index > 0; index -= 1) {
      const y = (index / steps) * 100;

      const tear = reach * (0.35 + random() * 0.65);

      points.push(`${tear.toFixed(2)}% ${y.toFixed(2)}%`);
    }
  }

  return `polygon(${points.join(", ")})`;
}

/**
 * Smooth seeded value noise for the torn edges: a random lattice
 * walked with smoothstep interpolation, so consecutive samples
 * blend instead of zigzagging. Layered at several lattice sizes it
 * gives a tear its slow wander, its fiber detail and its fine
 * crumble — the structure plain white noise lacks.
 */
function createEdgeRoughness(
  random: () => number,
  latticeSize: number,
): (fraction: number) => number {
  const lattice: number[] = [];

  for (let index = 0; index <= latticeSize; index += 1) {
    lattice.push(random() * 2 - 1);
  }

  return (fraction: number): number => {
    const position = clamp(fraction) * latticeSize;

    const index = Math.floor(position);

    if (index >= latticeSize) {
      return lattice[latticeSize]!;
    }

    const offset = position - index;

    const ease = offset * offset * (3 - 2 * offset);

    return lattice[index]! * (1 - ease) + lattice[index + 1]! * ease;
  };
}

/**
 * One horizontal edge of the outer clip polygon, traced in polygon
 * traversal order: the head runs left to right, the tail right to
 * left, so the two runs join into a single closed shape.
 *
 * `clean` traces the straight edge, `ripped` tears raggedly with
 * layered seeded roughness, `perforated` walks shallow regular
 * notches — the rips a sheet takes when it is burst off the web.
 */
function edgeRun(
  random: () => number,
  style: FormFeedEdge,
  edge: "start" | "end",
): string[] {
  const isStart = edge === "start";

  const atDepth = (depth: string): string =>
    isStart ? depth : `calc(100% - ${depth})`;

  const points: string[] = [];

  const push = (x: number, depth: number): void => {
    points.push(`${x.toFixed(2)}% ${atDepth(`${depth.toFixed(1)}px`)}`);
  };

  if (style === "clean") {
    push(0, 0);
    push(100, 0);

    return isStart ? points : points.reverse();
  }

  if (style === "ripped") {
    const steps = 110;

    const coarse = createEdgeRoughness(random, 12);
    const mid = createEdgeRoughness(random, 30);
    const fine = createEdgeRoughness(random, 90);

    /*
     * Torn fibers cluster: the tear advances in uneven steps, so
     * the interior x positions jitter around the even grid and are
     * normalized back onto the full 0-100 span. The depth stacks a
     * slow wander, a mid-frequency rip and fine fiber crumble,
     * with an occasional deep nip where the sheet gives way.
     */
    const weights: number[] = [];

    let total = 0;

    for (let index = 1; index < steps; index += 1) {
      const weight = 0.4 + random() * 1.2;

      weights.push(weight);

      total += weight;
    }

    const positions: number[] = [0];

    let walked = 0;

    for (const weight of weights) {
      walked += weight;

      positions.push((walked / total) * 100);
    }

    positions.push(100);

    for (let index = 0; index <= steps; index += 1) {
      const position = isStart ? positions[index]! : positions[steps - index]!;

      if (index === 0 || index === steps) {
        push(position, 0);

        continue;
      }

      const fraction = position / 100;

      let depth =
        6 + coarse(fraction) * 6 + mid(fraction) * 3 + fine(fraction) * 1.4;

      if (random() < 0.05) {
        depth += 4 + random() * 8;
      }

      push(position, clamp(depth, 0, 18));
    }

    return points;
  }

  const steps = 56;

  for (let index = 0; index <= steps; index += 1) {
    const fraction = isStart ? index / steps : 1 - index / steps;

    if (index === 0 || index === steps) {
      push(fraction * 100, 0);

      continue;
    }

    push(fraction * 100, (index % 2 === 0 ? 0 : 2.5) + random() * 0.6);
  }

  return points;
}

/**
 * Clip polygon for the outer edges of the web and the carbon ply.
 * Both edges combine into one closed shape; straight runs stand in
 * for clean edges. Returns null when nothing is torn.
 */
function createEdgeClip(
  random: () => number,
  start: FormFeedEdge,
  end: FormFeedEdge,
): string | null {
  if (start === "clean" && end === "clean") {
    return null;
  }

  const points = [
    ...edgeRun(random, start, "start"),
    ...edgeRun(random, end, "end"),
  ];

  return `polygon(${points.join(", ")})`;
}

/**
 * Builds the stationery web or a single sheet around an attached
 * element. Both media experiences share the entire chrome — paper,
 * tractor margins, pre-print, dot-matrix treatment, carbon ply —
 * and differ only in pagination: the web splits the document into
 * fan-fold segments, the sheet leaves the element untouched.
 */
function buildStationery(
  source: HTMLElement | string,
  options: CourseReaderFormFeedOptions,
  mode: "web" | "sheet",
): CourseReaderFormFeed {
  installFormFeedStyles();

  const content = resolveElement(source);
  const parent = content.parentNode;

  if (!parent) {
    throw new Error(
      "The stationery source element must be attached to the document.",
    );
  }

  const registry = options.registry ?? formFeedPresets;

  const presetName = options.preset ?? "endlos-plain";

  const seed = options.seed ?? `${presetName}:${instanceCounter}`;

  /*
   * Authored ranges in the preset and the overrides resolve here,
   * so the renderer always works with concrete numbers.
   */
  let settings = resolveNumericRanges(
    deepMerge(registry.resolve(presetName), options.overrides ?? {}),
    seed,
  );

  const placeholder = document.createComment("formfeed-original-position");

  parent.insertBefore(placeholder, content);

  const element = document.createElement("div");

  element.className = "cr-formfeed";

  parent.insertBefore(element, content);

  const ply = createOverlay("cr-formfeed-ply");

  const web = document.createElement("div");

  web.className = "cr-formfeed-web";

  element.append(ply, web);

  const texture = createOverlay("cr-formfeed-texture");

  const printLayer = createOverlay("cr-formfeed-print");

  const ghost = createCarbonGhost(content);

  const exposure = createOverlay("cr-formfeed-exposure");

  const fade = createOverlay("cr-formfeed-fade");

  const body = document.createElement("div");

  body.className = "cr-formfeed-body";

  /*
   * Web mode paginates at the book break markers; sheet mode styles
   * the element as one burst sheet and never touches its content.
   */
  const book =
    mode === "web"
      ? splitBook(content, { hostClasses: "cr-formfeed-page" })
      : null;

  content.classList.add("cr-formfeed-page");

  if (book) {
    body.append(...book.pages);
  } else {
    body.append(content);
  }

  const stripLeft = createOverlay("cr-formfeed-strip");

  stripLeft.dataset.side = "left";

  const stripRight = createOverlay("cr-formfeed-strip");

  stripRight.dataset.side = "right";

  const edgeTop = createOverlay("cr-formfeed-edge");

  edgeTop.dataset.edge = "start";

  const edgeBottom = createOverlay("cr-formfeed-edge");

  edgeBottom.dataset.edge = "end";

  web.append(
    texture,
    printLayer,
    ghost,
    body,
    exposure,
    fade,
    stripLeft,
    stripRight,
    edgeTop,
    edgeBottom,
  );

  const id = `cr-formfeed-filter-${++instanceCounter}`;

  let contentSvg: SVGSVGElement | null = null;
  let toneSvg: SVGSVGElement | null = null;
  let destroyed = false;

  /*
   * Elements the print jitter transformed; cleared before every
   * re-render and on destroy so the document restores cleanly.
   */
  let jittered: HTMLElement[] = [];

  const enhancement = supportsSvgFilters() ? "svg" : "css";

  function applyJitter(): void {
    for (const target of jittered) {
      target.style.removeProperty("transform");
    }

    jittered = [];

    const jitter = clamp(settings.print.jitter);

    if (jitter <= 0) {
      return;
    }

    const random = createRandom(`${seed}:jitter`);

    for (const page of Array.from(body.children)) {
      if (!(page instanceof HTMLElement)) {
        continue;
      }

      for (const child of page.children) {
        if (!(child instanceof HTMLElement)) {
          continue;
        }

        const offset = (random() * 2 - 1) * jitter * 2.2;

        if (Math.abs(offset) < 0.05) {
          continue;
        }

        child.style.transform = `translateX(${offset.toFixed(2)}px)`;

        jittered.push(child);
      }
    }
  }

  function applyFade(): void {
    const amount = clamp(settings.print.fade);

    fade.replaceChildren();

    const bandCount = Math.floor(amount * 12);

    const random = createRandom(`${seed}:fade`);

    for (let index = 0; index < bandCount; index += 1) {
      const band = document.createElement("i");

      band.style.setProperty("--y", `${(random() * 100).toFixed(2)}%`);

      band.style.setProperty("--height", `${(1 + random() * 4).toFixed(2)}px`);

      band.style.setProperty(
        "--opacity",
        `${(amount * (0.18 + random() * 0.4)).toFixed(3)}`,
      );

      fade.append(band);
    }
  }

  function applyBurst(): void {
    const burst = clamp(settings.tractor.burst);

    for (const [side, strip] of [
      ["left", stripLeft],
      ["right", stripRight],
    ] as const) {
      if (burst <= 0) {
        strip.style.removeProperty("clip-path");

        continue;
      }

      strip.style.clipPath = createBurstClip(
        createRandom(`${seed}:burst-${side}`),
        side,
        burst,
      );
    }
  }

  function applyPageMarks(): void {
    const perforated = settings.perforation.enabled;

    const fold = clamp(settings.fold.depth);

    if (mode === "sheet") {
      /*
       * One burst sheet: the outer edges are styled through the
       * edge settings, the fold depth shades the creases those
       * tears left — the stylesheet keys the crease off the
       * wrapper's custom property. No zigzag exists on a flat
       * sheet, and the web's interior perforations do not apply.
       */
      delete content.dataset.perf;
      delete content.dataset.fold;
      delete content.dataset.shade;

      return;
    }

    for (const [index, page] of Array.from(body.children).entries()) {
      if (!(page instanceof HTMLElement)) {
        continue;
      }

      if (perforated && index > 0) {
        page.dataset.perf = "";
      } else {
        delete page.dataset.perf;
      }

      if (fold > 0) {
        page.dataset.fold = index % 2 === 0 ? "down" : "up";
        page.dataset.shade = page.dataset.fold;
      } else {
        delete page.dataset.fold;
        delete page.dataset.shade;
      }
    }
  }

  /**
   * Sheet-mode crease shading for the `::after` of the single page,
   * composed from the perforated edges and the fold depth: both
   * edges torn → shading at both ends, one edge → shading at that
   * end only, nothing perforated → no crease at all.
   */
  function sheetCrease(): string {
    if (mode !== "sheet") {
      return "none";
    }

    const fold = clamp(settings.fold.depth);

    if (fold <= 0) {
      return "none";
    }

    const startPerforated = settings.edges.start === "perforated";
    const endPerforated = settings.edges.end === "perforated";

    const top = `rgb(0 0 0 / ${(fold * 0.12).toFixed(3)}) 0, rgb(0 0 0 / 0%) calc(${(fold * 16 + 2).toFixed(1)}px)`;
    const bottom = `rgb(0 0 0 / 0%) calc(100% - ${(fold * 12 + 2).toFixed(1)}px), rgb(0 0 0 / ${(fold * 0.08).toFixed(3)}) 100%`;

    if (startPerforated && endPerforated) {
      return `linear-gradient(to bottom, ${top}, ${bottom})`;
    }

    if (startPerforated) {
      return `linear-gradient(to bottom, ${top})`;
    }

    if (endPerforated) {
      return `linear-gradient(to bottom, ${bottom})`;
    }

    return "none";
  }

  function applyEdges(): void {
    const start = settings.edges.start;
    const end = settings.edges.end;

    element.dataset.edgeStart = start;
    element.dataset.edgeEnd = end;

    edgeTop.style.display = start === "perforated" ? "" : "none";
    edgeBottom.style.display = end === "perforated" ? "" : "none";

    const clip = createEdgeClip(createRandom(`${seed}:edges`), start, end);

    for (const layer of [web, ply]) {
      if (clip) {
        layer.style.clipPath = clip;
      } else {
        layer.style.removeProperty("clip-path");
      }
    }

    element.style.setProperty("--ff-sheet-crease", sheetCrease());
  }

  function render(): void {
    const paperValue = Math.round(clamp(settings.paper.tone) * 255);

    element.dataset.mode = mode;

    element.style.setProperty(
      "--ff-paper",
      `rgb(${paperValue}, ${paperValue}, ${paperValue})`,
    );

    element.style.setProperty(
      "--ff-selection-background",
      settings.selection.background === "auto"
        ? `rgb(${255 - paperValue}, ${255 - paperValue}, ${255 - paperValue})`
        : settings.selection.background,
    );

    element.style.setProperty(
      "--ff-selection-color",
      settings.selection.color === "auto"
        ? `rgb(${paperValue}, ${paperValue}, ${paperValue})`
        : settings.selection.color,
    );

    element.style.setProperty(
      "--ff-tractor-width",
      settings.tractor.enabled
        ? `${clamp(settings.tractor.width, 12, 140).toFixed(1)}px`
        : "0px",
    );

    element.style.setProperty(
      "--ff-hole-size",
      `${clamp(settings.tractor.holeSize, 3, 40).toFixed(1)}px`,
    );

    element.style.setProperty(
      "--ff-hole-pitch",
      `${clamp(settings.tractor.pitch, 8, 120).toFixed(1)}px`,
    );

    element.style.setProperty(
      "--ff-print-intensity",
      String(clamp(settings.print.intensity)),
    );

    element.style.setProperty(
      "--ff-texture",
      String(clamp(settings.paper.texture)),
    );

    element.style.setProperty(
      "--ff-texture-image",
      createNoiseImage(
        hashSeed(`${seed}:texture`) % 100000,
        0.35,
        3,
        createTextureAlphaTable(),
        260,
      ),
    );

    element.style.setProperty(
      "--ff-unevenness",
      String(clamp(settings.exposure.unevenness)),
    );

    element.style.setProperty("--ff-fold", String(clamp(settings.fold.depth)));

    element.style.setProperty(
      "--ff-carbon-opacity",
      String(clamp(settings.carbon.opacity)),
    );

    element.style.setProperty(
      "--ff-carbon-ghost",
      String(clamp(settings.carbon.opacity) * 0.34),
    );

    ply.style.visibility =
      clamp(settings.carbon.opacity) > 0 ? "visible" : "hidden";

    stripLeft.style.display = settings.tractor.enabled ? "" : "none";
    stripRight.style.display = settings.tractor.enabled ? "" : "none";

    if (settings.print.dotMatrix) {
      element.dataset.print = "dot";
    } else {
      delete element.dataset.print;
    }

    printLayer.dataset.variant = settings.variant;

    /*
     * Seeded drift for the exposure falloff and the noise tile
     * alignment, the same convention the scan pages use.
     */
    const unevenRandom = createRandom(`${seed}:unevenness`);

    const unevenness = clamp(settings.exposure.unevenness);

    exposure.style.setProperty(
      "--ff-unevenness-x",
      `${(44 + (unevenRandom() * 2 - 1) * unevenness * 24).toFixed(2)}%`,
    );

    exposure.style.setProperty(
      "--ff-unevenness-y",
      `${(30 + (unevenRandom() * 2 - 1) * unevenness * 18).toFixed(2)}%`,
    );

    exposure.style.setProperty(
      "--ff-unevenness-angle",
      `${(96 + (unevenRandom() * 2 - 1) * unevenness * 30).toFixed(2)}deg`,
    );

    const offsetRandom = createRandom(`${seed}:offsets`);

    texture.style.setProperty(
      "--ff-texture-position",
      `${(offsetRandom() * 260).toFixed(1)}px ${(offsetRandom() * 260).toFixed(1)}px`,
    );

    /*
     * The tone reduction applies to the printed ink only: the body
     * carries the filter, so paper, pre-print, strips and overlays
     * keep their color and tone.
     */
    contentSvg?.remove();
    contentSvg = null;

    toneSvg?.remove();
    toneSvg = null;

    if (enhancement === "svg") {
      const pipeline = filterSettings(settings);

      contentSvg = buildContentFilter(`${id}-content`, pipeline);
      toneSvg = buildSvgFilter(
        `${id}-tone`,
        pipeline,
        hashSeed(`${seed}:tone`) % 10000,
      );

      contentSvg.classList.add("cr-formfeed-svg");
      toneSvg.classList.add("cr-formfeed-svg");

      web.prepend(contentSvg, toneSvg);

      body.style.filter = `url("#${id}-content") url("#${id}-tone")`;
    } else {
      body.style.filter = `grayscale(${settings.print.grayscale ? 1 : 0}) brightness(${settings.exposure.brightness}) contrast(${settings.exposure.contrast})`;
    }

    applyPageMarks();
    applyJitter();
    applyFade();
    applyBurst();
    applyEdges();
  }

  render();

  return {
    element,
    content,
    get settings(): FormFeedSettings {
      return clone(settings);
    },

    update(overrides: DeepPartial<FormFeedSettingsWithRanges>): void {
      if (destroyed) {
        return;
      }

      settings = resolveNumericRanges(deepMerge(settings, overrides), seed);

      render();
    },

    destroy(): void {
      if (destroyed) {
        return;
      }

      destroyed = true;

      for (const target of jittered) {
        target.style.removeProperty("transform");
      }

      jittered = [];

      content.classList.remove("cr-formfeed-page");

      book?.restore();

      const originalParent = placeholder.parentNode;

      if (originalParent) {
        originalParent.insertBefore(content, placeholder);

        placeholder.remove();
      }

      element.remove();
    },
  };
}

/**
 * Wraps an attached element in a live continuous stationery web.
 *
 * The original element stays in the document and remains selectable
 * and interactive — it becomes the first segment of the fan-fold
 * web, with further segments split off at `<hr>` markers,
 * `data-page-break` attributes and `break-before`/`break-after:
 * page` styles. Call {@link CourseReaderFormFeed.destroy} on the
 * returned handle to restore the document.
 *
 * @param source - The element to wrap, or a selector for it.
 * @param options - Preset, overrides and seed.
 * @returns A handle for updating and destroying the effect.
 * @throws {Error} When the source cannot be found or is not attached.
 *
 * @example
 * ```ts
 * const web = createCourseReaderFormFeed("#printout", {
 *   preset: "endlos-greenbar",
 *   seed: "ibm-5151",
 * });
 * ```
 */
export function createCourseReaderFormFeed(
  source: HTMLElement | string,
  options: CourseReaderFormFeedOptions = {},
): CourseReaderFormFeed {
  return buildStationery(source, options, "web");
}

/**
 * Styles a single attached element as one burst sheet of continuous
 * stationery — the mode for giving any `div` the tractor-feed look
 * without the fan-fold web around it.
 *
 * Nothing is paginated: the element is the sheet, its content stays
 * exactly as authored, and `<hr>` markers are left alone. The edge
 * settings style the head and tail — `"perforated"` draws the torn
 * detach edges with their dot remnants, `"ripped"` tears the paper
 * raggedly, `"clean"` keeps the straight edge. Everything else —
 * tractor margins, pre-print, dot-matrix print, carbon ply — behaves
 * exactly as on the web. Call {@link CourseReaderFormFeed.destroy}
 * on the returned handle to restore the document.
 *
 * @param source - The element to wrap, or a selector for it.
 * @param options - Preset, overrides and seed.
 * @returns A handle for updating and destroying the effect.
 * @throws {Error} When the source cannot be found or is not attached.
 *
 * @example
 * ```ts
 * const sheet = createCourseReaderFormSheet("#printout", {
 *   preset: "endlos-ruled",
 *   seed: "ibm-5151",
 * });
 * ```
 */
export function createCourseReaderFormSheet(
  source: HTMLElement | string,
  options: CourseReaderFormFeedOptions = {},
): CourseReaderFormFeed {
  return buildStationery(source, options, "sheet");
}

/**
 * Alias for applications that prefer the library name.
 *
 * @see createCourseReaderFormFeed
 */
export const formFeed = createCourseReaderFormFeed;

/**
 * Alias for applications that prefer the library name.
 *
 * @see createCourseReaderFormSheet
 */
export const formSheet = createCourseReaderFormSheet;
