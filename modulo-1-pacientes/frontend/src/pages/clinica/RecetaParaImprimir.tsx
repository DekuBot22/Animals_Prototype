// Feature M1-011
// Hoja de la receta emitida para imprimir (`/recetas/:recetaId/imprimir`): código, vigencia, mascota,
// tutor, medicamentos y el veterinario con su tarjeta profesional. Solo las emitidas se imprimen.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { recetaParaImprimir, type RecetaParaImprimirApi } from '../../api/atenciones';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Cargando, ErrorDeCarga } from '../../components/ui/Estados';
import pantalla from '../../components/ui/Pantalla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { fechaDeCalendario } from './fechaDeReceta';
import styles from './RegistrarAtencionClinica.module.css';

export function RecetaParaImprimirPage() {
  const { recetaId = '' } = useParams();
  const { sesion } = useAuth();
  const navegar = useNavigate();
  const [receta, setReceta] = useState<RecetaParaImprimirApi | null>(null);
  const [errorDeCarga, setErrorDeCarga] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setErrorDeCarga(null);
    try {
      setReceta(await recetaParaImprimir(recetaId));
    } catch (causa) {
      setErrorDeCarga(mensajeDe(causa));
    }
  }, [recetaId]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (errorDeCarga) return <ErrorDeCarga mensaje={errorDeCarga} onReintentar={cargar} />;
  if (!receta) return <Cargando />;

  return (
    <div className={pantalla.pagina}>
      <h1 className={pantalla.titulo}>Receta {receta.codigo}</h1>
      <p>
        Emitida el{' '}
        {receta.emitidaEn ? formatearFechaHora(receta.emitidaEn, sesion?.zonaHoraria) : '—'} · vence
        el {fechaDeCalendario(receta.venceEn)}
      </p>
      <p>
        Paciente: {receta.mascota.nombre} (historia {receta.mascota.numeroHistoria})
      </p>
      <p>
        Tutor: {receta.tutor.nombre} · {receta.tutor.tipoDocumento} {receta.tutor.numeroDocumento}
      </p>
      <ul className={styles.lineas}>
        {receta.items.map((i) => (
          <li key={i.itemId}>
            {i.descripcion} × {i.cantidad} {i.unidad} · {i.indicaciones}
          </li>
        ))}
      </ul>
      {receta.observaciones && <p>Observaciones: {receta.observaciones}</p>}
      <p>
        Médico veterinario: {receta.veterinario.nombre} · T.P.{' '}
        {receta.veterinario.tarjetaProfesional}
      </p>
      <div className={styles.acciones}>
        <Button variant="secondary" onClick={() => navegar(`/atenciones/${receta.atencionId}`)}>
          Volver a la atención
        </Button>
        <Button onClick={() => window.print()}>Imprimir</Button>
      </div>
    </div>
  );
}
