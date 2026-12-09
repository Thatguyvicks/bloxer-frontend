import { Capacitor, registerPlugin } from '@capacitor/core';

interface NativeGameOrientation {
  lock(): Promise<void>;
  unlock(): Promise<void>;
}

const NativeOrientation = registerPlugin<NativeGameOrientation>('GameOrientation');

export async function lockGameOrientation(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try { await NativeOrientation.lock(); return; } catch { /* use the browser API when available */ }
  }
  try {
    const orientation = screen.orientation as ScreenOrientation & { lock?: (value: string) => Promise<void> };
    await orientation?.lock?.('landscape');
  } catch { /* unsupported or not allowed by this browser */ }
}

export async function unlockGameOrientation(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try { await NativeOrientation.unlock(); return; } catch { /* use the browser API when available */ }
  }
  try { screen.orientation?.unlock(); } catch { /* unsupported browser */ }
}
