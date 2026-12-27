let price = 50;
const show = () => console.log(price);
price = 80;
show(); // the current value, not the value from when show was created
