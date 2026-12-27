export type Mailer = { send(to: string, subject: string, text: string): Promise<void> };

const createConsoleMailer = (): Mailer => ({
  async send(to, subject) { console.log(`[dev mail] ${to}: ${subject}`); },
});
const createFakeMailer = () => {
  const sent: string[] = [];
  return { sent, async send(to: string) { sent.push(to); } } satisfies Mailer & { sent: string[] };
};

// Business code depends on the shape, not on a package
async function welcome(mailer: Mailer, email: string) { await mailer.send(email, "Welcome!", "Hello"); }

await welcome(createConsoleMailer(), "ada@x.dev");
const fake = createFakeMailer();
await welcome(fake, "bob@x.dev");
console.log("test can check:", fake.sent);
