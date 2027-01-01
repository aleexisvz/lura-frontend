# Lura Frontend

Frontend web (SPA) para la plataforma **Lura**, una biblioteca digital y lector interactivo de manga (imágenes) y libros (EPUB).

---

## Stack Tecnológico

- **React 18** + **TypeScript**
- **Vite** — servidor de desarrollo y empaquetador ultrarrápido
- **React Router v6** — enrutamiento y guardias de autenticación/rol (`AuthGuard`, `AdminGuard`)
- **TanStack Query v5** — estado del servidor, sincronización y caché
- **epub.js** — motor de renderizado y navegación de libros digitales EPUB
- **Zod** — validación de esquemas y formularios
- **Vanilla CSS** — estilos modulares y globales (`src/styles/global.css`)

---

## Requisitos Previos

- Node.js 22+ (CI and hosting platforms read the version from `.node-version`)
- pnpm 11+ (`npm install -g pnpm`; Node 25 and later no longer ship corepack)
- Servidor `lura-backend` en ejecución (por defecto en `http://localhost:3001`)

---

## Variables de Entorno

Crear un archivo `.env` en la raíz del proyecto basándose en `.env.example`:

```env
VITE_API_BASE_URL=http://localhost:3001
```

Si no se especifica, el cliente asumirá `http://localhost:3001`.

`VITE_REGISTRATION_ENABLED=false` hides the sign-up page and its link. It is optional, and only a visual change: the backend rejects new accounts with its own `REGISTRATION_ENABLED`.

Both values are written into the files by `pnpm build`, so changing them needs a new build. Anyone can read them: never put a secret in a `VITE_` variable.

---

## Instalación y Ejecución

1. **Instalar dependencias**:

```bash
pnpm install
```

The project uses pnpm and `pnpm-lock.yaml` is the only lockfile.

2. **Iniciar servidor en modo desarrollo**:

```bash
pnpm dev
```

El frontend estará disponible en `http://localhost:5173`.

3. **Verificar tipado estático**:

```bash
pnpm typecheck
```

4. **Compilar para producción**:

```bash
pnpm build
```

---

## Continuous Integration

A GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every pull request and on pushes to `main`. It installs the dependencies with `pnpm install --frozen-lockfile`, then runs `pnpm typecheck` and `pnpm build`. A pull request that breaks the types or the build shows a red check. Run the same two commands locally before opening a pull request.

---

## Progressive Web App (PWA)

Lura can be installed as an app on desktop and mobile. `vite-plugin-pwa` generates the web manifest and the service worker at build time; the icons live in `public/`.

- **What is cached:** the app shell (HTML, JS, CSS, icons), CDN images (up to 150 entries for 14 days) and Google Fonts. API requests are never cached, because they carry authenticated, per-user data.
- **Updates:** the service worker updates itself. A new version is picked up the next time the app is opened after it has been deployed.
- **Testing locally:** the service worker is only generated in production builds, not in `pnpm dev`.

```bash
pnpm build
pnpm preview
```

Then open `http://localhost:4173` and check the manifest and service worker in the browser DevTools (Application tab).

- **Installing on a phone:** browsers only register service workers on secure origins (HTTPS or `localhost`). A LAN address such as `http://192.168.x.x:4173` is not secure, so the app will not be installable from it. Deploy the frontend over HTTPS to install it.
- **Backend requirement:** an HTTPS frontend can only call an HTTPS backend, and a phone cannot reach `localhost`. Set `VITE_API_BASE_URL` to a public HTTPS URL of `lura-backend` before building.
- **Install:** on Android (Chrome) use "Install app"; on iOS (Safari) use Share → "Add to Home Screen".

---

## Sleeping Backend

A free host stops the backend after some minutes without requests, and starting it again can take up to a minute. After 10 minutes without an answer (and when the app opens), `apiClient` first waits for `GET /health`, for up to 90 seconds, and then sends the request with its normal 15 second timeout. A notice appears if the wait goes over 2 seconds. If the connection fails at once, the app does not wait and shows the usual error.

`index.html` also asks search engines not to index the app (`noindex`).

---

## Estructura del Proyecto

