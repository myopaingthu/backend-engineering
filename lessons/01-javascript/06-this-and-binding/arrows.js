const timer = {
  seconds: 0,
  start() {
    // the arrow uses the `this` of start(), which is timer
    [1, 2, 3].forEach(() => { this.seconds++; });
    return this.seconds;
  },
  broken: () => typeof this, // no surrounding method: `this` of the module
};
console.log(timer.start(), timer.broken());
