# M2 · Agenda y Hospitalización

<!-- Feature BASE -->

Es dueño de: Horarios, citas, sala de espera, recordatorios, jaulas con su tarifa y estancias.

- Servicio `agenda` en el puerto 3002 · frontend en 5172 · base `agenda`.
- Diagrama de casos de uso: https://claude.ai/artifact/1Sd4PqHsk299L5CtLCp6HT
- Empiece por [`docs/plan-plataforma.md`](../docs/plan-plataforma.md) de la raíz, luego [`docs/plan-tecnico-base.md`](docs/plan-tecnico-base.md) (Phase 1 y 2) y después cada feature en el orden de ese plan.

## Features

| ID | Caso de uso | Tipo | Fase | Spec | Plan |
|---|---|---|---|---|---|
| `M2-001` | Gestionar horarios de veterinarios | PANTALLA | 1 | [spec](features/001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) | [plan](features/001-gestionar-horarios-de-veterinarios/2-technical/plan.md) |
| `M2-002` | Gestionar jaulas y tarifas de estancia | PANTALLA | 1 | [spec](features/002-gestionar-jaulas-y-tarifas-de-estancia/1-functional/gestionar_jaulas_y_tarifas_de_estancia.md) | [plan](features/002-gestionar-jaulas-y-tarifas-de-estancia/2-technical/plan.md) |
| `M2-003` | Consultar paciente y tutor (M1) | CLIENTE | 1 | [spec](features/003-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md) | [plan](features/003-consultar-paciente-y-tutor-m1/2-technical/plan.md) |
| `M2-004` | Consultar catálogo de servicios (M1) | CLIENTE | 1 | [spec](features/004-consultar-catalogo-de-servicios-m1/1-functional/consultar_catalogo_de_servicios_m1.md) | [plan](features/004-consultar-catalogo-de-servicios-m1/2-technical/plan.md) |
| `M2-005` | Agendar cita | PANTALLA | 2 | [spec](features/005-agendar-cita/1-functional/agendar_cita.md) | [plan](features/005-agendar-cita/2-technical/plan.md) |
| `M2-006` | Consultar agenda | PANTALLA | 2 | [spec](features/006-consultar-agenda/1-functional/consultar_agenda.md) | [plan](features/006-consultar-agenda/2-technical/plan.md) |
| `M2-007` | Reprogramar o cancelar cita | EXTENSION | 2 | [spec](features/007-reprogramar-o-cancelar-cita/1-functional/reprogramar_o_cancelar_cita.md) | [plan](features/007-reprogramar-o-cancelar-cita/2-technical/plan.md) |
| `M2-008` | Registrar llegada del paciente | PANTALLA | 2 | [spec](features/008-registrar-llegada-del-paciente/1-functional/registrar_llegada_del_paciente.md) | [plan](features/008-registrar-llegada-del-paciente/2-technical/plan.md) |
| `M2-009` | Consultar sala de espera | PANTALLA | 2 | [spec](features/009-consultar-sala-de-espera/1-functional/consultar_sala_de_espera.md) | [plan](features/009-consultar-sala-de-espera/2-technical/plan.md) |
| `M2-010` | Marcar cita como atendida | EVENTO | 2 | [spec](features/010-marcar-cita-como-atendida/1-functional/marcar_cita_como_atendida.md) | [plan](features/010-marcar-cita-como-atendida/2-technical/plan.md) |
| `M2-011` | Cancelar citas de mascota inactiva | EVENTO | 3 | [spec](features/011-cancelar-citas-de-mascota-inactiva/1-functional/cancelar_citas_de_mascota_inactiva.md) | [plan](features/011-cancelar-citas-de-mascota-inactiva/2-technical/plan.md) |
| `M2-012` | Registrar ingreso a hospitalización | PANTALLA | 3 | [spec](features/012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) | [plan](features/012-registrar-ingreso-a-hospitalizacion/2-technical/plan.md) |
| `M2-013` | Consultar tablero de hospitalización | PANTALLA | 3 | [spec](features/013-consultar-tablero-de-hospitalizacion/1-functional/consultar_tablero_de_hospitalizacion.md) | [plan](features/013-consultar-tablero-de-hospitalizacion/2-technical/plan.md) |
| `M2-014` | Trasladar de jaula | EXTENSION | 3 | [spec](features/014-trasladar-de-jaula/1-functional/trasladar_de_jaula.md) | [plan](features/014-trasladar-de-jaula/2-technical/plan.md) |
| `M2-015` | Registrar alta hospitalaria | PANTALLA | 3 | [spec](features/015-registrar-alta-hospitalaria/1-functional/registrar_alta_hospitalaria.md) | [plan](features/015-registrar-alta-hospitalaria/2-technical/plan.md) |
| `M2-016` | Programar aviso de próxima vacuna | EVENTO | 3 | [spec](features/016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md) | [plan](features/016-programar-aviso-de-proxima-vacuna/2-technical/plan.md) |
| `M2-017` | Enviar recordatorios (citas y vacunas) | PROCESO | 3 | [spec](features/017-enviar-recordatorios/1-functional/enviar_recordatorios.md) | [plan](features/017-enviar-recordatorios/2-technical/plan.md) |
| `M2-018` | Actualizar contacto del tutor | EVENTO | 3 | [spec](features/018-actualizar-contacto-del-tutor/1-functional/actualizar_contacto_del_tutor.md) | [plan](features/018-actualizar-contacto-del-tutor/2-technical/plan.md) |

## Cómo se implementa una feature

1. Rama `feature/MN-NNN-nombre` desde `develop`.
2. Leer la spec (`1-functional/`) y el plan (`2-technical/plan.md`); hacer las tareas `T001…` en orden y marcarlas `[x]`.
3. Escribir `3-implementation/implementacion.md` y `4-testing/TC-NNN-nombre.md` (plantillas en `docs/` de la raíz).
4. Pull request a `develop` con `npm test` y `npm run lint` en verde.

## Requisitos

- Node 22 LTS (`.nvmrc`), npm y Docker Desktop.

## Cómo ejecutarlo

Desde la raíz del repositorio, levanta PostgreSQL, RabbitMQ y Mailpit (los mismos para los cinco módulos; `--wait` espera a que estén saludables). Luego, dentro de esta carpeta:

```bash
docker compose up -d --wait     # en la raíz del repositorio
cd modulo-2-agenda
cp .env.example .env        # en PowerShell: Copy-Item .env.example .env
npm install
npm run prisma:generate
npm run prisma:migrate
npm run start:dev
```

El servicio queda en `http://localhost:3002` y la documentación Swagger en `http://localhost:3002/docs`.

Con las dependencias del frontend instaladas, ejecuta `npm run dev` en `frontend/`. La aplicación queda en `http://localhost:5172` y usa M0 en `http://localhost:3000` para el inicio de sesión único, la clínica y las sedes. El proxy de Vite envía `/api` y las peticiones de API de `/admin` al backend de Agenda.

El `.env.example` incluye `PACIENTES_FRONT_URL` para el enlace a la atención desde la sala de espera (M2-009), y `SMTP_URL` y `RECORDATORIOS_ACTIVOS` para el envío de recordatorios (M2-017). En local, el ejemplo apunta al SMTP de Mailpit. El plan prevé `RECORDATORIOS_ACTIVOS=false` en pruebas de recordatorios.

## Pruebas

```bash
npm run typecheck
npm run lint
npm test               # unitarias, arquitectura y contrato
npm run test:e2e       # la app completa con adaptadores en memoria
```

Las pruebas de integración contra PostgreSQL y RabbitMQ reales se omiten hasta que definas `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`.
