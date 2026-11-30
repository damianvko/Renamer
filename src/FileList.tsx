import type { RefObject } from "react";
import { Thumbnail } from "./ImagePreview";
import type { BatchRequest, EditableOverride, FileEntry, FileFilter, PlanRow, ScanResult } from "./types";

type Props = {
  scan: ScanResult; fileListRef: RefObject<HTMLDivElement | null>;
  filteredFiles: FileEntry[]; selectedName: string; fileFilter: FileFilter;
  checkedNames: Set<string>; overrides: Record<string, EditableOverride>; rowsByName: Map<string, PlanRow>;
  generatedBatch: { request: BatchRequest; names: Set<string> } | null; request: BatchRequest | null;
  busy: boolean; planning: boolean; issueFiles: FileEntry[];
  pageStart: number; pageEnd: number; pageCount: number; visiblePage: number; pageSize: number;
  setFilePage: (page: number) => void; setSelectedName: (name: string) => void;
  toggleAllChecked: () => void; toggleChecked: (name: string) => void;
  changeFilter: (filter: FileFilter) => void; selectNextIssue: () => void; changeFilePage: (page: number) => void;
};

export function FileList({ scan, fileListRef, filteredFiles, selectedName, fileFilter, checkedNames, overrides, rowsByName, generatedBatch, request, busy, planning, issueFiles, pageStart, pageEnd, pageCount, visiblePage, pageSize, setFilePage, setSelectedName, toggleAllChecked, toggleChecked, changeFilter, selectNextIssue, changeFilePage }: Props) {
  return <div className="file-list" ref={fileListRef} aria-label="Archivos del lote" tabIndex={0} onKeyDown={(event) => {
                if ((event.key !== "ArrowDown" && event.key !== "ArrowUp") || !filteredFiles.length ||
                    (event.target !== event.currentTarget && !(event.target as HTMLElement).classList.contains("file-row-main"))) return;
                event.preventDefault();
                const currentIndex = filteredFiles.findIndex((file) => file.name === selectedName);
                const nextIndex = event.key === "ArrowDown"
                  ? Math.min(filteredFiles.length - 1, currentIndex + 1)
                  : Math.max(0, currentIndex < 0 ? 0 : currentIndex - 1);
                setFilePage(Math.floor(nextIndex / pageSize));
                setSelectedName(filteredFiles[nextIndex].name);
              }}><div className="list-label"><div className="list-label-heading"><span>ARCHIVOS</span><span>{filteredFiles.length ? `${pageStart + 1}–${pageEnd} DE ${filteredFiles.length}` : "0 RESULTADOS"}</span></div><button type="button" className="select-all-button" onClick={toggleAllChecked} disabled={busy} aria-pressed={checkedNames.size === scan.files.length}><span aria-hidden="true">{checkedNames.size === scan.files.length ? "−" : "✓"}</span>{checkedNames.size === scan.files.length ? "Deseleccionar todas" : "Seleccionar todas"} (todo el lote)</button><div className="file-filter"><label htmlFor="file-filter">Mostrar</label><select id="file-filter" value={fileFilter} onChange={(event) => changeFilter(event.target.value as FileFilter)} disabled={busy}><option value="all">Todas</option><option value="errors">Con error</option><option value="pending">Secuencia pendiente</option><option value="excluded">Excluidas</option></select></div><button type="button" className="page-button next-issue" onClick={selectNextIssue} disabled={busy || planning || !issueFiles.length}>Siguiente por revisar ({issueFiles.length})</button>{pageCount > 1 && <nav className="file-pagination" aria-label="Paginación de imágenes"><button type="button" className="page-button" onClick={() => changeFilePage(visiblePage - 1)} disabled={visiblePage === 0 || busy}>Anterior</button><span aria-live="polite">Página {visiblePage + 1} de {pageCount}</span><button type="button" className="page-button" onClick={() => changeFilePage(visiblePage + 1)} disabled={visiblePage >= pageCount - 1 || busy}>Siguiente</button></nav>}</div>{filteredFiles.length === 0 && <p className="filter-empty" role="status">{planning && fileFilter === "errors" ? "Calculando errores…" : "No hay imágenes en este filtro."}</p>}{filteredFiles.slice(pageStart, pageEnd).map((file) => {
                const row = rowsByName.get(file.name);
                const active = file.name === selectedName;
                const checked = checkedNames.has(file.name);
                const needsChoice = checked && overrides[file.name]?.folio !== undefined && overrides[file.name]?.sequenceMode === undefined;
                const generated = Boolean(generatedBatch && generatedBatch.request === request && generatedBatch.names.has(file.name));
                return <div className={`file-row${active ? " active" : ""}${row?.error ? " invalid" : needsChoice ? " pending" : ""}${checked ? "" : " excluded"}`} key={file.name}><input type="checkbox" checked={checked} onChange={() => toggleChecked(file.name)} disabled={busy} aria-label={`Copiar ${file.name}`} title={checked ? "Quitar de la copia" : "Incluir en la copia"} /><button type="button" className="file-row-main" aria-current={active ? "true" : undefined} onClick={() => setSelectedName(file.name)}><Thumbnail sourceDir={scan.sourceDir} fileName={file.name} /><span className="file-row-copy"><strong title={file.name}>{file.name}</strong><small title={row?.targetName ?? ""}>{checked ? row?.targetName ?? "Calculando nombre…" : "No se copiará"}</small></span></button>{generated && <span className="generated-badge" title="Copia generada" aria-label="Copia generada">✓</span>}<span className="row-state" title={needsChoice ? "Elegir secuencia" : undefined}>{row?.error ? "!" : needsChoice ? "?" : active ? "›" : ""}</span></div>;
              })}</div>;
}
