# Implementación: Gestionar proveedores (M4-001)

**Spec**: [gestionar_proveedores.md](../1-functional/gestionar_proveedores.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-001-gestionar-proveedores.md](../4-testing/TC-001-gestionar-proveedores.md)
**Rama**: `feature/M4-001-gestionar-proveedores` (la crea el usuario)

Mapa de dónde está el código de M4-001, repartido por capas hexagonales en `src/`, `test/`, `prisma/` y `frontend/`. La feature vive en el contexto `catalogo`. Es la primera de M4: además de la feature, este trabajo dejó listo el `frontend/` base de M4 (adaptado del de M1) y revisó el plan base.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-001`. Los archivos de la base que esta feature tocó: `src/app.module.ts`, `prisma/schema.prisma`, `test/architecture/marca-y-aislamiento.spec.ts`, `frontend/src/lib/roles.ts`, `frontend/src/App.tsx` y `frontend/src/App.test.tsx` (llevan `// Feature BASE` y debajo `// Feature M4-001`).

---

## 1. Recorrido de una petición

`PUT /admin/proveedores/{proveedorId}` con el token de un administrador que inactiva un proveedor:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('ADMIN_CLINICA'): otro rol → 403 PROHIBIDO (no usa la sede activa)
     ─► ParseUUIDPipe + ValidationPipe   id mal formado → 404 PROVEEDOR_NO_ENCONTRADO; tipos del cuerpo → 400 DATOS_INVALIDOS
     ─► GestionarProveedoresController   solo traduce HTTP
     ─► GestionarProveedoresService      (caso de uso; la clínica sale del token)
          ├─ ProveedorRepositoryPort.buscar     404 si no existe o es de otra clínica
          ├─ versión leída ≠ versión guardada   409 VERSION_EN_CONFLICTO
          ├─ Proveedor.conDatos                 valida datos (DATOS_INVALIDOS, todas las faltas juntas) y NIT (NIT_INVALIDO)
          └─ ProveedorRepositoryPort.guardar    UPDATE … WHERE id AND clinica_id AND version; version + 1
     ─► se vuelve a leer el proveedor y se responde
