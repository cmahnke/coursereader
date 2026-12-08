/* ==========================================================================
 * Continuous stationery — defaults and built-in presets
 * ========================================================================== */

import { Registry } from "./registry.js";
import type {
  DeepPartial,
  FormFeedPresetDefinition,
  FormFeedPresetMap,
  FormFeedSettings,
  FormFeedSettingsWithRanges,
} from "./types.js";
import { deepMerge } from "./utils.js";

/**
 * Baseline settings used when a stationery preset does not override
 * a value: plain white listing paper with intact tractor margins,
 * bold, readable dot-matrix print and a fan-fold stack at half
 * depth.
 */
export const defaultFormFeedSettings: FormFeedSettings = {
  variant: "plain",

  paper: {
    tone: 0.97,
    texture: 0.05,
  },

  tractor: {
    enabled: true,
    width: 44,
    holeSize: 12,
    pitch: 30,
    burst: 0,
  },

  perforation: {
    enabled: true,
  },

  edges: {
    start: "clean",
    end: "clean",
  },

  print: {
    dotMatrix: true,
    grayscale: true,
    spread: 0.2,
    jitter: 0.25,
    fade: 0.2,
    intensity: 1,
  },

  tone: {
    mode: "bitonal",
    levels: 2,
    threshold: 0.7,
    dither: "random",
    ditherAmount: 0.05,
  },

  exposure: {
    brightness: 1.02,
    contrast: 1.15,
    unevenness: 0.08,
  },

  fold: {
    depth: 0.5,
  },

  carbon: {
    opacity: 0,
  },

  selection: {
    background: "auto",
    color: "auto",
  },
};

/**
 * Built-in continuous stationery presets.
 *
 * These presets contain only stationery properties. They are kept
 * in their own registry: the copy presets of the scan pipeline do
 * not apply to the form feed web.
 */
export const builtInFormFeedPresets: FormFeedPresetMap = {
  /**
   * Plain listing paper: untouched tractor margins, hard
   * dot-matrix ink, moderate feed jitter.
   */
  "endlos-plain": {},

  /**
   * Ruled form paper: blocks of thin green rules under the print.
   */
  "endlos-ruled": {
    variant: "ruled",

    print: {
      fade: 0.14,
    },
  },

  /**
   * Classic greenbar computer paper with wide alternating bands.
   */
  "endlos-greenbar": {
    variant: "greenbar",

    print: {
      fade: 0.16,
    },
  },

  /**
   * Multipart carbon stationery: the tractor margins are burst off
   * raggedly and the second ply presses a mirrored impression
   * through the sheet. The print stays on the light side — thin
   * spread, a raised bitonal threshold and strong contrast keep
   * the glyphs crisp under the carbon impression.
   */
  "endlos-carbon": {
    extends: "endlos-plain",

    paper: {
      tone: 0.95,
      texture: 0.07,
    },

    tractor: {
      burst: 0.55,
    },

    print: {
      spread: 0.12,
      jitter: 0.28,
      fade: 0.18,
    },

    tone: {
      threshold: 0.72,
    },

    exposure: {
      contrast: 1.28,
    },

    carbon: {
      opacity: 0.34,
    },
  },
};

/* ==========================================================================
 * Stationery preset registry
 * ========================================================================== */

/**
 * Registry of named continuous stationery presets.
 *
 * Presets are plain serializable objects and may inherit from
 * another preset through `extends`.
 */
export class FormFeedPresetRegistry extends Registry<FormFeedPresetDefinition> {
  /**
   * @param initial - Definitions loaded into the registry.
   */
  constructor(initial: FormFeedPresetMap = {}) {
    super("Form feed preset", true);

    this.load(initial);
  }

  /**
   * Loads stationery presets from a JSON document over HTTP.
   *
   * The document is either a single preset definition — registered
   * under the supplied `name` — or a preset map of
   * `{ presetName: definition }` entries imported wholesale.
   *
   * @param url - URL of the JSON document.
   * @param name - Preset name for a single definition. Required
   * when the document is not a preset map.
   * @returns The registered preset names.
   * @throws {Error} When the fetch fails or the document shape
   * cannot be identified.
   */
  async fromUrl(url: string, name?: string): Promise<string[]> {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(
        `Failed to load stationery presets from "${url}": ${response.status} ${response.statusText}.`,
      );
    }

    const definition = (await response.json()) as
      FormFeedPresetDefinition | FormFeedPresetMap;

    if (typeof definition !== "object" || definition === null) {
      throw new Error(
        `The stationery preset document "${url}" is not a JSON object.`,
      );
    }

    if (name) {
      this.set(name, definition);

      return [name];
    }

    const settingsKeys: ReadonlyArray<keyof FormFeedSettings | "extends"> = [
      "variant",
      "paper",
      "tractor",
      "perforation",
      "print",
      "tone",
      "exposure",
      "fold",
      "carbon",
      "selection",
      "extends",
    ];

    const isSingleDefinition = settingsKeys.some((key) => key in definition);

    if (isSingleDefinition) {
      throw new Error(
        `The stationery preset document "${url}" contains a single preset definition; pass a preset name to formFeedPresets.fromUrl().`,
      );
    }

    for (const [presetName, entry] of Object.entries(
      definition as FormFeedPresetMap,
    )) {
      this.set(presetName, entry);
    }

    return Object.keys(definition);
  }

  /**
   * Registers every definition in a preset map.
   *
   * @param definitions - Presets to add or replace by name.
   */
  import(definitions: FormFeedPresetMap): void {
    for (const [name, definition] of Object.entries(definitions)) {
      this.set(name, definition);
    }
  }

  /**
   * Returns one preset by name, or a map of all presets.
   *
   * @param name - Optional preset name.
   * @returns The requested preset or a map of every preset.
   */
  export(name?: string): FormFeedPresetDefinition | FormFeedPresetMap {
    if (name) {
      return this.get(name);
    }

    const result: FormFeedPresetMap = {};

    for (const presetName of this.names()) {
      result[presetName] = this.get(presetName);
    }

    return result;
  }

  /**
   * Resolves a preset and its inheritance chain into complete
   * settings.
   *
   * The resolved definition is merged over
   * {@link defaultFormFeedSettings}.
   *
   * @param name - Preset name to resolve. Defaults to
   * `"endlos-plain"`.
   * @returns Complete stationery settings.
   * @throws {Error} When the preset is unknown or its `extends`
   * chain is circular.
   */
  resolve(name = "endlos-plain"): FormFeedSettings {
    const stack = new Set<string>();

    const resolveDefinition = (
      presetName: string,
    ): DeepPartial<FormFeedSettingsWithRanges> => {
      if (stack.has(presetName)) {
        throw new Error(
          `Circular stationery preset inheritance involving "${presetName}".`,
        );
      }

      stack.add(presetName);

      const definition = this.get(presetName);
      const parentName = definition.extends;
      const own = { ...definition };

      delete own.extends;

      let result: DeepPartial<FormFeedSettingsWithRanges>;

      if (parentName) {
        result = deepMerge(resolveDefinition(parentName), own);
      } else {
        result = own;
      }

      stack.delete(presetName);

      return result;
    };

    return deepMerge(defaultFormFeedSettings, resolveDefinition(name));
  }
}

/**
 * Global stationery preset registry preloaded with the built-in
 * presets.
 */
export const formFeedPresets = new FormFeedPresetRegistry(
  builtInFormFeedPresets,
);
