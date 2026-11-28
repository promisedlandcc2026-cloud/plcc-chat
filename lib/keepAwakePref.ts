/** "Keep screen awake" during a Ka Link (Nov 28). On unless the member turns it off; saved on this phone. */
const KEY = 'plcc_kalink_keep_awake';

export function readKeepAwake(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeKeepAwake(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode: fine for this visit */
  }
}
