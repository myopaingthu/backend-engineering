function change(user) {
  user.name = "changed"; // follows the arrow: the caller sees this
  user = { name: "brand new" }; // moves only the local arrow: the caller does not
}
const user = { name: "original" };
change(user);
console.log(user.name);
