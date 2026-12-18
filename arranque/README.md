<!-- // Feature ARRANQUE -->
# Veterinaria en su PC

Necesita Windows, Docker Desktop y Node.js 22 o superior con npm. El primer arranque tarda varios minutos porque instala los componentes, compila los servicios y quizá descarga las imágenes de Docker. Tenga conexión a Internet.

En la carpeta principal haga doble clic en el archivo que corresponda.

- **iniciar.cmd** abre Docker Desktop si hace falta. La primera vez, escriba dos veces una contraseña de al menos 10 caracteres con una letra y un número. No se muestra mientras escribe. Los seis usuarios empiezan con esa contraseña.
- **detener.cmd** cierra las cinco pantallas locales y sus servicios. También puede pulsar Ctrl+C o cerrar la ventana de inicio. Docker sigue encendido y los datos se conservan.
- **reiniciar-datos.cmd** sirve para empezar de cero. Detenga el sistema y escriba exactamente `BORRAR`. **Se eliminan todos los datos y mensajes locales de la clínica.** El próximo inicio le pedirá otra contraseña.

Cuando se abra Plataforma en el navegador, deje abierta la ventana de inicio. Al reiniciar, quizá tenga que volver a entrar.

## Clínica Demo · Sede Principal

La clínica usa la hora de Bogotá y atiende de lunes a sábado de 08:00 a 18:00. Tiene servicios, vacunas, impuestos, jaulas y productos con existencias. Puede crear los pacientes y las citas desde las pantallas. Las facturas se transmiten a un simulador y los correos llegan a Mailpit.

| Pantalla | Dirección |
| --- | --- |
| Plataforma | http://localhost:5170 |
| Pacientes | http://localhost:5171 |
| Agenda | http://localhost:5172 |
| Facturación y caja | http://localhost:5173 |
| Farmacia | http://localhost:5174 |
| Mailpit | http://localhost:8025 |

| Usuario | Correo |
| --- | --- |
| Superadministrador | super@demo.test |
| Administración de la clínica | admin@demo.test |
| Veterinario | vet@demo.test |
| Recepción | recepcion@demo.test |
| Cajero | caja@demo.test |
| Auxiliar de farmacia | farmacia@demo.test |

## Si algo falla

Abra `%TEMP%\veterinaria-local` en el Explorador para ver los registros. No use las pruebas automáticas con el sistema prendido porque usan los mismos puertos.

El sistema detecta una demostración incompleta si el superadministrador y la marca de fin no coinciden o si la marca indica que se interrumpió la preparación o el borrado. Si falló la actualización de las bases de datos, el siguiente inicio vuelve a intentarla. Use **reiniciar-datos.cmd** solo si acepta perder los datos locales.

## Decisión de diseño (por confirmar con el equipo)

- El cajero abre la caja desde su pantalla e indica el saldo inicial.
- Vite abre las pantallas en modo de desarrollo para evitar compilarlas antes de usarlas.
- `detener` pide el cierre por un canal con nombre. Los números de proceso de `procesos.json` solo sirven de registro.
- La lista blanca limita las variables de entorno que reciben los servicios y las pantallas para evitar que hereden configuraciones ajenas.
- Si encuentra archivos `.env`, el arranque avisa y continúa con prioridad para sus propios valores.
