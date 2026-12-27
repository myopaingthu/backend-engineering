/* Pages are chosen by the hash: #home, #part-5, #lesson-5-4, #practice, #one-liners, #project, #search */
const $ = (s, root = document) => root.querySelector(s);
const page = $("#page"), side = $("#side"), menu = $("#menu"), shade = $("#shade");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const files = new Map();
const getFile = (path, kind = "json") => {
  if (!files.has(path)) files.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error(r.status); return r[kind](); }).catch((e) => { files.delete(path); throw e; }));
  return files.get(path);
};
let course;

/* ---------- progress: in the artifact's database when there is one, always mirrored in this browser ---------- */
const progress = {
  data: { done: {}, cards: {}, last: "" }, db: null, me: "",
  load() { try { Object.assign(this.data, JSON.parse(localStorage.getItem("handbook") ?? "{}")); } catch { /* private window */ } },
  mirror() { try { localStorage.setItem("handbook", JSON.stringify(this.data)); } catch { /* private window */ } },
  async connect() {
    if (!window.claude?.use) return;
    const [db, user] = await Promise.all([claude.use("db"), claude.use("user")]);
    const id = await user?.id();
    if (!db || !id) return;
    this.db = db; this.me = `data/users/${id}`;
    // One small document per lesson, so two devices never overwrite each other's work
    db.collection(this.me).onSnapshot((snap) => {
      for (const doc of snap.docs) {
        const d = doc.data();
        if (d.kind === "lesson") this.data.done[d.key] = !!d.done;
        if (d.kind === "cards") this.data.cards[d.key] = { ...d.known };
        if (d.kind === "last") this.data.last = String(d.lesson ?? "");
      }
      this.mirror();
      refresh();
    }, () => {});
  },
  save(name, value) { this.mirror(); this.db?.doc(`${this.me}/${name}`).set(value).catch(() => {}); },
  toggle(key) { this.data.done[key] = !this.data.done[key]; this.save(`l-${key}`, { kind: "lesson", key, done: this.data.done[key] }); },
  mark(card, known) {
    const [key, q] = card.id.split(":");
    (this.data.cards[key] ??= {})[q] = known;
    this.save(`c-${key}`, { kind: "cards", key, known: this.data.cards[key] });
  },
  knows(card) { const [key, q] = card.id.split(":"); return this.data.cards[key]?.[q]; },
  visit(id) { if (this.data.last !== id) { this.data.last = id; this.save("last", { kind: "last", lesson: id }); } },
};

/* ---------- small helpers ---------- */
const byId = (id) => course.lessons.find((l) => l.id === id);
const inPart = (n) => course.lessons.filter((l) => l.part === n);
const isDone = (l) => !!progress.data.done[l.key];
const count = (list) => list.filter(isDone).length;
const href = (l) => lessonLink(l.id);
const paper = (n) => `style="--paper:var(--p${n})"`;
const hours = (list) => { const m = list.reduce((a, l) => a + l.minutes, 0); return m < 90 ? `${m} min` : `${Math.round(m / 60)} hours`; };
const nextLesson = () => { const at = course.lessons.findIndex((l) => l.id === progress.data.last); return course.lessons.slice(Math.max(0, at)).find((l) => !isDone(l)) ?? course.lessons.find((l) => !isDone(l)) ?? course.lessons[0]; };

