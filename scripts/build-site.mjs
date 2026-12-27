/** Turns lessons/ into a static website in site/dist. No framework: HTML fragments + JSON + three small scripts. */
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import hljs from "highlight.js";
import { Marked } from "marked";
import { listLessons, root } from "./lesson-files.mjs";

const REPO = "https://github.com/myopaingthu/backend-engineering";
const dist = join(root, "site/dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "content"), { recursive: true });
for (const f of ["index.html", "style.css", "app.js", "widgets.js"]) cpSync(join(root, "site", f), join(dist, f));

const PARTS = {
  "01-javascript": ["JavaScript", "The language itself: closures, this, promises, the event loop. Interviews start here."],
  "02-typescript": ["TypeScript", "Types that prevent bugs, from everyday unions to the types inside libraries."],
  "03-nodejs": ["Node.js core", "What happens under your framework: libuv, streams, processes, HTTP, worker threads."],
  "04-apis": ["Building APIs", "Frameworks, REST, PostgreSQL, transactions, login, permissions, security, tests."],
  "05-libraries": ["Essential backend libraries", "Redis, caching, rate limiting, queues, scheduling, real time, logging: what to choose and why."],
  "06-advanced": ["Advanced backend engineering", "Idempotency, resilience, outbox, brokers, observability, deployment, scaling, architecture."],
  "07-microservices": ["Microservices and events", "Kafka, RabbitMQ, outbox and inbox, sagas, dead letters, gateways. Explained with a second project, OrderFlow."],
  "08-interviews": ["Interview room", "Your story, system design from start to finish, and drills."],
};

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slug = (s) => s.toLowerCase().replace(/<[^>]+>|&\w+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const plain = (html) => html.replace(/<figcaption>.*?<\/figcaption>/gs, " ").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const ids = new Set(listLessons().map((l) => l.id));

// Which examples can run in a browser tab? Plain JavaScript that uses nothing from Node
const needsNode = /\bimport\b|\brequire\(|\bprocess\b|\bBuffer\b|\bsetImmediate\b|\bglobal\.|\.stack\b|\bmodule\.|performance\.now/;

const languages = { js: "javascript", ts: "typescript", jsonc: "json", sql: "sql", bash: "bash", json: "json", lua: "lua", dockerfile: "dockerfile" };
let current;
const marked = new Marked({
  renderer: {
    code({ text, lang = "" }) {
      const [language, ...rest] = lang.split(" ");
      const info = rest.join(" ");
      const file = info.match(/file=(\S+)/)?.[1];
      const command = info.match(/output="([^"]+)"/)?.[1];
      const html = languages[language] ? hljs.highlight(text, { language: languages[language] }).value : escape(text);
      if (command) return `<figure class="code out"><figcaption><span>$ ${escape(command)}</span></figcaption><pre><code>${html}</code></pre></figure>`;
      const runnable = language === "js" && file && !needsNode.test(text);
      const link = file ? `<a href="${REPO}/blob/main/lessons/${current.dir}/${file}">${escape(file)}</a>` : `<span>${language === "text" ? "" : language}</span>`;
      const plainBlock = !file && (language === "text" || !language);
      return `<figure class="code${plainBlock ? " plain" : ""}">${plainBlock ? "" : `<figcaption>${link}<span class="tools">${runnable ? '<button type="button" data-run>Edit and run</button>' : ""}<button type="button" data-copy>Copy</button></span></figcaption>`}<pre><code>${html}</code></pre></figure>`;
    },
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens);
      return `<h${depth} id="${slug(html)}">${html}</h${depth}>`;
    },
    link({ href, tokens }) {
      const url = href.startsWith("../../../") ? `${REPO}/blob/main/${href.slice(9)}` : href;
      return `<a href="${escape(url)}" target="_blank" rel="noopener">${this.parser.parseInline(tokens)}</a>`;
    },
    table(token) {
      const row = (cells, tag) => `<tr>${cells.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join("")}</tr>`;
      return `<div class="scroll"><table class="cols${token.header.length}"><thead>${row(token.header, "th")}</thead><tbody>${token.rows.map((r) => row(r, "td")).join("")}</tbody></table></div>`;
    },
    blockquote({ tokens }) {
      const html = this.parser.parse(tokens);
      const kind = html.match(/\[!(TIP|WARNING|NOTE)\]/)?.[1];
      const names = { TIP: "Remember", WARNING: "Watch out", NOTE: "Note" };
      return kind ? `<aside class="call ${kind.toLowerCase()}"><b>${names[kind]}</b>${html.replace(/\[![A-Z]+\]\s*/, "")}</aside>` : `<blockquote>${html}</blockquote>`;
    },
    html({ text }) {
      const widget = text.match(/<!-- widget: ([\w-]+) -->/)?.[1];
      return widget ? `<div data-widget="${widget}"></div>` : text;
    },
  },
});

