# Implementación: Consultar paciente y tutor (M1-006)

**Spec**: [consultar_paciente_y_tutor.md](../1-functional/consultar_paciente_y_tutor.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del servicio**: [S-M1-01-consultar-paciente-y-tutor.md](../2-technical/contracts/S-M1-01-consultar-paciente-y-tutor.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-006-consultar-paciente-y-tutor.md](../4-testing/TC-006-consultar-paciente-y-tutor.md)
**Rama**: `feature/M1-006-consultar-paciente-y-tutor` (la crea el usuario)

Mapa de dónde está el código de M1-006 por capas hexagonales. Es el servicio `S-M1-01` que usan M2-003, M3-009 y las pantallas de M1. Es de solo lectura: no crea tablas (solo un índice), no publica eventos y no usa transacción. Reutiliza el contexto `registro` (`registro.module.ts`), el acceso a datos de tutores (M1-003), el de mascotas (M1-004), los de especies y razas (M1-001), `normalizarPaginacion`, `escaparParaLike`, los errores `BUSQUEDA_MUY_CORTA`, `MASCOTA_NO_ENCONTRADA` y `TUTOR_NO_ENCONTRADO`, y la proyección `Mascota.alertas` de M1-004.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-006`. Los archivos compartidos que esta feature tocó llevan `// Feature M1-006` debajo de su marca original.

---

## 1. Recorrido de una petición

`GET /api/pacientes?q=10823` con el token de M2 (el usuario de recepción) y las cabeceras `X-Modulo-Cliente: AGENDA` y `X-Correlacion-Id`:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId (se devuelve en la respuesta)
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('RECEPCIONISTA','VETERINARIO','CAJERO','ADMIN_CLINICA'): otro rol, 403 PROHIBIDO (no usa la sede activa)
     ─► ValidationPipe               pagina y tamanoPagina mal formados → 400 DATOS_INVALIDOS (máximo 100 por página)
     ─► ConsultarPacienteYTutorController   solo traduce HTTP
     ─► ConsultarPacienteYTutorService      (la clínica sale del token)
          ├─ q recortada con menos de 2 caracteres, o ausente → 400 BUSQUEDA_MUY_CORTA
          └─ PacienteBusquedaPort.buscar ──► una consulta SQL con JOIN mascota–tutor–especie–raza, siempre por clinica_id
◄─── 200 { items[ { mascotaId, numeroHistoria, nombre, especie{codigo,nombre}, raza, tamano, estado, tutor{...} } ], pagina, tamanoPagina, total }
```

`GET /api/pacientes/{mascotaId}`: `MascotaRepositoryPort.buscar` (404 `MASCOTA_NO_ENCONTRADA` si no existe o es de otra clínica) y, en paralelo, el tutor, la especie y la raza; `FichaResumidaPaciente.componer` exige que todo sea de la misma clínica y que la mascota apunte a ese tutor, especie y raza (si no cuadra, 404 como si no existiera) y `vista()` entrega solo los campos del contrato. `GET /api/tutores/{tutorId}`: `TutorRepositoryPort.buscar` (404 `TUTOR_NO_ENCONTRADO`) y los datos de contacto y facturación.

- **Solo busca al tutor actual.** La búsqueda une `mascota.tutor_id` con `tutor`: tras `PATCH /api/mascotas/{id}/tutor` (M1-004) el tutor anterior ya no encuentra a la mascota (T028 de M1-003). Las `FALLECIDA` aparecen con su estado (la spec lo manda).
- **Sin datos clínicos (FR-004).** `vista()` arma el cuerpo campo por campo; la prueba de contrato comprueba que no salen la versión, la auditoría, el microchip ni nada clínico.
- **Alertas.** `{ tipo, texto }` como dice el contrato (la proyección de M1-004 usa `descripcion`; se traduce en `FichaResumidaPaciente.alertas`).
- **Peso y fechas.** `pesoKg` viaja como texto decimal (`"12.00"`), `fechaNacimiento` como `YYYY-MM-DD`; la feature no tiene fechas-hora ni usa el reloj.
- **Privacidad.** Ningún archivo usa `Logger` ni `console`; un fallo de la base se reemplaza por un mensaje sin el texto buscado (que puede ser un nombre o un documento).

### La búsqueda

`q` recortada (mínimo 2). La comparación ignora tildes y mayúsculas, con las mismas expresiones de los índices:

```sql
WHERE m.clinica_id = $1::uuid
  AND (lower(f_sin_tildes(m.nombre || ' ' || m.numero_historia || ' ' || coalesce(m.microchip, ''))) LIKE lower(f_sin_tildes($2)) ESCAPE '!'
    OR lower(f_sin_tildes(t.nombres || ' ' || coalesce(t.apellidos, '') || ' ' || t.numero_documento)) LIKE lower(f_sin_tildes($2)) ESCAPE '!')
ORDER BY m.nombre, m.numero_historia, m.id
```

La primera expresión es la del índice nuevo `idx_mascota_busqueda_trgm` (migración `20261201000600`); la segunda, la de `idx_tutor_busqueda_trgm` (M1-003). Una prueba de arquitectura compara la expresión del código con la del índice. Cada tabla unida repite `clinica_id = m.clinica_id`. `%`, `_` y `!` del texto se escapan y el texto va como parámetro enlazado. Es la única consulta con SQL crudo de la feature (el plan lo pide: Prisma Client no expresa `lower(f_sin_tildes(...))` ni usa los índices trigram); la ficha y el tutor usan Prisma tipado.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace | Requisito |
|---|---|---|
| `src/domain/model/registro/ficha-resumida-paciente.ts` | `FichaResumidaPaciente.componer` (misma clínica, mismo tutor, especie y raza o `MASCOTA_NO_ENCONTRADA`), `vista()` con los campos del contrato, `tutorParaFacturacion`, y los tipos de las vistas | FR-003, FR-004, BR-001, SC-002 |
| `src/domain/ports/in/registro/consultar-paciente-y-tutor.use-case.ts` | Puerto de entrada: `buscar`, `fichaDelPaciente`, `tutor` | T005 |
| `src/domain/ports/out/registro/paciente-busqueda.port.ts` | Puerto de salida de la búsqueda (solo lectura, por clínica) | T005, FR-002 |

Los errores se reutilizan (T004): `BUSQUEDA_MUY_CORTA` (M1-003), `MASCOTA_NO_ENCONTRADA` (M1-004) y `TUTOR_NO_ENCONTRADO` (M1-003). No se creó ninguno.

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/registro/consultar-paciente-y-tutor.service.ts` | Caso de uso (5 dependencias, sin transacción): valida `q` y paginación, arma la ficha con los accesos a datos existentes (tutor, especie y raza en paralelo) y entrega los datos del tutor |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `src/infrastructure/adapters/out/persistence/registro/prisma-paciente-busqueda.repository.ts` | SQL crudo parametrizado con JOIN y `clinica_id` en cada tabla; fila → `ResumenDePaciente`; un fallo no repite lo buscado |
| `src/infrastructure/adapters/in/http/registro/consultar-paciente-y-tutor.controller.ts` | 3 `GET` con los cuatro roles, cabeceras `X-Modulo-Cliente` y `X-Correlacion-Id` documentadas, id mal formado = 404 del recurso |
| `src/infrastructure/adapters/in/http/registro/pacientes.dto.ts` | Consulta y respuestas con Swagger |
| `src/infrastructure/config/registro.module.ts` (modificado) | Cablea el puerto de búsqueda, el caso de uso y el controller (T002) |
| `prisma/schema.prisma` (comentario), `prisma/migrations/20261201000600_consultar_paciente_y_tutor/migration.sql` | No crea tablas ni columnas: solo el índice GIN trigram `idx_mascota_busqueda_trgm`. Prisma no declara índices de expresión; queda explicado en el esquema |

### Pruebas
| Archivo | Cubre |
|---|---|
| `test/contract/s-m1-01.contract.spec.ts` (13) | **Contrato de S-M1-01 del lado proveedor**: lee `docs/contratos-integracion.md` y exige campos exactos y tipos, roles, textos de error y cabeceras en los tres endpoints; la copia del módulo igual a la raíz; el verificador detecta un campo que falta, uno que sobra y un tipo equivocado |
| `test/e2e/consultar-paciente-y-tutor.e2e-spec.ts` (14) | Los 4 escenarios, casos límite (FALLECIDA, 100 por página, T028 de M1-003, comodines), aislamiento entre clínicas, solo lectura, sin sede activa y OpenAPI |
| `test/unit/registro/consultar-paciente-y-tutor.service.spec.ts` (35), `pacientes-infraestructura.spec.ts` (3) | Dominio, caso de uso con dobles en memoria y adaptador con cliente falso |
| `test/integration/registro/consultar-paciente-y-tutor.repository.spec.ts` (5) | Sin tildes sobre datos reales, aislamiento, T028, comodines y p95 < 200 ms con 20.000 mascotas más `EXPLAIN` del índice; **se omite sin `TEST_DATABASE_URL`** |
| `test/architecture/marca-y-aislamiento.spec.ts` (7 de M1-006) | Marcas, solo lectura, `clinica_id` en el SQL, expresión de búsqueda igual en el código y en el índice, sin errores nuevos, nombre del archivo de contrato |
| `test/support/pacientes-memoria.ts` | Doble en memoria de la búsqueda (une los almacenes de M1-001, M1-003 y M1-004) |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
cd frontend && npm test && npm run build
# Integración (necesita PostgreSQL con las migraciones aplicadas, incluida 20261201000600):
TEST_DATABASE_URL=postgresql://… npm test -- integration/registro/consultar-paciente
```

## 4. Decisiones de implementación (por confirmar)

1. **Nombre del archivo de contrato.** El plan lo nombra `test/contract/s-m1-01.contract-spec.ts`; Jest solo recoge `*.spec.ts`, así que se llama `s-m1-01.contract.spec.ts` (corre con `npm test`; usa la app completa en memoria como las e2e, sin base de datos).
2. **Búsqueda sin `q` o con `q` corta.** `q` ausente, en blanco o de menos de 2 caracteres es `400 BUSQUEDA_MUY_CORTA` (como M1-003; el plan lo trae en «Errores de esta feature» aunque la tabla del endpoint solo nombre `DATOS_INVALIDOS`, que sigue siendo la paginación mal formada).
3. **Qué texto se busca.** Nombre de la mascota, número de historia y microchip, y nombre, apellido y documento del tutor actual; una sola cadena por lado, como M1-003. El nombre de la especie y de la raza no se buscan (la spec no lo pide).
4. **Orden.** Nombre de la mascota, número de historia, id.
5. **Fallecidas.** Aparecen en la búsqueda y en la ficha con `estado: FALLECIDA`. Esto matiza la frase de T028 de M1-003 («si ya no tiene mascotas activas deja de aparecer»): un tutor cuya única mascota falleció sigue encontrándose por esa mascota fallecida (manda la spec de M1-006); lo que cambia es que ya no tiene ninguna activa. Tras una transferencia sí deja de aparecer.
6. **Alertas.** El contrato usa `texto`; la proyección de M1-004 (`Mascota.alertas`) usa `descripcion`. Se tradujo en `FichaResumidaPaciente`, sin tocar M1-004.
7. **Peso.** Texto decimal con 2 decimales (`"12.00"`), como en M1-004 y como pide la convención de `docs/contratos-integracion.md`.
8. **Datos incoherentes.** Si por un dato corrupto la mascota no cuadra con su tutor, especie o raza (otra clínica incluida), se responde `404 MASCOTA_NO_ENCONTRADA` y no se expone nada (SC-002).
9. **Sede.** No se exige `X-Sede-Id` (el plan dice «Sede activa: No»). Un token sin clínica no llega a los casos de uso con datos; el caso de uso lo rechaza con `PROHIBIDO`.
10. **Un id mal formado** es 404 del recurso, como en M1-001 a M1-005.
11. **Cabeceras `X-Modulo-Cliente` y `X-Correlacion-Id`.** Son opcionales; la segunda ya la maneja el middleware de la base y se devuelve en la respuesta; la primera solo se documenta (no se usa para decidir nada).
12. **Índice nuevo.** El plan dice «0 tablas»; se agregó solo un índice (`idx_mascota_busqueda_trgm`), con su migración, para que la búsqueda por mascota cumpla p95 < 200 ms con `LIKE '%…%'`.
13. **Sin pantalla propia.** La spec no pide pantalla: el servicio lo usan otras pantallas de M1 y los módulos M2 y M3. (El constructor había hecho una pantalla «Pacientes»; el orquestador la quitó por estar fuera de la spec.)
14. **Reloj.** La feature no usa la hora; las pruebas no dependen de ella (la fecha de fallecimiento sembrada es fija y anterior a hoy).

## 5. Cambios a archivos de otras features

Todos aditivos; llevan `// Feature M1-006` y las pruebas anteriores siguen pasando:

- `src/infrastructure/config/registro.module.ts`: un controller, un puerto y un caso de uso.
- `prisma/schema.prisma`: solo un comentario (no hay modelos nuevos).
- `test/support/app-registro.ts`: sustituye el puerto de búsqueda por el doble en memoria.
- `test/architecture/marca-y-aislamiento.spec.ts`: bloque nuevo `M1-006`; los bloques de M1-003, M1-004 y M1-005 excluyen los archivos de M1-006 (sus nombres contienen «paciente»).
- M1-003: `plan.md` (T028 pasa a `[x]` con nota), `implementacion.md` y `TC-003`.

## 6. Dependencias nuevas

Ninguna, ni en el backend ni en el frontend.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Nada de otra clínica se mezcla en la ficha (SC-002) | Se quitaron de `FichaResumidaPaciente.componer` las comprobaciones de clínica del tutor y de la especie | Fallaron 2 unitarias («SC-002: tutor de otra clínica no se expone…» y «SC-002: especie de otra clínica no se expone…») | Sí |
| La búsqueda necesita al menos 2 caracteres (FR-002, plan) | Se quitó del caso de uso la comprobación de `BUSQUEDA_MUY_CORTA` | Fallaron 6 unitarias («undefined», «», « », «a», « a » y «42» es BUSQUEDA_MUY_CORTA y no consulta) y la de contrato «errores: 400 DATOS_INVALIDOS … y 400 BUSQUEDA_MUY_CORTA…» | Sí |

## 8. Pendiente

- La migración `20261201000600` y la prueba de integración no se ejecutaron contra un PostgreSQL real (solo `prisma validate` con motores falsos). Lo que solo se comprueba allí: el SQL de la búsqueda (JOIN, `f_sin_tildes`, escape), que el planificador use `idx_mascota_busqueda_trgm` y el p95 < 200 ms con 20.000 mascotas (T006, T019 y T021 siguen `[ ]`).
- No se probó contra M2 ni M3 reales (M2-003 y M3-009 no existen aún): el contrato se prueba del lado proveedor contra `docs/contratos-integracion.md`.
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- T001 (la rama) la crea el usuario.

<!-- Feature M1-006 -->
## Tramo de cierre 3

`test/integration/registro/consultar-paciente-y-tutor.repository.spec.ts` da 120 s a T019, incluido el tiempo de siembra. `beforeAll` construye clientes y el servicio. `afterAll` desconecta el cliente administrativo. Ninguno siembra ni borra datos.
