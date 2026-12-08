/* ==========================================================================
 * Public types
 * ========================================================================== */

import type { BindingRegistry } from "./bindings.js";
import type { FormFeedPresetRegistry } from "./formfeed-presets.js";
import type { PresetRegistry } from "./presets.js";

/**
 * Recursively makes every property of `T` optional.
 */
export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};

/**
 * A numeric setting authored as an interval. When the renderer
 * encounters a range it picks a random value between `min` and
 * `max`, both included, deterministically from the page seed.
 */
export type NumericRange = [min: number, max: number];

/**
 * Recursively allows every numeric property of `T` to be authored
 * as a single value or as a {@link NumericRange}.
 */
export type Rangeable<T> = T extends number
  ? number | NumericRange
  : T extends object
    ? { [K in keyof T]: Rangeable<T[K]> }
    : T;

/**
 * Scan settings as they may be authored in presets and overrides:
 * every numeric value is either a number or a {@link NumericRange}.
 */
export type ScanSettingsWithRanges = Rangeable<ScanSettings>;

/**
 * Tone reduction applied to the finished scan.
 *
 * - `"continuous"` keeps the full grayscale range.
 * - `"quantized"` reduces the output to a fixed number of gray levels.
 * - `"bitonal"` thresholds every pixel to black or white.
 */
export type ToneMode = "continuous" | "quantized" | "bitonal";

/**
 * Dither pattern used before tone reduction.
 *
 * - `"none"` applies no dithering.
 * - `"random"` adds seeded noise so banding breaks up like analog grain.
 */
export type DitherMode = "none" | "random";

/**
 * Scan and reproduction settings shared by pages and viewers.
 *
 * Numeric amounts normally run from 0 to 1, where 0 disables the
 * effect and 1 applies its full strength.
 */
export interface ScanSettings {
  paper: {
    /**
     * Paper luminance from 0 to 1.
     */
    tone: number;

    /**
     * Subtle visual paper texture from 0 to 1.
     */
    texture: number;
  };

  exposure: {
    /**
     * Overall brightness multiplier. 1 leaves the image unchanged.
     */
    brightness: number;

    /**
     * Contrast multiplier. 1 leaves the image unchanged.
     */
    contrast: number;

    /**
     * Gamma adjustment. Values below 1 darken midtones and
     * values above 1 lighten them.
     */
    gamma: number;

    /**
     * Uneven illumination across the sheet from 0 to 1.
     */
    unevenness: number;

    /**
     * Highlight clipping from 0 to 1. Higher values turn more
     * bright areas pure white.
     */
    blownHighlights: number;

    /**
     * Shadow clipping from 0 to 1. Higher values turn more dark
     * areas pure black.
     */
    crushedShadows: number;
  };

  ink: {
    /**
     * Expansion of dark marks from 0 to 1.
     */
    spread: number;

    /**
     * Contraction of dark marks from 0 to 1.
     */
    erosion: number;

    /**
     * Softening of dark marks from 0 to 1.
     */
    blur: number;
  };

  tone: {
    /**
     * Tone reduction mode.
     */
    mode: ToneMode;

    /**
     * Number of gray levels from 2 to 256 in quantized mode.
     */
    levels: number;

    /**
     * Bitonal threshold from 0 to 1.
     * Higher values produce more black.
     */
    threshold: number;

    /**
     * Dither pattern applied before tone reduction.
     */
    dither: DitherMode;

    /**
     * Dither strength from 0 to 1.
     */
    ditherAmount: number;
  };

  artifacts: {
    /**
     * Amount of photographic grain from 0 to 1.
     */
    grain: number;

    /**
     * Density of dust specks from 0 to 1.
     */
    dust: number;

    /**
     * Density of scratches from 0 to 1.
     */
    scratches: number;

    /**
     * Amount of ink bleeding through from the reverse side,
     * from 0 to 1.
     */
    bleedThrough: number;

    /**
     * Ghost of the reverse side showing through
     * the sheet, from 0 to 1.
     */
    shineThrough: number;

    /**
     * Density of vertical copy streaks from 0 to 1.
     */
    verticalStreaks: number;

    /**
     * Amount of horizontal banding from 0 to 1.
     */
    horizontalBands: number;

    /**
     * Noise along the sheet edges from 0 to 1.
     */
    edgeNoise: number;
  };

