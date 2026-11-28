import { useThree } from "@react-three/fiber";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { getDebugControlsEnabled, subscribeDebugControls } from "./config";
import type {
  DebugControlsOptions,
  FolderNode,
  FolderOptions,
  MountedControls,
  PropertyMap,
  Schema,
  SchemaOf,
} from "./types";

const NO_DEPS: readonly unknown[] = [];

export function folder<
  T extends Record<string, unknown>,
  const P extends PropertyMap<T>,
>(children: SchemaOf<T, P>, options?: FolderOptions): FolderNode {
  return {
    isFolder: true,
    children: children as unknown as Schema,
    options,
  };
}

export function useDebugControls<
  T extends Record<string, unknown>,
  const P extends PropertyMap<T>,
>(name: string, schema: SchemaOf<T, P>, options?: DebugControlsOptions): void {
  const renderer = useThree((s) => s.renderer);
  const globalEnabled = useSyncExternalStore(
    subscribeDebugControls,
    getDebugControlsEnabled,
    getDebugControlsEnabled,
  );
  const enabled = globalEnabled && (options?.enabled ?? true);
  const collapsed = options?.collapsed;
  const deps = options?.deps ?? NO_DEPS;

  const latest = useRef<Schema>(schema as unknown as Schema);
  const mounted = useRef<MountedControls | null>(null);

  useLayoutEffect(() => {
    latest.current = schema as unknown as Schema;
  });

  useEffect(() => {
    if (!enabled || !renderer) return;

    let cancelled = false;
    let group: MountedControls | null = null;

    import("./runtime")
      .then(({ mountDebugGroup }) => {
        if (cancelled) return;
        group = mountDebugGroup(renderer, name, () => latest.current, {
          collapsed,
        });
        mounted.current = group;
      })
      .catch((error) => {
        if (!cancelled) {
          console.error(
            "[DebugControls] Failed to mount debug controls:",
            error,
          );
        }
      });

    return () => {
      cancelled = true;
      if (mounted.current === group) mounted.current = null;
      group?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderer, name, enabled, ...deps]);

  useEffect(() => {
    mounted.current?.sync();
  });
}