◄─── 200 { proveedorId, nit, digitoVerificacion, razonSocial, …, activo: false, version, actualizadoEn }
```

- **Nada se borra (caso límite 1).** No hay ruta `DELETE` ni método de borrado en el puerto; inactivar es `activo = false` por `PUT`. El historial queda: la fila sigue.
- **NIT (FR-002, caso límite 2).** Se guarda sin puntos ni espacios en `nit` y el dígito en `digito_verificacion`. El dígito se calcula con módulo 11 y pesos de la DIAN (el NIT 800197268 da 4). Orden de errores: primero faltas de datos (400 `DATOS_INVALIDOS`, todas juntas con su campo); después un NIT mal formado o con dígito que no coincide (400 `NIT_INVALIDO`).
- **NIT único por clínica (SC-001).** Índice único `uq_proveedor_clinica_nit (clinica_id, nit)`; la violación (también en una carrera) se traduce de `P2002` a 409 `PROVEEDOR_DUPLICADO`. El mismo NIT en otra clínica se permite.
- **Lista (FR-003).** `GET /api/proveedores` sirve al auxiliar de farmacia y al administrador. El auxiliar recibe siempre solo los activos, pida lo que pida (es la lista de la que elige al registrar una entrada u orden: BR-001); el administrador ve todos o filtra por `activo` y busca por razón social, contacto o NIT (con o sin puntos). Orden: razón social, id.
- **Concurrencia.** `updateMany` con `clinicaId` y `version` en el `where` y `version: { increment: 1 }`; `count = 0` → `VERSION_EN_CONFLICTO` (409).
- **Auditoría (NFR-001).** `creado_por`, `creado_en`, `actualizado_por`, `actualizado_en` en cada fila; las fechas las fija la aplicación con el puerto de reloj. Las fechas de la respuesta llevan el offset de la zona de la clínica.
- **Errores de la base.** Cualquier fallo de Prisma que no sea el índice único se reemplaza por uno con solo el código (no se filtran datos de la consulta al log).

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/catalogo/nit.ts` | VO `Nit` (normaliza, valida y calcula el dígito, módulo 11); `calcularDigitoDeVerificacion`, `normalizarNit` | FR-002, T018, caso límite 2 |
| `model/catalogo/proveedor.ts` | Entidad inmutable `Proveedor`: `crear` (nace activo, versión 1) y `conDatos` (edita, inactiva, reactiva); junta las faltas de datos | FR-001, FR-002, T004 |
| `errors/proveedor-no-encontrado.error.ts`, `proveedor-duplicado.error.ts`, `nit-invalido.error.ts` | Errores tipados (404, 409, 400) con el mensaje de la spec | T005 |
| `ports/in/catalogo/gestionar-proveedores.use-case.ts` | Puerto de entrada: `listar`, `crear`, `editar` y la vista `ProveedorVista` | T006 |
| `ports/out/catalogo/proveedor.repository.port.ts` | Puerto de acceso a datos: `listar`, `buscar`, `crear`, `guardar` (sin borrado) | T006 |
| `ports/out/reloj.port.ts`, `ports/out/generador-id.port.ts` | Hora actual e identificadores nuevos como puertos (reloj fijo en pruebas) | T006 |

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/catalogo/gestionar-proveedores.service.ts` | Caso de uso: la clínica sale del token, el auxiliar solo ve activos, control de versión, vista con la zona de la clínica | FR-001 a FR-003, BR-001 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `infrastructure/adapters/in/http/catalogo/gestionar-proveedores.controller.ts` | `GET /api/proveedores`, `POST /admin/proveedores`, `PUT /admin/proveedores/{proveedorId}` con `@Roles` y OpenAPI | T015 a T017, T022 |
| `infrastructure/adapters/in/http/catalogo/proveedores.dto.ts` | Cuerpos, consulta y respuestas (solo tipos; las reglas son del dominio) | T016, T017 |
| `infrastructure/adapters/in/http/contexto/usuario-actual.decorator.ts` | `@UsuarioActual()` | T015 |
| `infrastructure/adapters/out/persistence/catalogo/prisma-proveedor.repository.ts` | Acceso a datos con Prisma Client tipado, siempre con `clinicaId` | T007 |
| `infrastructure/adapters/out/sistema/reloj-sistema.ts`, `generador-id-crypto.ts` | Adaptadores de reloj y de uuid | T006 |
| `infrastructure/config/catalogo.module.ts` | Cablea puertos, caso de uso y controller | T003 |
| `app.module.ts` (modificado) | Importa `CatalogoModule` | T003 |
| `prisma/schema.prisma` (modificado) | Modelo `Proveedor` | T002 |
| `prisma/migrations/20261204000100_gestionar_proveedores/migration.sql` | Tabla `proveedor`, CHECK que repiten las reglas del dominio, índice único `(clinica_id, nit)` e índice de la lista | T002 |

### Frontend (`frontend/`)

Además de la pantalla, el `frontend/` base de M4 (T002 parte frontend y T015 del plan base), copiado de `modulo-1-pacientes/frontend/` con las mismas versiones exactas, sin sus pantallas: cliente HTTP (`src/api/http.ts`), sesión y sede activa (`src/auth/`), inicio de sesión único con M0 (`src/lib/sso.ts`, `src/pages/identidad/AccesoPage.tsx`), fechas en la zona de la clínica, barra de sede activa y layout, componentes de interfaz, puerto 5174, proxy de `/api` y `/admin` a `http://localhost:3004`, `VITE_PLATAFORMA_URL` para M0.

| Archivo | Qué hace | Cubre |
|---|---|---|
| `src/api/proveedores.ts` | Cliente de los 3 endpoints | T019 |
| `src/pages/catalogo/GestionarProveedoresPage.tsx` | Pantalla «Proveedores» (`/configuracion/proveedores`): carga, vacío, error legible con reintento, búsqueda y filtro por estado, tabla con NIT con guion y fecha en la zona de la clínica, inactivar y reactivar con confirmación, recarga ante `VERSION_EN_CONFLICTO` | T019 |
| `src/pages/catalogo/FormularioDeProveedor.tsx` | Formulario en ventana (nuevo y edición) con validación local, NIT sin puntos y opcionales vacíos como nulos; marca el campo ante `NIT_INVALIDO` y `PROVEEDOR_DUPLICADO` | T019 |
| `src/pages/catalogo/GestionarProveedores.module.css` | Estilos | T019 |
| `src/lib/roles.ts` (base, modificado) | `PANTALLAS` con «Proveedores» para `ADMIN_CLINICA` (la spec nombra solo al administrador como actor de la pantalla) | T019 |
| `src/App.tsx` (base) | Rutas, `RequiereSesion`, `RequiereRol` | T019 |

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/catalogo/proveedor-dominio.spec.ts` (11) | VO `Nit` (dígito, normalización, errores) y entidad `Proveedor` |
| `test/unit/catalogo/gestionar-proveedores.service.spec.ts` (13) | Caso de uso con acceso a datos en memoria y reloj fijo |
| `test/unit/catalogo/proveedores-infraestructura.spec.ts` (9) | Adaptador Prisma con cliente falso: filtro por clínica, `P2002`, versión en el `where`, errores sin datos |
| `test/e2e/gestionar-proveedores.e2e-spec.ts` (25) | Cada escenario y caso límite de la spec, errores, roles, aislamiento, OpenAPI y auditoría, con la app real y acceso a datos en memoria |
| `test/integration/catalogo/gestionar-proveedores.repository.spec.ts` (8) | PostgreSQL real: índice único, carrera, versión, CHECK, aislamiento con el verificador de `clinicaId`. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/proveedores-memoria.ts`, `test/support/app-catalogo.ts` | Doble en memoria y app de pruebas del contexto `catalogo` (reloj fijo `2026-12-04T15:30Z`) |
| `test/architecture/marca-y-aislamiento.spec.ts` (modificado) | La regla de marcas ahora acepta archivos de feature con `// Feature M4-NNN` en la primera línea |
| `frontend/src/pages/catalogo/GestionarProveedoresPage.test.tsx` (12) | Pantalla con `fetch` simulado |