  capture: {
    /**
     * Convert the content to grayscale before tone treatment.
     */
    grayscale: boolean;

    /**
     * Fixed page rotation in degrees.
     */
    rotation: number;

    /**
     * Perspective or keystone distortion from 0 to 1.
     */
    perspective: number;

    /**
     * Seeded random rotation jitter from 0 to 1.
     * Adds a small random misalignment on top of the
     * fixed rotation, different for every seed.
     */
    rotationJitter: number;
  };

  border: {
    /**
     * Whether to draw the copier frame around the sheet.
     */
    enabled: boolean;

    /**
     * Frame darkness from 0 to 1.
     */
    darkness: number;

    /**
     * Frame thickness in pixels.
     */
    thickness: number;

    /**
     * Irregularity of the frame edges from 0 to 1.
     */
    roughness: number;

    /**
     * Which sides of the sheet receive the frame.
     * Spreads suppress the binding side so that
     * facing pages meet at the spine.
     */
    sides: {
      top: boolean;
      right: boolean;
      bottom: boolean;
      left: boolean;
    };
  };

  selection: {
    /**
     * Highlight color of selected text, or `"auto"` to derive it
     * from the preset: `"auto"` inverts the paper tone, so light
     * paper yields a dark highlight and dark paper a light one.
     */
    background: "auto" | string;

    /**
     * Color of selected text, or `"auto"` to take the paper tone,
     * the counterpart of the inverted highlight.
     */
    color: "auto" | string;
  };
}

/**
 * Partial settings stored in a named preset.
 *
 * A preset may inherit from another preset through `extends`.
 * Numeric values may be authored as {@link NumericRange}s.
 */
export type PresetDefinition = DeepPartial<ScanSettingsWithRanges> & {
  extends?: string;
};

/**
 * Mapping of preset names to preset definitions.
 */
export type PresetMap = Record<string, PresetDefinition>;

/**
 * Options for creating a single archive page.
 */
export interface CourseReaderPageOptions {
  /**
   * Name of the preset to resolve. Defaults to `"clean"`.
   */
  preset?: string;

  /**
   * Settings merged over the resolved preset. Numeric values may
   * be authored as {@link NumericRange}s.
   */
  overrides?: DeepPartial<ScanSettingsWithRanges>;

  /**
   * Seed for deterministic noise, artifacts, jitter and the
   * placement of exposure falloff, show-through pattern, noise
   * tiles and edge shadows.
   */
  seed?: string | number;

  /**
   * Custom preset registry. Defaults to the global `presets`.
   */
  registry?: PresetRegistry;

  /**
   * "auto" uses SVG filters where supported and otherwise falls back to CSS.
   * "svg" requests SVG filters.
   * "css" forces the basic HTML/CSS fallback.
   */
  enhancement?: "auto" | "svg" | "css";
}

/**
 * Handle returned by `createCourseReaderPage`.
 */
export interface CourseReaderPage {
  /**
   * Wrapper element inserted into the document.
   */
  readonly element: HTMLDivElement;

  /**
   * Original source element, now inside the wrapper.
   */
  readonly content: HTMLElement;

  /**
   * Resolved settings currently applied to the page.
   */
  readonly settings: ScanSettings;

  /**
   * Merges overrides into the current settings and re-renders.
   * Numeric values may be authored as {@link NumericRange}s.
   */
  update(overrides: DeepPartial<ScanSettingsWithRanges>): void;

  /**
   * Removes the wrapper and restores the original element.
   */
  destroy(): void;
}

/**
 * Appearance of a scanned book gutter.
 */
export interface GutterOptions {
  /**
   * Gutter width in pixels.
   */
  width: number;

  /**
   * Shadow darkness from 0 to 1.
   */
  darkness: number;

  /**
   * Shadow blur in pixels.
   */
  blur: number;

  /**
   * Curvature of the gutter gradient from 0 to 1.
   */
  curvature: number;

