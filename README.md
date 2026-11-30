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

## Comportamiento esperado

- El orden natural asigna `Imagen 2` antes que `Imagen 10` en ascendente y después en descendente.
- La copia queda pendiente hasta elegir cómo siguen los folios de cada imagen corregida.
- Un nombre inválido, repetido o un archivo modificado después de cargar el lote impide la copia.
- El nombre visto en la propuesta coincide con el de la copia final.
- Un fallo de copia no modifica originales ni deja una carpeta final incompleta.

## Desarrollo

La aplicación utiliza **Tauri 2**, **React**, **TypeScript** y **Rust**. Para trabajar en el proyecto necesitas Node.js, Rust y los [requisitos de Tauri para Windows](https://v2.tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri dev
```

La interfaz está en `src/` y las operaciones de archivos en `src-tauri/`. La página de presentación es un proyecto Astro independiente en [`Landing/`](Landing/README.md).

Interfaz React y TypeScript; operaciones de archivos en comandos Rust de Tauri. El selector de carpetas usa `@tauri-apps/plugin-dialog`. Los comandos principales son `scan_folder`, `preview_batch`, `read_thumbnail`, `read_image`, `copy_batch`, `find_temporary_folders` y `open_output_folder`.

La vista previa calcula los nombres con la lista cargada, sin volver a recorrer la carpeta por cada cambio de plantilla, folio o fecha. Antes de copiar, `copy_batch` vuelve a comprobar los archivos seleccionados y rechaza el lote si cambiaron.

La lista solicita miniaturas PNG de hasta 96 × 96 píxeles mediante `read_thumbnail`. Rust las conserva en una caché de hasta 128 imágenes u 8 MiB, que se invalida al actualizar la carpeta o cuando cambia el tamaño o la fecha de modificación del archivo. La vista principal y el zoom siguen leyendo la imagen original.

El icono maestro con fondo transparente está en `src-tauri/icons/icon-source.png`. Los tamaños de escritorio, instalador y plataformas móviles se generaron con `tauri icon`; la cabecera y los favicons usan copias en `public/`.

Por instrucción del proyecto no se ejecutan compilaciones. Las revisiones locales se limitan a sintaxis y análisis estático.
