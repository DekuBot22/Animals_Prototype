// Feature M2-005
import { useState, type FormEvent } from 'react';
import { buscarMascotas, type MascotaEncontrada, type PaginaMascotas } from '../../api/citas';
import { mensajeDe } from '../../api/http';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Paginacion } from '../../components/ui/Paginacion';
import styles from '../../components/ui/Pantalla.module.css';

const PACIENTES = (import.meta.env.VITE_PACIENTES_FRONTEND_URL ?? 'http://localhost:5171').replace(
  /\/+$/,
  '',
);

export function BuscarMascota({
  mascota,
  elegir,
  puedeRegistrar,
  deshabilitado,
}: {
  mascota: MascotaEncontrada | null;
  elegir(mascota: MascotaEncontrada | null): void;
  puedeRegistrar: boolean;
  deshabilitado: boolean;
}) {
  const [texto, setTexto] = useState('');
  const [termino, setTermino] = useState('');
  const [resultado, setResultado] = useState<PaginaMascotas | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  async function buscar(q: string, pagina: number) {
    setCargando(true);
    setError('');
    setResultado(null);
    try {
      setResultado(await buscarMascotas(q, pagina));
    } catch (error) {
      setError(mensajeDe(error));
    } finally {
      setCargando(false);
    }
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const q = texto.trim();
    if (q.length < 2) return;
    setTermino(q);
    elegir(null);
    void buscar(q, 1);
  }

  return (
    <Card>
      <div className={styles.formulario}>
        <h2 className={styles.subtitulo}>Mascota</h2>
        {mascota ? (
          <div className={styles.cabecera}>
            <p>
              <strong>{mascota.nombre}</strong> · {mascota.numeroHistoria} · Tutor{' '}
              {mascota.tutor.nombre}
            </p>
            <Button variant="secondary" disabled={deshabilitado} onClick={() => elegir(null)}>
              Cambiar mascota
            </Button>
          </div>
        ) : (
          <>
            <form className={styles.filtros} onSubmit={enviar}>
              <Campo etiqueta="Nombre, historia o documento del tutor">
                {(props) => (
                  <input
                    {...props}
                    type="search"
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                  />
                )}
              </Campo>
              <Button
                type="submit"
                variant="secondary"
                disabled={cargando || texto.trim().length < 2}
              >
                Buscar mascota
              </Button>
            </form>
            {cargando ? <Cargando texto="Buscando mascotas…" /> : null}
            {error ? <ErrorDeCarga titulo="No se pudo buscar la mascota" mensaje={error} /> : null}
            {resultado?.items.length === 0 ? <Vacio titulo="No se encontraron mascotas." /> : null}
            {resultado?.items.length ? (
              <div className={styles.formulario}>
                {resultado.items.map((item) => (
                  <div className={styles.cabecera} key={item.mascotaId}>
                    <span>
                      {item.nombre} · {item.numeroHistoria} · Tutor {item.tutor.nombre}
                    </span>
                    <Button
                      variant="secondary"
                      disabled={item.estado === 'FALLECIDA'}
                      onClick={() => elegir(item)}
                    >
                      {item.estado === 'FALLECIDA' ? 'Fallecida' : `Elegir a ${item.nombre}`}
                    </Button>
                  </div>
                ))}
                {resultado.total > resultado.tamanoPagina ? (
                  <Paginacion {...resultado} onCambiar={(pagina) => void buscar(termino, pagina)} />
                ) : null}
              </div>
            ) : null}
          </>
        )}
        {puedeRegistrar ? (
          <div className={styles.cabecera}>
            <a href={`${PACIENTES}/mascotas`}>Registrar mascota en Pacientes</a>
            <a href={`${PACIENTES}/tutores`}>Registrar tutor en Pacientes</a>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
