import pg from "pg";
const db = new pg.Client(process.env.DATABASE_URL);
await db.connect();
await db.query("CREATE TEMP TABLE users (id int, email text, role text); INSERT INTO users VALUES (1,'ada@x.dev','admin'), (2,'bob@x.dev','user')");

const input = "nobody' OR '1'='1"; // typed into a form by an attacker

const unsafe = await db.query(`SELECT * FROM users WHERE email = '${input}'`);
console.log("built from strings:", unsafe.rowCount, "rows leaked");

const safe = await db.query("SELECT * FROM users WHERE email = $1", [input]);
console.log("with a parameter:  ", safe.rowCount, "rows");
await db.end();
