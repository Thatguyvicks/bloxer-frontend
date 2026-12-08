let capture: (() => string | null) | null = null;
let projector: ((clientX: number, clientY: number) => { x: number; y: number; z: number } | null) | null = null;

export function setCanvasCapture(fn: (() => string | null) | null): void {
  capture = fn;
}

export function captureCanvas(): string | null {
  try {
    return capture?.() ?? null;
  } catch {
    return null;
  }
}

export function setDropProjector(fn: ((clientX: number, clientY: number) => { x: number; y: number; z: number } | null) | null): void {
  projector = fn;
}

export function projectDrop(clientX: number, clientY: number): { x: number; y: number; z: number } | null {
  try {
    return projector?.(clientX, clientY) ?? null;
  } catch {
    return null;
  }
}
