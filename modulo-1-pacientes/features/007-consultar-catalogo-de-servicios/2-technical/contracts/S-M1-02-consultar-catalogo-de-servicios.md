<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M1-007. Si difieren, manda ese archivo. -->

# Contrato del servicio `S-M1-02`

## `S-M1-02` Consultar catálogo de servicios

- **Expone**: `M1-007` Consultar catálogo de servicios (servicio `pacientes`, `PACIENTES_BASE_URL`)
- **Consumen**: `M2-004` Consultar catálogo de servicios (M1); además, las pantallas de la app de M1
- **Cabeceras**: `Authorization: Bearer <token del usuario>`, `X-Modulo-Cliente`, `X-Correlacion-Id`

### `GET /api/servicios`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA`
- **Parámetros**: `agendable` (opcional), `categoria` (opcional), `q` (opcional); solo servicios activos

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].servicioId | uuid |
| items[].codigo | string |
| items[].nombre | string |
| items[].categoria | enum |
| items[].duracionMin | int |
| items[].agendable | boolean |
| items[].requiereConsentimiento | boolean |
| items[].precioBase | decimal |
| items[].preciosPorTamano | {PEQUENO?, MEDIANO?, GRANDE?, GIGANTE?} |
| items[].categoriaImpuesto | enum |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### `GET /api/servicios/{servicioId}`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA`
- **Parámetros**: —

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| (mismos campos de un item) |  |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### Traducción en el cliente

| Respuesta del proveedor | El consumidor |
|---|---|
| 200 con cuerpo válido | Usa los datos |
| 404 con `ErrorApi` | Error de negocio con el mismo código |
| Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx | `424 PACIENTES_NO_DISPONIBLE` |
