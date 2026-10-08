import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { ImageViewer, Thumbnail } from "./ImagePreview";
import type { BatchRequest, CopyResult, EditableOverride, PlanResponse, ScanResult } from "./types";
import "./App.css";

const initialTemplate = "FOL {folio} {fecha} LIM ADICIONAL";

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
  const [overrides, setOverrides] = useState<Record<string, EditableOverride>>({});
  const [selectedName, setSelectedName] = useState("");
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [planning, setPlanning] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [completed, setCompleted] = useState<CopyResult | null>(null);

  const request = useMemo<BatchRequest | null>(() => {
    if (!scan || !outputParent) return null;
    const parsedFolio = Number(startFolio);
    return {
      sourceDir: scan.sourceDir,
      outputParent,
      descending,
      template,
      startFolio: Number.isSafeInteger(parsedFolio) && parsedFolio > 0 ? parsedFolio : 0,
      defaultDate,
      files: scan.files,
      overrides: Object.entries(overrides).map(([fileName, values]) => {
        const parsedOverride = Number(values.folio);
        return {
          fileName,
          folio: values.folio === undefined ? null :
            Number.isSafeInteger(parsedOverride) && parsedOverride > 0 ? parsedOverride : 0,
          date: values.date === undefined ? null : values.date,
        };
      }),
    };
  }, [scan, outputParent, descending, template, startFolio, defaultDate, overrides]);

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

  const selectedRow = plan?.rows.find((row) => row.sourceName === selectedName);
  const selectedIndex = scan?.files.findIndex((file) => file.name === selectedName) ?? -1;
  const selectedOverride = overrides[selectedName] ?? {};
  const issues = (plan?.errors.length ?? 0) + (plan?.rows.filter((row) => row.error).length ?? 0);

  function updateOverride(fileName: string, field: keyof EditableOverride, value?: string) {
    setOverrides((current) => {
      const next = { ...current };
      const row = { ...(next[fileName] ?? {}) };
      if (value === undefined) delete row[field];
      else row[field] = value;
      if (row.folio === undefined && row.date === undefined) delete next[fileName];
      else next[fileName] = row;
      return next;
    });
  }

  async function chooseSource() {
    try {
      const chosen = await open({ directory: true, multiple: false, title: "Seleccionar carpeta de imágenes" });
      if (typeof chosen !== "string") return;
      setBusy(true);
      setActionError("");
      const result = await invoke<ScanResult>("scan_folder", { sourceDir: chosen, descending });
      setScan(result);
      setOutputParent(result.suggestedOutputParent);
      setSelectedName(result.files[0]?.name ?? "");
      setOverrides({});
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function changeOrder(value: boolean) {
    if (!scan) {
      setDescending(value);
      return;
    }
    try {
      setBusy(true);
      setActionError("");
      const result = await invoke<ScanResult>("scan_folder", { sourceDir: scan.sourceDir, descending: value });
      setDescending(value);
      setScan(result);
      if (!result.files.some((file) => file.name === selectedName)) setSelectedName(result.files[0]?.name ?? "");
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function refreshFiles() {
    if (!scan) return;
    try {
      setBusy(true);
      setActionError("");
      const result = await invoke<ScanResult>("scan_folder", { sourceDir: scan.sourceDir, descending });
      setScan(result);
      setOverrides((current) => Object.fromEntries(
        Object.entries(current).filter(([name]) => result.files.some((file) => file.name === name)),
      ));
      if (!result.files.some((file) => file.name === selectedName)) setSelectedName(result.files[0]?.name ?? "");
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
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
    if (!request || !plan?.canCopy || busy) return;
    setConfirmOpen(false);
    setBusy(true);
    setActionError("");
    try {
      const result = await invoke<CopyResult>("copy_batch", {
        request,
        expectedOutputDir: plan.outputDir,
        expectedTargets: plan.rows.map((row) => row.targetName),
      });
      setCompleted(result);
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand-mark">F<span>·</span></div>
      <div className="brand-copy"><strong>Renombrador de folios</strong><span>Prepara, revisa y copia tus imágenes</span></div>
      <div className="topbar-status"><span className="status-dot" /> Trabajo local</div>
    </header>

    <main className="workspace">
      <section className="intro">
        <div><div className="eyebrow">LOTE DE IMÁGENES</div><h1>Un nombre correcto para cada imagen.</h1><p>Configura la secuencia una vez, revisa las excepciones y conserva intactos los originales.</p></div>
        <div className="step-line"><span>01 Seleccionar</span><span>02 Revisar</span><span>03 Copiar</span></div>
      </section>

      <div className="layout">
        <aside className="settings-panel">
          <section className="panel-section">
            <div className="section-heading"><span className="section-number">01</span><div><h2>Carpeta de origen</h2><p>Imágenes del lote actual</p></div></div>
            <button type="button" className="primary-outline full-button" onClick={chooseSource} disabled={busy}>Elegir carpeta <span>↗</span></button>
            {scan && <div className="path-card" title={readablePath(scan.sourceDir)}><span>ORIGEN</span><strong>{readablePath(scan.sourceDir)}</strong></div>}
            <div className="field-row compact-row"><label htmlFor="order">Orden de archivos</label><select id="order" value={descending ? "desc" : "asc"} onChange={(event) => changeOrder(event.target.value === "desc")} disabled={busy}><option value="asc">Nombre · ascendente</option><option value="desc">Nombre · descendente</option></select></div>
            <div className="microcopy">Orden natural: “Imagen 2” aparece antes de “Imagen 10”.</div>
            {scan && <button type="button" className="text-button" onClick={refreshFiles} disabled={busy}>↻ Actualizar carpeta</button>}
          </section>

          <section className="panel-section">
            <div className="section-heading"><span className="section-number">02</span><div><h2>Regla del nombre</h2><p>Se aplica en el orden elegido</p></div></div>
            <div className="field-row"><label htmlFor="template">Plantilla</label><input id="template" value={template} onChange={(event) => setTemplate(event.target.value)} spellCheck={false} disabled={busy} /></div>
            <div className="token-help">Usa <code>{"{folio}"}</code> y <code>{"{fecha}"}</code> una vez cada uno.</div>
            <div className="fields-two"><div className="field-row"><label htmlFor="start-folio">Folio inicial</label><input id="start-folio" type="number" min="1" step="1" value={startFolio} onChange={(event) => setStartFolio(event.target.value)} disabled={busy} /></div><div className="field-row"><label htmlFor="default-date">Fecha del lote</label><input id="default-date" type="date" value={defaultDate} onChange={(event) => setDefaultDate(event.target.value)} disabled={busy} /></div></div>
            <div className="microcopy">La fecha se escribe como día, mes y año: 02102026.</div>
          </section>

          <section className="panel-section output-section">
            <div className="section-heading"><span className="section-number">03</span><div><h2>Carpeta de salida</h2><p>Se creará una carpeta nueva</p></div></div>
            <div className="field-row"><label htmlFor="output-parent">Ubicación</label><div className="picker-row"><input id="output-parent" value={readablePath(outputParent)} placeholder="Elige primero el origen" readOnly title={readablePath(outputParent)} /><button type="button" onClick={chooseOutputParent} disabled={!scan || busy} aria-label="Cambiar ubicación de salida">…</button></div></div>
            {plan && <div className="destination-note" title={readablePath(plan.outputDir)}>Se creará: <strong>{readablePath(plan.outputDir)}</strong></div>}
          </section>
        </aside>

        <section className="review-panel">
          <div className="review-header"><div><div className="eyebrow">VISTA PREVIA</div><h2>Revisar nombres</h2><p>{scan ? `${scan.files.length} imágenes en el lote` : "Selecciona una carpeta para empezar"}</p></div>{scan && <div className={issues ? "count-badge count-badge-error" : "count-badge"}>{planning ? "Calculando…" : issues ? `${issues} por revisar` : "Listo para revisar"}</div>}</div>
          {actionError && <div className="alert alert-error" role="alert">{actionError}</div>}
          {previewError && <div className="alert alert-error" role="alert">{previewError}</div>}
          {plan?.errors.map((error) => <div className="alert alert-error" role="alert" key={error}>{error}</div>)}
          {completed && <div className="alert alert-success" role="status"><strong>{completed.count} imágenes copiadas.</strong><span>Carpeta: {readablePath(completed.outputDir)}</span></div>}

          {!scan ? <div className="empty-state"><div className="empty-icon">▧</div><h3>Todo empieza con una carpeta</h3><p>Elige dónde están las imágenes. Podrás revisar cada nombre antes de crear las copias.</p><button type="button" className="primary-button" onClick={chooseSource}>Seleccionar imágenes</button></div> : scan.files.length === 0 ? <div className="empty-state"><div className="empty-icon">○</div><h3>No encontramos imágenes compatibles</h3><p>Esta carpeta no contiene JPG, JPEG, PNG o WebP directamente en ella.</p></div> :
            <div className="review-body">
              <div className="file-list" role="listbox" aria-label="Archivos del lote"><div className="list-label"><span>ARCHIVOS</span><span>{scan.files.length}</span></div>{scan.files.map((file, index) => {
                const row = plan?.rows[index];
                const active = file.name === selectedName;
                return <button type="button" role="option" aria-selected={active} className={`file-row${active ? " active" : ""}${row?.error ? " invalid" : ""}`} key={file.name} onClick={() => setSelectedName(file.name)}><Thumbnail sourceDir={scan.sourceDir} fileName={file.name} /><span className="file-row-copy"><strong title={file.name}>{file.name}</strong><small title={row?.targetName ?? ""}>{row?.targetName ?? "Calculando nombre…"}</small></span><span className="row-state">{row?.error ? "!" : active ? "›" : ""}</span></button>;
              })}</div>
              <div className="inspector">
                <div className="inspector-top"><div><span className="inspector-kicker">IMAGEN {selectedIndex + 1} DE {scan.files.length}</span><h3 title={selectedName}>{selectedName}</h3></div><button type="button" className="plain-button" onClick={() => setZoomOpen(true)} disabled={!selectedName}>Ampliar ↗</button></div>
                <ImageViewer sourceDir={scan.sourceDir} fileName={selectedName} zoomed={false} onZoom={() => setZoomOpen(true)} />
                <div className="name-comparison"><span>NOMBRE PROPUESTO</span><strong title={selectedRow?.targetName}>{selectedRow?.targetName ?? "Calculando…"}</strong>{selectedRow?.error && <small className="row-error">{selectedRow.error}</small>}</div>
                <div className="correction-header"><h4>Corregir esta imagen</h4><p>Los folios siguientes continúan desde el cambio.</p></div>
                <div className="fields-two correction-fields"><div className="field-row"><label htmlFor="row-folio">Folio</label><input id="row-folio" type="number" min="1" step="1" value={selectedOverride.folio ?? (selectedRow ? String(selectedRow.folio) : "")} onChange={(event) => updateOverride(selectedName, "folio", event.target.value)} disabled={busy || !selectedRow} />{selectedOverride.folio !== undefined && <button type="button" className="reset-link" onClick={() => updateOverride(selectedName, "folio")}>Usar secuencia</button>}</div><div className="field-row"><label htmlFor="row-date">Fecha</label><input id="row-date" type="date" value={selectedOverride.date ?? defaultDate} onChange={(event) => updateOverride(selectedName, "date", event.target.value)} disabled={busy || !selectedRow} />{selectedOverride.date !== undefined && <button type="button" className="reset-link" onClick={() => updateOverride(selectedName, "date")}>Usar fecha del lote</button>}</div></div>
              </div>
            </div>}
          <div className="review-footer"><div><strong>{completed ? "Lote copiado" : plan?.canCopy ? `${plan.rows.length} nombres listos` : "Revisa la vista previa"}</strong><span>Los archivos originales se conservarán.</span></div><button type="button" className="primary-button" disabled={!plan?.canCopy || planning || busy || !selectedName || Boolean(completed)} onClick={() => setConfirmOpen(true)}>{busy ? "Copiando…" : "Continuar a copia"} <span>→</span></button></div>
        </section>
      </div>
    </main>

    {confirmOpen && plan && <div className="modal-backdrop" role="presentation" onMouseDown={() => setConfirmOpen(false)}><div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onMouseDown={(event) => event.stopPropagation()}><div className="modal-kicker">CONFIRMAR LOTE</div><h2 id="confirm-title">¿Crear las copias renombradas?</h2><p>Se copiarán {plan.rows.length} imágenes a una carpeta nueva. Revisa el destino y algunos ejemplos antes de continuar.</p><div className="modal-destination">{readablePath(plan.outputDir)}</div><div className="sample-names">{plan.rows.slice(0, 3).map((row) => <div key={row.sourceName}><span>{row.sourceName}</span><strong>→ {row.targetName}</strong></div>)}{plan.rows.length > 3 && <small>y {plan.rows.length - 3} archivos más…</small>}</div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setConfirmOpen(false)}>Volver a revisar</button><button type="button" className="primary-button" onClick={copyBatch}>Copiar imágenes</button></div></div></div>}
    {zoomOpen && scan && selectedName && <div className="modal-backdrop zoom-backdrop" role="presentation" onMouseDown={() => setZoomOpen(false)}><div className="zoom-card" role="dialog" aria-modal="true" aria-label={`Imagen ampliada: ${selectedName}`} onMouseDown={(event) => event.stopPropagation()}><div className="zoom-header"><strong>{selectedName}</strong><button type="button" onClick={() => setZoomOpen(false)} aria-label="Cerrar imagen ampliada">×</button></div><ImageViewer sourceDir={scan.sourceDir} fileName={selectedName} zoomed /></div></div>}
  </div>;
}

export default App;
