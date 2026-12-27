/* Interactive pieces: the system map, the event loop, the rate limiter comparison and the code runner. */
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const lessonLink = (id) => `#lesson-${id.replace(".", "-")}`;

/* ---------- the way of a request through TicketRush ---------- */
const NODES = [
  ["buyer", "Buyer", "browser or app", "3.7", 4], ["limit", "Rate limit", "too fast? 429", "5.4", 5], ["auth", "Login check", "who are you?", "4.7", 4], ["api", "API", "Express, Zod", "4.2", 4],
  ["live", "Live count", "WebSocket", "5.8", 5], ["cache", "Cache", "Redis", "5.3", 5], ["db", "Database", "PostgreSQL", "4.5", 4], ["pay", "Payments", "circuit breaker", "6.2", 6],
  ["email", "Email", "your tickets", "5.10", 5], ["worker", "Worker", "slow work", "5.6", 5], ["queue", "Queue", "BullMQ", "5.5", 5], ["outbox", "Outbox", "nothing gets lost", "6.4", 6],
];
const JOURNEYS = {
  "Book a ticket": [["buyer", "The buyer presses the button. The request carries an Idempotency-Key."], ["limit", "A token is taken from the buyer's limit in Redis."], ["auth", "The signature of the access token is checked."], ["api", "Zod checks the input: at most 6 tickets."], ["db", "One transaction takes the tickets and creates a hold for 5 minutes. Overselling is impossible."], ["outbox", "In the same transaction, the event “booking held” is saved."], ["queue", "A relay moves the event into the queue."], ["worker", "The worker schedules the end of the hold and clears the cache."], ["live", "All open browsers see the new number of tickets."]],
  "Pay for it": [["buyer", "The buyer sends a card token."], ["api", "The booking moves from “held” to “paying”. Only one request can do that."], ["pay", "The provider is called, with a timeout and behind a circuit breaker. No transaction is open."], ["db", "The booking becomes “confirmed”."], ["outbox", "The event “booking confirmed” is saved with it."], ["queue", "The event travels on."], ["worker", "The worker creates an email job. If it fails, it is tried again."], ["email", "The tickets arrive, once."]],
  "Look at an event": [["buyer", "Thousands of people open the page."], ["limit", "Each has a generous limit."], ["api", "The API asks the cache first."], ["cache", "Found? Then the answer is ready in a millisecond. It may be 5 seconds old, and that is fine here."], ["db", "Not found: one request asks the database, and all the others wait for its result."]],
  "Click twice": [["buyer", "The first answer gets lost in a tunnel. The app sends the same request again, with the same key."], ["limit", "It counts like any other request."], ["auth", "The user is known."], ["api", "The API cannot know yet that it is a repetition."], ["db", "The key already exists, so the saved answer is returned. No second booking."]],
  "Redis goes down": [["buyer", "Buyers notice nothing."], ["limit", "The limiter counts in memory instead."], ["auth", "Tokens need no Redis."], ["api", "The cache is skipped."], ["db", "Bookings go on, because the truth is in PostgreSQL."], ["outbox", "Events wait here until the queue is back."]],
};
function systemMap(host) {
  const pick = el("div", { className: "pick" }), nodes = el("div", { className: "nodes" }), title = el("h2"), steps = el("ol", { className: "steps" });
  nodes.innerHTML = `<svg aria-hidden="true"><path/></svg>` + NODES.map(([id, name, sub, lesson, part]) =>
    `<a class="ticket node" data-id="${id}" href="${lessonLink(lesson)}" style="--paper:var(--p${part})"><b>${name}</b><span>${sub}</span><em></em></a>`).join("");
  host.append(pick, el("div", { className: "two" }, nodes, el("div", {}, title, steps)));
  let journey = "Book a ticket";
  const draw = () => {
    const box = nodes.getBoundingClientRect();
    const mid = JOURNEYS[journey].map(([id]) => { const r = nodes.querySelector(`[data-id=${id}]`).getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]; });
    nodes.querySelector("path").setAttribute("d", mid.map((p, i) => (i ? "L" : "M") + p.join(" ")).join(""));
  };
  const show = (name) => {
    journey = name;
    title.textContent = name;
    const order = JOURNEYS[name].map(([id]) => id);
    for (const n of nodes.querySelectorAll(".node")) { const i = order.indexOf(n.dataset.id); n.classList.toggle("off", i < 0); n.querySelector("em").textContent = i < 0 ? "" : i + 1; }
    steps.replaceChildren(...JOURNEYS[name].map(([, text]) => el("li", { textContent: text })));
    for (const b of pick.children) b.setAttribute("aria-pressed", b.textContent === name);
    draw();
  };
  pick.append(...Object.keys(JOURNEYS).map((name) => el("button", { type: "button", textContent: name, onclick: () => show(name) })));
  show(journey);
  const watch = new ResizeObserver(draw);
  watch.observe(nodes);
}