  /**
   * Highlight strength along the gutter from 0 to 1.
   */
  highlight: number;
}

/**
 * Responsive behavior for a viewer.
 *
 * The first layout whose `query` matches the viewport is used.
 */
export interface ResponsiveLayout {
  /**
   * Media query that activates this layout.
   */
  query: string;

  /**
   * Show one page or a facing-page spread.
   */
  mode: "single" | "spread";

  /**
   * How pages fill the available space. Defaults to `"contain"`.
   */
  pageFit?: "width" | "height" | "contain";

  /**
   * Gap between pages in spread mode, in pixels.
   */
  gap?: number;

  /**
   * CSS background for the viewer area.
   */
  background?: string;

  /**
   * Gutter style: `false` disables the gutter, a string selects a
   * registered binding style, and an object overrides the `subtle`
   * built-in style.
   */
  gutter?: false | string | DeepPartial<GutterOptions>;

  spread?: {
    /**
     * Which side the first page sits on. With the default `"left"`
     * pages pair sequentially (1-2, 3-4, 5-6, …) so every spread is
     * full. With `"right"` the first page sits alone on the right
     * like a book cover, then pages pair (2-3, 4-5, …).
     */
    firstPageSide?: "left" | "right";
  };
}

/**
 * Options for splitting a continuous document into book pages.
 */
export interface SplitBookOptions {
  /**
   * Additional classes for the generated page hosts. The first
   * page keeps the source element with its own classes.
   */
  hostClasses?: string | string[];
}

/**
 * Handle returned by `splitBook`.
 */
export interface SplitBookHandle {
  /**
   * Page host elements in reading order. The first host is the
   * original source element.
   */
  readonly pages: HTMLElement[];

  /**
   * Moves every element back into the source in its original
   * order and removes the generated hosts. Idempotent.
   */
  restore(): void;
}

/**
 * Options for creating a multi-page archive viewer.
 */
export interface CourseReaderViewerOptions {
  /**
   * Page elements or selectors, in reading order.
   *
   * A single element or selector — passed without the array — is
   * treated as one continuous document and split into pages at
   * `<hr>` markers, at elements carrying `data-page-break` and at
   * elements whose computed `break-before` or `break-after` is
   * `page`. Destroying the viewer restores the document.
   */
  pages: Array<HTMLElement | string> | HTMLElement | string;

  /**
   * Additional classes for the page hosts generated when `pages`
   * is a single continuous document. Defaults to none; the hosts
   * always carry the `cr-book-page` class.
   */
  bookHostClasses?: string | string[];

  /**
   * Preset name applied to every page.
   */
  preset?: string;

  /**
   * Settings overrides applied to every page. Numeric values may
   * be authored as {@link NumericRange}s.
   */
  overrides?: DeepPartial<ScanSettingsWithRanges>;

  /**
   * Base seed. The page index is appended to keep pages distinct.
   */
  seed?: string | number;

  /**
   * Zero-based index of the initially visible page. Defaults to 0.
   */
  initialPage?: number;

  /**
   * Stack every seat below the previous one instead of showing a
   * single page or spread. Single layouts stack the pages, spread
   * layouts stack the paired rows. Navigation scrolls through the
   * stack. Defaults to `false`.
   */
  continuous?: boolean;

  /**
   * Intercept clicks on fragment links inside the viewer and
   * navigate to the page containing the target id. Links that do
   * not match a page, and links opened with modifier keys or in a
   * new target, keep the browser's default behaviour. Defaults to
   * `false`.
   */
  followLinks?: boolean;

  /**
   * Enhancement strategy used for every page.
   */
  enhancement?: "auto" | "svg" | "css";

  /**
   * Number of sheets stacked per side of the spine. Scales the
   * spine curl and the fore-edge page blocks the same way the
   * playground desk does. Defaults to the original look
   * (curl 24px, block depth 11px).
   */
  spinePages?: number;

  /**
   * Ordered responsive layouts. The first matching query wins.
   */
  layouts: ResponsiveLayout[];

  /**
   * Custom preset registry. Defaults to the global `presets`.
   */
  registry?: PresetRegistry;

