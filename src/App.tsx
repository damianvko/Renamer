import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useImageUrl, ZoomableImageViewer } from "./ImagePreview";
import { SettingsPanel } from "./SettingsPanel";
import { FileList } from "./FileList";
import { ImageInspector } from "./ImageInspector";
import { readablePath } from "./utils";
import { Guide } from "./Guide";
import { Modal } from "./Modal";
import { Icon } from "./Icons";
import type { BatchRequest, CopyResult, EditableOverride, FileFilter, PlanResponse, ScanResult } from "./types";
import "./App.css";

const initialTemplate = "FOL {folio} {fecha} LIM ADICIONAL";
const FILE_PAGE_SIZE = 30;
type CopyProgress = { operationId: string; completed: number; total: number };
type GeneratedBatch = { request: BatchRequest; names: Set<string> };

function localToday() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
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
  const selectedImage = useImageUrl(scan?.sourceDir ?? "", selectedName, Boolean(scan && selectedName), false, scanRevision);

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
        <SettingsPanel scan={scan} busy={busy} descending={descending} template={template} startFolio={startFolio} defaultDate={defaultDate} outputParent={outputParent} outputName={outputName} plan={plan} temporaryError={temporaryError} temporaryFolders={temporaryFolders} chooseSource={chooseSource} refreshFiles={refreshFiles} changeOrder={changeOrder} setTemplate={setTemplate} setStartFolio={setStartFolio} setDefaultDate={setDefaultDate} chooseOutputParent={chooseOutputParent} setOutputName={setOutputName} openTemporaryLocation={openTemporaryLocation} refreshTemporaryFolders={() => setTemporaryRevision((current) => current + 1)} />

        <section className="review-panel" tabIndex={-1} data-modal-focus-fallback>
          <div className="review-header"><div><div className="eyebrow">VISTA PREVIA</div><h2>Revisar nombres</h2><p>{scan ? `${checkedNames.size} de ${scan.files.length} imágenes seleccionadas para copiar` : "Selecciona una carpeta para empezar"}</p></div>{scanning ? <div className="count-badge scanning-badge"><span className="loading-spinner" aria-hidden="true" />Cargando archivos…</div> : scan && <div className={issues || pendingSequenceChoice ? "count-badge count-badge-error" : "count-badge"}>{planning ? "Calculando…" : issues ? `${issues} por revisar` : pendingSequenceChoice ? "Elige la secuencia" : "Listo para revisar"}</div>}</div>
          {actionError && <div className="alert alert-error" role="alert">{actionError}</div>}
          {previewError && <div className="alert alert-error" role="alert">{previewError}</div>}
          {plan?.errors.map((error) => <div className="alert alert-error" role="alert" key={error}>{error}</div>)}

          {!scan ? <div className="empty-state">{scanning ? <div className="scan-state" role="status"><span className="scan-orbit" aria-hidden="true"><Icon name="folder" /></span><h3>Preparando imágenes</h3><p>Estamos leyendo los archivos de la carpeta.</p></div> : <div className="empty-state-card"><div className="empty-icon"><Icon name="image" /></div><h3>Todo empieza con una carpeta</h3><p>Elige dónde están las imágenes. Podrás revisar cada nombre antes de crear las copias.</p><button type="button" className="primary-button" onClick={chooseSource}><Icon name="folder" />Seleccionar imágenes</button></div>}</div> : scan.files.length === 0 ? <div className="empty-state" key={scanRevision}><div className="empty-state-card"><div className="empty-icon"><Icon name="image" /></div><h3>No encontramos imágenes compatibles</h3><p>Esta carpeta no contiene JPG, JPEG, PNG o WebP directamente en ella.</p><button type="button" className="primary-button" onClick={chooseSource}><Icon name="folder" />Elegir otra carpeta</button></div></div> :
            <div className={`review-body${scanning ? " is-scanning" : ""}`} key={scanRevision}>
              {scanning && <div className="scan-overlay" aria-hidden="true"><span className="loading-spinner" /></div>}
              <FileList scan={scan} fileListRef={fileListRef} filteredFiles={filteredFiles} selectedName={selectedName} fileFilter={fileFilter} checkedNames={checkedNames} overrides={overrides} rowsByName={rowsByName} generatedBatch={generatedBatch} request={request} busy={busy} planning={planning} issueFiles={issueFiles} pageStart={pageStart} pageEnd={pageEnd} pageCount={pageCount} visiblePage={visiblePage} pageSize={FILE_PAGE_SIZE} setFilePage={setFilePage} setSelectedName={setSelectedName} toggleAllChecked={toggleAllChecked} toggleChecked={toggleChecked} changeFilter={changeFilter} selectNextIssue={selectNextIssue} changeFilePage={changeFilePage} />
              <ImageInspector scan={scan} image={selectedImage} selectedIndex={selectedIndex} selectedName={selectedName} selectedRow={selectedRow} selectedOverride={selectedOverride} selectedFileChecked={selectedFileChecked} defaultDate={defaultDate} busy={busy} openZoom={() => { setGuideOpen(false); setZoomOpen(true); }} updateOverride={updateOverride} chooseSequenceMode={chooseSequenceMode} />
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
              <button type="button" className="primary-button" disabled={!plan?.canCopy || pendingSequenceChoice || planning || busy || !selectedName} onClick={() => { setGuideOpen(false); setConfirmOpen(true); }}>
                {busy && !scanning ? "Copiando…" : "Continuar a copia"}<Icon name="arrowRight" />
              </button>
            )}
          </div>
        </section>
      </div>
    </main>

    {copyNotice && <div className="copy-toast" role="status" aria-live="polite"><span className="copy-toast-icon" aria-hidden="true">✓</span><div className="copy-toast-copy"><strong>{copyNotice.count} imágenes copiadas</strong><span title={readablePath(copyNotice.outputDir)}>Carpeta: {readablePath(copyNotice.outputDir)}</span></div><button type="button" onClick={() => setCopyNotice(null)} aria-label="Cerrar notificación">×</button></div>}

    {confirmOpen && plan && <Modal className="modal-card" labelledBy="confirm-title" onClose={() => setConfirmOpen(false)}><div className="modal-kicker">CONFIRMAR LOTE</div><h2 id="confirm-title">¿Crear las copias renombradas?</h2><p>Se copiarán {plan.rows.length} imágenes a una carpeta nueva. Revisa el destino y algunos ejemplos antes de continuar.</p><div className="modal-destination">{readablePath(plan.outputDir)}</div><div className="sample-names">{plan.rows.slice(0, 3).map((row) => <div key={row.sourceName}><span>{row.sourceName}</span><strong>→ {row.targetName}</strong></div>)}{plan.rows.length > 3 && <small>y {plan.rows.length - 3} archivos más…</small>}</div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setConfirmOpen(false)}>Volver a revisar</button><button type="button" className="primary-button" onClick={copyBatch}>Copiar imágenes</button></div></Modal>}
    {zoomOpen && scan && selectedName && <Modal className="zoom-card" backdropClassName="zoom-backdrop" label={`Imagen ampliada: ${selectedName}`} onClose={() => setZoomOpen(false)}><ZoomableImageViewer key={scanRevision} image={selectedImage} fileName={selectedName} onClose={() => setZoomOpen(false)} /></Modal>}
    {guideOpen && <Guide hasFiles={Boolean(scan?.files.length)} onClose={() => { setGuideOpen(false); window.requestAnimationFrame(() => helpButtonRef.current?.focus()); }} />}
  </div>;
}

export default App;
