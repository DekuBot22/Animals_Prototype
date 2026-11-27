<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M2-001. Si difieren, manda ese archivo. -->

# Contrato del servicio `S-M0-01`

## `S-M0-01` Consultar datos de plataforma

- **Expone**: `M0-005` Consultar datos de plataforma (servicio `plataforma`, `PLATAFORMA_BASE_URL`)
- **Consumen**: `M2-001` Gestionar horarios de veterinarios; además, las pantallas de las apps de M1 a M4 (nombre de la clínica y lista de sedes)
- **Cabeceras**: `Authorization: Bearer <token del usuario>`, `X-Modulo-Cliente`, `X-Correlacion-Id`

### `GET /api/usuarios`

- **Roles**: `ADMIN_CLINICA`
- **Parámetros**: `rol` (obligatorio, por ejemplo `VETERINARIO`), `sedeId` (opcional), `activo` (por defecto `true`)

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].usuarioId | uuid |
| items[].nombre | string |
| items[].email | string |
| items[].roles[] | enum |
| items[].sedes[] | uuid |
| items[].tarjetaProfesional | string\|null |
| items[].activo | boolean |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### `GET /api/sedes`

- **Roles**: `CUALQUIER_ROL`
- **Parámetros**: `activa` (opcional)

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].sedeId | uuid |
| items[].nombre | string |
| items[].ciudad | string |
| items[].direccion | string |
| items[].telefono | string\|null |
| items[].activa | boolean |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |

### `GET /api/clinica`

- **Roles**: `CUALQUIER_ROL`
- **Parámetros**: —

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| clinicaId | uuid |
| nombreComercial | string |
| razonSocial | string |
| nit | string |
| zonaHoraria | string IANA |
| plan | enum `BASICO` \| `PRO` |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |

### Traducción en el cliente

| Respuesta del proveedor | El consumidor |
|---|---|
| 200 con cuerpo válido | Usa los datos |
| 404 con `ErrorApi` | Error de negocio con el mismo código |
| Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx | `424 PLATAFORMA_NO_DISPONIBLE` |
