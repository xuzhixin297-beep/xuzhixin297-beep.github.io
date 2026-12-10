/**
 * Prints capacity indicators for the published site against the thresholds
 * recorded in docs/capacity-and-deployment-plan.md.
 *
 * Run with `npm run capacity`. Exit code stays 0 — this is a report, not a gate.
 */
import { statSync, readdirSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const MB = 1024 * 1024;

function walk(dir, out = { files: 0, bytes: 0, html: 0 }) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (!entry.isFile()) continue;
    out.files += 1;
    out.bytes += statSync(full).size;
    if (entry.name.endsWith(".html")) out.html += 1;
  }
  return out;
}

function dirSize(path) {
  return existsSync(path) ? walk(path).bytes : null;
}

const fmt = (bytes) => (bytes === null ? "—" : `${(bytes / MB).toFixed(1)} MB`);
const status = (bytes, watch, act) => {
  if (bytes === null) return "—";
  if (bytes >= act) return "ACT";
  if (bytes >= watch) return "WATCH";
  return "OK";
};

const dist = existsSync(join(root, "dist")) ? walk(join(root, "dist")) : null;
const images = walk(join(root, "public", "images"));
const gitBytes = dirSize(join(root, ".git"));

const treePath = join(root, "knowledge-studio", "data", "knowledge-tree.json");
let treeBytes = null;
let nodes = 0;
let articles = 0;
let characters = 0;
if (existsSync(treePath)) {
  treeBytes = statSync(treePath).size;
  const parsed = JSON.parse(readFileSync(treePath, "utf8"));
  const roots = Array.isArray(parsed) ? parsed : Array.isArray(parsed.tree) ? parsed.tree : [parsed];
  const stack = [...roots];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    nodes += 1;
    const content = typeof node.content === "string" ? node.content : "";
    if (content.trim()) {
      articles += 1;
      characters += content.length;
    }
    if (Array.isArray(node.children)) stack.push(...node.children);
  }
}

const rows = [
  {
    name: "dist/",
    now: dist?.bytes ?? null,
    detail: `${dist?.html ?? 0} pages / ${dist?.files ?? 0} files`,
    watch: 100 * MB,
    act: 200 * MB,
    plan: "C / D",
  },
  {
    name: "public/images/",
    now: images.bytes,
    detail: `${images.files} images`,
    watch: 100 * MB,
    act: 200 * MB,
    plan: "compress / external",
  },
  {
    name: "knowledge-tree.json",
    now: treeBytes,
    detail: `${nodes} nodes / ${articles} articles / ${characters.toLocaleString()} chars`,
    watch: 16 * MB,
    act: 32 * MB,
    plan: "split files",
  },
  {
    name: ".git",
    now: gitBytes,
    detail: "history included",
    watch: 300 * MB,
    act: 500 * MB,
    plan: "LFS / external",
  },
];

const pad = (value, width) => String(value).padEnd(width);

console.log("\nCapacity report - thresholds: docs/capacity-and-deployment-plan.md\n");
console.log(pad("Metric", 22) + pad("Now", 10) + pad("Status", 8) + pad("Watch", 10) + pad("Act", 10) + "Plan");
console.log("-".repeat(88));
for (const row of rows) {
  console.log(
    pad(row.name, 22) +
      pad(fmt(row.now), 10) +
      pad(status(row.now, row.watch, row.act), 8) +
      pad(fmt(row.watch), 10) +
      pad(fmt(row.act), 10) +
      row.plan,
  );
}
console.log("-".repeat(88));
for (const row of rows) console.log(`${pad(row.name, 22)} ${row.detail}`);
console.log("");
