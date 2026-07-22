
class SimpleEventEmitter {
  private listeners: { [event: string]: Function[] } = {};

  on(event: string, fn: Function) {
    if (!this.listeners[event]) {
      this.listeners[event] = [];
    }
    this.listeners[event].push(fn);
  }

  off(event: string, fn: Function) {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter(l => l !== fn);
  }

  emit(event: string, ...args: any[]) {
    if (!this.listeners[event]) return;
    this.listeners[event].forEach(fn => fn(...args));
  }
}

// Use a global symbol to ensure the emitter is a singleton across the app.
const EMITTER_KEY = Symbol.for('firebase.error.emitter');

// Add the emitter to the global object if it doesn't exist.
const globalWithEmitter = global as typeof global & {
  [EMITTER_KEY]: SimpleEventEmitter;
};

if (!globalWithEmitter[EMITTER_KEY]) {
  globalWithEmitter[EMITTER_KEY] = new SimpleEventEmitter();
}

export const errorEmitter = globalWithEmitter[EMITTER_KEY];

