import { embedLabLinks } from "../lib/lab-embeds.js";

document.querySelectorAll(".markdown-content, .article-content").forEach(embedLabLinks);
