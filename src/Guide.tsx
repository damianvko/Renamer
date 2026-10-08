import { useEffect, useLayoutEffect, useRef, useState } from "react";

type GuideStep = {
  title: string;
  description: string;
  selector: string;
};

type Rect = { top: number; left: number; right: number; bottom: number };

const focusableSelector = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

function stepsFor(hasFiles: boolean): GuideStep[] {
  return [
    { title: "Elige la carpeta de origen", description: "Selecciona la carpeta que contiene las imágenes. La aplicación mostrará los archivos compatibles sin modificar los originales.", selector: ".source-section .full-button" },
    { title: "Define el orden", description: "Elige si los archivos se numerarán por nombre en orden ascendente o descendente.", selector: ".order-field" },
    { title: "Prepara los nombres", description: "Ajusta la plantilla, el folio inicial y la fecha del lote. Usa {folio} y {fecha} una vez cada uno.", selector: ".naming-section" },
    { title: "Indica el destino", description: "Comprueba la ubicación y escribe el nombre de la carpeta nueva donde se guardarán las copias.", selector: ".output-section" },
    { title: "Revisa el lote", description: hasFiles ? "Selecciona las imágenes que deseas copiar y revisa el nombre propuesto de cada una." : "Después de elegir una carpeta, aquí aparecerán las imágenes y sus nombres propuestos.", selector: hasFiles ? ".file-list" : ".empty-state-card" },
    ...(hasFiles ? [{ title: "Corrige una imagen si hace falta", description: "Abre una imagen de la lista para revisar su vista previa. Puedes cambiar su folio o su fecha aquí.", selector: ".inspector" }] : []),
    { title: "Confirma la copia", description: "Cuando los nombres estén listos, continúa para comprobar el destino y confirmar la creación de las copias.", selector: ".review-footer" },
  ];
}

export function Guide({ hasFiles, onClose }: { hasFiles: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardPosition, setCardPosition] = useState({ top: 16, left: 16 });
  const cardRef = useRef<HTMLElement>(null);
  const steps = stepsFor(hasFiles);
  const current = steps[Math.min(step, steps.length - 1)];

  useLayoutEffect(() => {
    setRect(null);
    const target = document.querySelector<HTMLElement>(current.selector);
    if (!target) return;

    target.scrollIntoView({ block: "nearest", inline: "nearest" });
    const update = () => {
      const bounds = target.getBoundingClientRect();
      const next = {
        top: Math.max(0, bounds.top),
        left: Math.max(0, bounds.left),
        right: Math.min(window.innerWidth, bounds.right),
        bottom: Math.min(window.innerHeight, bounds.bottom),
      };
      setRect(next);

      const cardWidth = cardRef.current?.offsetWidth ?? 330;
      const cardHeight = cardRef.current?.offsetHeight ?? 210;
      const gap = 16;
      let left = next.right + gap;
      let top = next.top;
      if (left + cardWidth > window.innerWidth - gap) left = next.left - cardWidth - gap;
      if (left < gap) {
        left = Math.min(Math.max(gap, next.left), window.innerWidth - cardWidth - gap);
        top = next.bottom + gap;
        if (top + cardHeight > window.innerHeight - gap) top = next.top - cardHeight - gap;
      }
      setCardPosition({
        left: Math.max(gap, Math.min(left, window.innerWidth - cardWidth - gap)),
        top: Math.max(gap, Math.min(top, window.innerHeight - cardHeight - gap)),
      });
    };

    const frame = window.requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    observer.observe(target);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [current.selector, current.description]);

  useEffect(() => {
    cardRef.current?.focus();
  }, [step]);

  useEffect(() => {
    const target = document.querySelector<HTMLElement>(current.selector);
    const insideAllowedArea = (element: Element | null) => Boolean(element && (
      cardRef.current?.contains(element) || target?.contains(element)
    ));
    const onFocus = (event: FocusEvent) => {
      if (!insideAllowedArea(event.target as Element)) cardRef.current?.focus();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const controls = [
        ...Array.from(cardRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? []),
        ...(target?.matches(focusableSelector) ? [target] : []),
        ...Array.from(target?.querySelectorAll<HTMLElement>(focusableSelector) ?? []),
      ]
        .filter((element) => element.getClientRects().length > 0);
      if (!controls.length) {
        event.preventDefault();
        cardRef.current?.focus();
        return;
      }
      const index = controls.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      const nextIndex = index === -1 ? (event.shiftKey ? controls.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      controls[nextIndex].focus();
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [current.selector, onClose]);

  return <div className="guide-layer" aria-label="Guía paso a paso">
    {!rect && <div className="guide-blocker" style={{ inset: 0 }} />}
    {rect && <>
      <div className="guide-blocker" style={{ inset: `0 0 auto 0`, height: rect.top }} />
      <div className="guide-blocker" style={{ top: rect.bottom, left: 0, right: 0, bottom: 0 }} />
      <div className="guide-blocker" style={{ top: rect.top, left: 0, width: rect.left, height: rect.bottom - rect.top }} />
      <div className="guide-blocker" style={{ top: rect.top, left: rect.right, right: 0, height: rect.bottom - rect.top }} />
      <div className="guide-spotlight" style={{ top: rect.top, left: rect.left, width: rect.right - rect.left, height: rect.bottom - rect.top }} />
    </>}
    <aside className="guide-card" ref={cardRef} tabIndex={-1} role="dialog" aria-labelledby="guide-title" aria-describedby="guide-description" style={cardPosition}>
      <div className="guide-progress">GUÍA · PASO {step + 1} DE {steps.length}</div>
      <h2 id="guide-title">{current.title}</h2>
      <p id="guide-description">{current.description}</p>
      <div className="guide-actions">
        <button type="button" className="guide-exit" onClick={onClose}>Salir</button>
        <button type="button" className="secondary-button" onClick={() => setStep((value) => value - 1)} disabled={step === 0}>Anterior</button>
        <button type="button" className="primary-button" onClick={() => step === steps.length - 1 ? onClose() : setStep((value) => value + 1)}>{step === steps.length - 1 ? "Terminar" : "Siguiente"}</button>
      </div>
    </aside>
  </div>;
}
