import { EventEmitter } from "node:events";
const bus = new EventEmitter();

function onRequest(req) {
  const handler = () => console.log(req.id);
  bus.on("shutdown", handler);
  return () => bus.off("shutdown", handler); // always offer a way to clean up
}
const cleanups = [1, 2, 3].map((id) => onRequest({ id }));
console.log("listeners:", bus.listenerCount("shutdown"));
cleanups.forEach((stop) => stop());
console.log("after cleanup:", bus.listenerCount("shutdown"));