function drawSide() {
  const now = location.hash;
  const open = now.match(/^#(?:lesson|part)-(\d)/)?.[1] ?? "1";
  side.innerHTML = course.parts.map((p) => `<details ${String(p.n) === open ? "open" : ""}><summary><i style="background:var(--p${p.n})"></i>${esc(p.title)}<small>${count(inPart(p.n))}/${inPart(p.n).length}</small></summary><ol>${inPart(p.n).map((l) =>
    `<li><a href="${href(l)}" ${href(l) === now ? 'aria-current="page"' : ""}><span>${l.id}</span><span>${esc(l.title)}</span><span class="tick">${isDone(l) ? "✓" : ""}</span></a></li>`).join("")}</ol></details>`).join("");
}
function toggleMenu(open) { side.classList.toggle("open", open); shade.hidden = !open; menu.setAttribute("aria-expanded", open); }
menu.onclick = () => toggleMenu(!side.classList.contains("open"));
shade.onclick = () => toggleMenu(false);

/* ---------- pages ---------- */
const partCount = (p) => { const ls = inPart(p.n), d = count(ls); return d ? `${d} of ${ls.length} done` : `${ls.length} lessons, ${hours(ls)}`; };
function home() {
  const next = nextLesson(), started = Object.values(progress.data.done).some(Boolean) || progress.data.last;
  page.innerHTML = `
  <section class="hero"><div class="wide">
    <div class="intro"><h1>Backend engineering, from closures to a sold-out show</h1>
    <div><p class="lead">${course.lessons.length} lessons take you from JavaScript basics to a production Node.js backend. One project ties them together: TicketRush, which sells tickets when everybody wants them at once. Follow a request below. Each station opens its lesson.</p>
    <div class="acts"><a class="btn go" href="${href(next)}">${started ? "Continue" : "Start"}: ${next.id} ${esc(next.title)}</a><a class="btn" href="#practice">Practise interview questions</a></div></div></div>
    <div class="map" id="map"></div>
  </div></section>
  <section class="band"><div class="wide">
    <h2>Eight parts, in order</h2><p>New to JavaScript? Start at the top. Preparing for an interview? Look for “often asked”, and practise with the cards.</p>
    <div class="parts">${course.parts.map((p) => `<a class="ticket part" href="#part-${p.n}" ${paper(p.n)}><b>${p.n}</b><span><strong>${esc(p.title)}</strong>${esc(p.text)}</span><small>${partCount(p)}</small></a>`).join("")}</div>
  </div></section>
  <section class="band" style="background:var(--code)"><div class="wide">
    <h2>How to learn with it</h2>
    <ul class="how"><li><b>Read one lesson</b>Each explains one topic in simple words, with an everyday picture first and the details after.</li><li><b>Run the code</b>Most JavaScript examples run right here. Everything else runs from the repository, and every printed output is real.</li><li><b>Answer aloud</b>Say your answer before you open it. That is the closest thing to an interview.</li><li><b>Change the project</b>TicketRush is yours. The exercises tell you what to add.</li></ul>
  </div></section>`;
  systemMap($("#map"));
}
function partPage(n) {
  const p = course.parts[n - 1], ls = inPart(n);
  page.innerHTML = `<header class="top" ${paper(n)}><div class="in"><p class="crumb">Part ${n}</p><h1>${esc(p.title)}</h1><p>${esc(p.text)}</p><p class="facts">${ls.length} lessons, about ${hours(ls)}. ${count(ls)} done.</p></div></header>
  <div class="body"><ol class="rows">${ls.map((l) => `<li><a href="${href(l)}"><b>${l.id}</b><span><strong>${esc(l.title)}</strong><p>${esc(l.summary)}</p></span><small>${isDone(l) ? '<span class="tick">✓ done</span>' : `${l.minutes} min`}${l.asked === "often" ? "<br>often asked" : ""}</small></a></li>`).join("")}</ol></div>`;
}
async function lessonPage(l) {
  const html = await getFile(`content/${l.id.replace(".", "-")}.html`, "text");
  const at = course.lessons.indexOf(l), prev = course.lessons[at - 1], next = course.lessons[at + 1];
  const facts = [`${l.minutes} minutes`, l.asked === "often" ? "<b>Often asked in interviews</b>" : "", l.level === "advanced" ? "Advanced" : ""].filter(Boolean);
  page.innerHTML = `<article class="lesson"><header class="top" ${paper(l.part)}><div class="in"><p class="crumb"><a href="#part-${l.part}">${esc(course.parts[l.part - 1].title)}</a> / ${l.id}</p><h1>${esc(l.title)}</h1><p>${esc(l.summary)}</p><p class="facts">${facts.map((f) => `<span>${f}</span>`).join("")}</p></div></header>
  <div class="body"><nav class="toc" aria-label="In this lesson">${l.toc.map(([id, t]) => `<button type="button" data-to="${esc(id)}">${esc(t)}</button>`).join("")}</nav>
  <p class="runit"><span>Files: <code>npm run lesson ${l.id}</code></span><a href="${course.repo}/tree/main/lessons/${esc(l.dir)}" target="_blank" rel="noopener">See it on GitHub</a>${l.needs ? `<span>Needs <code>docker compose ${/kafka|rabbit/.test(l.needs) ? "--profile brokers " : ""}up -d</code></span>` : ""}</p>
  ${html}
  <div class="end"><button type="button" class="btn done" id="done"></button>${prev ? `<a class="btn" href="${href(prev)}">← ${esc(prev.title)}</a>` : "<span></span>"}${next ? `<a class="btn" href="${href(next)}">${esc(next.title)} →</a>` : ""}</div></div></article>`;
  for (const w of page.querySelectorAll("[data-widget]")) { w.className = "wid"; WIDGETS[w.dataset.widget]?.(w); }
  const done = $("#done"), paint = () => { done.textContent = isDone(l) ? "✓ Done. Click to undo" : "I understand this lesson"; done.setAttribute("aria-pressed", isDone(l)); };
  done.onclick = () => { progress.toggle(l.key); paint(); drawSide(); };
  onProgress = paint; paint();
  progress.visit(l.id);
}

let deck = { part: "0", mode: "open", i: 0, open: false };
async function practice() {
  const cards = await getFile("cards.json");
  const draw = () => {
    const pool = cards.filter((c) => deck.part === "0" || c.l.startsWith(`${deck.part}.`));
    const known = pool.filter((c) => progress.knows(c)).length;
    const list = deck.mode === "open" ? pool.filter((c) => !progress.knows(c)) : pool;
    const card = list[deck.i % Math.max(1, list.length)];
    page.innerHTML = `<div class="sheet"><h1>Practise interview questions</h1><p>Answer aloud, then compare. ${cards.length} questions from all lessons.</p>
    <div class="opts"><select id="deck-part" aria-label="Part"><option value="0">All parts</option>${course.parts.map((p) => `<option value="${p.n}">${p.n}. ${esc(p.title)}</option>`).join("")}</select>
    <select id="deck-mode" aria-label="Which questions"><option value="open">Not known yet</option><option value="all">All questions</option></select><button type="button" class="btn" id="mix">Random question</button></div>
    ${card ? `<div class="ticket card" ${paper(card.l[0])}><a href="${lessonLink(card.l)}">${card.l} ${esc(byId(card.l).title)}</a><h2>${card.q}</h2>${deck.open ? `<div class="ans">${card.a}</div><div class="acts"><button type="button" class="btn go" id="yes">I knew it</button><button type="button" class="btn" id="no">Ask me again</button></div>` : `<div class="acts"><button type="button" class="btn go" id="show">Show the answer</button></div>`}</div>`
      : `<div class="ticket card" ${paper(3)}><h2>You know every question here.</h2><p>Choose another part, or repeat all questions.</p></div>`}
    <div class="meter"><i style="width:${pool.length ? (known / pool.length) * 100 : 0}%"></i></div><p class="keys">${known} of ${pool.length} known. Keys: space shows the answer, 1 = knew it, 2 = again.</p></div>`;
    $("#deck-part").value = deck.part; $("#deck-mode").value = deck.mode;
    $("#deck-part").onchange = (e) => { deck = { ...deck, part: e.target.value, i: 0, open: false }; draw(); };
    $("#deck-mode").onchange = (e) => { deck = { ...deck, mode: e.target.value, i: 0, open: false }; draw(); };
    $("#mix").onclick = () => { deck.i = Math.floor(Math.random() * Math.max(1, list.length)); deck.open = false; draw(); };
    const answer = (yes) => { progress.mark(card, yes); if (!(yes && deck.mode === "open")) deck.i++; deck.open = false; draw(); };
    if ($("#show")) $("#show").onclick = () => { deck.open = true; draw(); };
    if ($("#yes")) { $("#yes").onclick = () => answer(true); $("#no").onclick = () => answer(false); }
  };
  onProgress = () => { if (!deck.open) draw(); };
  draw();
}
document.addEventListener("keydown", (e) => {
  if (location.hash !== "#practice" || /INPUT|SELECT|TEXTAREA|BUTTON|^A$/.test(e.target.tagName)) return;
  const b = { " ": "#show", 1: "#yes", 2: "#no" }[e.key];
  if (b && $(b)) { e.preventDefault(); $(b).click(); }
});

async function liners() {
  const list = await getFile("liners.json");
  page.innerHTML = `<div class="sheet"><h1>One-liners for the night before</h1><p>${list.length} sentences you can say in an interview. Hide them, say your own version, then tap to compare.</p><div class="opts"><button type="button" class="btn go" id="hide">Hide the sentences</button></div><div id="all">${course.parts.map((p) =>
    `<h2 ${paper(p.n)}>${esc(p.title)}</h2><dl>${list.filter((x) => x.l.startsWith(`${p.n}.`)).map((x) => `<div><dt>${x.t}<a href="${lessonLink(x.l)}">${x.l}</a></dt><dd>${x.s}</dd></div>`).join("")}</dl>`).join("")}</div></div>`;
  const all = $("#all");
  $("#hide").onclick = (e) => { const on = all.classList.toggle("hide"); e.target.textContent = on ? "Show the sentences" : "Hide the sentences"; all.querySelectorAll(".seen").forEach((d) => d.classList.remove("seen")); };
  all.onclick = (e) => e.target.closest("dd")?.classList.toggle("seen");
}

function project() {
  const link = (path, text) => `<a href="${course.repo}/blob/main/${path}" target="_blank" rel="noopener"><code>${text}</code></a>`;
  const l = (id) => `<a href="${lessonLink(id)}">${id}</a>`;
  page.innerHTML = `<header class="top" ${paper(8)}><div class="in"><h1>TicketRush, the project</h1><p>A booking backend that sells limited tickets to a crowd. Small enough to read in an evening, with the problems of a large system.</p></div></header><div class="body">
  <h2>Run it</h2><p>You need Node 22.18 or newer, Docker and Git.</p>
  <figure class="code"><figcaption><span>terminal</span><span class="tools"><button type="button" data-copy>Copy</button></span></figcaption><pre><code>git clone ${course.repo}.git
cd backend-engineering
npm install
docker compose up -d      # PostgreSQL and Redis
cp .env.example .env
npm run migrate
npm run seed
npm start                 # the API, http://localhost:3000
npm run worker            # in a second terminal
npm run rush              # in a third: 500 buyers, 100 tickets</code></pre></figure>
  <h2>What the rush looks like</h2><p>2,000 buyers want 100 tickets at the same moment. Some click twice. This is a real run on a small machine with two CPU cores:</p>
  <figure class="code out"><figcaption><span>$ npm run rush -- 2000 100</span></figcaption><pre><code>2000 buyers, 100 tickets, 2400 requests in 2.97s
201 held          100
201 replayed       20
409 sold_out     2280
latency  p50 2227ms  p95 2748ms  p99 2790ms
database available=0 booked=100  NOT OVERSOLD</code></pre></figure>
  <h2>The API</h2><div class="scroll"><table><thead><tr><th>Request</th><th>What it does</th><th>Lesson</th></tr></thead><tbody>
  ${[["POST /v1/auth/register", "create an account", "4.7"], ["POST /v1/auth/login", "get an access and a refresh token", "4.7"], ["POST /v1/auth/refresh", "rotate the refresh token", "4.7"], ["GET /v1/events", "list, with a cursor", "4.3"], ["GET /v1/events/:id", "one event, cached", "5.3"], ["POST /v1/events", "organizers only", "4.8"], ["POST /v1/bookings", "hold tickets, idempotent", "6.1"], ["POST /v1/bookings/:id/pay", "pay for a hold", "6.2"], ["GET /ws?eventId=1", "live ticket count (WebSocket)", "5.8"], ["GET /healthz, /readyz, /metrics", "for the platform", "6.7"]].map(([a, b, c]) => `<tr><td><code>${a}</code></td><td>${b}</td><td>${l(c)}</td></tr>`).join("")}</tbody></table></div>
  <h2>Read the code in this order</h2><ol>
  <li>${link("app/src/app.ts", "app.ts")} shows the way of each request on one screen (${l("4.2")}).</li>
  <li>${link("app/src/modules/bookings/service.ts", "bookings/service.ts")} is the heart: stock, idempotency, payment, expiry (${l("4.5")}, ${l("6.1")}).</li>
  <li>${link("app/migrations/001_init.sql", "001_init.sql")} has the tables, with constraints as the last defence (${l("4.4")}).</li>
  <li>${link("app/src/lib/outbox.ts", "outbox.ts")} and ${link("app/src/worker.ts", "worker.ts")} do what happens after the answer (${l("6.4")}, ${l("5.5")}).</li>
  <li>${link("app/src/lib/cache.ts", "cache.ts")} and ${link("app/src/middleware/rateLimit.ts", "rateLimit.ts")} survive a Redis failure (${l("5.3")}, ${l("5.4")}).</li>
  <li>${link("app/test/bookings.test.ts", "bookings.test.ts")} proves the promises, with 60 buyers racing for 10 tickets (${l("4.10")}).</li></ol>
  <h2>Make it yours</h2><p>In an interview, the best project is one that you changed. Good first additions:</p><ol><li>Cancel a hold: <code>DELETE /v1/bookings/:id</code> (${l("8.3")}).</li><li>A waiting list that gets expired tickets (${l("8.3")}).</li><li>A “sold out” flag in Redis that answers late buyers without the database (${l("5.3")}).</li><li>A payment webhook with a signature check (${l("6.11")}).</li><li>Traces with OpenTelemetry (${l("6.6")}).</li></ol>
  <h2>The second project: OrderFlow</h2><p>TicketRush is a modular monolith. For microservices, the course uses <a href="https://github.com/myopaingthu/OrderFlow-Integration-Hub" target="_blank" rel="noopener">OrderFlow Integration Hub</a>: six NestJS services that move an order through stock, picking and delivery with Kafka.</p>
  <div class="scroll"><table><thead><tr><th>In OrderFlow</th><th>What to look at</th><th>Lesson</th></tr></thead><tbody>${[["api-service", "order and event saved in one transaction", "7.5"], ["outbox-publisher", "from the database to Kafka", "7.5"], ["stock-worker", "consumer group, inbox, next event", "7.2"], ["libs/kafka", "retries with heartbeats, dead letters, crash recovery", "7.6"], ["dlq-worker", "stores failed messages for replay", "7.6"], ["all together", "a saga as choreography", "7.7"]].map(([a, b, c]) => `<tr><td><code>${a}</code></td><td>${b}</td><td>${l(c)}</td></tr>`).join("")}</tbody></table></div>
  <p>Lesson ${l("7.10")} prepares you to present it, with likely questions and five upgrades that make it stronger.</p></div>`;
}

let lastQuery = "";
async function searchPage() {
  page.innerHTML = `<div class="sheet"><h1>Search the lessons</h1><input id="find" type="search" placeholder="closure, SKIP LOCKED, stampede…" aria-label="Search" autocomplete="off"><ul class="hits" id="hits"></ul></div>`;
  const find = $("#find"), hits = $("#hits"), all = await getFile("search.json");
  const run = () => {
    lastQuery = find.value;
    const words = find.value.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    if (!words.length) { hits.innerHTML = ""; return; }
    const found = all.map((s) => {
      const title = byId(s.l).title.toLowerCase(), head = s.h.toLowerCase(), text = s.t.toLowerCase();
      if (!words.every((w) => title.includes(w) || head.includes(w) || text.includes(w))) return null;
      return { s, score: words.reduce((n, w) => n + (title.includes(w) ? 8 : 0) + (head.includes(w) ? 5 : 0) + Math.min(4, text.split(w).length - 1), 0) };
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    const mark = new RegExp(`(${words.map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
    const best = [], per = {};
    for (const f of found) if ((per[f.s.l] = (per[f.s.l] ?? 0) + 1) <= 2 && best.length < 30) best.push(f);
    hits.innerHTML = best.map(({ s }) => {
      const at = Math.max(0, s.t.toLowerCase().indexOf(words[0]) - 60);
      return `<li><a href="${lessonLink(s.l)}" data-section="${esc(s.id)}"><b>${s.l} ${esc(byId(s.l).title)}</b>${s.h ? ` / ${esc(s.h)}` : ""}<br>${at ? "…" : ""}${esc(s.t.slice(at, at + 190)).replace(mark, "<mark>$1</mark>")}…</a></li>`;
    }).join("") || "<li>Nothing found. Try one shorter word.</li>";
  };
  find.oninput = run; find.value = lastQuery; run(); find.focus();
}

/* ---------- router and shared clicks ---------- */
let onProgress = () => {}, jump = "", shown = 0;
function refresh() { if (course) { drawSide(); onProgress(); } }
async function route() {
  const turn = ++shown, name = location.hash.slice(1) || "home";
  const lesson = name.match(/^lesson-(\d)-(\d+)$/), part = name.match(/^part-(\d)$/);
  toggleMenu(false);
  onProgress = () => {};
  document.body.classList.toggle("has-side", !!(lesson || part));
  for (const a of document.querySelectorAll(".bar nav a")) a.toggleAttribute("aria-current", a.hash === `#${name}`);
  drawSide();
  try {
    const l = lesson && byId(`${lesson[1]}.${lesson[2]}`);
    if (l) await lessonPage(l);
    else if (part && course.parts[part[1] - 1]) partPage(Number(part[1]));
    else await ({ practice, "one-liners": liners, project, search: searchPage }[name] ?? home)();
  } catch { page.innerHTML = `<p class="wait">This page could not be loaded. Check your connection and <a href="${esc(location.hash)}" onclick="route()">try again</a>.</p>`; }
  if (turn !== shown) return;
  const target = jump && document.getElementById(jump);
  jump = "";
  if (target) target.scrollIntoView(); else scrollTo(0, 0);
  if (name !== "search") page.focus({ preventScroll: true });
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button, a");
  if (!b) return;
  if (b.dataset.section) jump = b.dataset.section;
  if (b.dataset.to) document.getElementById(b.dataset.to)?.scrollIntoView({ behavior: "smooth" });
  if (b.closest("#side") && b.hash === location.hash) toggleMenu(false);
  const box = b.closest(".code");
  if ("copy" in b.dataset) {
    try { await navigator.clipboard.writeText($("textarea", box)?.value ?? $("pre code", box).textContent.trimEnd()); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; }
    setTimeout(() => (b.textContent = "Copy"), 1500);
  }
  if ("run" in b.dataset) {
    let area = $("textarea", box);
    if (!area) {
      const pre = $("pre", box), code = pre.textContent.trimEnd();
      area = el("textarea", { value: code, spellcheck: false, rows: Math.min(26, code.split("\n").length + 1) });
      area.setAttribute("aria-label", "Code to run");
      area.onkeydown = (k) => { if (k.key === "Enter" && (k.metaKey || k.ctrlKey)) { k.preventDefault(); b.click(); } };
      pre.hidden = true;
      pre.after(area, el("pre", { className: "live" }));
      b.textContent = "Run";
      b.before(el("button", { type: "button", textContent: "Reset", onclick: () => { area.value = code; } }));
    }
    runCode(area.value, $(".live", box));
  }
});
addEventListener("hashchange", route);
progress.load();
getFile("course.json").then((c) => { course = c; route(); progress.connect().catch(() => {}); }, () => { page.innerHTML = '<p class="wait">The lessons could not be loaded. Reload the page.</p>'; });
