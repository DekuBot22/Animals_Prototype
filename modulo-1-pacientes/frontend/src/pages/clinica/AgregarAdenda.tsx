// Feature M1-014
// «Atención finalizada · Adenda»: bajo cada atención de la historia clínica, el veterinario puede agregar
// una aclaración (10 a 2000 caracteres). Solo se ofrece en registros de tipo atención (que son siempre
// finalizadas) y solo al veterinario; la adenda guardada no se edita ni se borra, así que aquí no hay
// botones para eso. Los errores de la API (texto fuera de rango, atención que ya no existe) se muestran
// tal cual; al guardar, la historia se vuelve a leer para mostrar la adenda con su autor y su hora.
import { useState, type FormEvent } from 'react';
import { agregarAdenda } from '../../api/historia';
import { mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Notice } from '../../components/ui/Notice';
import { erroresPorCampo } from '../../lib/errores';
import styles from './ConsultarHistoriaClinicaPage.module.css';

const LARGO_MAXIMO = 2000;

interface Props {
  atencionId: string;
  /** Se llama después de guardar, para releer la historia. */
  alAgregar: () => Promise<void> | void;
}

export function AgregarAdenda({ atencionId, alAgregar }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string | null>(null);

  const cerrar = () => {
    setAbierto(false);
    setTexto('');
    setError(null);
    setErrores({});
  };

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    setErrores({});
    setAviso(null);
    try {
      await agregarAdenda(atencionId, texto);
      cerrar();
      setAviso('Adenda agregada.');
      await alAgregar();
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className={styles.adendaAccion}>
      {aviso && <Notice variant="success" title={aviso} />}
      {!abierto ? (
        <Button
          variant="secondary"
          onClick={() => {
            setAviso(null);
            setAbierto(true);
          }}
        >
          Agregar adenda
        </Button>
      ) : (
        <form aria-label="Agregar adenda" onSubmit={guardar}>
          {error && (
            <Notice variant="danger" title="No se pudo agregar la adenda" description={error} />
          )}
          <Campo
            etiqueta="Adenda"
            obligatorio
            error={errores.texto}
            ayuda={`De 10 a ${LARGO_MAXIMO} caracteres. No se podrá editar ni borrar: un error se corrige con otra adenda.`}
          >
            {(props) => (
              <textarea
                {...props}
                className={`control ${styles.textoAdenda}`}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
            )}
          </Campo>
          <div className={styles.accionesAdenda}>
            <Button variant="secondary" onClick={cerrar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button type="submit" disabled={ocupado}>
              Guardar adenda
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
