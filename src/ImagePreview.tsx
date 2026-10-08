import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

function mimeType(name: string) {
  const extension = name.split(".").pop()?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  return "image/jpeg";
}

function useImageUrl(sourceDir: string, fileName: string, active: boolean) {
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
    invoke<ArrayBuffer>("read_image", { sourceDir, fileName })
      .then((bytes) => {
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType(fileName) }));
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
  }, [sourceDir, fileName, active]);

  return { url, error };
}

export function Thumbnail({ sourceDir, fileName }: { sourceDir: string; fileName: string }) {
  const element = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const { url, error } = useImageUrl(sourceDir, fileName, visible);

  useEffect(() => {
    const target = element.current;
    if (!target) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
    }, { rootMargin: "100px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return <span className="thumbnail" ref={element} aria-hidden="true">
    {url ? <img src={url} alt="" /> : <span>{error ? "!" : "▧"}</span>}
  </span>;
}

export function ImageViewer({ sourceDir, fileName, zoomed, onZoom }: {
  sourceDir: string;
  fileName: string;
  zoomed: boolean;
  onZoom?: () => void;
}) {
  const { url, error } = useImageUrl(sourceDir, fileName, Boolean(fileName));
  return <div className={zoomed ? "image-viewer image-viewer-zoomed" : "image-viewer"}>
    {url ? <img src={url} alt={`Vista de ${fileName}`} /> :
      <div className="image-placeholder">{error ? "No se pudo mostrar esta imagen" : "Cargando imagen…"}</div>}
    {url && !zoomed && onZoom && <button type="button" className="expand-button" onClick={onZoom}>Ampliar imagen ↗</button>}
  </div>;
}
