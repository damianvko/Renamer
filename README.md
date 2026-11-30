# Renamer

Aplicación de escritorio para Windows que organiza y renombra imágenes por lote mediante folios y fechas. Genera copias en una carpeta nueva y conserva los archivos originales.

## Características

- Compatible con imágenes JPG, JPEG, PNG y WebP.
- Orden natural por nombre, ascendente o descendente.
- Plantillas personalizables con folio consecutivo y fecha.
- Vista previa de imágenes y nombres antes de copiar.
- Corrección individual de folios y fechas, con control de la secuencia posterior.
- Validación de nombres y archivos antes de crear las copias.

## Uso

1. Selecciona una carpeta de origen y el orden de las imágenes.
2. Define la plantilla, el folio inicial y la fecha del lote.
3. Elige la ubicación y el nombre de la carpeta de salida.
4. Selecciona las imágenes, revisa los nombres y realiza los ajustes necesarios.
5. Confirma la copia para crear la carpeta con los archivos renombrados.

La plantilla debe incluir `{folio}` y `{fecha}` una vez cada uno. La fecha se escribe en el nombre con el formato `DDMMYYYY` y se conserva la extensión original. Por ejemplo:

```text
Plantilla: FOL {folio} {fecha} LIM ADICIONAL
Resultado: FOL 11894 02102026 LIM ADICIONAL.jpg
```

Al cambiar un folio individual, puedes mantener la secuencia original o continuar a partir del nuevo número. La fecha individual solo afecta a la imagen seleccionada.

## Desarrollo

La aplicación utiliza **Tauri 2**, **React**, **TypeScript** y **Rust**. Para trabajar en el proyecto necesitas Node.js, Rust y los [requisitos de Tauri para Windows](https://v2.tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev
```

La interfaz está en `src/` y las operaciones de archivos en `src-tauri/`. La página de presentación es un proyecto Astro independiente en [`landing/`](landing/README.md).
