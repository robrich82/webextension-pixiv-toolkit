export default ((): typeof chrome => {
  if (self) {
    return self.chrome || chrome || browser;
  } else {
    return window.chrome || chrome || browser;
  }
})();
