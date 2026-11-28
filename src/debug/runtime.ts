import type { WebGPURenderer } from "three/webgpu";
import { InspectorAdapter } from "./adapter/inspector";
import { mountControls } from "./core/mount";
import type { FolderOptions, MountedControls, Schema } from "./types";

export function mountDebugGroup(
  renderer: WebGPURenderer,
  name: string,
  getRoot: () => Schema,
  options?: FolderOptions,
): MountedControls {
  const adapter = InspectorAdapter.forRenderer(renderer);
  const root = adapter.acquireRoot(name, options);

  let controls: MountedControls;
  try {
    controls = mountControls(adapter, root.group, getRoot);
  } catch (error) {
    root.dispose();
    throw error;
  }

  let disposed = false;
  return {
    sync: controls.sync,
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        controls.dispose();
      } finally {
        root.dispose();
      }
    },
  };
}
