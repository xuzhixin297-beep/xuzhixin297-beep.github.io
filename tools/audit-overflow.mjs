const port = 9333;
const target = process.argv[2] || "http://localhost:4321/account/settings/";
const width = Number(process.argv[3] || 390);
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find((t) => t.type === "page");
if (!page) { console.error("no page"); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
};
const send = (method, params = {}) => new Promise((resolve) => { const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })); });
await new Promise((r) => (ws.onopen = r));
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: true });
await send("Page.navigate", { url: target });
await new Promise((r) => setTimeout(r, 3500));
const expr = `(() => {
  const vw = document.documentElement.clientWidth;
  const bad = [...document.querySelectorAll("body *")].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.right > vw + 1 && r.width > 0;
  }).slice(0, 15).map((el) => ({ tag: el.tagName.toLowerCase(), cls: el.className?.toString().slice(0, 60), right: Math.round(el.getBoundingClientRect().right), w: Math.round(el.getBoundingClientRect().width) }));
  return JSON.stringify({ vw, scrollWidth: document.documentElement.scrollWidth, bad });
})()`;
const res = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
console.log(res.result.result.value);
ws.close();
process.exit(0);