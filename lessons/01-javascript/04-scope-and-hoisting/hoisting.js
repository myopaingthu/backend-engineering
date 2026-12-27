console.log(greet()); // functions are fully ready
console.log(typeof later); // var exists, but holds undefined

try {
  console.log(price); // let exists, but may not be touched yet
} catch (error) {
  console.log(error.name + ":", error.message);
}

function greet() { return "hello"; }
var later = "set now";
let price = 50;
console.log(later, price);
