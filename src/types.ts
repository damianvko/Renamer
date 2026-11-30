export type FileEntry = { name: string; size: number; modifiedMs: number };
export type ScanResult = { sourceDir: string; suggestedOutputParent: string; suggestedOutputName: string; files: FileEntry[] };
export type PlanRow = { sourceName: string; targetName: string; folio: number; date: string; error: string | null };
export type PlanResponse = { rows: PlanRow[]; outputDir: string; errors: string[]; canCopy: boolean };
export type CopyResult = { outputDir: string; count: number };
export type EditableOverride = { folio?: string; date?: string; sequenceMode?: "keep" | "restart" };
export type BatchRequest = {
  sourceDir: string;
  outputParent: string;
  outputName: string;
  descending: boolean;
  template: string;
  startFolio: number;
  defaultDate: string;
  files: FileEntry[];
  overrides: { fileName: string; folio: number | null; date: string | null; keepSequence: boolean }[];
};

export type FileFilter = "all" | "errors" | "pending" | "excluded";
