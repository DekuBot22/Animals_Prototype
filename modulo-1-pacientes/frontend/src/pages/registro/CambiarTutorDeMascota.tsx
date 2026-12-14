// Feature M1-004
// Ventana «Cambiar de tutor»: se busca al tutor nuevo, se elige y se confirma. La mascota conserva su
// número de historia y el cambio queda en el historial; Agenda recibe el aviso (para avisar al
// tutor nuevo y no al anterior). Solo recepción y administración.
import { FormEvent, useState } from 'react';
import {
  cambiarTutorDeMascota,
  type MascotaApi,
  type MascotaConHistorialApi,
} from '../../api/mascotas';
import { buscarTutores, type TutorApi } from '../../api/tutores';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import styles from './GestionarMascotas.module.css';

const MINIMO_BUSQUEDA = 2;

interface Props {
  mascota: MascotaApi;
  /** El tutor actual (no se ofrece como destino). */
  tutorActualId: string;
  onCerrar(): void;
  /** Se cambió: la pantalla muestra el aviso con el historial y vuelve a cargar. */
  onCambiado(resultado: MascotaConHistorialApi, tutorNuevo: TutorApi): Promise<void>;
  /** Otra persona cambió la ficha o ya está fallecida: la pantalla muestra el aviso y recarga. */
  onConflicto(mensaje: string): Promise<void>;
}

export function CambiarTutorDeMascota({
  mascota,
  tutorActualId,
  onCerrar,
  onCambiado,
  onConflicto,
}: Props) {
  const [escrito, setEscrito] = useState('');
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [resultados, setResultados] = useState<TutorApi[] | null>(null);
  const [elegido, setElegido] = useState<TutorApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function buscar(evento: FormEvent) {
    evento.preventDefault();
    const texto = escrito.trim();
    setElegido(null);
    if (texto.length < MINIMO_BUSQUEDA) {
      setErrorBusqueda('La búsqueda necesita al menos 2 caracteres.');
      return;
    }
    setErrorBusqueda(null);
    setBuscando(true);
    try {
      const pagina = await buscarTutores(texto, 1, 10);
      setResultados(pagina.items.filter((t) => t.tutorId !== tutorActualId));
    } catch (causa) {
      setResultados(null);
      setErrorBusqueda(mensajeDe(causa));
    } finally {
      setBuscando(false);
    }
  }

  async function confirmar() {
    if (!elegido) return;
    setError(null);
    setEnviando(true);
    try {
      const resultado = await cambiarTutorDeMascota(mascota.mascotaId, {
        tutorId: elegido.tutorId,
        version: mascota.version,
      });
      await onCambiado(resultado, elegido);
    } catch (causa) {
      setError(mensajeDe(causa));
      if (
        causa instanceof ErrorApi &&
        (causa.esConflictoDeVersion ||
          causa.codigoError === 'MASCOTA_FALLECIDA' ||
          causa.codigoError === 'MASCOTA_NO_ENCONTRADA')
      ) {
        await onConflicto(causa.message);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={`Cambiar el tutor de ${mascota.nombre}`}
      descripcion={`Historia ${mascota.numeroHistoria}. La historia clínica sigue al animal: el número y los datos no cambian. Agenda recibe el aviso del tutor nuevo.`}
      ancho="ancho"
      onCerrar={onCerrar}
    >
      <div className={pantalla.formulario}>
        <form
          className={pantalla.filtros}
          onSubmit={buscar}
          role="search"
          aria-label="Buscar el tutor nuevo"
        >
          <div className={styles.buscador}>
            <Campo
              etiqueta="Buscar al tutor nuevo"
              error={errorBusqueda ?? undefined}
              ayuda="Nombre, apellido o documento; al menos 2 caracteres."
            >
              {(props) => (
                <input
                  {...props}
                  className="control"
                  value={escrito}
                  onChange={(e) => setEscrito(e.target.value)}
                />
              )}
            </Campo>
          </div>
          <Button type="submit" variant="secondary" disabled={buscando}>
            {buscando ? 'Buscando…' : 'Buscar tutor'}
          </Button>
        </form>

        {resultados !== null &&
          (resultados.length === 0 ? (
            <Notice
              variant="info"
              title="Ningún otro tutor coincide"
              description="Revise el texto o registre al tutor nuevo en la pantalla «Tutores»."
            />
          ) : (
            <ul className={styles.resultados} aria-label="Tutores encontrados">
              {resultados.map((t) => (
                <li key={t.tutorId} className={styles.resultado}>
                  <span>
                    {t.nombre} · {t.tipoDocumento} {t.numeroDocumento}
                  </span>
                  <Button
                    variant={elegido?.tutorId === t.tutorId ? 'primary' : 'secondary'}
                    aria-pressed={elegido?.tutorId === t.tutorId}
                    aria-label={`Elegir a ${t.nombre}`}
                    onClick={() => setElegido(t)}
                  >
                    {elegido?.tutorId === t.tutorId ? 'Elegido' : 'Elegir'}
                  </Button>
                </li>
              ))}
            </ul>
          ))}

        {error && (
          <Notice variant="danger" title="No se pudo cambiar el tutor" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button disabled={!elegido || enviando} onClick={() => void confirmar()}>
            {enviando ? 'Cambiando…' : elegido ? `Pasar a ${elegido.nombre}` : 'Cambiar de tutor'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
