// logger.js
const { Worker } = require('worker_threads');
const path = require('path');

class LogWorkerPool {
  constructor(size = 2) {
    this.workers = [];
    this.size = size;
    this.next = 0;

    for (let i = 0; i < size; i++) {
      this.workers.push(
        new Worker(path.join(__dirname, '/workers/logWorker.js'))
      );
    }
  }
  send(task) {
    this.workers[this.next].postMessage(task);
    this.next = (this.next + 1) % this.size;
  }
}

let sharedPool;
module.exports = (size = 2) => {
  if (!sharedPool) sharedPool = new LogWorkerPool(size);
  return sharedPool;
};
