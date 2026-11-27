<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M1-008. Si difieren, manda ese archivo. -->

# Contrato del servicio `S-M4-01`

## `S-M4-01` Consultar productos y existencias

- **Expone**: `M4-006` Consultar productos y existencias (servicio `farmacia`, `FARMACIA_BASE_URL`)
- **Consumen**: `M1-008` Consultar productos y existencias (M4), `M3-007` Consultar productos y existencias (M4); además, las pantallas de la app de M4
- **Cabeceras**: `Authorization: Bearer <token del usuario>`, `X-Modulo-Cliente`, `X-Correlacion-Id`, `X-Sede-Id`

### `GET /api/productos`

- **Roles**: `VETERINARIO`, `CAJERO`, `AUX_FARMACIA`, `ADMIN_CLINICA`
- **Parámetros**: `q`, `categoria`, `soloConExistencia` (por defecto `false`), `pagina`, `tamanoPagina`; sede en `X-Sede-Id`

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].productoId | uuid |
| items[].codigo | string |
| items[].nombre | string |
| items[].presentacion | string |
| items[].categoria | enum `MEDICAMENTO` \| `VACUNA` \| `INSUMO` \| `ALIMENTO` \| `ACCESORIO` |
| items[].unidad | string |
| items[].requiereReceta | boolean |
| items[].facturableEnAtencion | boolean |
| items[].manejaLote | boolean |
| items[].precioBase | decimal |
| items[].categoriaImpuesto | enum |
| items[].existenciaSede | decimal (puede ser negativa) |
| items[].lotes[] | {loteId, codigoLote, fechaVencimiento, cantidadDisponible} de la sede en orden FEFO; nunca incluye lotes vencidos; incluye lotes con cantidad 0 o negativa al final, para registrar un hecho físico con advertencia |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |

### `GET /api/productos/{productoId}`

- **Roles**: `VETERINARIO`, `CAJERO`, `AUX_FARMACIA`, `ADMIN_CLINICA`
- **Parámetros**: Sede en `X-Sede-Id`

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| (mismos campos de un item) |  |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |

### Traducción en el cliente

| Respuesta del proveedor | El consumidor |
|---|---|
| 200 con cuerpo válido | Usa los datos |
| 404 con `ErrorApi` | Error de negocio con el mismo código |
| Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx | `424 FARMACIA_NO_DISPONIBLE` |
