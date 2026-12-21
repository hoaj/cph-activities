/** The page is light until the visitor chooses dark, whatever their system is set to; the choice is kept in their browser. */
/** In the head, before anything is drawn, so that a dark page is never white first. The colour is --bg of the dark theme in web/style.css. */
const SCRIPT = `try{if(localStorage.getItem("theme")==="dark"){document.documentElement.dataset.theme="dark";document.querySelector('meta[name="theme-color"]').content="#14131f"}}catch{}`;
export const THEME_SCRIPT = `<script>${SCRIPT}</script>`;
/** What lets this one script in the page run, for its Content-Security-Policy. */
export const THEME_CSP = `'sha256-${new Bun.CryptoHasher("sha256").update(SCRIPT).digest("base64")}'`;
