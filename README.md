# RIDE STUDIO — prototipo frontend

**TWO WORLDS. ONE PASSION.** Tienda de accesorios de bici y moto en la que el cliente configura su vehículo en 3D, instala accesorios de forma virtual y compra.

> Prototipo de demostración. Los productos, marcas, precios, stock, especificaciones y compatibilidades son ficticios. No hay backend, cuentas ni pagos reales.

## Ejecutar en local

El proyecto es estático (HTML + CSS + módulos ES). No necesita ningún paso de compilación, pero sí un servidor HTTP: los navegadores bloquean `fetch` y los módulos en `file://`.

```bash
cd ride-studio
```

```bash
python3 -m http.server 8080
```

Abre http://localhost:8080. Otra opción es `npx serve .`.

three.js r170 y GSAP 3.12.5 están copiados en `vendor/`, así que el proyecto funciona sin conexión. Sin conexión solo se pierden las tipografías de Google Fonts, que se sustituyen por las del sistema.

## Qué está implementado

| Área | Estado |
|---|---|
| Home "The Crossroad": escena 3D con dos carriles, hover (cámara, luces, carril y viñeteado), adaptación táctil | ✅ |
| Transición: el vehículo arranca, las ruedas giran, la cámara lo sigue, se pasa al estudio y entra rodando. Sin recargar la página | ✅ |
| Saltar la intro, no volver a reproducirla, `prefers-reduced-motion`, sonido sintetizado opcional (desactivado por defecto) | ✅ |
| Bike Studio / Moto Studio: órbita 360°, zoom, límites de cámara, 7 vistas, pantalla completa, restablecer cámara, giro automático, teclado (1–7, R, F, X) | ✅ |
| Pintura en tiempo real sobre los materiales 3D: 9 colores, selector libre y acabados brillante, mate, metálico y fibra de carbono, por zonas | ✅ |
| Hotspots anclados en 3D: se ocultan cuando quedan de espaldas, enfocan la cámara y filtran el catálogo | ✅ |
| Instalación virtual: animación de montaje, variantes de color, quitar, sustituir, conflictos por posición, comparador A/B y dependencias (bidón → portabidón, alforja → portabultos) | ✅ |
| Catálogo de 42 productos (34 con modelo 3D), Quick Shop con buscador, autocompletado, filtros y ordenación, ficha de producto y vista rápida | ✅ |
| "VER EN MI VEHÍCULO": abre el estudio, recupera el vehículo, enfoca la zona e instala el producto | ✅ |
| Carrito lateral: cantidades, variantes, packs, códigos de prueba (`RIDE10`, `DEMO20`, `ENVIOGRATIS`), barra de envío gratis, recomendaciones y sin duplicados al añadir todo | ✅ |
| Smart Build (reglas locales, sin pasarse del presupuesto), Ready to Ride (12 packs editables), My Garage (guardar, renombrar, duplicar, borrar, exportar e importar JSON, compartir) | ✅ |
| Night Lab (día/noche, haces de luz sobre el asfalto, interruptores e intensidad visual, comparar luces), Before & After (deslizador con la misma cámara), X-Ray (transparencia, anclajes, despiece) | ✅ |
| 8 escenarios (estudio, garaje, carretera de día y de noche, ciudad, montaña, circuito, aventura) y vista de conductor | ✅ |
| Compare Lab, favoritos, checkout simulado y seguimiento simulado del pedido | ✅ |
| Importador de GLB local (orientación automática y botón "Girar 180°") | ✅ |
| Modo sin WebGL: tienda, filtros, carrito, favoritos, garaje y checkout siguen funcionando; la home muestra una ilustración SVG que no se presenta como 3D | ✅ |
| Resolución dinámica, niveles de calidad según el dispositivo y paneles convertidos en hojas inferiores en móvil | ✅ |

## Recursos provisionales y pendientes

- **Vehículos reales incluidos** (los que subiste):
  - *Bike - game-ready* de Leanid (Sketchfab Standard). Es una bici **urbana**, no una MTB.
  - *MOTO* de Gianmarco.Caruso1 (CC-BY-4.0). Es una **off-road/MX**, no una deportiva.

  Ambos están optimizados en `assets/models/`: la moto pasa de 50 MB a 3,3 MB y la bici de 6 MB a 1 MB. Las ruedas están separadas para que puedan girar.
- **Modelos pendientes:** MTB, carretera, deportiva, naked y adventure. Aparecen en el selector y usan el modelo disponible de su mundo como sustituto, con el aviso visible "Modelo provisional". En cuanto exista el archivo en la ruta de `data/vehicles.json`, se carga ese.
- **Accesorios 3D:** son modelos **procedurales provisionales** generados en código (`js/three/accessories.js`). Para usar un GLB real, añade `"model": "assets/models/accessories/xxx.glb"` al producto en `data/catalog.json`.
- **HDRI:** se usa un entorno de estudio procedural. Para usar un HDRI de Poly Haven (CC0), deja el `.hdr` en `assets/environments/` y fija `ASSETS.hdri` en `js/config/brand.js`.
- **Marcas registradas:** el modelo de la moto lleva calcomanías de terceros (Honda, Showa, Dunlop, D.I.D, Renthal, Fox). Antes de un uso comercial real, retíralas o sustituye el modelo.

### Modelos candidatos (Sketchfab, verifica la licencia antes de descargar)

Encontrados en una búsqueda web. Las licencias pueden cambiar: comprueba cada página. Muchos reproducen marcas y modelos reales, y eso tiene implicaciones de marca registrada aparte de la licencia del archivo.