---

## 3. Cómo probar

```bash
# Backend
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/catalogo && npm run test:e2e -- gestionar-proveedores
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/catalogo
# Frontend
cd frontend && npm run build && npm test
```

Validar el esquema sin PostgreSQL: `prisma validate` con los motores simulados del brief, solo en la línea de comandos.

---

## 4. Decisiones de implementación (por confirmar)

- **Sin transacción en el caso de uso.** Cada operación escribe una sola fila con una sola sentencia, así que no se usa `TransaccionPort`. Si una feature futura (por ejemplo bitácora de cambios) la necesita, el puerto ya acepta `tx`.
- **Reglas de campos que la spec no fija.** Razón social 1 a 200 caracteres; contacto hasta 150; correo con formato simple `algo@dominio.ext`, hasta 254, guardado en minúsculas; teléfono de 7 a 15 dígitos sin espacios; dirección hasta 200; ciudad hasta 100; días de entrega entero de 0 a 365; NIT de 5 a 15 dígitos. El correo es opcional (el plan dice que es «necesario para enviar órdenes», pero la spec no lo exige para crear; M4-012 deberá rechazar la orden a un proveedor sin correo).
- **El auxiliar de farmacia solo ve activos aunque pida otra cosa** (FR-003 y BR-001); el administrador ve todos por defecto.
- **PUT reemplaza todos los datos editables**: lo que no se envía queda vacío. `activo` y `version` son obligatorios.
- **Los textos opcionales vacíos o `null` se guardan como nulos.**
- **Pantalla solo para `ADMIN_CLINICA`**, porque la spec nombra solo al administrador como actor de la pantalla. El auxiliar usa `GET /api/proveedores` desde la pantalla de entradas (M4-003).
- **T016 del plan base** (enlace a esta feature) no se marca: queda para el cierre de la feature por el orquestador.

## 5. Cambios a archivos de la base

- `test/architecture/marca-y-aislamiento.spec.ts` (`// Feature BASE`): la prueba «los archivos de la base llevan exactamente "Feature BASE"» fallaba al existir archivos de feature; ahora acepta `// Feature M4-NNN` en la primera línea de los demás. Es el mismo cambio que hizo M1.
- `src/app.module.ts`, `prisma/schema.prisma`, `frontend/src/lib/roles.ts`, `frontend/src/App.test.tsx`: cambios aditivos de M4-001.
- `frontend/src/styles/tokens.css`: un color de texto copiado con un dígito distinto al de M1 (`#15174a`) se corrigió a `#15171a` (el de la plataforma).
- Formato: `npx prettier --write` sobre tres archivos de dominio de esta feature que no estaban formateados.

## 6. Dependencias nuevas

Ninguna en el backend. El frontend usa las mismas versiones exactas que el de M1 (`package-lock.json` generado con `npm ci` sobre ese lock).

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Dígito de verificación del NIT (FR-002, escenario «NIT inválido») | En `Nit.validar` se quitó la comparación con el dígito calculado | Fallaron 4 unitarias (dominio y caso de uso) y 2 e2e («NIT inválido…» y «editar con el NIT de otro…; con NIT inválido…») | Sí |
| El auxiliar de farmacia solo ve proveedores activos (FR-003, BR-001, escenario «Inactivar») | En `listar` el filtro `activo` pasó a ser el pedido (sin forzar `true` para quien no administra) | Falló 1 unitaria y 2 e2e («Inactivar…» y «FR-003: el auxiliar de farmacia solo recibe los activos…») | Sí |

## 8. Pendiente

- La migración y la prueba de integración no se han ejecutado contra un PostgreSQL real (solo `prisma validate` con motores falsos). Lo que solo se comprueba allí: el índice único real y la carrera, los CHECK, `P2002` real, el control de versión en la base y el aislamiento (T002, T007, T014 y T024 siguen `[ ]`).
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real (SSO y CORS).
- «Disponible para entradas y órdenes» se comprueba por la parte propia (el proveedor activo está en la lista); el uso en entradas y órdenes lo prueban M4-003 y M4-012.
