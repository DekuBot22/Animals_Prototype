// Feature M1-001
// Formularios en ventana de «Especies y vacunas»: nueva especie, renombrar especie y raza.
import { FormEvent, useState } from 'react';
import {
  actualizarEspecie,
  actualizarRaza,
  crearEspecie,
  crearRaza,
  type EspecieApi,
  type RazaApi,
} from '../../api/catalogos';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';

const PATRON_CODIGO_ESPECIE = /^[A-Z_]{3,20}$/;

interface PropsComunes {
  onCerrar(): void;
  /** Se guardó: la pantalla muestra el aviso y vuelve a cargar. */
  onGuardada(mensaje: string): Promise<void>;
  /** Otra persona cambió el dato: la pantalla muestra el aviso del servidor y vuelve a cargar. */
  onConflicto(mensaje: string): Promise<void>;
}

export function FormularioEspecie({
  especie,
  onCerrar,
  onGuardada,
  onConflicto,
}: PropsComunes & { especie: EspecieApi | null }) {
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState(especie?.nombre ?? '');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales: Record<string, string> = {};
    if (!especie && !PATRON_CODIGO_ESPECIE.test(codigo.trim())) {
      locales.codigo = 'Use de 3 a 20 letras mayúsculas o guiones bajos (por ejemplo, EQUINO).';
    }
    if (!nombre.trim()) locales.nombre = 'Escriba el nombre de la especie.';
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      if (especie) {
        await actualizarEspecie(especie.especieId, {
          nombre: nombre.trim(),
          activa: especie.activa,
          version: especie.version,
        });
        await onGuardada('Especie actualizada.');
      } else {
        await crearEspecie({ codigo: codigo.trim(), nombre: nombre.trim() });
        await onGuardada('Especie creada.');
      }
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) await onConflicto(causa.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo={especie ? `Editar ${especie.nombre}` : 'Nueva especie'} onCerrar={onCerrar}>
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        {!especie && (
          <Campo
            etiqueta="Código"
            obligatorio
            error={errores.codigo}
            ayuda="No cambia después: es el que viaja en los avisos de vacunas."
          >
            {(props) => (
              <input
                {...props}
                className="control"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.toUpperCase())}
              />
            )}
          </Campo>
        )}
        <Campo etiqueta="Nombre" obligatorio error={errores.nombre}>
          {(props) => (
            <input
              {...props}
              className="control"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          )}
        </Campo>
        {error && (
          <Notice variant="danger" title="No se pudo guardar la especie" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar especie'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function FormularioRaza({
  especie,
  raza,
  onCerrar,
  onGuardada,
  onConflicto,
}: PropsComunes & { especie: EspecieApi; raza: RazaApi | null }) {
  const [nombre, setNombre] = useState(raza?.nombre ?? '');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (!nombre.trim()) {
      setErrores({ nombre: 'Escriba el nombre de la raza.' });
      return;
    }
    setErrores({});
    setEnviando(true);
    try {
      if (raza) {
        await actualizarRaza(raza.razaId, {
          nombre: nombre.trim(),
          activa: raza.activa,
          version: raza.version,
        });
        await onGuardada('Raza actualizada.');
      } else {
        await crearRaza(especie.especieId, { nombre: nombre.trim() });
        await onGuardada('Raza creada.');
      }
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) await onConflicto(causa.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={raza ? `Editar la raza ${raza.nombre}` : `Nueva raza de ${especie.nombre}`}
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <Campo etiqueta="Nombre" obligatorio error={errores.nombre}>
          {(props) => (
            <input
              {...props}
              className="control"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          )}
        </Campo>
        {error && (
          <Notice variant="danger" title="No se pudo guardar la raza" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar raza'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
