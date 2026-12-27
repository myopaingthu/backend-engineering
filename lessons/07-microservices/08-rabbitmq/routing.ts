import amqp from "amqplib";

const connection = await amqp.connect(process.env.RABBITMQ_URL ?? "amqp://localhost:5672");
const channel = await connection.createConfirmChannel(); // the broker confirms what it has received
await channel.assertExchange("lesson.events", "topic", { durable: false, autoDelete: true });

const inbox: Record<string, string[]> = {};
async function subscribe(name: string, pattern: string) {
  const { queue } = await channel.assertQueue("", { exclusive: true }); // a temporary queue with a random name
  await channel.bindQueue(queue, "lesson.events", pattern);
  inbox[name] = [];
  await channel.consume(queue, (message) => {
    if (!message) return;
    inbox[name]!.push(message.fields.routingKey);
    channel.ack(message);
  });
}
await subscribe("stock ", "order.created"); // one exact kind
await subscribe("email ", "order.*"); // everything about orders
await subscribe("audit ", "#"); // everything

for (const key of ["order.created", "order.cancelled", "payment.failed"]) {
  channel.publish("lesson.events", key, Buffer.from(JSON.stringify({ id: 1 })));
}
await channel.waitForConfirms();
while (inbox["audit "]!.length < 3) await new Promise((r) => setTimeout(r, 20));
for (const [name, keys] of Object.entries(inbox)) console.log(name, keys);
await connection.close();
