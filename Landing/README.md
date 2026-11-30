# Landing de Renamer

Página de presentación en español para Renamer, creada con Astro y CSS propio. No requiere frameworks ni dependencias adicionales.

## Desarrollo local

Desde esta carpeta:

```sh
npm run dev -- --host 127.0.0.1 --background
```

Abre la dirección local que indique Astro. Para administrar el servidor:

```sh
npm run astro -- dev status
npm run astro -- dev logs
npm run astro -- dev stop
```

No ejecutar compilaciones, de acuerdo con las instrucciones del proyecto.

## Descarga y captura real

La configuración está centralizada en `src/config/site.ts`:

- `downloadUrl`: vacío inicialmente. Al agregar la URL del instalador, los dos botones deshabilitados se convierten en enlaces de descarga.
- `screenshot.src`: vacío inicialmente. Coloca la captura real en `public/` y usa su ruta pública, por ejemplo `/renamer-captura.png`. La imagen sustituye automáticamente al espacio reservado.
- `screenshot.alt`: descripción accesible de la captura; actualizarla si cambia su contenido.

El icono de `public/app-icon.png` procede de la aplicación de escritorio.

## Estructura

- `src/pages/index.astro`: contenido, secciones, metadatos y animaciones de entrada al recorrer la página.
- `src/components/`: iconos y control de descarga compartido.
- `src/styles/global.css`: diseño adaptable y animaciones CSS.

Las animaciones respetan `prefers-reduced-motion`. El contenido permanece disponible sin JavaScript; el movimiento de entrada por desplazamiento se activa de forma progresiva.

## Validación

Revisar la sintaxis de Astro y CSS, y comprobar la página mediante el servidor de desarrollo. Verificar móvil, tableta y escritorio, navegación interna, ausencia de desbordamientos y estado de los botones de descarga. No usar comandos de compilación para validar.
