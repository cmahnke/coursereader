import { formFeedStyles } from "./formfeed-styles.generated.js";

const STYLE_ID = "cr-formfeed-styles";

export function installFormFeedStyles(): void {
  if (document.getElementById(STYLE_ID)) {
    return;
  }

  const style = document.createElement("style");

  style.id = STYLE_ID;

  style.textContent = formFeedStyles;

  document.head.append(style);
}
