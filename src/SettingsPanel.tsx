import { Icon } from "./Icons";
import { readablePath } from "./utils";
import type { PlanResponse, ScanResult } from "./types";

type Props = {
  scan: ScanResult | null; busy: boolean; descending: boolean;
  template: string; startFolio: string; defaultDate: string;
  outputParent: string; outputName: string; plan: PlanResponse | null;
  temporaryError: string; temporaryFolders: string[];
  chooseSource: () => void; refreshFiles: () => void; changeOrder: (value: boolean) => void;
  setTemplate: (value: string) => void; setStartFolio: (value: string) => void; setDefaultDate: (value: string) => void;
  chooseOutputParent: () => void; setOutputName: (value: string) => void;
  openTemporaryLocation: () => void; refreshTemporaryFolders: () => void;
};

export function SettingsPanel({ scan, busy, descending, template, startFolio, defaultDate, outputParent, outputName, plan, temporaryError, temporaryFolders, chooseSource, refreshFiles, changeOrder, setTemplate, setStartFolio, setDefaultDate, chooseOutputParent, setOutputName, openTemporaryLocation, refreshTemporaryFolders }: Props) {
  return <aside className="settings-panel">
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
            {temporaryFolders.length > 0 && <div className="temporary-notice" role="status"><strong>Posibles copias interrumpidas</strong><p>Se encontraron carpetas temporales en esta ubicación. Comprueba que ninguna copia siga en curso antes de eliminarlas manualmente.</p><ul>{temporaryFolders.map((name) => <li key={name}>{name}</li>)}</ul><button type="button" className="text-button" onClick={openTemporaryLocation} disabled={busy}>Abrir ubicación para revisarlas</button><button type="button" className="text-button" onClick={refreshTemporaryFolders} disabled={busy}>Actualizar aviso</button></div>}
            <div className="field-row output-name-row"><label htmlFor="output-name">Nombre de la carpeta</label><input id="output-name" value={outputName} onChange={(event) => setOutputName(event.target.value)} disabled={!scan || busy} spellCheck={false} /></div>
            {plan && <div className="destination-note" title={readablePath(plan.outputDir)}>Se creará: <strong>{readablePath(plan.outputDir)}</strong></div>}
          </section>
        </aside>;
}
