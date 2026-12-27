import { EventEmitter } from "node:events";

class Connection extends EventEmitter {
  constructor() {
    super();
    process.nextTick(() => this.emit("ready")); // after the caller has attached listeners
  }
}
new Connection().on("ready", () => console.log("ready was received"));