/* ---------- event loop, step by step ---------- */
const LOOP_CODE = ['console.log("A");', 'setTimeout(() => console.log("B"), 0);', 'Promise.resolve().then(() => console.log("C"));', '(async () => {', '  console.log("D");', '  await null;', '  console.log("E");', '})();', 'console.log("F");'];
const LOOP_STEPS = [ // active line, stack, microtasks, tasks, printed, text
  [-1, ["main script"], [], [], "", "The script starts. It is on the call stack until its last line."],
  [0, ["main script", "log A"], [], [], "A", "Normal code runs immediately."],
  [1, ["main script"], [], ["log B"], "A", "The timer is given to the runtime. After 0 ms its callback waits in the task queue."],
  [2, ["main script"], ["log C"], ["log B"], "A", "The promise is already resolved, so its callback goes into the microtask queue."],
  [4, ["main script", "async function"], ["log C"], ["log B"], "A D", "An async function starts like any other function: D is printed now."],
  [5, ["main script"], ["log C", "after await"], ["log B"], "A D", "At await, the rest of the function becomes a microtask. The caller goes on."],
  [8, ["main script", "log F"], ["log C", "after await"], ["log B"], "A D F", "The last line of the script."],
  [2, ["log C"], ["after await"], ["log B"], "A D F C", "The stack is empty. Now ALL microtasks run, the oldest first."],
  [6, ["log E"], [], ["log B"], "A D F C E", "The rest of the async function."],
  [1, ["log B"], [], [], "A D F C E B", "Only now, with no microtasks left, one task runs."],
  [-1, [], [], [], "A D F C E B", "Nothing is waiting any more, so Node exits. Order: A D F C E B."],
];
function eventLoop(host) {
  let i = 0;
  const pre = el("pre"), boxes = el("div", { className: "boxes" }), say = el("p", { className: "say" });
  say.setAttribute("aria-live", "polite");
  const back = el("button", { type: "button", className: "btn", textContent: "Back", onclick: () => go(i - 1) });
  const next = el("button", { type: "button", className: "btn go", onclick: () => go(i === LOOP_STEPS.length - 1 ? 0 : i + 1) });
  const go = (n) => {
    i = Math.max(0, n);
    const [line, stack, micro, tasks, out, text] = LOOP_STEPS[i];
    pre.replaceChildren(...LOOP_CODE.map((c, k) => el("span", { textContent: c, className: k === line ? "on" : "" })));
    const box = (name, items, hot) => { const d = el("div", { className: hot ? "hot" : "" }, el("b", { textContent: name })); d.append(...items.map((t) => el("span", { textContent: t }))); return d; };
    boxes.replaceChildren(box("Call stack", stack, i > 0 && i < 7), box("Microtask queue", micro, i === 7 || i === 8), box("Task queue", tasks, i === 9), box("Printed", out ? out.split(" ") : [], false));
    say.textContent = `${i + 1} of ${LOOP_STEPS.length}. ${text}`;
    back.disabled = i === 0;
    next.textContent = i === LOOP_STEPS.length - 1 ? "Start again" : "Next step";
  };
  host.append(el("h3", { textContent: "Watch the queues" }), el("div", { className: "code" }, pre), boxes, say, el("div", { className: "acts" }, next, back));
  go(0);
}

