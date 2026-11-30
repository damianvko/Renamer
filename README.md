# Renombrador de folios

Aplicación de escritorio para Windows que prepara nombres de imágenes por lote y crea copias renombradas. Los archivos originales permanecen en su carpeta.

## Flujo

1. Seleccionar una carpeta con imágenes JPG, JPEG, PNG o WebP.
2. Elegir orden natural por nombre, ascendente o descendente.
3. Escribir una plantilla con `{folio}` y `{fecha}`, un folio inicial y una fecha general.
4. Revisar imagen y nombre propuesto; corregir folio o fecha de cualquier fila.
5. Confirmar la copia a una carpeta nueva. La extensión de cada archivo se conserva. Al terminar, se puede abrir la carpeta de salida desde la aplicación.

Ejemplo: `FOL {folio} {fecha} LIM ADICIONAL` con folio `11894` y fecha `2026-10-02` produce `FOL 11894 02102026 LIM ADICIONAL.jpg` para un archivo JPG.

Al corregir un folio, se elige si los siguientes conservan la secuencia establecida (la imagen corregida es una excepción) o si continúan desde el folio nuevo. Esto permite corregir a un folio menor o mayor. Por ejemplo, después de 12219, una imagen que habría recibido 12220 se corrige a 12130; la siguiente recibe 12221 o 12131, según la opción elegida. La corrección de fecha afecta solamente su fila. Los nombres propuestos deben seguir siendo distintos.

## Avance por fases

Una fase principal se marca al comprobar su funcionamiento en la aplicación. La implementación puede estar terminada antes de esa comprobación.

- [ ] **1. Preparar el lote:** selección de carpeta, imágenes compatibles y orden natural en ambos sentidos.
  - [x] Implementado.
  - [ ] Comprobado en la aplicación con archivos reales.
- [ ] **2. Generar nombres:** plantilla editable, folio inicial, fecha `DDMMYYYY` y extensión original.
  - [x] Implementado.
  - [ ] Comprobado en la aplicación con un lote real.
- [ ] **3. Revisar y corregir:** miniaturas, vista ampliada, cambios por fila y avisos de nombres inválidos.
  - [x] Implementado.
  - [ ] Comprobado visualmente y con saltos de folio reales.
- [ ] **4. Copiar con seguridad:** confirmación, carpeta nueva, originales intactos y errores claros.
  - [x] Implementado con validación repetida y carpeta temporal.
  - [ ] Comprobado con copia correcta y con un fallo de acceso simulado.
- [ ] **5. Refinar tras probarlo con la usuaria:** decidir si hacen falta plantillas guardadas, atajos o lectura automática de texto en imágenes.

## Casos de aceptación pendientes

- `Imagen 2` se asigna antes que `Imagen 10` en ascendente y después en descendente.
- Al corregir un folio hacia arriba o abajo, se puede conservar la secuencia establecida o continuar desde el nuevo número.
- La copia queda pendiente hasta elegir cómo siguen los folios de cada imagen corregida.
- Una fecha particular cambia sólo su archivo; la fecha general sigue en el resto.
- Un nombre inválido, repetido o un archivo modificado después de cargar el lote impide la copia.
- El nombre visto en la propuesta coincide con el de la copia final.
- Un fallo de copia no modifica originales ni deja una carpeta final incompleta.

## Notas técnicas

Interfaz React y TypeScript; operaciones de archivos en comandos Rust de Tauri. El selector de carpetas usa `@tauri-apps/plugin-dialog`. Los comandos principales son `scan_folder`, `preview_batch`, `read_thumbnail`, `read_image`, `copy_batch` y `open_output_folder`.

`App.tsx` coordina el estado y las acciones. La configuración, la lista de archivos y el inspector de imágenes están separados en `SettingsPanel.tsx`, `FileList.tsx` e `ImageInspector.tsx`.

La vista previa calcula los nombres con la lista cargada, sin volver a recorrer la carpeta por cada cambio de plantilla, folio o fecha. Antes de copiar, `copy_batch` vuelve a comprobar los archivos seleccionados y rechaza el lote si cambiaron.

Si una copia se interrumpe, la aplicación muestra las posibles carpetas temporales en la ubicación de salida. Se pueden revisar y eliminar manualmente desde el Explorador después de verificar que no haya otra copia en curso.

La lista solicita miniaturas PNG de hasta 96 × 96 píxeles mediante `read_thumbnail`. Rust las conserva en una caché de hasta 128 imágenes u 8 MiB, que se invalida cuando cambia el tamaño o la fecha de modificación del archivo. La vista principal y el zoom siguen leyendo la imagen original.

El icono maestro con fondo transparente está en `src-tauri/icons/icon-source.png`. Los tamaños de escritorio, instalador y plataformas móviles se generaron con `tauri icon`; la cabecera y los favicons usan copias en `public/`.

Por instrucción del proyecto no se ejecutan compilaciones. Las revisiones locales se limitan a sintaxis y análisis estático; la validación funcional en la aplicación queda pendiente.
