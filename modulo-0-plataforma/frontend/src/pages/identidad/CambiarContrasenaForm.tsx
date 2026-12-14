// Feature M0-001
// Cambio de contraseña (US4, POST /auth/cambiar-contrasena). Obligatorio cuando la sesión trae
// debeCambiarContrasena = true (primer ingreso o contraseña restablecida).
import { FormEvent, useState } from 'react';
import { cambiarContrasena } from '../../api/auth';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Notice } from '../../components/ui/Notice';
import { erroresPorCampo } from '../../lib/errores';
import { validarContrasenaNueva } from '../../lib/validaciones';
import styles from './CambiarContrasenaForm.module.css';

interface Props {
  obligatorio?: boolean;
  onCambiada(): void;
}

export function CambiarContrasenaForm({ obligatorio = false, onCambiada }: Props) {
  const { refrescar, cerrarSesion } = useAuth();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales: Record<string, string> = {};
    if (!actual) locales.contrasenaActual = 'Escriba su contraseña actual.';
    const debil = validarContrasenaNueva(nueva);
    if (debil) locales.contrasenaNueva = debil;
    if (confirmacion !== nueva)
      locales.confirmacion = 'La confirmación no coincide con la contraseña nueva.';
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      await cambiarContrasena({ contrasenaActual: actual, contrasenaNueva: nueva });
      await refrescar();
      setActual('');
      setNueva('');
      setConfirmacion('');
      onCambiada();
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa, 'No se pudo cambiar la contraseña.'));
      if (causa instanceof ErrorApi && causa.codigoError === 'CONTRASENA_ACTUAL_INCORRECTA') {
        setActual('');
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className={styles.formulario} onSubmit={enviar} noValidate>
      {obligatorio && (
        <Notice
          variant="info"
          title="Debe cambiar su contraseña"
          description="Su contraseña es temporal. Elija una nueva antes de seguir."
        />
      )}
      <Campo etiqueta="Contraseña actual" error={errores.contrasenaActual} obligatorio>
        {(props) => (
          <input
            {...props}
            className="control"
            type="password"
            autoComplete="current-password"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
          />
        )}
      </Campo>
      <Campo
        etiqueta="Contraseña nueva"
        ayuda="Al menos 10 caracteres, una letra y un número."
        error={errores.contrasenaNueva}
        obligatorio
      >
        {(props) => (
          <input
            {...props}
            className="control"
            type="password"
            autoComplete="new-password"
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
          />
        )}
      </Campo>
      <Campo etiqueta="Confirmar contraseña nueva" error={errores.confirmacion} obligatorio>
        {(props) => (
          <input
            {...props}
            className="control"
            type="password"
            autoComplete="new-password"
            value={confirmacion}
            onChange={(e) => setConfirmacion(e.target.value)}
          />
        )}
      </Campo>

      {error && (
        <Notice variant="danger" title="No se pudo cambiar la contraseña" description={error} />
      )}

      <div className={styles.acciones}>
        <Button type="submit" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Cambiar contraseña'}
        </Button>
        {obligatorio && (
          <Button variant="secondary" onClick={() => void cerrarSesion()}>
            Cerrar sesión
          </Button>
        )}
      </div>
    </form>
  );
}