/* ---------- rate limiting algorithms side by side ---------- */
function rateLimit(host) {
  const LIMIT = 5, WINDOW = 10, SPAN = 20;
  const algorithms = {
    "Fixed window": () => { let w = -1, n = 0; return (t) => { const c = Math.floor(t / WINDOW); if (c !== w) { w = c; n = 0; } return ++n <= LIMIT; }; },
    "Sliding log": () => { let log = []; return (t) => { log = log.filter((x) => x > t - WINDOW); return log.length < LIMIT && !!log.push(t); }; },
    "Token bucket": () => { let tokens = LIMIT, last = 0; return (t) => { tokens = Math.min(LIMIT, tokens + (t - last) * (LIMIT / WINDOW)); last = t; return tokens >= 1 && !!tokens--; }; },
  };
  const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const traffic = {
    "Burst at the boundary": range(10, (i) => 8.6 + i * 0.3),
    "Steady, slightly too fast": range(16, (i) => 0.6 + i * 1.25),
    "One big burst": range(12, (i) => 4 + i * 0.25),
  };
  const pick = el("div", { className: "pick acts" }), lanes = el("div"), note = el("p");
  const show = (name) => {
    lanes.replaceChildren(...Object.entries(algorithms).map(([label, make]) => {
      const allow = make(), dots = el("div", { className: "dots" });
      let ok = 0;
      const line = el("u"); line.style.left = "50%"; dots.append(line);
      for (const t of traffic[name]) { const yes = allow(t); ok += yes; const d = el("i", { className: yes ? "ok" : "", title: `${t.toFixed(1)} s: ${yes ? "allowed" : "429"}` }); d.style.left = `${(t / SPAN) * 100}%`; dots.append(d); }
      return el("div", { className: "lane" }, el("b", { textContent: label }), dots, el("span", { textContent: `${ok} of ${traffic[name].length} ok` }));
    }));
    for (const b of pick.children) { b.classList.toggle("go", b.textContent === name); b.setAttribute("aria-pressed", b.textContent === name); }
    note.textContent = { "Burst at the boundary": "The dashed line is where the fixed window starts to count again. It lets double the limit through within three seconds.", "Steady, slightly too fast": "All three hold back the surplus. The token bucket refuses single requests evenly and never blocks for long.", "One big burst": "All allow five and refuse the rest. The token bucket already has a new token or two at the end." }[name];
  };
  pick.append(...Object.keys(traffic).map((n) => el("button", { type: "button", className: "btn", textContent: n, onclick: () => show(n) })));
  host.append(el("h3", { textContent: "Try it: 5 requests per 10 seconds, over 20 seconds" }), pick, lanes, note);
  show("Burst at the boundary");
}
const WIDGETS = { "event-loop": eventLoop, "rate-limit": rateLimit };

/* ---------- run JavaScript in a worker, with output that looks like Node's ---------- */
const PRELUDE = `
const __show = (v, d = 0) => {
  if (typeof v === "string") return d ? "'" + v.replaceAll("'", "\\\\'") + "'" : v;
  if (typeof v === "bigint") return v + "n";
  if (typeof v === "function") return /^class/.test(String(v)) ? "[class " + v.name + "]" : "[Function: " + (v.name || "anonymous") + "]";
  if (Object.is(v, -0)) return "-0";
  if (typeof v !== "object" || v === null) return String(v);
  if (v instanceof Error) return d ? "[" + v + "]" : String(v.stack || v).split("\\n")[0];
  if (v instanceof Date) return v.toISOString();
  if (d > 3) return Array.isArray(v) ? "[Array]" : "[Object]";
  const wrap = (a, items, b) => { if (!items.length) return a + b; const one = a + " " + items.join(", ") + " " + b; return one.length < 74 ? one : a + "\\n" + items.map((x) => "  " + x.replaceAll("\\n", "\\n  ")).join(",\\n") + "\\n" + b; };
  if (Array.isArray(v)) return wrap("[", Array.from(v, (x) => __show(x, d + 1)), "]");
  if (v instanceof Map) return "Map(" + v.size + ") " + wrap("{", [...v].map(([k, x]) => __show(k, d + 1) + " => " + __show(x, d + 1)), "}");
  if (v instanceof Set) return "Set(" + v.size + ") " + wrap("{", [...v].map((x) => __show(x, d + 1)), "}");
  if (v instanceof Promise) return "Promise { ... }";
  const p = Object.getPrototypeOf(v), name = p === null ? "[Object: null prototype] " : p.constructor && p.constructor !== Object ? p.constructor.name + " " : "";
  return name + wrap("{", Object.keys(v).map((k) => (/^[\\w$]+$/.test(k) ? k : "'" + k + "'") + ": " + __show(v[k], d + 1)), "}");
};
for (const k of ["log", "error", "warn", "info"]) console[k] = (...a) => postMessage(a.map((x) => __show(x)).join(" "));
addEventListener("unhandledrejection", (e) => postMessage("Uncaught " + __show(e.reason)));
`;
function runCode(source, out) {
  out.textContent = "";
  const url = URL.createObjectURL(new Blob([PRELUDE + source], { type: "text/javascript" }));
  let worker;
  try { worker = new Worker(url, { type: "module" }); } catch { out.textContent = "This browser does not allow running code here. Copy it and use Node."; return; }
  const print = (text) => { if (out.textContent.length < 20000) out.textContent += text + "\n"; };
  worker.onmessage = (e) => print(e.data);
  worker.onerror = (e) => { e.preventDefault(); print("Uncaught " + (e.message || "error: check the syntax")); };
  setTimeout(() => { worker.terminate(); URL.revokeObjectURL(url); if (!out.textContent) out.textContent = "(finished without output)"; }, 3000);
}