```
src/
├── app/
│   ├── App.tsx             # Proveedores raíz (QueryClient, AuthContext, Router)
│   ├── router.tsx          # Configuración centralizada de rutas
│   └── route-guards.tsx    # Guardias de ruta (AuthGuard y AdminGuard)
├── components/
│   ├── AppLayout.tsx       # Layout principal con navegación superior
│   ├── ProtectedImage.tsx  # Renderizado nativo de imágenes CDN de R2 con fallback
│   ├── ErrorBox.tsx        # Contenedor reutilizable para errores
│   ├── ExpandableText.tsx  # Long text with a "Show more" toggle that keeps line breaks
│   ├── ServerWakeNotice.tsx # Notice shown while the backend starts
│   ├── Loading.tsx         # Indicadores visuales de carga
│   └── SuccessBox.tsx      # Contenedor reutilizable para mensajes de éxito
├── features/
│   ├── admin/              # Panel de administración de contenidos (mangas, volúmenes, libros)
│   ├── auth/               # Inicio de sesión, registro y contexto de autenticación
│   ├── books/              # Catálogo de libros, vista de detalle y lector EPUB con doble página
│   ├── manga/              # Catálogo de mangas, detalle, lista de volúmenes y lector de manga
│   ├── profile/            # Perfil de usuario, estadísticas de lectura y nivel de XP
│   ├── reader/             # Shell común de lectura, hotkeys y temporizador AFK
│   ├── reading/            # Hook de sesiones de lectura y widgets de "Continuar leyendo"
│   ├── tags/               # Selectores de géneros y etiquetas de contenido
│   └── users/              # Gestión de datos de usuario y actualización de perfil
├── lib/
│   ├── apiClient.ts        # Cliente HTTP centralizado con manejo normalizado de errores
│   ├── config.ts           # Configuración de variables de entorno del cliente
│   ├── format.ts           # Abbreviated numbers (k, M) for XP and pages read
│   ├── jwt.ts              # Decodificación y verificación de expiración de tokens JWT
│   ├── serverWake.ts       # Waits for a sleeping backend before sending requests
│   ├── queryClient.ts      # Instancia y configuración de TanStack Query
│   └── storage.ts          # Persistencia segura de token en localStorage
├── styles/
│   └── global.css          # Estilos globales de la aplicación
└── types/
    ├── api.ts              # Tipos de respuestas y contratos de API
    └── domain.ts           # Modelos de dominio (Manga, Volume, Book, Progress, etc.)
```

---

## Tabla de Rutas

| Ruta | Acceso | Descripción |
|---|---|---|
| `/login` | Público | Formulario de inicio de sesión |
| `/register` | Público | Formulario de registro de usuario (removed when `VITE_REGISTRATION_ENABLED=false`) |
| `/` | Autenticado | Inicio con tarjetas de "Continuar leyendo" y progreso general. Featured titles and recent updates mix manga and light novels (marked Light Novel); the rankings panel is in English and keeps them apart in Manga and Light Novel tabs |
| `/manga` | Autenticado | Catálogo de mangas con filtros y buscador |
| `/light-novels` | Autenticado | Light novel catalog. Same list, filters and tags as the manga catalog, without the manga/manhwa type filter |
| `/light-novels/:mangaId` | Autenticado | Light novel detail: the manga detail page under the Light Novels menu item |
| `/manga/:mangaId` | Autenticado | Ficha técnica del manga, lista de volúmenes y estado de completitud (on phones the volumes are shown 10 at a time, with a page bar above and below the list that opens on the page of the volume being read) |
| `/reader/:mangaId/:volumeId/:pageNumber` | Autenticado | Lector de manga con precarga de páginas, tracking y atajos de teclado |
| `/books` | Autenticado | Catálogo de libros digitales |
| `/books/:bookId` | Autenticado | Detalle del libro, sinopsis y botón de lectura/reanudación |
| `/reader/book/:bookId` | Autenticado | Lector EPUB interactivo con modo doble página, temas y notas |
| `/profile` | Autenticado | Perfil de usuario, nivel de XP, eventos activos e historial de lectura. The reading stats, the recent activity and the reading in progress have Manga, Light Novels and Books tabs. In the stats, reading time and pages are one total, and each tab shows its finished titles and volumes. XP and pages read are abbreviated from 1,000 up (3.80k, 23.5k, 1.2M) wherever they are shown |
| `/admin` | Admin | Panel de carga y administración de mangas, volúmenes y libros EPUB. The upload wizard and the edit form choose the format: Manga or Light Novel. Un manga se puede eliminar desde su estudio ("Zona de peligro"): se pide escribir el título y se restan la XP, el nivel y el tiempo de lectura que generó a cada lector. A long synopsis is collapsed behind "Show more", and a long volume list scrolls inside its own box. The wizard publication runs in the background: it can be minimized to a floating bubble with its progress while the admin browses the app, and cancelled from the wizard. Cancelling or failing halfway keeps what was already saved, and closing or reloading the tab stops the upload (the browser asks first) |
| `/promote` | Admin | Herramienta para promover usuarios al rol de Administrador |

