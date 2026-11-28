import type { InspectorAdapter } from "../adapter/inspector";
import type {
  ControlHandle,
  ControlNode,
  Dispose,
  Group,
  MountedControls,
  Schema,
  SchemaNode,
  Slot,
} from "../types";
import {
  AXES,
  isBoolean,
  isChoice,
  isColor,
  isControlledNode,
  isControlNode,
  isFolderNode,
  isHexColorString,
  isNumber,
  isRgb,
  isString,
  isTargetNode,
  isVector,
} from "./guards";
import {
  type Resolve,
  accessOf,
  axisSlot,
  colorSlot,
  createNotifier,
  hexNumberSlot,
  hexStringSlot,
  resolveTarget,
  rgbSlot,
  typedSlot,
} from "./slots";

type Syncer = () => void;

function findNode(
  root: Schema,
  path: readonly string[],
): SchemaNode | undefined {
  let schema: Schema = root;
  let node: SchemaNode | undefined;

  for (let i = 0; i < path.length; i++) {
    node = schema[path[i]];
    if (node === undefined) return undefined;
    if (isFolderNode(node)) schema = node.children;
    else if (i !== path.length - 1) return undefined;
  }

  return node;
}

function controlAt(
  getRoot: () => Schema,
  path: readonly string[],
): ControlNode | null {
  const node = findNode(getRoot(), path);
  return isControlNode(node) ? node : null;
}

function mountControl(
  adapter: InspectorAdapter,
  group: Group,
  label: string,
  resolve: Resolve,
  own: Dispose[],
  syncers: Syncer[],
): void {
  const node = resolve();
  if (node === null) return;

  const access = accessOf(resolve);
  const value = access.get();

  if (value === undefined) {
    console.warn(`[DebugControls] "${label}": property not found on target.`);
    return;
  }

  const controlled = isControlledNode(node);
  if (controlled && node.onChange === undefined) {
    console.warn(
      `[DebugControls] "${label}" is controlled (\`value\`) without an \`onChange\` handler.`,
    );
  }

  const notifier = createNotifier(resolve);
  own.push(notifier.cancel);

  const onWrite = (next: unknown) => notifier.notify(next);

  const register = <T>(
    slot: Slot<T>,
    create: (slot: Slot<T>) => ControlHandle<T>,
  ) => {
    let last = slot.get();
    const tracked: Slot<T> = controlled
      ? {
          get: () => slot.get(),
          set: (next) => {
            last = next;
            slot.set(next);
          },
        }
      : slot;

    const handle = create(tracked);
    own.push(handle.dispose);
    if (!controlled) return;

    syncers.push(() => {
      const next = slot.get();
      if (Object.is(next, last)) return;
      last = next;
      handle.push(next);
    });
  };

  const { min, max, step, info, options: choices, color } = node;
  const spec = { name: label, info };

  if (choices !== undefined && !isChoice(value)) {
    console.warn(
      `[DebugControls] "${label}": \`options\` ignored, value isn't a string, number, or boolean.`,
    );
  }

  if (choices !== undefined && isChoice(value)) {
    const slot = typedSlot(access, isChoice, value, label, onWrite);
    register(slot, (s) =>
      adapter.addSelect(group, s, { ...spec, options: choices }),
    );
  } else if (color === true && isNumber(value)) {
    const slot = hexNumberSlot(access, onWrite);
    register(slot, (s) => adapter.addColor(group, s, spec));
  } else if (color !== false && isHexColorString(value)) {
    const slot = hexStringSlot(access, onWrite);
    register(slot, (s) => adapter.addColor(group, s, spec));
  } else if (isColor(value)) {
    const slot = colorSlot(access, onWrite);
    register(slot, (s) => adapter.addColor(group, s, spec));
  } else if (isRgb(value)) {
    const slot = rgbSlot(access, onWrite);
    register(slot, (s) => adapter.addColor(group, s, spec));
  } else if (isNumber(value)) {
    const slot = typedSlot(access, isNumber, 0, label, onWrite);
    register(slot, (s) =>
      adapter.addNumber(group, s, { ...spec, min, max, step }),
    );
  } else if (isBoolean(value)) {
    const slot = typedSlot(access, isBoolean, false, label, onWrite);
    register(slot, (s) => adapter.addBoolean(group, s, spec));
  } else if (isString(value)) {
    const slot = typedSlot(access, isString, "", label, onWrite);
    register(slot, (s) => adapter.addText(group, s, spec));
  } else if (isVector(value)) {
    const folder = adapter.acquireFolder(group, label, {
      collapsed: node.collapsed,
    });
    own.push(folder.dispose);

    for (const axis of AXES) {
      if (!isNumber(value[axis])) continue;
      const slot = axisSlot(access, axis, onWrite);
      register(slot, (s) =>
        adapter.addNumber(folder.group, s, {
          name: node.labels?.[axis] ?? axis,
          info,
          min,
          max,
          step,
        }),
      );
    }
  } else {
    console.warn(`[DebugControls] "${label}" has an unsupported value type.`);
  }
}

function mountSchema(
  adapter: InspectorAdapter,
  group: Group,
  schema: Schema,
  path: readonly string[],
  getRoot: () => Schema,
  own: Dispose[],
  syncers: Syncer[],
): void {
  for (const [key, node] of Object.entries(schema)) {
    const nodePath = [...path, key];

    if (typeof node === "function") {
      const run = () => {
        const latest = findNode(getRoot(), nodePath);
        if (typeof latest === "function") latest();
      };
      own.push(adapter.addAction(group, run, { name: key }));
      continue;
    }

    if (isFolderNode(node)) {
      const sub = adapter.acquireFolder(group, key, node.options);
      own.push(sub.dispose);
      mountSchema(
        adapter,
        sub.group,
        node.children,
        nodePath,
        getRoot,
        own,
        syncers,
      );
      continue;
    }

    if (isTargetNode(node) && resolveTarget(node.target) === null) {
      console.warn(
        `[DebugControls] Target for "${nodePath.join("/")}" is null, skipped.`,
      );
      continue;
    }

    const resolve: Resolve = () => controlAt(getRoot, nodePath);
    mountControl(adapter, group, key, resolve, own, syncers);
  }
}

function disposeAll(disposers: Dispose[], rethrow = true): void {
  let firstError: unknown;
  let hasError = false;

  for (let i = disposers.length - 1; i >= 0; i--) {
    try {
      disposers[i]();
    } catch (error) {
      if (!hasError) {
        firstError = error;
        hasError = true;
      }
    }
  }

  disposers.length = 0;
  if (rethrow && hasError) throw firstError;
}

export function mountControls(
  adapter: InspectorAdapter,
  group: Group,
  getRoot: () => Schema,
): MountedControls {
  const own: Dispose[] = [];
  const syncers: Syncer[] = [];
  let disposed = false;

  try {
    mountSchema(adapter, group, getRoot(), [], getRoot, own, syncers);
  } catch (error) {
    disposeAll(own, false);
    throw error;
  }

  return {
    sync() {
      if (disposed) return;
      for (const run of syncers) run();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      syncers.length = 0;
      disposeAll(own);
    },
  };
}
