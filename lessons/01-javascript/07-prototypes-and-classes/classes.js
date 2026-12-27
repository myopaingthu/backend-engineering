class Ticket {
  #secret = "QR-123"; // truly private: only code inside the class can read it
  static count = 0; // belongs to Ticket itself, not to each ticket

  constructor(event, price) {
    this.event = event;
    this.price = price;
    Ticket.count++;
  }
  get label() { return `${this.event}: $${this.price}`; } // read like a property
  scan() { return this.#secret; }
}

class VipTicket extends Ticket {
  constructor(event, price) {
    super(event, price); // must run before using `this`
    this.lounge = true;
  }
  get label() { return `VIP ${super.label}`; }
}

const vip = new VipTicket("Jazz night", 200);
console.log(vip.label, vip.scan(), Ticket.count);
console.log(vip instanceof Ticket);

// Methods are not on the object. They are shared through the prototype:
console.log(Object.keys(vip), Object.hasOwn(Ticket.prototype, "scan"));
console.log(typeof Ticket, "<- a class is a function underneath");