---

## Session

The token expires quickly (`JWT_EXPIRES_IN` in `lura-backend`, 15 minutes by default) and is renewed with `POST /auth/refresh`. `apiClient` renews it before an authenticated request once half of its lifetime has passed, and a running manga publication also checks every 10 seconds, because one volume can take longer than the lifetime to upload.

- A session with no requests for a whole token lifetime expires and goes back to `/login`.
- Renewal stops 12 hours after login (`SESSION_MAX_AGE_SECONDS` in the backend).
- Requires a `lura-backend` with `/auth/refresh`. Without it, the session simply ends when the token expires.

---

## Características Clave del Lector

### 1. Lector de Manga
- **Precarga Inteligente**: Precarga en segundo plano 3 páginas hacia adelante y 1 hacia atrás mediante elementos `<img>` ocultos para transiciones instantáneas sin esperas de red.
- **Protección contra Clics Rápidos (Cooldown)**: Bloqueo suave de 400 ms entre cambios de página para evitar condiciones de carrera o peticiones desordenadas. No limita el XP, que depende del tiempo de lectura y se calcula en el servidor.
- **Touch Page Turning**: On touch screens, tap the left side of the page (the left 35%) or swipe from left to right to go to the next page, as in manga (right to left reading). Tap the right side or swipe from right to left to go back. Taps in the middle do nothing. A single tap waits about 300 ms so a double tap can still zoom. While the page is zoomed, dragging moves the page and taps or swipes do not turn it. The keyboard follows the same direction: the left arrow (or Space) goes to the next page and the right arrow goes back. The on-screen buttons match: the left button goes to the next page and the right one goes back. The slider still runs from the first page on the left to the last one on the right.
- **Light Novels**: Light novels open in the same reader, read from left to right: tap the right side or swipe from right to left to go forward, the right arrow (or Space) goes to the next page, and the on-screen buttons swap. The keyboard help in the reader describes the direction of the open title.
- **Double Click / Double Tap Zoom**: Zooms to 200% on the clicked or tapped point and fits the page back to the screen on the next double click or tap. While zoomed, the page can be dragged with the mouse or a finger. The slider and the +/- buttons keep working as before.
- **Detección de Inactividad (AFK)**: Pausa automática de la sesión de lectura tras periodos prolongados de inactividad para registrar el tiempo real de lectura.
- **Progress Saving**: The reading progress is sent once per page rested on, not on every page turn. It goes out at once when a volume is opened or its last page is reached, and otherwise after 5 seconds on the same page. Going back to an earlier page sends nothing, and what is pending is sent when the tab is hidden or the reader is left.
- **Cierre Fiable de Sesión**: Utiliza `keepalive` en peticiones `fetch` durante el desmontaje del componente o cierre de pestaña para garantizar el registro del tiempo de lectura y otorgamiento de XP.

### 2. Lector de Libros EPUB
- **Doble Página (Spread Layout)**: Simulación de lectura de libro físico en dos columnas con ajuste dinámico del ancho del contenedor del iframe para evitar saltos o páginas omitidas.
- **Personalización Visual**: Temas claro, sepia y oscuro, ajuste de tamaño de fuente (12px a 24px) y selector de tipografías (Merriweather, Literata, Inter, etc.).
- **Navegación y Marcadores**: Cajón lateral con tabla de contenidos (TOC), modal de notas y marcadores persistentes.
- **Sincronización de Progreso**: Persistencia del localizador EPUB CFI y porcentaje exacto de avance sincronizado con el backend.
