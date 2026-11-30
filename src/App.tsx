import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { ImageViewer, Thumbnail, ZoomableImageViewer } from "./ImagePreview";
import { Guide } from "./Guide";
import { Icon } from "./Icons";
import type { BatchRequest, CopyResult, EditableOverride, PlanResponse, ScanResult } from "./types";
import "./App.css";

const initialTemplate = "FOL {folio} {fecha} LIM ADICIONAL";
const FILE_PAGE_SIZE = 30;
type CopyProgress = { operationId: string; completed: number; total: number };
type GeneratedBatch = { request: BatchRequest; names: Set<string> };
type FileFilter = "all" | "errors" | "pending" | "excluded";

function localToday() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function readablePath(path: string) {
  if (path.startsWith("\\\\?\\UNC\\")) return "\\\\" + path.slice(8);
  if (path.startsWith("\\\\?\\")) return path.slice(4);
  return path;
}

function App() {
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [descending, setDescending] = useState(false);
  const [template, setTemplate] = useState(initialTemplate);
  const [startFolio, setStartFolio] = useState("1");
  const [defaultDate, setDefaultDate] = useState(localToday);
  const [outputParent, setOutputParent] = useState("");
  const [outputName, setOutputName] = useState("");
  const [overrides, setOverrides] = useState<Record<string, EditableOverride>>({});
  const [selectedName, setSelectedName] = useState("");
  const [filePage, setFilePage] = useState(0);
  const [fileFilter, setFileFilter] = useState<FileFilter>("all");
  const [checkedNames, setCheckedNames] = useState<Set<string>>(new Set());
  const [generatedBatch, setGeneratedBatch] = useState<GeneratedBatch | null>(null);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [planning, setPlanning] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [openingFolder, setOpeningFolder] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanRevision, setScanRevision] = useState(0);
  const [copyProgress, setCopyProgress] = useState<CopyProgress | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [completed, setCompleted] = useState<CopyResult | null>(null);
  const [copyNotice, setCopyNotice] = useState<CopyResult | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [temporaryFolders, setTemporaryFolders] = useState<string[]>([]);
  const [temporaryError, setTemporaryError] = useState("");
  const [temporaryRevision, setTemporaryRevision] = useState(0);
  const helpButtonRef = useRef<HTMLButtonElement>(null);
  const fileListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setTemporaryFolders([]);
    setTemporaryError("");
    if (outputParent) {
      invoke<string[]>("find_temporary_folders", { outputParent })
        .then((folders) => { if (!cancelled) setTemporaryFolders(folders); })
        .catch((error) => { if (!cancelled) setTemporaryError(errorText(error)); });
    }
    return () => { cancelled = true; };
  }, [outputParent, scanRevision, temporaryRevision]);

  const request = useMemo<BatchRequest | null>(() => {
    if (!scan || !outputParent) return null;
    const parsedFolio = Number(startFolio);
    return {
      sourceDir: scan.sourceDir,
      outputParent,
      outputName,
      descending,
      template,
      startFolio: Number.isSafeInteger(parsedFolio) && parsedFolio > 0 ? parsedFolio : 0,
      defaultDate,
      files: scan.files.filter((file) => checkedNames.has(file.name)),
      overrides: Object.entries(overrides).filter(([fileName]) => checkedNames.has(fileName)).map(([fileName, values]) => {
        const parsedOverride = Number(values.folio);
        return {
          fileName,
          folio: values.folio === undefined ? null :
            Number.isSafeInteger(parsedOverride) && parsedOverride > 0 ? parsedOverride : 0,
          date: values.date === undefined ? null : values.date,
          keepSequence: values.folio !== undefined && values.sequenceMode === "keep",
        };
      }),
    };
  }, [scan, outputParent, outputName, descending, template, startFolio, defaultDate, overrides, checkedNames]);

  useEffect(() => {
    if (!request) {
      setPlan(null);
      setPlanning(false);
      return;
    }
    let cancelled = false;
    setPlan(null);
    setPreviewError("");
    setPlanning(true);
    setCompleted(null);
    const timer = window.setTimeout(() => {
      invoke<PlanResponse>("preview_batch", { request })
        .then((result) => { if (!cancelled) setPlan(result); })
        .catch((error) => { if (!cancelled) setPreviewError(errorText(error)); })
        .finally(() => { if (!cancelled) setPlanning(false); });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [request]);

  useEffect(() => {
    setGeneratedBatch((current) => current?.request === request ? current : null);
  }, [request]);

  const selectedRow = plan?.rows.find((row) => row.sourceName === selectedName);
  const rowsByName = useMemo(() => new Map(plan?.rows.map((row) => [row.sourceName, row] as const)), [plan]);
  const selectedIndex = scan?.files.findIndex((file) => file.name === selectedName) ?? -1;
  function needsSequenceChoice(name: string) {
    return checkedNames.has(name) && overrides[name]?.folio !== undefined && overrides[name]?.sequenceMode === undefined;
  }
  function matchesFilter(name: string, filter: FileFilter) {
    if (filter === "errors") return Boolean(rowsByName.get(name)?.error);
    if (filter === "pending") return needsSequenceChoice(name);
    if (filter === "excluded") return !checkedNames.has(name);
    return true;
  }
  const filteredFiles = scan?.files.filter((file) => matchesFilter(file.name, fileFilter)) ?? [];
  const issueFiles = scan?.files.filter((file) => Boolean(rowsByName.get(file.name)?.error) || needsSequenceChoice(file.name)) ?? [];
  const pageCount = Math.ceil(filteredFiles.length / FILE_PAGE_SIZE);
  const visiblePage = Math.min(filePage, Math.max(0, pageCount - 1));
  const pageStart = visiblePage * FILE_PAGE_SIZE;
  const pageEnd = Math.min(pageStart + FILE_PAGE_SIZE, filteredFiles.length);
  const selectedOverride = overrides[selectedName] ?? {};
  const selectedFileChecked = checkedNames.has(selectedName);
  const pendingSequenceChoice = Object.entries(overrides).some(([fileName, values]) =>
    checkedNames.has(fileName) && values.folio !== undefined && values.sequenceMode === undefined);
  const issues = (plan?.errors.length ?? 0) + (plan?.rows.filter((row) => row.error).length ?? 0);

  useEffect(() => {
    if (!copyNotice) return;
    const timer = window.setTimeout(() => setCopyNotice(null), 10000);
    return () => window.clearTimeout(timer);
  }, [copyNotice]);

  useEffect(() => {
    if (confirmOpen || zoomOpen) setGuideOpen(false);
  }, [confirmOpen, zoomOpen]);

  useEffect(() => {
    const list = fileListRef.current;
    const activeOption = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (list && activeOption) {
      const listBounds = list.getBoundingClientRect();
      const optionBounds = activeOption.getBoundingClientRect();
      const labelHeight = list.querySelector<HTMLElement>(".list-label")?.offsetHeight ?? 0;
      const visibleTop = listBounds.top + labelHeight;

      if (optionBounds.top < visibleTop) {
        list.scrollTop += optionBounds.top - visibleTop;
      } else if (optionBounds.bottom > listBounds.bottom) {
        list.scrollTop += optionBounds.bottom - listBounds.bottom;
      }
    }
    if (list && (document.activeElement === list || document.activeElement?.classList.contains("file-row-main"))) {
      activeOption?.focus({ preventScroll: true });
    }
  }, [selectedName, filePage]);

  function updateOverride(fileName: string, field: "folio" | "date", value?: string) {
    setOverrides((current) => {
      const next = { ...current };
      const row = { ...(next[fileName] ?? {}) };
      if (value === undefined) delete row[field];
      else row[field] = value;
      if (field === "folio") delete row.sequenceMode;
      if (row.folio === undefined && row.date === undefined) delete next[fileName];
      else next[fileName] = row;
      return next;
    });
  }

  function chooseSequenceMode(fileName: string, mode: "keep" | "restart") {
    setOverrides((current) => {
      const row = current[fileName];
      if (row?.folio === undefined) return current;
      return { ...current, [fileName]: { ...row, sequenceMode: mode } };
    });
  }

  function toggleChecked(fileName: string) {
    setCheckedNames((current) => {
      const next = new Set(current);
      if (next.has(fileName)) next.delete(fileName);
      else next.add(fileName);
      return next;
    });
  }

  function toggleAllChecked() {
    if (!scan) return;
    setCheckedNames((current) => current.size === scan.files.length
      ? new Set()
      : new Set(scan.files.map((file) => file.name)));
  }

  function changeFilePage(nextPage: number) {
    if (!filteredFiles.length) return;
    const boundedPage = Math.max(0, Math.min(nextPage, pageCount - 1));
    setFilePage(boundedPage);
    setSelectedName(filteredFiles[boundedPage * FILE_PAGE_SIZE].name);
  }

  function changeFilter(filter: FileFilter) {
    setFileFilter(filter);
    setFilePage(0);
    const first = scan?.files.find((file) => matchesFilter(file.name, filter));
    if (first) setSelectedName(first.name);
  }

  function selectNextIssue() {
    if (!scan || !issueFiles.length) return;
    const next = issueFiles.find((file) => scan.files.findIndex((item) => item.name === file.name) > selectedIndex) ?? issueFiles[0];
    const indexInFilter = filteredFiles.findIndex((file) => file.name === next.name);
    if (indexInFilter < 0) {
      setFileFilter("all");
      setFilePage(Math.floor(scan.files.findIndex((file) => file.name === next.name) / FILE_PAGE_SIZE));
    } else {
      setFilePage(Math.floor(indexInFilter / FILE_PAGE_SIZE));
    }
    setSelectedName(next.name);
  }

  async function chooseSource() {
    try {
      const chosen = await open({ directory: true, multiple: false, title: "Seleccionar carpeta de imágenes" });
      if (typeof chosen !== "string") return;
      setBusy(true);
      setScanning(true);
      setActionError("");
      const result = await invoke<ScanResult>("scan_folder", { sourceDir: chosen, descending });
      setScan(result);
      setScanRevision((current) => current + 1);
      setCopyProgress(null);
      setFilePage(0);
      setFileFilter("all");
      setOutputParent(result.suggestedOutputParent);
      setOutputName(result.suggestedOutputName);
      setSelectedName(result.files[0]?.name ?? "");
      setCheckedNames(new Set(result.files.map((file) => file.name)));
      setCopyNotice(null);
      setOverrides({});
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
      setScanning(false);
    }
  }

  async function changeOrder(value: boolean) {
    if (!scan) {
      setDescending(value);
      return;
    }
    try {
      setBusy(true);
      setScanning(true);
      setActionError("");
      const result = await invoke<ScanResult>("scan_folder", { sourceDir: scan.sourceDir, descending: value });
      setDescending(value);
      setScan(result);
      setScanRevision((current) => current + 1);
      setCopyProgress(null);
      setFileFilter("all");
      setFilePage(Math.floor(Math.max(0, result.files.findIndex((file) => file.name === selectedName)) / FILE_PAGE_SIZE));
      setCheckedNames((current) => new Set(result.files.filter((file) => current.has(file.name)).map((file) => file.name)));
      if (!result.files.some((file) => file.name === selectedName)) setSelectedName(result.files[0]?.name ?? "");
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
      setScanning(false);
    }
  }

  async function refreshFiles() {
    if (!scan) return;
    try {
      setBusy(true);
      setScanning(true);
      setActionError("");
      const result = await invoke<ScanResult>("scan_folder", { sourceDir: scan.sourceDir, descending });
      setScan(result);
      setScanRevision((current) => current + 1);
      setCopyProgress(null);
      setFileFilter("all");
      setFilePage(Math.floor(Math.max(0, result.files.findIndex((file) => file.name === selectedName)) / FILE_PAGE_SIZE));
      setCheckedNames((current) => new Set(result.files.filter((file) => current.has(file.name) || !scan.files.some((previous) => previous.name === file.name)).map((file) => file.name)));
      setOverrides((current) => Object.fromEntries(
        Object.entries(current).filter(([name]) => result.files.some((file) => file.name === name)),
      ));
      if (!result.files.some((file) => file.name === selectedName)) setSelectedName(result.files[0]?.name ?? "");
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
      setScanning(false);
    }
  }

  async function chooseOutputParent() {
    try {
      const chosen = await open({ directory: true, multiple: false, title: "Seleccionar ubicación de salida" });
      if (typeof chosen === "string") setOutputParent(chosen);
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  async function copyBatch() {
    if (!request || !plan?.canCopy || pendingSequenceChoice || busy) return;
    setConfirmOpen(false);
    setBusy(true);
    setActionError("");
    const operationId = crypto.randomUUID();
    setCopyProgress({ operationId, completed: 0, total: request.files.length });
    let unlisten: (() => void) | undefined;
    try {
      unlisten = await listen<CopyProgress>("copy-progress", ({ payload }) => {
        if (payload.operationId === operationId) setCopyProgress(payload);
      });
      const result = await invoke<CopyResult>("copy_batch", {
        request,
        expectedOutputDir: plan.outputDir,
        expectedTargets: plan.rows.map((row) => row.targetName),
        operationId,
      });
      setCopyProgress({ operationId, completed: result.count, total: result.count });
      setCompleted(result);
      setCopyNotice(result);
      setGeneratedBatch({ request, names: new Set(request.files.map((file) => file.name)) });
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      unlisten?.();
      setBusy(false);
      setTemporaryRevision((current) => current + 1);
    }
  }

  async function openTemporaryLocation() {
    try {
      await invoke("open_output_folder", { outputDir: outputParent });
    } catch (error) {
      setTemporaryError(errorText(error));
    }
  }

  async function openCompletedFolder() {
    if (!completed || openingFolder) return;
    setOpeningFolder(true);
    setActionError("");
    try {
      await invoke("open_output_folder", { outputDir: completed.outputDir });
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setOpeningFolder(false);
    }
  }

  return <div className="app-shell">
    <header className="topbar">
      <img className="brand-mark" src="/app-icon.png" alt="" aria-hidden="true" />
      <div className="brand-copy"><strong>Renombrador de archivos</strong><span>Prepara, revisa y copia tus imágenes</span></div>
      <button type="button" className="help-button" ref={helpButtonRef} onClick={() => setGuideOpen(true)} aria-label="Abrir guía paso a paso" title="Abrir guía paso a paso"><span aria-hidden="true">?</span>Ayuda</button>
    </header>

    <main className="workspace">
      <div className="layout">
        <aside className="settings-panel">
          <section className="panel-section source-section">
            <div className="section-heading"><span className="section-number">01</span><div><h2>Carpeta de origen</h2><p>Imágenes del lote actual</p></div></div>
            <button type="button" className="primary-outline full-button" onClick={chooseSource} disabled={busy}><span className="button-label"><Icon name="folder" />Elegir carpeta</span><Icon name="chevronRight" className="button-chevron" /></button>
            {scan && <div className="path-card" title={readablePath(scan.sourceDir)}><span>ORIGEN</span><strong>{readablePath(scan.sourceDir)}</strong></div>}
            <div className="field-row compact-row order-field"><label htmlFor="order">Orden de archivos</label><div className="select-shell"><Icon name="sort" /><select id="order" value={descending ? "desc" : "asc"} onChange={(event) => changeOrder(event.target.value === "desc")} disabled={busy}><option value="asc">Nombre · ascendente</option><option value="desc">Nombre · descendente</option></select><Icon name="chevronDown" /></div></div>
            <div className="microcopy"><Icon name="info" /> <span>Orden natural: {descending ? "“Imagen 10” aparece antes de “Imagen 2”." : "“Imagen 2” aparece antes de “Imagen 10”."}</span></div>
            {scan && <button type="button" className="text-button" onClick={refreshFiles} disabled={busy}>↻ Actualizar carpeta</button>}
          </section>

          <section className="panel-section naming-section">
            <div className="section-heading"><span className="section-number">02</span><div><h2>Regla del nombre</h2><p>Se aplica en el orden elegido</p></div></div>
            <div className="field-row"><label htmlFor="template">Plantilla</label><input id="template" value={template} onChange={(event) => setTemplate(event.target.value)} spellCheck={false} disabled={busy} /></div>
            <div className="token-help">Usa <code>{"{folio}"}</code> y <code>{"{fecha}"}</code> una vez cada uno.</div>
            <div className="fields-two"><div className="field-row"><label htmlFor="start-folio">Folio inicial</label><div className="input-shell"><span className="input-prefix">#</span><input id="start-folio" type="number" min="1" step="1" value={startFolio} onChange={(event) => setStartFolio(event.target.value)} disabled={busy} /></div></div><div className="field-row"><label htmlFor="default-date">Fecha del lote</label><div className="input-shell date-shell"><Icon name="calendar" /><input id="default-date" type="date" value={defaultDate} onChange={(event) => setDefaultDate(event.target.value)} disabled={busy} /></div></div></div>
            <div className="microcopy"><Icon name="info" /> <span>La fecha se escribe como día, mes y año: 02102026.</span></div>
          </section>

          <section className="panel-section output-section">
            <div className="section-heading"><span className="section-number">03</span><div><h2>Carpeta de salida</h2><p>Se creará una carpeta nueva</p></div></div>
            <div className="field-row"><span className="field-label">Ubicación</span><button type="button" className="primary-outline full-button" onClick={chooseOutputParent} disabled={!scan || busy} aria-label="Elegir carpeta de salida"><span className="button-label"><Icon name="folder" />Elegir carpeta</span><Icon name="chevronRight" className="button-chevron" /></button></div>
            {outputParent && <div className="path-card" title={readablePath(outputParent)}><span>DESTINO</span><strong>{readablePath(outputParent)}</strong></div>}
            {temporaryError && <div className="temporary-notice" role="alert">No se pudieron revisar las carpetas temporales: {temporaryError}</div>}
            {temporaryFolders.length > 0 && <div className="temporary-notice" role="status"><strong>Posibles copias interrumpidas</strong><p>Se encontraron carpetas temporales en esta ubicación. Comprueba que ninguna copia siga en curso antes de eliminarlas manualmente.</p><ul>{temporaryFolders.map((name) => <li key={name}>{name}</li>)}</ul><button type="button" className="text-button" onClick={openTemporaryLocation} disabled={busy}>Abrir ubicación para revisarlas</button><button type="button" className="text-button" onClick={() => setTemporaryRevision((current) => current + 1)} disabled={busy}>Actualizar aviso</button></div>}
            <div className="field-row output-name-row"><label htmlFor="output-name">Nombre de la carpeta</label><input id="output-name" value={outputName} onChange={(event) => setOutputName(event.target.value)} disabled={!scan || busy} spellCheck={false} /></div>
            {plan && <div className="destination-note" title={readablePath(plan.outputDir)}>Se creará: <strong>{readablePath(plan.outputDir)}</strong></div>}
          </section>
        </aside>

        <section className="review-panel">
          <div className="review-header"><div><div className="eyebrow">VISTA PREVIA</div><h2>Revisar nombres</h2><p>{scan ? `${checkedNames.size} de ${scan.files.length} imágenes seleccionadas para copiar` : "Selecciona una carpeta para empezar"}</p></div>{scanning ? <div className="count-badge scanning-badge"><span className="loading-spinner" aria-hidden="true" />Cargando archivos…</div> : scan && <div className={issues || pendingSequenceChoice ? "count-badge count-badge-error" : "count-badge"}>{planning ? "Calculando…" : issues ? `${issues} por revisar` : pendingSequenceChoice ? "Elige la secuencia" : "Listo para revisar"}</div>}</div>
          {actionError && <div className="alert alert-error" role="alert">{actionError}</div>}
          {previewError && <div className="alert alert-error" role="alert">{previewError}</div>}
          {plan?.errors.map((error) => <div className="alert alert-error" role="alert" key={error}>{error}</div>)}

          {!scan ? <div className="empty-state">{scanning ? <div className="scan-state" role="status"><span className="scan-orbit" aria-hidden="true"><Icon name="folder" /></span><h3>Preparando imágenes</h3><p>Estamos leyendo los archivos de la carpeta.</p></div> : <div className="empty-state-card"><div className="empty-icon"><Icon name="image" /></div><h3>Todo empieza con una carpeta</h3><p>Elige dónde están las imágenes. Podrás revisar cada nombre antes de crear las copias.</p><button type="button" className="primary-button" onClick={chooseSource}><Icon name="folder" />Seleccionar imágenes</button></div>}</div> : scan.files.length === 0 ? <div className="empty-state" key={scanRevision}><div className="empty-state-card"><div className="empty-icon"><Icon name="image" /></div><h3>No encontramos imágenes compatibles</h3><p>Esta carpeta no contiene JPG, JPEG, PNG o WebP directamente en ella.</p><button type="button" className="primary-button" onClick={chooseSource}><Icon name="folder" />Elegir otra carpeta</button></div></div> :
            <div className={`review-body${scanning ? " is-scanning" : ""}`} key={scanRevision}>
              {scanning && <div className="scan-overlay" aria-hidden="true"><span className="loading-spinner" /></div>}
              <div className="file-list" ref={fileListRef} aria-label="Archivos del lote" tabIndex={0} onKeyDown={(event) => {
                if ((event.key !== "ArrowDown" && event.key !== "ArrowUp") || !filteredFiles.length ||
                    (event.target !== event.currentTarget && !(event.target as HTMLElement).classList.contains("file-row-main"))) return;
                event.preventDefault();
                const currentIndex = filteredFiles.findIndex((file) => file.name === selectedName);
                const nextIndex = event.key === "ArrowDown"
                  ? Math.min(filteredFiles.length - 1, currentIndex + 1)
                  : Math.max(0, currentIndex < 0 ? 0 : currentIndex - 1);
                setFilePage(Math.floor(nextIndex / FILE_PAGE_SIZE));
                setSelectedName(filteredFiles[nextIndex].name);
              }}><div className="list-label"><div className="list-label-heading"><span>ARCHIVOS</span><span>{filteredFiles.length ? `${pageStart + 1}–${pageEnd} DE ${filteredFiles.length}` : "0 RESULTADOS"}</span></div><button type="button" className="select-all-button" onClick={toggleAllChecked} disabled={busy} aria-pressed={checkedNames.size === scan.files.length}><span aria-hidden="true">{checkedNames.size === scan.files.length ? "−" : "✓"}</span>{checkedNames.size === scan.files.length ? "Deseleccionar todas" : "Seleccionar todas"} (todo el lote)</button><div className="file-filter"><label htmlFor="file-filter">Mostrar</label><select id="file-filter" value={fileFilter} onChange={(event) => changeFilter(event.target.value as FileFilter)} disabled={busy}><option value="all">Todas</option><option value="errors">Con error</option><option value="pending">Secuencia pendiente</option><option value="excluded">Excluidas</option></select></div><button type="button" className="page-button next-issue" onClick={selectNextIssue} disabled={busy || planning || !issueFiles.length}>Siguiente por revisar ({issueFiles.length})</button>{pageCount > 1 && <nav className="file-pagination" aria-label="Paginación de imágenes"><button type="button" className="page-button" onClick={() => changeFilePage(visiblePage - 1)} disabled={visiblePage === 0 || busy}>Anterior</button><span aria-live="polite">Página {visiblePage + 1} de {pageCount}</span><button type="button" className="page-button" onClick={() => changeFilePage(visiblePage + 1)} disabled={visiblePage >= pageCount - 1 || busy}>Siguiente</button></nav>}</div>{filteredFiles.length === 0 && <p className="filter-empty" role="status">{planning && fileFilter === "errors" ? "Calculando errores…" : "No hay imágenes en este filtro."}</p>}{filteredFiles.slice(pageStart, pageEnd).map((file) => {
                const row = rowsByName.get(file.name);
                const active = file.name === selectedName;
                const checked = checkedNames.has(file.name);
                const needsChoice = checked && overrides[file.name]?.folio !== undefined && overrides[file.name]?.sequenceMode === undefined;
                const generated = Boolean(generatedBatch && generatedBatch.request === request && generatedBatch.names.has(file.name));
                return <div className={`file-row${active ? " active" : ""}${row?.error ? " invalid" : needsChoice ? " pending" : ""}${checked ? "" : " excluded"}`} key={file.name}><input type="checkbox" checked={checked} onChange={() => toggleChecked(file.name)} disabled={busy} aria-label={`Copiar ${file.name}`} title={checked ? "Quitar de la copia" : "Incluir en la copia"} /><button type="button" className="file-row-main" aria-current={active ? "true" : undefined} onClick={() => setSelectedName(file.name)}><Thumbnail sourceDir={scan.sourceDir} fileName={file.name} /><span className="file-row-copy"><strong title={file.name}>{file.name}</strong><small title={row?.targetName ?? ""}>{checked ? row?.targetName ?? "Calculando nombre…" : "No se copiará"}</small></span></button>{generated && <span className="generated-badge" title="Copia generada" aria-label="Copia generada">✓</span>}<span className="row-state" title={needsChoice ? "Elegir secuencia" : undefined}>{row?.error ? "!" : needsChoice ? "?" : active ? "›" : ""}</span></div>;
              })}</div>
              <div className="inspector">
                <div className="inspector-top"><div><span className="inspector-kicker">IMAGEN {selectedIndex + 1} DE {scan.files.length}</span><h3 title={selectedName}>{selectedName}</h3></div></div>
                <ImageViewer sourceDir={scan.sourceDir} fileName={selectedName} onZoom={() => setZoomOpen(true)} />
                <div className="name-comparison"><span>NOMBRE PROPUESTO</span><strong title={selectedRow?.targetName}>{selectedFileChecked ? selectedRow?.targetName ?? "Calculando…" : "Esta imagen no se copiará"}</strong>{selectedRow?.error && <small className="row-error">{selectedRow.error}</small>}</div>
                <div className="correction-header"><h4>Corregir esta imagen</h4><p>Al cambiar el folio, elige cómo siguen los demás.</p></div>
                <div className="fields-two correction-fields"><div className="field-row"><label htmlFor="row-folio">Folio</label><input id="row-folio" type="number" min="1" step="1" value={selectedOverride.folio ?? (selectedRow ? String(selectedRow.folio) : "")} onChange={(event) => updateOverride(selectedName, "folio", event.target.value)} disabled={busy || !selectedFileChecked} />{selectedOverride.folio !== undefined && <button type="button" className="reset-link" onClick={() => updateOverride(selectedName, "folio")}>Usar secuencia</button>}</div><div className="field-row"><label htmlFor="row-date">Fecha</label><input id="row-date" type="date" value={selectedOverride.date ?? defaultDate} onChange={(event) => updateOverride(selectedName, "date", event.target.value)} disabled={busy || !selectedFileChecked} />{selectedOverride.date !== undefined && <button type="button" className="reset-link" onClick={() => updateOverride(selectedName, "date")}>Usar fecha del lote</button>}</div></div>
                {selectedFileChecked && selectedOverride.folio !== undefined && <div className="sequence-choice" role="group" aria-labelledby="sequence-choice-title"><strong id="sequence-choice-title">¿Cómo siguen los folios después de esta imagen?</strong><div className="sequence-choice-actions"><button type="button" className={selectedOverride.sequenceMode === "keep" ? "sequence-option selected" : "sequence-option"} aria-pressed={selectedOverride.sequenceMode === "keep"} onClick={() => chooseSequenceMode(selectedName, "keep")} disabled={busy}>Seguir la secuencia establecida<span>Este folio será una excepción; los demás mantienen sus números.</span></button><button type="button" className={selectedOverride.sequenceMode === "restart" ? "sequence-option selected" : "sequence-option"} aria-pressed={selectedOverride.sequenceMode === "restart"} onClick={() => chooseSequenceMode(selectedName, "restart")} disabled={busy}>Continuar desde este folio<span>El siguiente será {Number.isSafeInteger(Number(selectedOverride.folio)) && Number(selectedOverride.folio) > 0 && Number.isSafeInteger(Number(selectedOverride.folio) + 1) ? Number(selectedOverride.folio) + 1 : "el folio nuevo más uno"}.</span></button></div></div>}
              </div>
            </div>}
          {copyProgress && <div className="copy-progress" role="status" aria-live="polite"><div className="copy-progress-heading"><strong>{completed ? "Copia completada" : actionError ? "Copia interrumpida" : copyProgress.completed === copyProgress.total ? "Finalizando carpeta…" : "Copiando imágenes…"}</strong><span>{copyProgress.completed} de {copyProgress.total} archivos</span></div><div className="copy-progress-track" role="progressbar" aria-label="Progreso de copia de archivos" aria-valuemin={0} aria-valuemax={copyProgress.total} aria-valuenow={copyProgress.completed}><div className="copy-progress-fill" style={{ width: `${copyProgress.total ? copyProgress.completed / copyProgress.total * 100 : 0}%` }} /></div></div>}
          <div className="review-footer">
            <div>
              <strong>{completed ? "Lote copiado" : pendingSequenceChoice ? "Elige cómo siguen los folios" : plan?.canCopy ? `${plan.rows.length} nombres listos` : "Revisa la vista previa"}</strong>
              <span>Los archivos originales se conservarán.</span>
            </div>
            {completed ? (
              <button type="button" className="primary-button" onClick={openCompletedFolder} disabled={openingFolder} title={readablePath(completed.outputDir)}>
                {openingFolder ? "Abriendo carpeta…" : "Abrir carpeta de salida"}<Icon name="folder" />
              </button>
            ) : (
              <button type="button" className="primary-button" disabled={!plan?.canCopy || pendingSequenceChoice || planning || busy || !selectedName} onClick={() => setConfirmOpen(true)}>
                {busy && !scanning ? "Copiando…" : "Continuar a copia"}<Icon name="arrowRight" />
              </button>
            )}
          </div>
        </section>
      </div>
    </main>

    {copyNotice && <div className="copy-toast" role="status" aria-live="polite"><span className="copy-toast-icon" aria-hidden="true">✓</span><div className="copy-toast-copy"><strong>{copyNotice.count} imágenes copiadas</strong><span title={readablePath(copyNotice.outputDir)}>Carpeta: {readablePath(copyNotice.outputDir)}</span></div><button type="button" onClick={() => setCopyNotice(null)} aria-label="Cerrar notificación">×</button></div>}

    {confirmOpen && plan && <div className="modal-backdrop" role="presentation" onMouseDown={() => setConfirmOpen(false)}><div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onMouseDown={(event) => event.stopPropagation()}><div className="modal-kicker">CONFIRMAR LOTE</div><h2 id="confirm-title">¿Crear las copias renombradas?</h2><p>Se copiarán {plan.rows.length} imágenes a una carpeta nueva. Revisa el destino y algunos ejemplos antes de continuar.</p><div className="modal-destination">{readablePath(plan.outputDir)}</div><div className="sample-names">{plan.rows.slice(0, 3).map((row) => <div key={row.sourceName}><span>{row.sourceName}</span><strong>→ {row.targetName}</strong></div>)}{plan.rows.length > 3 && <small>y {plan.rows.length - 3} archivos más…</small>}</div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setConfirmOpen(false)}>Volver a revisar</button><button type="button" className="primary-button" onClick={copyBatch}>Copiar imágenes</button></div></div></div>}
    {zoomOpen && scan && selectedName && <div className="modal-backdrop zoom-backdrop" role="presentation" onMouseDown={() => setZoomOpen(false)}><div className="zoom-card" role="dialog" aria-modal="true" aria-label={`Imagen ampliada: ${selectedName}`} onMouseDown={(event) => event.stopPropagation()}><ZoomableImageViewer sourceDir={scan.sourceDir} fileName={selectedName} onClose={() => setZoomOpen(false)} /></div></div>}
    {guideOpen && <Guide hasFiles={Boolean(scan?.files.length)} onClose={() => { setGuideOpen(false); window.requestAnimationFrame(() => helpButtonRef.current?.focus()); }} />}
  </div>;
}

export default App;
