const orders = [
  { id: 1, city: "Bangkok", cents: 5000, paid: true },
  { id: 2, city: "Yangon", cents: 3000, paid: false },
  { id: 3, city: "Bangkok", cents: 2500, paid: true },
];

const paid = orders.filter((o) => o.paid); // keep some
const ids = paid.map((o) => o.id); // change each one
const total = paid.reduce((sum, o) => sum + o.cents, 0); // combine into one value
console.log(ids, total);

console.log(Object.groupBy(orders, (o) => o.city));
