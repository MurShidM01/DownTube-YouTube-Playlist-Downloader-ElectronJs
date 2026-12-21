const { getSettings } = require('../settingsService');

let running = 0;
const queue = [];

function getMaxConcurrent() {
    const n = Number(getSettings()?.maxConcurrent || 3);
    return Math.min(Math.max(1, n || 3), 10);
}

function drainConcurrentQueue() {
    while (running < getMaxConcurrent() && queue.length) {
        const job = queue.shift();
        running++;
        job()
            .catch(() => {})
            .finally(() => {
                running--;
                drainConcurrentQueue();
            });
    }
}

function withConcurrency(fn) {
    return new Promise((resolve, reject) => {
        queue.push(() => fn().then(resolve, reject));
        drainConcurrentQueue();
    });
}

module.exports = { getMaxConcurrent, withConcurrency };
