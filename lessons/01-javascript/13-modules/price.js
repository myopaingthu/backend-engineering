export let price = 50;
export const raise = () => { price += 10; };
export default function format(n) { return `$${n}`; }
