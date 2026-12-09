# CloudOps Incident Management — Frontend

Interfaz web de CloudOps para el acceso seguro y el trabajo de administradores y técnicos TI.

## Tecnologías

- React 19
- TypeScript
- Vite
- Lucide React
- Tailwind CSS 4 (plugin de Vite disponible en el proyecto)

## Requisitos

- Node.js compatible con la versión de Vite del proyecto
- API CloudOps ejecutándose en `http://127.0.0.1:8080`

## Desarrollo

```bash
npm install
npm run dev
```

Vite utiliza el proxy configurado en `vite.config.ts` para reenviar las solicitudes `/api` a la API Go en `http://127.0.0.1:8080`.

## Compilación

```bash
npm run build
```

## Autenticación

La interfaz utiliza los endpoints existentes:

- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`

La sesión se mantiene mediante cookie HttpOnly y el cierre de sesión envía el token CSRF recibido desde la API. El rol se obtiene del servidor; la interfaz no permite elegir ni modificar el rol durante el inicio de sesión.
