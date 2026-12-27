import { createTransport } from "nodemailer";

// jsonTransport sends nothing. Perfect for tests and this lesson
const mailer = createTransport({ jsonTransport: true });
const info = await mailer.sendMail({
  from: "TicketRush <tickets@ticketrush.example>",
  to: "ada@x.dev",
  subject: "Your tickets",
  text: "Booking 42 is confirmed.", // always include a plain text version
  html: "<p>Booking <b>42</b> is confirmed.</p>",
});
const message = JSON.parse(info.message as string);
console.log(message.subject, "->", message.to[0].address);
