class Mailer {
  from = "tickets@example.com";
  send(to) { return `${this.from} -> ${to}`; }
}
const mailer = new Mailer();
const people = ["ada", "bob"];

try {
  people.map(mailer.send); // map calls send("ada"), not mailer.send("ada")
} catch (error) {
  console.log(error.message);
}

console.log(people.map((p) => mailer.send(p))); // fix 1: wrap it
console.log(people.map(mailer.send.bind(mailer))); // fix 2: bind it