/** "lesson 5.3" becomes a link, but not inside code, links or tags */
function linkLessons(html) {
  let depth = 0;
  return html.split(/(<[^>]+>)/).map((part) => {
    if (part.startsWith("<")) {
      if (/^<(a|pre|code|button)\b/.test(part)) depth++;
      else if (/^<\/(a|pre|code|button)>/.test(part)) depth--;
      return part;
    }
    if (depth) return part;
    return part.replace(/\b([Ll]essons? |, |and |to |\()(\d\.\d{1,2})\b/g, (all, before, id) =>
      ids.has(id) && (/esson/.test(before) || /esson|^\d+\. /.test(part)) ? `${before}<a href="#lesson-${id.replace(".", "-")}">${id}</a>` : all);
  }).join("");
}
const render = (md) => linkLessons(marked.parse(md));

/** Split markdown at headings of one level, ignoring lines inside code fences */
function split(md, level) {
  const mark = "#".repeat(level) + " ";
  const parts = [{ title: null, lines: [] }];
  let fence = false;
  for (const line of md.split("\n")) {
    if (line.startsWith("```")) fence = !fence;
    if (!fence && line.startsWith(mark)) parts.push({ title: line.slice(mark.length), lines: [] });
    else parts.at(-1).lines.push(line);
  }
  return parts.map((p) => ({ title: p.title, body: p.lines.join("\n").trim() }));
}

const course = { repo: REPO, parts: [], lessons: [] };
const cards = [], liners = [], search = [];
for (const lesson of listLessons()) {
  current = lesson;
  const key = lesson.dir.split("/")[1].slice(3); // stable: does not change when lessons are renumbered
  if (!course.parts.some((p) => p.dir === lesson.part)) {
    const [title, text] = PARTS[lesson.part];
    course.parts.push({ n: course.parts.length + 1, dir: lesson.part, title, text });
  }
  const page = [], toc = [];
  for (const section of split(lesson.body.replace(/^\s*# .*\n/, ""), 2)) {
    const id = section.title ? slug(section.title) : "";
    if (section.title) toc.push([id, section.title.replace(/`/g, "")]);
    const head = section.title ? `<h2 id="${id}">${marked.parseInline(section.title)}</h2>` : "";
    if (section.title === "Interview questions") {
      const [intro, ...questions] = split(section.body, 3);
      page.push(`<section class="qa">${head}${render(intro.body)}${questions.map((q) => {
        const answer = render(q.body);
        const question = marked.parseInline(q.title);
        cards.push({ id: `${key}:${slug(q.title)}`, l: lesson.id, q: question, a: answer });
        return `<details><summary>${question}</summary><div>${answer}</div></details>`;
      }).join("")}</section>`);
    } else if (section.title === "Exercises") {
      const [intro, ...tasks] = split(section.body, 3);
      page.push(`<section class="ex">${head}${render(intro.body)}${tasks.map((t) => `<article><h3>${linkLessons(marked.parseInline(t.title))}</h3>${render(t.body)}</article>`).join("")}</section>`);
    } else if (section.title === "One-liners") {
      const html = render(section.body);
      for (const m of section.body.matchAll(/^- \*\*(.+?)\*\*: (.+)$/gm)) liners.push({ l: lesson.id, t: marked.parseInline(m[1]), s: marked.parseInline(m[2]) });
      page.push(`<section class="lines">${head}${html}</section>`);
    } else {
      page.push(`<section>${head}${render(section.body)}</section>`);
    }
    search.push({ l: lesson.id, id, h: section.title?.replace(/`/g, "") ?? "", t: plain(render(section.body)) });
  }
  const file = `${lesson.id.replace(".", "-")}.html`;
  writeFileSync(join(dist, "content", file), page.join("\n"));
  course.lessons.push({
    id: lesson.id, key, part: Number(lesson.id.split(".")[0]), title: lesson.title, summary: lesson.summary, minutes: Number(lesson.minutes),
    asked: lesson.asked, level: lesson.level ?? "", needs: lesson.needs ?? "", dir: lesson.dir, toc,
  });
}
const lines = (list) => `[\n${list.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`;
writeFileSync(join(dist, "course.json"), JSON.stringify(course, null, 1));
writeFileSync(join(dist, "cards.json"), lines(cards));
writeFileSync(join(dist, "liners.json"), lines(liners));
writeFileSync(join(dist, "search.json"), lines(search));
console.log(`site/dist: ${course.lessons.length} lessons, ${cards.length} questions, ${liners.length} one-liners`);
