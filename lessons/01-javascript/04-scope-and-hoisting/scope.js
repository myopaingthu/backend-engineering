const shop = "TicketRush"; // module scope: visible in the whole file

function sell() {
  const seat = "A1"; // function scope
  if (seat) {
    const price = 50; // block scope: only inside these { }
    console.log(shop, seat, price); // looks here, then outwards, until found
  }
  console.log(typeof price); // outside the block: does not exist
}
sell();
