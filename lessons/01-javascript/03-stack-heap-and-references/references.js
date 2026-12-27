let a = 10;
let b = a; // copies the value
b = 99;
console.log(a, b);

const cart = { items: ["ticket"] };
const sameCart = cart; // copies the arrow, not the cart
sameCart.items.push("poster");
console.log(cart.items);

// const stops you from replacing the arrow, not from changing the object
cart.owner = "Ada";
console.log(cart.owner);
