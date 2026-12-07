import { stdout, stdin } from 'node:process';

export type KeyName = 'up' | 'down' | 'left' | 'right' | 'enter' | 'escape' | 'space' | 'tab' | 'ctrl-c' | 'other';

export interface KeyEvent {
  name: KeyName;
  raw: string;
}

/** Terminal rendering and raw-input helper with CJK width alignment. */
export class Terminal {
  private enteredAltScreen = false;

  public get columns(): number {
    return Math.max(stdout.columns || 100, 60);
  }

  public get rows(): number {
    return Math.max(stdout.rows || 28, 20);
  }

  public enter(): void {
    if (!this.enteredAltScreen) {
      stdout.write('\x1b[?1049h\x1b[?25l');
      this.enteredAltScreen = true;
    }
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
  }

  public leave(): void {
    if (stdin.isTTY) stdin.setRawMode(false);
    stdin.pause();
    if (this.enteredAltScreen) {
      stdout.write('\x1b[?25h\x1b[?1049l');
      this.enteredAltScreen = false;
    }
  }

  public draw(frame: string): void {
    stdout.write(`\x1b[H\x1b[2J${frame}`);
  }

  public readKey(): Promise<KeyEvent> {
    return new Promise(resolve => {
      const onData = (chunk: Buffer): void => {
        stdin.off('data', onData);
        const raw = chunk.toString('utf8');
        resolve({ name: parseKey(raw), raw });
      };
      stdin.on('data', onData);
    });
  }
}

function parseKey(raw: string): KeyName {
  if (raw === '\x03') return 'ctrl-c';
  if (raw === '\x1b[A') return 'up';
  if (raw === '\x1b[B') return 'down';
  if (raw === '\x1b[C') return 'right';
  if (raw === '\x1b[D') return 'left';
  if (raw === '\r' || raw === '\n') return 'enter';
  if (raw === '\x1b') return 'escape';
  if (raw === ' ') return 'space';
  if (raw === '\t') return 'tab';
  return 'other';
}

export function charWidth(codePoint: number): number {
  if (
    (codePoint >= 0x1100 && codePoint <= 0x115f) ||
    (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe10 && codePoint <= 0xfe6f) ||
    (codePoint >= 0xff00 && codePoint <= 0xff60) ||
    (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
    (codePoint >= 0x1f300 && codePoint <= 0x1f9ff)
  ) {
    return 2;
  }
  return 1;
}

export function displayWidth(text: string): number {
  const plain = stripAnsi(text);
  let width = 0;
  for (const ch of plain) width += charWidth(ch.codePointAt(0) ?? 0);
  return width;
}

const ANSI_ESCAPE_PATTERN = new RegExp(`${String.fromCharCode(0x1b)}\\[[0-9;]*m`, 'g');

export function stripAnsi(text: string): string {
  return text.replaceAll(ANSI_ESCAPE_PATTERN, '');
}

export function fitText(text: string, width: number): string {
  if (width <= 0) return '';
  let used = 0;
  let result = '';
  for (const ch of stripAnsi(text)) {
    const w = charWidth(ch.codePointAt(0) ?? 0);
    if (used + w > width) {
      if (width >= 1 && used + 1 <= width) {
        result += '…';
        used += 1;
      }
      break;
    }
    result += ch;
    used += w;
  }
  return result + ' '.repeat(Math.max(0, width - used));
}

export function padLine(text: string, width: number): string {
  const visible = displayWidth(text);
  if (visible >= width) return fitText(text, width);
  return text + ' '.repeat(width - visible);
}
