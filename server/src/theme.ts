/** The page is light or dark as the visitor's system is, until they choose the other with the button; that choice is kept in their browser. */
/** In the head, before anything is drawn, so that a dark page is never white first. The colour is --bg of the dark theme in web/style.css. */
const SCRIPT = `let t;try{t=localStorage.getItem("theme")}catch{}if(t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches){document.documentElement.dataset.theme="dark";document.querySelector('meta[name="theme-color"]').content="#14131f"}`;
export const THEME_SCRIPT = `<script>${SCRIPT}</script>`;
/** What lets this one script in the page run, for its Content-Security-Policy. */
export const THEME_CSP = `'sha256-${new Bun.CryptoHasher("sha256").update(SCRIPT).digest("base64")}'`;