  /**
   * Custom gutter style registry. Defaults to the global `bindings`.
   */
  bindingRegistry?: BindingRegistry;
}

/**
 * Handle returned by `createCourseReaderViewer`.
 */
export interface CourseReaderViewer {
  /**
   * Viewer wrapper element.
   */
  readonly element: HTMLDivElement;

  /**
   * Number of pages in the viewer.
   */
  readonly pageCount: number;

  /**
   * Returns the zero-based index of the current page.
   */
  getPage(): number;

  /**
   * Navigates to a zero-based page index. The index is clamped to
   * the valid range.
   */
  goTo(index: number): Promise<void>;

  /**
   * Advances by one page in single mode or two pages in spread mode.
   */
  next(): Promise<void>;

  /**
   * Moves back by one page in single mode or two pages in spread mode.
   */
  previous(): Promise<void>;

  /**
   * Re-applies the current layout and binding after external changes.
   */
  refresh(): Promise<void>;

  /**
   * Tears down the pages and media-query listeners and removes the viewer.
   */
  destroy(): void;
}

/* ==========================================================================
 * Continuous stationery
 * ========================================================================== */

/**
 * Pre-printed variant of the continuous stationery web.
 *
 * - `"plain"` prints nothing but the content itself.
 * - `"ruled"` prints blocks of thin horizontal rules, grouped the
 *   way line-printer forms rule their rows.
 * - `"greenbar"` prints the wide alternating green bands of classic
 *   computer paper.
 *
 * Multipart carbon stationery is not a variant of its own: the
 * second ply is authored through {@link FormFeedSettings.carbon},
 * so every variant can carry a carbon copy.
 */
export type FormFeedVariant = "plain" | "ruled" | "greenbar";

/**
 * Style of the web's or sheet's outer edges — the head where the
 * print starts and the tail where it ends.
 *
 * - `"clean"` keeps the straight, uncut edge.
 * - `"ripped"` tears the edge raggedly, like ripped paper.
 * - `"perforated"` tears along the micro-perforation: a row of dot
 *   remnants with shallow notches, as when a sheet is burst off the
 *   web.
 */
export type FormFeedEdge = "clean" | "ripped" | "perforated";

/**
 * Settings for the continuous stationery experience: a fan-fold
 * web of tractor-feed paper, printed by a dot-matrix printer.
 *
 * The web is one connected strip of paper — pages are joined at
 * perforations instead of bound at a spine, and the margins carry
 * sprocket holes instead of page-block edges. Nothing here reads
 * `ScanSettings`: the reproduction pipeline of the copy modes does
 * not apply.
 */
export interface FormFeedSettings {
  /**
   * Which pre-print the paper carries.
   */
  variant: FormFeedVariant;

  paper: {
    /**
     * Paper luminance from 0 to 1.
     */
    tone: number;

    /**
     * Subtle visual paper texture from 0 to 1.
     */
    texture: number;
  };

  tractor: {
    /**
     * Whether the sprocket-feed margins are present.
     */
    enabled: boolean;

    /**
     * Width of each tractor margin in pixels.
     */
    width: number;

    /**
     * Diameter of the sprocket holes in pixels.
     */
    holeSize: number;

    /**
     * Distance between the sprocket hole centers in pixels.
     */
    pitch: number;

    /**
     * Torn margin edges from 0 to 1, as when the strips have been
     * burst off raggedly.
     */
    burst: number;
  };

  perforation: {
    /**
     * Whether the segments of the web are joined at
     * micro-perforations. Web mode only: the outer edges are
     * styled through {@link FormFeedSettings.edges}.
     */
    enabled: boolean;
  };

  edges: {
    /**
     * Style of the web's or sheet's head — the edge the print
     * starts at.
     */
    start: FormFeedEdge;

    /**
     * Style of the web's or sheet's tail — the edge the print
     * ends at.
     */
    end: FormFeedEdge;
  };

