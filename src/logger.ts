const PREFIX = '[WiseTrack]';

/** Wrapper-side diagnostics. SDK log lines come through `addLogListener`. */
export const logger = {
  warn(...args: unknown[]): void {
    console.warn(PREFIX, ...args);
  },
  error(...args: unknown[]): void {
    console.error(PREFIX, ...args);
  },
};
