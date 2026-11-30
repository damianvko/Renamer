import { ImageViewer } from "./ImagePreview";
import type { ImageUrl } from "./ImagePreview";
import type { EditableOverride, PlanRow, ScanResult } from "./types";

type Props = {
  scan: ScanResult; image: ImageUrl; selectedIndex: number; selectedName: string; selectedRow: PlanRow | undefined;
  selectedOverride: EditableOverride; selectedFileChecked: boolean; defaultDate: string; busy: boolean;
  openZoom: () => void; updateOverride: (name: string, field: "folio" | "date", value?: string) => void;
  chooseSequenceMode: (name: string, mode: "keep" | "restart") => void;
};

export function ImageInspector({ scan, image, selectedIndex, selectedName, selectedRow, selectedOverride, selectedFileChecked, defaultDate, busy, openZoom, updateOverride, chooseSequenceMode }: Props) {
  return <div className="inspector">
                <div className="inspector-top"><div><span className="inspector-kicker">IMAGEN {selectedIndex + 1} DE {scan.files.length}</span><h3 title={selectedName}>{selectedName}</h3></div></div>
                <ImageViewer image={image} fileName={selectedName} onZoom={openZoom} />
                <div className="name-comparison"><span>NOMBRE PROPUESTO</span><strong title={selectedRow?.targetName}>{selectedFileChecked ? selectedRow?.targetName ?? "Calculando…" : "Esta imagen no se copiará"}</strong>{selectedRow?.error && <small className="row-error">{selectedRow.error}</small>}</div>
                <div className="correction-header"><h4>Corregir esta imagen</h4><p>Al cambiar el folio, elige cómo siguen los demás.</p></div>
                <div className="fields-two correction-fields"><div className="field-row"><label htmlFor="row-folio">Folio</label><input id="row-folio" type="number" min="1" step="1" value={selectedOverride.folio ?? (selectedRow ? String(selectedRow.folio) : "")} onChange={(event) => updateOverride(selectedName, "folio", event.target.value)} disabled={busy || !selectedFileChecked} />{selectedOverride.folio !== undefined && <button type="button" className="reset-link" onClick={() => updateOverride(selectedName, "folio")}>Usar secuencia</button>}</div><div className="field-row"><label htmlFor="row-date">Fecha</label><input id="row-date" type="date" value={selectedOverride.date ?? defaultDate} onChange={(event) => updateOverride(selectedName, "date", event.target.value)} disabled={busy || !selectedFileChecked} />{selectedOverride.date !== undefined && <button type="button" className="reset-link" onClick={() => updateOverride(selectedName, "date")}>Usar fecha del lote</button>}</div></div>
                {selectedFileChecked && selectedOverride.folio !== undefined && <div className="sequence-choice" role="group" aria-labelledby="sequence-choice-title"><strong id="sequence-choice-title">¿Cómo siguen los folios después de esta imagen?</strong><div className="sequence-choice-actions"><button type="button" className={selectedOverride.sequenceMode === "keep" ? "sequence-option selected" : "sequence-option"} aria-pressed={selectedOverride.sequenceMode === "keep"} onClick={() => chooseSequenceMode(selectedName, "keep")} disabled={busy}>Seguir la secuencia establecida<span>Este folio será una excepción; los demás mantienen sus números.</span></button><button type="button" className={selectedOverride.sequenceMode === "restart" ? "sequence-option selected" : "sequence-option"} aria-pressed={selectedOverride.sequenceMode === "restart"} onClick={() => chooseSequenceMode(selectedName, "restart")} disabled={busy}>Continuar desde este folio<span>El siguiente será {Number.isSafeInteger(Number(selectedOverride.folio)) && Number(selectedOverride.folio) > 0 && Number.isSafeInteger(Number(selectedOverride.folio) + 1) ? Number(selectedOverride.folio) + 1 : "el folio nuevo más uno"}.</span></button></div></div>}
              </div>;
}
