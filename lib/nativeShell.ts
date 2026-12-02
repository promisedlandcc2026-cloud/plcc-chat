/**
 * #21 — PLCC Ka Link as a real phone app (Capacitor shell around this site).
 *
 * In the browser / home-screen web app, everything here does nothing.
 * In the store app:
 *  - Android: KaLinkCall.start shows the "On Ka Link" notification, which lets
 *    the call (mic and sound) keep going in the background. stop removes it.
 *  - iPhone: the app has background audio, so members keep hearing the prayer;
 *    there is no Android-style service, so start/stop quietly do nothing.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

type KaLinkCallPlugin = {
  start(opts: { title: string }): Promise<void>;
  stop(): Promise<void>;
};

const KaLinkCall = registerPlugin<KaLinkCallPlugin>('KaLinkCall');

/** True inside the App Store / Play Store app. */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function nativePlatform(): 'ios' | 'android' | 'web' {
  try {
    const p = Capacitor.getPlatform();
    return p === 'ios' || p === 'android' ? p : 'web';
  } catch {
    return 'web';
  }
}

let serviceOperation = Promise.resolve();
let stopGeneration = 0;

/** Start or refresh Android's ongoing call notification. */
export async function startNativeCall(title: string): Promise<void> {
  if (nativePlatform() !== 'android') return;
  const generation = stopGeneration;
  const options = { title: title || 'Live Ka Link' };

  serviceOperation = serviceOperation.then(async () => {
    if (generation !== stopGeneration) return;
    try {
      await KaLinkCall.start(options);
    } catch {
      // The plugin can be busy while the Android activity resumes.
      await new Promise<void>((resolve) => setTimeout(resolve, 350));
      if (generation !== stopGeneration) return;
      try {
        await KaLinkCall.start(options);
      } catch {
        // Older app builds can still use Ka Link in the foreground.
      }
    }
  });
  await serviceOperation;
}

export async function stopNativeCall(): Promise<void> {
  if (nativePlatform() !== 'android') return;
  // Cancel queued retries and stop after any start already sent to Android.
  stopGeneration += 1;
  serviceOperation = serviceOperation.then(async () => {
    try {
      await KaLinkCall.stop();
    } catch {
      // The service may already be stopped or unavailable.
    }
  });
  await serviceOperation;
}
