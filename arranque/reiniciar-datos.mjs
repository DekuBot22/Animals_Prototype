// Feature ARRANQUE
import { confirmaBorrado } from './configuracion.mjs';
import { borrarDatos, comprobarDocker, comprobarPuertos, levantarContenedores } from './infraestructura.mjs';
import { informar, preguntar, supervisar } from './procesos.mjs';

async function reiniciarDatos() {
  await comprobarPuertos();
  console.log('Se eliminarán las cinco bases locales y los mensajes locales de RabbitMQ. Esta acción es irreversible.');
  if (!confirmaBorrado(await preguntar('Escriba BORRAR para confirmar: '))) {
    console.log('Operación cancelada. Los datos se conservan.');
    return;
  }
  await comprobarDocker();
  await levantarContenedores();
  await comprobarPuertos();
  await borrarDatos();
  console.log('Datos locales eliminados. Use iniciar.cmd para crear una clínica nueva.');
}

await supervisar('reiniciar-datos', reiniciarDatos).catch(informar);
