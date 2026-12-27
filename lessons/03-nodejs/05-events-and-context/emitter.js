import { EventEmitter } from "node:events";

const bookings = new EventEmitter();
bookings.on("confirmed", (b) => console.log("email to", b.user));
bookings.on("confirmed", (b) => console.log("statistics +1"));
bookings.once("confirmed", () => console.log("first sale ever!")); // one time only

console.log("before emit");
bookings.emit("confirmed", { user: "Ada" });
console.log("after emit"); // emit waited: listeners run synchronously, in order
bookings.emit("confirmed", { user: "Bob" });
