// Smoke test for src/lib/forum.js rendering helpers under a DOM (via Vite SSR).
// Run: node tools/verify-forum-render.mjs
import { JSDOM } from "jsdom";
import { createServer } from "vite";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://anteimudane.com/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Node = dom.window.Node;
globalThis.HTMLElement = dom.window.HTMLElement;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });

const server = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

let forum;
try {
  forum = await server.ssrLoadModule("/src/lib/forum.js");
} finally {
  await server.close();
}

const { renderMarkdown, sanitizeSvg, plainExcerpt, initials, formatDate, FORUM_SUBJECTS, localizedPost, localizedComment } = forum;

const stale = localizedPost(
  { id: "p1", title: "Fresh title", body: "Fresh body", updated_at: "2026-12-06T13:36:13+00:00" },
  { posts: { p1: { title: "旧标题", body: "旧正文", updated_at: "2026-12-06T13:25:32+00:00" } } }
);
const fresh = localizedPost(
  { id: "p2", title: "Hello", body: "Body", updated_at: "2026-12-06T13:36:13+00:00" },
  { posts: { p2: { title: "你好", body: "正文", updated_at: "2026-12-06T13:36:13+00:00" } } }
);
const legacy = localizedPost(
  { id: "p3", title: "Legacy", body: "Body", updated_at: "2026-12-06T13:36:13+00:00" },
  { posts: { p3: { title: "旧版译文", body: "旧版" } } }
);
const comment = localizedComment({ id: "c1", body: "Nice" }, { comments: { c1: { body: "不错" } } });

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

const md = renderMarkdown("Energy is $E = mc^2$ here\nnext line\n\n$$\\int_0^1 x^2\\,dx = \\tfrac13$$\n\n**bold** and *italic*");
check("stale translation ignored", stale.title === "Fresh title" && stale.body === "Fresh body");
check("matching translation applied", fresh.title === "你好" && fresh.translated === true);
check("translation without revision kept", legacy.title === "旧版译文");
check("comment translation applied", comment.body === "不错");
check("inline math rendered", md.includes('class="katex"') && !md.includes("$E = mc^2$"), md.slice(0, 120));
check("display math rendered", /katex-display/.test(md));
check("bold rendered", md.includes("<strong>bold</strong>"));
check("hard line break kept", /<br\s*\/?>/.test(md));

const unsafe = renderMarkdown('<img src=x onerror="alert(1)"><script>alert(2)</script>[x](javascript:alert(3))');
check("script tag stripped", !/<script/i.test(unsafe));
check("event handler stripped", !/onerror/i.test(unsafe));
check("javascript: href stripped", !/javascript:/i.test(unsafe), unsafe);

const badMath = renderMarkdown("broken $\\frac{1}{$ end");
check("bad math does not throw", typeof badMath === "string" && badMath.length > 0);
check("bad math visible as text", /frac/.test(badMath));

const svg = sanitizeSvg(
  '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10" style="fill:red"/><script>alert(2)</script><a href="javascript:alert(3)"><text>x</text></a></svg>',
);
check("svg keeps shapes", /<rect/.test(svg), svg.slice(0, 120));
check("svg drops script", !/<script/i.test(svg));
check("svg drops onload", !/onload/i.test(svg));
check("svg drops javascript href", !/javascript:/i.test(svg));

check("excerpt truncates", plainExcerpt("# Title\n\n" + "word ".repeat(60), 40).length <= 41);
check("initials from name", initials("ada lovelace") === "A", initials("ada lovelace"));
check("initials fallback", initials("") === "?");
check("date is human readable", /2026/.test(formatDate("2026-01-02T03:04:05Z")));
check(
  "subjects isolated",
  Object.keys(FORUM_SUBJECTS).join(",") === "physics,mathematics,philosophy",
  Object.keys(FORUM_SUBJECTS).join(","),
);

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail && !r.ok ? `  -> ${r.detail}` : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
