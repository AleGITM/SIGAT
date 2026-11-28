# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Consulta municipal en integración

Ejecuta el backend configurado para `sigat_integration` en `127.0.0.1:3000`. Vite reenvía `/api` a ese backend en desarrollo y en la vista previa del build. Un despliegue estático debe servir la API bajo el mismo origen y prefijo, mediante su proxy.

El mapa y el selector cargan el catálogo municipal real. Los filtros de búsqueda y provincia se aplican a las 33 entradas ya descargadas. Al seleccionar un CUT, la ficha consulta su endpoint propio. Los límites y las imágenes se siguen sirviendo desde los archivos versionados del frontend. Los recursos y proyectos visibles en la ficha pertenecen todavía a la demostración.