  print: {
    /**
     * Set the web's type in a printer face (monospace) instead of
     * the document's own font.
     */
    dotMatrix: boolean;

    /**
     * Convert the printed ink to grayscale before tone treatment.
     * The pre-print keeps its color.
     */
    grayscale: boolean;

    /**
     * Spread of the printed marks from 0 to 1, thickening the ink
     * the way an impact ribbon does.
     */
    spread: number;

    /**
     * Strength of the horizontal print jitter from 0 to 1, as when
     * the paper feed slips slightly between passes.
     */
    jitter: number;

    /**
     * Ribbon fade from 0 to 1: uneven ink along the print passes.
     */
    fade: number;

    /**
     * Strength of the colored pre-print from 0 to 1.
     */
    intensity: number;
  };

  tone: {
    /**
     * Tone reduction applied to the printed ink.
     */
    mode: ToneMode;

    /**
     * Number of gray levels from 2 to 256 in quantized mode.
     */
    levels: number;

    /**
     * Bitonal threshold from 0 to 1. Higher values produce more black.
     */
    threshold: number;

    /**
     * Dither pattern applied before tone reduction.
     */
    dither: DitherMode;

    /**
     * Dither strength from 0 to 1.
     */
    ditherAmount: number;
  };

  exposure: {
    /**
     * Overall brightness multiplier. 1 leaves the image unchanged.
     */
    brightness: number;

    /**
     * Contrast multiplier. 1 leaves the image unchanged.
     */
    contrast: number;

    /**
     * Uneven illumination across the web from 0 to 1.
     */
    unevenness: number;
  };

  fold: {
    /**
     * Fan-fold zigzag shading from 0 to 1. The creases at the
     * perforations and the alternating light of the stacked
     * folds scale with this value. On a single sheet it shades
     * the creases at the head and tail edges.
     */
    depth: number;
  };

  carbon: {
    /**
     * Visibility of the carbon copy impression from 0 to 1.
     * 0 hides the second ply entirely.
     */
    opacity: number;
  };

  selection: {
    /**
     * Highlight color of selected text, or `"auto"` to derive it
     * from the paper tone.
     */
    background: "auto" | string;

    /**
     * Color of selected text, or `"auto"` to take the paper tone.
     */
    color: "auto" | string;
  };
}

/**
 * Continuous stationery settings as they may be authored in presets
 * and overrides: every numeric value is either a number or a
 * {@link NumericRange}.
 */
export type FormFeedSettingsWithRanges = Rangeable<FormFeedSettings>;

/**
 * Partial settings stored in a continuous stationery preset.
 *
 * A preset may inherit from another preset through `extends`.
 * Numeric values may be authored as {@link NumericRange}s.
 */
export type FormFeedPresetDefinition =
  DeepPartial<FormFeedSettingsWithRanges> & {
    extends?: string;
  };

/**
 * Mapping of continuous stationery preset names to definitions.
 */
export type FormFeedPresetMap = Record<string, FormFeedPresetDefinition>;

/**
 * Options for wrapping a document in the continuous stationery
 * experience.
 */
export interface CourseReaderFormFeedOptions {
  /**
   * Name of the preset to resolve. Defaults to `"endlos-plain"`.
   */
  preset?: string;

  /**
   * Settings merged over the resolved preset. Numeric values may
   * be authored as {@link NumericRange}s.
   */
  overrides?: DeepPartial<FormFeedSettingsWithRanges>;

  /**
   * Seed for deterministic jitter, burst edges, texture and
   * dither noise.
   */
  seed?: string | number;

  /**
   * Custom preset registry. Defaults to the global
   * `formFeedPresets`.
   */
  registry?: FormFeedPresetRegistry;
}

/**
 * Handle returned by `createCourseReaderFormFeed`.
 */
export interface CourseReaderFormFeed {
  /**
   * Wrapper element inserted into the document.
   */
  readonly element: HTMLDivElement;

  /**
   * Original source element, now the first page of the web.
   */
  readonly content: HTMLElement;

  /**
   * Resolved settings currently applied to the web.
   */
  readonly settings: FormFeedSettings;

  /**
   * Merges overrides into the current settings and re-renders.
   * Numeric values may be authored as {@link NumericRange}s.
   */
  update(overrides: DeepPartial<FormFeedSettingsWithRanges>): void;

  /**
   * Removes the wrapper and restores the original document.
   */
  destroy(): void;
}
