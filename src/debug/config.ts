export interface DebugControlsConfig {
  readonly enabled?: boolean;
}

let globalEnabled = true;
const listeners = new Set<() => void>();

export function configureDebugControls(config: DebugControlsConfig): void {
  if (config.enabled === undefined || config.enabled === globalEnabled) return;
  globalEnabled = config.enabled;
  for (const listener of [...listeners]) listener();
}

export function subscribeDebugControls(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDebugControlsEnabled(): boolean {
  return globalEnabled;
}
