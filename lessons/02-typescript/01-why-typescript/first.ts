type Ticket = { event: string; priceCents: number };

function total(tickets: Ticket[]): number {
  return tickets.reduce((sum, t) => sum + t.priceCents, 0);
}
console.log(total([{ event: "Jazz", priceCents: 5000 }, { event: "Rock", priceCents: 7000 }]));

// @ts-expect-error: the checker catches the typo before any user does
total([{ event: "Jazz", pricecents: 5000 }]);
