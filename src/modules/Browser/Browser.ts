const Browser = {
  getBrowser(): typeof chrome {
    return window.chrome || chrome || browser;
  }
};

export default Browser;
