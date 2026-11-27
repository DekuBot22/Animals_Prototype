<!-- Copia generada de docs/contratos-integracion.md (raíz del repositorio) para M3-009. Si difieren, manda ese archivo. -->

# Contrato del servicio `S-M1-01`

## `S-M1-01` Consultar paciente y tutor

- **Expone**: `M1-006` Consultar paciente y tutor (servicio `pacientes`, `PACIENTES_BASE_URL`)
- **Consumen**: `M2-003` Consultar paciente y tutor (M1), `M3-009` Consultar paciente y tutor (M1); además, las pantallas de la app de M1
- **Cabeceras**: `Authorization: Bearer <token del usuario>`, `X-Modulo-Cliente`, `X-Correlacion-Id`

### `GET /api/pacientes`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA`
- **Parámetros**: `q` (mín. 2 caracteres: nombre de mascota, nombre o documento del tutor, microchip o número de historia), `pagina`, `tamanoPagina`

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| items[].mascotaId | uuid |
| items[].numeroHistoria | string |
| items[].nombre | string |
| items[].especie.codigo | string |
| items[].especie.nombre | string |
| items[].raza | string\|null |
| items[].tamano | enum |
| items[].estado | enum `ACTIVA` \| `FALLECIDA` |
| items[].tutor.tutorId | uuid |
| items[].tutor.nombre | string |
| items[].tutor.tipoDocumento | enum |
| items[].tutor.numeroDocumento | string |
| items[].tutor.telefono | string\|null |
| pagina, tamanoPagina, total | int |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### `GET /api/pacientes/{mascotaId}`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA`
- **Parámetros**: —

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| mascota.mascotaId | uuid |
| mascota.numeroHistoria | string |
| mascota.nombre | string |
| mascota.especie | {codigo, nombre} |
| mascota.raza | string\|null |
| mascota.sexo | enum |
| mascota.fechaNacimiento | date\|null |
| mascota.tamano | enum |
| mascota.pesoKg | decimal\|null |
| mascota.esterilizado | boolean |
| mascota.estado | enum |
| mascota.alertas[] | {tipo: ALERGIA\|CONDICION_CRONICA\|COMPORTAMIENTO, texto} |
| tutor.tutorId | uuid |
| tutor.nombre | string |
| tutor.tipoDocumento | enum |
| tutor.numeroDocumento | string |
| tutor.telefono | string\|null |
| tutor.email | string\|null |
| tutor.aceptaRecordatorios | boolean |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### `GET /api/tutores/{tutorId}`

- **Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA`
- **Parámetros**: —

**Respuesta 200**:

| Campo | Tipo |
|---|---|
| tutorId | uuid |
| tipoDocumento | enum |
| numeroDocumento | string |
| nombre | string |
| email | string\|null |
| telefono | string\|null |
| direccion | string\|null |
| ciudad | string\|null |
| aceptaRecordatorios | boolean |

**Errores**:

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### Traducción en el cliente

| Respuesta del proveedor | El consumidor |
|---|---|
| 200 con cuerpo válido | Usa los datos |
| 404 con `ErrorApi` | Error de negocio con el mismo código |
| Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx | `424 PACIENTES_NO_DISPONIBLE` |
