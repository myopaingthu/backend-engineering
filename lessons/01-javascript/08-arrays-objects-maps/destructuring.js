const event = { id: 7, name: "Jazz", venue: { city: "Bangkok" }, internalNote: "vip list" };

// Take out what you need, rename, give defaults
const { name, venue: { city }, seats = 100 } = event;
console.log(name, city, seats);

// Rest collects what is left: a clean way to remove a field
const { internalNote, ...publicEvent } = event;
console.log(publicEvent);

// Spread copies. Later keys win
console.log({ status: "draft", ...{ status: "live" } });