| Uso | Modelo | Licencia indicada |
|---|---|---|
| MTB | [Santa Cruz V10 Downhill Mountain Bicycle](https://sketchfab.com/3d-models/santa-cruz-v10-downhill-mountain-bicycle-65e16e9785de4a019e35f599e47c9ee6) | CC BY (~600k tris) |
| MTB | [Afterburner Downhill Mountainbike](https://sketchfab.com/3d-models/afterburner-downhill-mountainbike-e3cd36c670cd4d19ab630a8468906667) | CC BY (~1,4M tris, conviene reducirlo) |
| MTB | [Bicycle (Azanureed)](https://sketchfab.com/3d-models/bicycle-e256f6fea3ea468f9710a97cb2f1f274) | CC BY (~122k tris) |
| Carretera | [Custom Full Carbon Fibre Road Bike](https://sketchfab.com/3d-models/custom-full-carbon-fibre-road-bike-9a2a8748b33e48b884437906482f1e90) | CC BY (~150k tris) |
| Deportiva | [Sports Bike (appsnation)](https://sketchfab.com/3d-models/sports-bike-a80259b859c842d5824c25c61e0fc421) | CC BY (~640k tris) |
| Deportiva | [Updated MOTo sport Bike](https://sketchfab.com/3d-models/updated-moto-sport-bike-a2c7fb03c97340378d969a13870f5463) | CC BY (~400k tris) |
| Naked | [125cc Naked Motorcycle](https://sketchfab.com/3d-models/125cc-naked-motorcycle-c8c2a4c00c464c99969b1fc7503b14d2) | CC BY (~190k tris) |
| Naked | [Motorcycle Yamaha MT-07 2024](https://sketchfab.com/3d-models/motorcycle-yamaha-mt-07-2024-5dc9fd1a7d81449e853c12f4f8858972) | CC BY (~33k tris) |

Evita CC BY-NC (no permite uso comercial). CC BY-SA obliga a publicar los derivados con la misma licencia.

**Cómo añadir uno:**
1. En Sketchfab, pulsa *Download 3D Model* y elige **glTF**.
2. Optimízalo. Las ruedas se detectan por el nombre de nodo: si el modelo trae `WheelFront`/`WheelRear` o renombras sus nodos así, giran automáticamente.

   ```bash
   npx @gltf-transform/cli optimize scene.gltf out.glb --compress meshopt --texture-compress webp --texture-size 2048
   ```

3. Guárdalo con el nombre que indica `data/vehicles.json`, por ejemplo `assets/models/bikes/trail-mtb.glb`.
4. En `data/vehicles.json`, ajusta `yaw` (0 o 3.14159) para que el frente mire a +X, `length` (longitud real en metros), `wheels` y `paint`.
5. Ajusta los anclajes del `rig` si las proporciones difieren mucho, y añade los créditos a `credits` y a `assets/licenses/`.

Por el momento, también puedes probar cualquier GLB con **Importar GLB** en el estudio.

## Estructura

```
ride-studio/
  index.html            shell + import map
  css/app.css           tokens de diseño, layouts y responsive
  data/                 catalog.json, vehicles.json (rigs y anclajes), packs.json   ← sustituibles por API
  js/config/brand.js    marca, paleta, reglas comerciales y rutas de recursos (centralizado)
  js/i18n/              textos (es) preparados para más idiomas
  js/core/              store (LocalStorage + eventos), router hash, capa de datos, utilidades
  js/commerce/          carrito, favoritos, garaje, pedidos, recomendaciones y Smart Build
  js/three/             engine, materials (pintura), vehicles, accessories, environments,
                        crossroad (home), studio, stage (transición), thumbs
  js/views/             home, studio, shop, product y pages (smart, packs, garage, compare…)
  js/ui/                componentes, iconos y sonido
  assets/models/{bikes,motorcycles,accessories}  assets/textures  assets/environments  assets/licenses
  vendor/               three.js r170 y GSAP 3.12.5
```

**Preparado para crecer.** `js/core/data.js` y `js/core/store.js` son los únicos puntos que habría que cambiar para conectar Supabase/PostgreSQL o una API de inventario. El carrito (`js/commerce/cart.js`) es lógica pura que puede pasar a un endpoint, y `createOrder` es donde iría Stripe. La separación por módulos se traslada tal cual a Next.js + TypeScript.

## Rendimiento

- **Render bajo demanda:** solo se dibuja un fotograma cuando algo se mueve (cámara, animación o interacción). Con la escena quieta, la GPU no trabaja.
- **Sin post-procesado:** no hay bloom ni pasada extra a pantalla completa.
- **Sombras en caché:** solo se recalculan cuando cambia la escena. Durante la transición se actualizan en vivo.
- **Píxeles limitados:** el pixel ratio tiene un tope (1,5 en Retina) y baja automáticamente si los fotogramas son lentos.
- **Encuadre:** el vehículo se centra en la zona libre entre paneles mediante el desplazamiento de vista de la cámara. La distancia se ajusta para que entre completo.

## Calidad verificada

Probado en Chromium headless (renderizado por software) a 1440×900 y en emulación móvil de 390×844:

- Home y hover.
- Transición Home → Studio (bike y moto).
- Instalación de 13 accesorios de bici y 14 de moto, con conflictos y dependencias.
- Pintura por zonas, X-Ray con despiece, Before & After y Night Lab.
- Quick Shop: búsqueda y filtros.
- Ficha de producto, packs, Smart Build y Compare Lab.
- Carrito con código promocional, checkout simulado y seguimiento.
- Garaje y favoritos.
- Hojas inferiores en móvil.

Ninguna prueba registró errores de JavaScript. No se ha probado en dispositivos iOS/Android reales ni en GPU física.
