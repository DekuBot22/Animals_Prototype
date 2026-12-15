<!-- Feature M3-009 -->
# Implementación de la consulta del tutor

[Especificación](../1-functional/consultar_paciente_y_tutor_m1.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Casos](../4-testing/TC-009-consultar-paciente-y-tutor-m1.md)

## Archivos por capa

Rutas desde `modulo-3-facturacion/`.

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/facturas/datos-adquiriente.ts`, `src/domain/errors/tutor-no-encontrado.error.ts`. Reutiliza `src/domain/model/shared/campos-contrato.ts`. | FR-002. Nueve campos de S-M1-01 y error tipado. |
| Puertos | `src/domain/ports/in/facturas/consultar-paciente-y-tutor-m1.use-case.ts`, `src/domain/ports/out/pacientes.port.ts` | FR-001, FR-002 y BR-001. Consulta para la pantalla y para M3-010. |
| Aplicación | `src/application/services/facturas/consultar-paciente-y-tutor-m1.service.ts` | FR-002. Validación del id y consulta vigente. |
| Entrada | `src/infrastructure/adapters/in/http/facturas/consultar-paciente-y-tutor-m1.controller.ts`, `src/infrastructure/config/facturas.module.ts`, `src/app.module.ts` | FR-002. Roles, OpenAPI y exportación de PACIENTES_PORT. |
| Salida | `src/infrastructure/adapters/out/http/pacientes-http.client.ts`. Reutiliza `consulta-externa.ts` de M3-007 en la misma carpeta. | FR-001 y NFR-001. S-M1-01, cabeceras, validación y circuito. |
| Pruebas | `test/support/pacientes.ts`, `test/unit/facturas/{pacientes-entorno,consultar-paciente-y-tutor-m1.service}.spec.ts`, `test/contract/s-m1-01.client.contract.spec.ts`, `test/e2e/consultar-paciente-y-tutor-m1.e2e-spec.ts`, `test/e2e/consultar-paciente-y-tutor-m1.pila-completa.e2e-spec.ts`. Reutiliza `test/support/{consulta-http,app-consultas}.ts`. | US1, límites y SC-001. |

## Recorrido y decisiones

1. CAJERO o ADMIN_CLINICA consulta el id sin requerir sede. Si el UUID es inválido, el caso de uso lanza el mismo error tipado que devuelve el cliente ante un tutor inexistente. El filtro global conserva el 404 y el mensaje.
2. En cada consulta, el adaptador pide los datos a M1 por `GET /api/tutores/{tutorId}`. Reenvía autorización, FACTURACION y correlación. El transporte elimina la sede incluso si está activa, sin alterar el contexto del usuario.
3. El dominio exige los nueve campos. Conserva los ceros iniciales del documento y los valores nulos explícitos de contacto y dirección. Un campo omitido o mal tipado invalida el resultado. El cliente devuelve 424 ante fallos, sin guardar ni inventar datos. El cajero puede reintentar.
4. La copia al emitir y la comprobación de que una caída impide emitir corresponden a M3-010. T008 y T010 siguen abiertas. Sin tablas, pantallas ni dependencias nuevas.

**Decisión de implementación (por confirmar)**. Se reutiliza la fábrica con transporte Axios aislado de M3-007, sin redirecciones y con validación de ErrorApi completo antes de clasificar el 404. El sufijo `.client.contract.spec.ts` permite a Jest recoger el contrato.

## Cómo probar

En M3, ejecutar en serie `npx jest --runInBand test/unit/facturas test/contract/s-m1-01.client.contract.spec.ts` y `npx jest --config ./test/jest-e2e.json --runInBand consultar-paciente-y-tutor-m1`. Pasaron 51 de 51 y 7 de 7. SC-001 cubrió las 23 de 23 pruebas del contrato local. La respuesta del tutor no contiene importes. Se probó `numeroDocumento` como número JSON en lugar del texto requerido.

## Rupturas controladas

En `pacientes-http.client.ts` se cambió el código aceptado a OTRO. El 404 válido pasó a 424 y `npx jest --runInBand --runTestsByPath test/contract/s-m1-01.client.contract.spec.ts -t "No existe"` devolvió 1 con una prueba fallida. Se restauraron los bytes en `finally` y se repitió el contrato en verde.

| Cambio | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|
| No reconocer TUTOR_NO_ENCONTRADO | `C3C1B550D3F8CB94C219479F63F92CEDC034D67EE406174EC9D800D229980CD8` | `93454F5104C2794CE5B380021228244F09B4B433C74F1E4E33A7A36B1193F5FD` | `C3C1B550D3F8CB94C219479F63F92CEDC034D67EE406174EC9D800D229980CD8` |

## Correcciones de la auditoría

1. **Pila completa.** `consultar-paciente-y-tutor-m1.pila-completa.e2e-spec.ts` arranca la aplicación sin reemplazar `PACIENTES_PORT` (con `appConPilaCompleta` de `test/support/app-consultas.ts`), con `FARMACIA_BASE_URL` y `PACIENTES_BASE_URL` en dos servidores HTTP locales distintos. Con `X-Sede-Id` en la petición, el servidor de M1 no recibe `X-Sede-Id` (sí `Authorization`, `X-Modulo-Cliente: FACTURACION` y `X-Correlacion-Id`), la consulta llega a `/api/tutores/{tutorId}` en el de M1 y el de M4 no recibe ninguna llamada.
2. **Ramas del interceptor** (`consulta-externa.ts`, compartido con M3-007). En `s-m1-01.client.contract.spec.ts`: un 201, un 204 y un 302 se traducen a 424 y cuentan como fallo (al quinto el circuito se abre); un 404 con el código correcto pero `detalles` mal formado, o `ruta` que no es texto, también da 424.

Resultados: unitarias y contrato de la selección, 58 de 58 (`test/unit/facturas` y `s-m1-01`); e2e de la feature, 8 de 8. La ruptura del interceptor (aceptar cualquier 2xx, en [M3-007](../../007-consultar-productos-y-existencias-m4/3-implementation/implementacion.md#rupturas-de-las-correcciones)) hizo fallar también el 201 de esta feature.
