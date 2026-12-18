// BackstopJS runs this in every page just before its screenshot. It loads
// lazy images and waits for the page, its visible images, and its web fonts,
// each for at most WAIT milliseconds. It then stops anything still loading,
// which would otherwise hold up the screenshot, and brings every animation
// and transition to a fixed state, so that two captures of the same page are
// identical pixel for pixel.
const WAIT = 10000;

module.exports = async (page) => {
  await page.evaluate(async (wait) => {
    const settle = (promise) => Promise.race([promise, new Promise((resolve) => setTimeout(resolve, wait))]);
    if (document.readyState !== 'complete') {
      await settle(new Promise((resolve) => addEventListener('load', resolve, { once: true })));
    }
    // Images in closed tabs or hidden panels are never painted, and decoding
    // all of a large archive's hidden flyers at once can crash Chromium.
    const images = [...document.images].filter((img) => img.getClientRects().length > 0);
    for (const img of images) if (img.loading === 'lazy') img.loading = 'eager';
    // Wait for every visible image to finish loading or fail. img.decode()
    // alone is not enough: it can reject before the image has loaded, for
    // example when the browser replaces the image's request.
    const loaded = () => images.every((img) => img.complete);
    // performance.now() advances under the fixed clock before.cjs sets;
    // Date.now() would stay frozen and leave a fresh decode wait for each image.
    const started = performance.now();
    for (let waited = 0; !loaded() && waited < wait; waited += 50) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    // Decode one at a time within what is left of the wait, rather than all at
    // once: a page such as Past Programs has many large flyer images.
    for (const img of images) {
      const left = wait - (performance.now() - started);
      if (left <= 0) break;
      await Promise.race([img.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, left))]);
    }
    await settle(document.fonts.ready);
    if (!loaded() || document.fonts.status !== 'loaded') {
      const pending = images.filter((img) => !img.complete).map((img) => img.currentSrc || img.src);
      console.log(`Still loading after ${wait} ms, so stopped: ${pending.join(' ') || 'fonts'}`);
      window.stop();
    }
    // Let animations that scripts start on the next frames begin, then bring
    // them to a fixed state: finite animations jump to their end, endless ones
    // go back to the start.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (const animation of document.getAnimations()) {
      try {
        if (animation.effect?.getComputedTiming().endTime === Infinity) animation.cancel();
        else animation.finish();
      } catch {
        animation.cancel();
      }
    }
    for (const svg of document.querySelectorAll('svg')) {
      svg.pauseAnimations();
      svg.setCurrentTime(0);
    }
  }, WAIT);
};
