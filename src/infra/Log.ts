export interface BuildReporter {
  step(name: string): void;
  done(message: string): void;
  info(message: string): void;
  warn(message: string): void;
}

const CONSOLE_REPORTER: BuildReporter = {
  step(name: string): void {
    console.log(`\n> ${name}`);
  },
  done(message: string): void {
    console.log(`  ok ${message}`);
  },
  info(message: string): void {
    console.log(`  ${message}`);
  },
  warn(message: string): void {
    console.warn(`  ! ${message}`);
  }
};

let activeReporter: BuildReporter = CONSOLE_REPORTER;

/** Route build logs to a custom reporter (e.g. TUI) or reset to console output. */
export function setActiveReporter(reporter?: BuildReporter): void {
  activeReporter = reporter ?? CONSOLE_REPORTER;
}

export function logStep(name: string): void {
  activeReporter.step(name);
}

export function logDone(message: string): void {
  activeReporter.done(message);
}

export function logInfo(message: string): void {
  activeReporter.info(message);
}

export function logWarn(message: string): void {
  activeReporter.warn(message);
}

export function formatSeconds(startedAt: number): string {
  return `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
}
