import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const zoomLevels = [1, 1.25, 1.5, 2, 3, 4, 6, 8];

function mimeType(name: string) {
  const extension = name.split(".").pop()?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  return "image/jpeg";
}

function useImageUrl(sourceDir: string, fileName: string, active: boolean, thumbnail = false) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!active || !sourceDir || !fileName) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setUrl(null);
    setError(false);
    invoke<ArrayBuffer>(thumbnail ? "read_thumbnail" : "read_image", { sourceDir, fileName })
      .then((bytes) => {
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: thumbnail ? "image/png" : mimeType(fileName) }));
        if (cancelled) URL.revokeObjectURL(objectUrl);
        else setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [sourceDir, fileName, active, thumbnail]);

  function handleImageError() {
    setUrl(null);
    setError(true);
  }

  return { url, error, handleImageError };
}

export function Thumbnail({ sourceDir, fileName }: { sourceDir: string; fileName: string }) {
  const element = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const { url, error, handleImageError } = useImageUrl(sourceDir, fileName, visible, true);

  useEffect(() => {
    const target = element.current;
    if (!target) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "100px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return <span className="thumbnail" ref={element} aria-hidden="true">
    {url ? <img src={url} alt="" onError={handleImageError} /> : <span>{error ? "!" : "▧"}</span>}
  </span>;
}

export function ImageViewer({ sourceDir, fileName, onZoom }: {
  sourceDir: string;
  fileName: string;
  onZoom?: () => void;
}) {
  const { url, error, handleImageError } = useImageUrl(sourceDir, fileName, Boolean(fileName));
  return <div className="image-viewer">
    {url ? <img src={url} alt={`Vista de ${fileName}`} onError={handleImageError} /> :
      <div className="image-placeholder">{error ? `No se pudo mostrar la imagen: ${fileName}` : "Cargando imagen…"}</div>}
    {url && onZoom && <button type="button" className="expand-button" onClick={onZoom}>Ampliar imagen ↗</button>}
  </div>;
}

export function ZoomableImageViewer({ sourceDir, fileName, onClose }: {
  sourceDir: string;
  fileName: string;
  onClose: () => void;
}) {
  const { url, error, handleImageError } = useImageUrl(sourceDir, fileName, true);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pendingCenter = useRef<{ x: number; y: number } | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [zoomIndex, setZoomIndex] = useState(0);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    setImageSize({ width: 0, height: 0 });
    setZoomIndex(0);
  }, [sourceDir, fileName]);

  const fit = imageSize.width && imageSize.height && viewportSize.width && viewportSize.height
    ? Math.min(1, viewportSize.width / imageSize.width, viewportSize.height / imageSize.height)
    : 1;
  const imageWidth = Math.round(imageSize.width * fit * zoomLevels[zoomIndex]);
  const imageHeight = Math.round(imageSize.height * fit * zoomLevels[zoomIndex]);
  const contentWidth = Math.max(viewportSize.width, imageWidth);
  const contentHeight = Math.max(viewportSize.height, imageHeight);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const center = pendingCenter.current;
    if (!viewport || !center) return;
    viewport.scrollLeft = center.x * viewport.scrollWidth - viewport.clientWidth / 2;
    viewport.scrollTop = center.y * viewport.scrollHeight - viewport.clientHeight / 2;
    pendingCenter.current = null;
  }, [zoomIndex, viewportSize, imageSize]);

  function changeZoom(nextIndex: number) {
    const viewport = viewportRef.current;
    if (viewport) {
      pendingCenter.current = {
        x: (viewport.scrollLeft + viewport.clientWidth / 2) / Math.max(1, viewport.scrollWidth),
        y: (viewport.scrollTop + viewport.clientHeight / 2) / Math.max(1, viewport.scrollHeight),
      };
    }
    setZoomIndex(nextIndex);
  }

  return <>
    <div className="zoom-header">
      <strong title={fileName}>{fileName}</strong>
      <div className="zoom-controls" aria-label="Controles de zoom">
        <button type="button" onClick={() => changeZoom(zoomIndex - 1)} disabled={!url || zoomIndex === 0} aria-label="Reducir zoom">−</button>
        <output aria-live="polite">{Math.round(zoomLevels[zoomIndex] * 100)}%</output>
        <button type="button" onClick={() => changeZoom(zoomIndex + 1)} disabled={!url || zoomIndex === zoomLevels.length - 1} aria-label="Aumentar zoom">+</button>
        <button type="button" className="zoom-reset" onClick={() => changeZoom(0)} disabled={!url || zoomIndex === 0}>Ajustar</button>
      </div>
      <button type="button" className="zoom-close" onClick={onClose} aria-label="Cerrar imagen ampliada" data-modal-initial-focus>×</button>
    </div>
    <div className={zoomIndex === 0 ? "zoom-viewport zoom-viewport-fit" : "zoom-viewport"} ref={viewportRef} role="region" tabIndex={0} aria-label="Imagen ampliada; usa las flechas para desplazarte">
      <div className="zoom-content" style={{ width: contentWidth || "100%", height: contentHeight || "100%" }}>
        {url ? <img src={url} alt={`Vista de ${fileName}`} onError={handleImageError} onLoad={(event) => {
          const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
          setImageSize((current) => current.width === width && current.height === height ? current : { width, height });
        }} style={imageWidth ? { width: imageWidth, height: imageHeight } : undefined} /> :
          <div className="image-placeholder">{error ? `No se pudo mostrar la imagen: ${fileName}` : "Cargando imagen…"}</div>}
      </div>
    </div>
  </>;
}
