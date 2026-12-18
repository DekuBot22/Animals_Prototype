// Feature INTEGRACION
import comprobar, { AssertionError } from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pausa } from 'node:timers/promises';

// Una respuesta HTTP fuera de las esperadas. Guarda el estado para que una espera pueda reintentar el 404.
export class EstadoInesperadoError extends AssertionError {
  constructor(mensaje, estado, { reintentar404 = true } = {}) {
    super({ message: mensaje });
    this.estado = estado;
    this.reintentable = estado === 404 && reintentar404;
  }
}

// Espera a que `condicion` cumpla. Se reintenta el 404 de un recurso que todavía no existe;
// cualquier otro estado inesperado u otro error falla de inmediato.
export async function esperarHasta(condicion, { maxMs = 15_000, descripcion, senal }) {
  const limite = AbortSignal.timeout(maxMs);
  const cancelar = senal ? AbortSignal.any([limite, senal]) : limite;
  let ultimo = 'sin respuesta';
  try {
    while (!cancelar.aborted) {
      try {
        const { cumple, visto } = await condicion(cancelar);
        if (cumple) return visto;
        ultimo = visto;
      } catch (error) {
        if (!(error instanceof EstadoInesperadoError && error.reintentable)) throw error;
        ultimo = error.message;
      }
      await pausa(250, undefined, { signal: cancelar });
    }
  } catch (error) {
    if (!cancelar.aborted) throw error;
  }
  senal?.throwIfAborted();
  comprobar.fail(`${descripcion} en ${maxMs / 1000} s. Última observación: ${JSON.stringify(ultimo)}`);
}

// Durante el arranque puede no haber conexión todavía. Una respuesta HTTP ya se puede evaluar.
export async function consultarArranque(url, senal, { headers, esSalud = false } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(url, { headers, signal: senal });
  } catch (error) {
    senal.throwIfAborted();
    return { cumple: false, visto: error.message };
  }
  const visto = await respuesta.text();
  // Los cinco módulos traducen el 503 de Terminus a 424 mientras se conecta RabbitMQ.
  if (esSalud && respuesta.status === 424) return { cumple: false, visto };
  if (respuesta.status !== 200) {
    // Un 404 en /health indica una ruta incorrecta, incluso durante el arranque.
    throw new EstadoInesperadoError(`GET ${url}: HTTP ${respuesta.status}. ${visto}`,
      respuesta.status, { reintentar404: !esSalud });
  }
  return { cumple: true, visto };
}

export function cliente({ urls, sedeId, tokens = {}, senal }, modulo, rol, paso) {
  return async (metodo, ruta, cuerpo, estado = metodo === 'POST' ? 201 : 200, limite) => {
    const token = tokens[rol];
    if (rol) comprobar.ok(token, `${paso}: falta el token de ${rol}`);
    const correlacion = randomUUID();
    const descripcion = `${paso}: M${modulo} ${metodo} ${ruta} (${correlacion})`;
    const cabeceras = { 'X-Correlacion-Id': correlacion };
    if (token) cabeceras.Authorization = 'Bearer ' + token;
    if (sedeId) cabeceras['X-Sede-Id'] = sedeId;
    if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
    const cancelar = AbortSignal.any([senal, limite, AbortSignal.timeout(10_000)].filter(Boolean));
    let respuesta, texto;
    try {
      respuesta = await fetch(urls[modulo] + ruta, {
        method: metodo, headers: cabeceras, body: JSON.stringify(cuerpo), signal: cancelar,
      });
      texto = await respuesta.text();
    } catch (error) {
      throw new Error(`${descripcion}: ${error.message}`, { cause: error });
    }
    if (![estado].flat().includes(respuesta.status)) {
      throw new EstadoInesperadoError(
        `${descripcion}: se esperaba HTTP ${estado}, llegó ${respuesta.status}. ${texto}`, respuesta.status);
    }
    if (!texto) return;
    try {
      return JSON.parse(texto);
    } catch {
      comprobar.fail(`${descripcion}: respuesta inválida. ${texto}`);
    }
  };
}

// Busca en Mailpit el correo enviado a `destino` con ese asunto. Devuelve el mensaje completo o `null`.
export async function correoDe(destino, asunto, paso, senal) {
  async function leer(ruta) {
    const respuesta = await fetch('http://localhost:8025/api/v1/' + ruta, { signal: senal });
    if (respuesta.status !== 200) {
      throw new EstadoInesperadoError(`${paso}: Mailpit respondió HTTP ${respuesta.status}`, respuesta.status);
    }
    return respuesta.json();
  }
  const { messages: mensajes } = await leer('search?query=' + encodeURIComponent('to:' + destino));
  const enviado = mensajes.find(mensaje => mensaje.Subject === asunto);
  if (!enviado) return null;
  const detalle = await leer('message/' + enviado.ID);
  const llego = detalle.Subject === asunto && detalle.To.some(({ Address: correo }) => correo === destino);
  return llego ? detalle : null;
}
