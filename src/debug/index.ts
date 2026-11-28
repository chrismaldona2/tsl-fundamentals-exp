export { configureDebugControls } from "./config";
export type { DebugControlsConfig } from "./config";
export { folder, useDebugControls } from "./use-debug-controls";
export {
  createInspector,
  ensureInspector,
  InspectorAdapter,
} from "./adapter/inspector";
export type {
  DebugControlsOptions,
  FolderNode,
  FolderOptions,
  PropertyMap,
  RgbLike,
  Schema,
  SchemaOf,
  VectorLike,
} from "./types";
