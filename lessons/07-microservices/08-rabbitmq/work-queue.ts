import { setTimeout as sleep } from "node:timers/promises";
import amqp from "amqplib";

const connection = await amqp.connect(process.env.RABBITMQ_URL ?? "amqp://localhost:5672");
const setup = await connection.createChannel();
const id = Date.now(); // new queues for each run
await setup.assertQueue(`tickets.dead.${id}`, { durable: true });
await setup.assertQueue(`tickets.${id}`, {
  durable: true, // the queue survives a restart
  arguments: {
    "x-queue-type": "quorum", // copied to several brokers: the right type for important data
    "x-dead-letter-exchange": "", // the default exchange delivers by queue name
    "x-dead-letter-routing-key": `tickets.dead.${id}`,
  },
});

const done = { fast: 0, slow: 0 };
async function startWorker(name: keyof typeof done, ms: number) {
  const channel = await connection.createChannel();
  await channel.prefetch(1); // give me the next one when I have finished
  await channel.consume(`tickets.${id}`, async (message) => {
    if (!message) return;
    const { n } = JSON.parse(String(message.content));
    if (n === 13) { channel.nack(message, false, false); return; } // hopeless: to the dead letters
    await sleep(ms);
    done[name]++;
    channel.ack(message);
  });
}
await startWorker("fast", 5);
await startWorker("slow", 60);
for (let n = 1; n <= 40; n++) setup.sendToQueue(`tickets.${id}`, Buffer.from(JSON.stringify({ n })), { persistent: true });
while (done.fast + done.slow < 39) await sleep(20);
await sleep(100);

console.log("all done:", done.fast + done.slow, "| the fast worker did more:", done.fast > done.slow);
console.log("dead letters:", (await setup.checkQueue(`tickets.dead.${id}`)).messageCount);
await setup.deleteQueue(`tickets.${id}`);
await setup.deleteQueue(`tickets.dead.${id}`);
await connection.close();
