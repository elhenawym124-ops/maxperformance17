/**
 * Per-step durations for one request, sent as a Server-Timing header so they
 * can be read in the browser (Network tab / PerformanceResourceTiming).
 *
 * mark(name)           time since the previous mark (sequential steps)
 * track(name, promise) time until that promise settles (parallel steps)
 */
const createStepTimer = () => {
  const startedAt = performance.now();
  let lastMark = startedAt;
  const steps = [];

  return {
    mark(name) {
      const now = performance.now();
      steps.push([name, now - lastMark]);
      lastMark = now;
    },
    async track(name, promise) {
      const from = performance.now();
      try {
        return await promise;
      } finally {
        steps.push([name, performance.now() - from]);
      }
    },
    header() {
      return [...steps, ['total', performance.now() - startedAt]]
        .map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`)
        .join(', ');
    }
  };
};

const startStepTimer = (req, res, next) => {
  req.stepTimer = createStepTimer();
  next();
};

module.exports = { createStepTimer, startStepTimer };
