// Feature M4-001
// Formulario en ventana de «Proveedores»: proveedor nuevo o edición. El NIT se escribe sin dígito de
// verificación y el dígito va aparte; se aceptan puntos y espacios. Los datos opcionales vacíos se
// envían como nulos.
import { FormEvent, useState } from 'react';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  crearProveedor,
  editarProveedor,
  type CuerpoDeProveedor,
  type ProveedorApi,
} from '../../api/proveedores';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';

const PATRON_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Borrador {
  nit: string;
  digitoVerificacion: string;
  razonSocial: string;
  contacto: string;
  email: string;
  telefono: string;
  direccion: string;
  ciudad: string;
  diasEntrega: string;
}

function borradorDe(p: ProveedorApi | null): Borrador {
  return {
    nit: p?.nit ?? '',
    digitoVerificacion: p?.digitoVerificacion ?? '',
    razonSocial: p?.razonSocial ?? '',
    contacto: p?.contacto ?? '',
    email: p?.email ?? '',
    telefono: p?.telefono ?? '',
    direccion: p?.direccion ?? '',
    ciudad: p?.ciudad ?? '',
    diasEntrega:
      p?.diasEntrega === null || p?.diasEntrega === undefined ? '' : String(p.diasEntrega),
  };
}

const sinPuntos = (texto: string) => texto.replace(/[\s.]/g, '');

/** Reglas del backend (FR-002), para marcar el campo antes de enviar. El dígito lo valida el servidor. */
export function validarProveedor(b: Borrador): Record<string, string> {
  const errores: Record<string, string> = {};
  const nit = sinPuntos(b.nit);
  if (!/^\d{5,15}$/.test(nit))
    errores.nit = 'Escriba de 5 a 15 dígitos, sin el dígito de verificación.';
  if (!/^\d$/.test(b.digitoVerificacion.trim())) errores.digitoVerificacion = 'Un solo dígito.';
  if (!b.razonSocial.trim()) errores.razonSocial = 'Escriba la razón social.';
  else if (b.razonSocial.trim().length > 200) errores.razonSocial = 'Máximo 200 caracteres.';
  if (b.contacto.trim().length > 150) errores.contacto = 'Máximo 150 caracteres.';
  const email = b.email.trim();
  if (email !== '' && (!PATRON_EMAIL.test(email) || email.length > 254)) {
    errores.email = 'El correo no tiene un formato válido.';
  }
  const telefono = b.telefono.trim();
  if (telefono !== '' && !/^\d{7,15}$/.test(telefono)) {
    errores.telefono = 'De 7 a 15 dígitos, sin espacios.';
  }
  if (b.direccion.trim().length > 200) errores.direccion = 'Máximo 200 caracteres.';
  if (b.ciudad.trim().length > 100) errores.ciudad = 'Máximo 100 caracteres.';
  const dias = b.diasEntrega.trim();
  if (dias !== '' && (!/^\d+$/.test(dias) || Number(dias) > 365)) {
    errores.diasEntrega = 'Un número entero de 0 a 365.';
  }
  return errores;
}

const opcional = (texto: string) => (texto.trim() === '' ? null : texto.trim());

export function cuerpoDe(b: Borrador): CuerpoDeProveedor {
  return {
    nit: sinPuntos(b.nit),
    digitoVerificacion: b.digitoVerificacion.trim(),
    razonSocial: b.razonSocial.trim(),
    contacto: opcional(b.contacto),
    email: opcional(b.email),
    telefono: opcional(b.telefono),
    direccion: opcional(b.direccion),
    ciudad: opcional(b.ciudad),
    diasEntrega: b.diasEntrega.trim() === '' ? null : Number(b.diasEntrega.trim()),
  };
}

interface Props {
  /** Nulo = proveedor nuevo. */
  proveedor: ProveedorApi | null;
  onCerrar(): void;
  /** Se guardó: la pantalla muestra el aviso y vuelve a cargar. */
  onGuardado(mensaje: string): Promise<void>;
  /** Otra persona cambió el dato: la pantalla muestra el aviso del servidor y vuelve a cargar. */
  onConflicto(mensaje: string): Promise<void>;
}

export function FormularioDeProveedor({ proveedor, onCerrar, onGuardado, onConflicto }: Props) {
  const [b, setB] = useState<Borrador>(() => borradorDe(proveedor));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cambiar = (parcial: Partial<Borrador>) => setB((actual) => ({ ...actual, ...parcial }));

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales = validarProveedor(b);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    try {
      if (proveedor) {
        await editarProveedor(proveedor.proveedorId, {
          ...cuerpoDe(b),
          activo: proveedor.activo,
          version: proveedor.version,
        });
        await onGuardado('Proveedor actualizado.');
      } else {
        await crearProveedor(cuerpoDe(b));
        await onGuardado('Proveedor creado.');
      }
    } catch (causa) {
      const delServidor = erroresPorCampo(causa);
      if (causa instanceof ErrorApi && causa.codigoError === 'NIT_INVALIDO') {
        delServidor.digitoVerificacion = 'El dígito no corresponde a este NIT.';
      }
      if (causa instanceof ErrorApi && causa.codigoError === 'PROVEEDOR_DUPLICADO') {
        delServidor.nit = 'Ya existe un proveedor con este NIT.';
      }
      setErrores(delServidor);
      setError(mensajeDe(causa));
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) await onConflicto(causa.message);
    } finally {
      setEnviando(false);
    }
  }

  const texto = (campo: keyof Borrador) => (props: object) => (
    <input
      {...props}
      className="control"
      value={b[campo]}
      onChange={(e) => cambiar({ [campo]: e.target.value } as Partial<Borrador>)}
    />
  );

  return (
    <Modal
      titulo={proveedor ? `Editar ${proveedor.razonSocial}` : 'Nuevo proveedor'}
      descripcion={
        proveedor
          ? 'Para inactivarlo o reactivarlo use el botón de la fila.'
          : 'El correo es necesario para enviarle órdenes de compra.'
      }
      ancho="ancho"
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <div className={pantalla.rejilla}>
          <Campo
            etiqueta="NIT"
            obligatorio
            error={errores.nit}
            ayuda="Sin dígito de verificación; los puntos se ignoran."
          >
            {texto('nit')}
          </Campo>
          <Campo etiqueta="Dígito de verificación" obligatorio error={errores.digitoVerificacion}>
            {texto('digitoVerificacion')}
          </Campo>
          <Campo etiqueta="Razón social" obligatorio error={errores.razonSocial}>
            {texto('razonSocial')}
          </Campo>
          <Campo etiqueta="Contacto" error={errores.contacto}>
            {texto('contacto')}
          </Campo>
          <Campo etiqueta="Correo" error={errores.email} ayuda="Para enviar órdenes de compra.">
            {texto('email')}
          </Campo>
          <Campo etiqueta="Teléfono" error={errores.telefono}>
            {texto('telefono')}
          </Campo>
          <Campo etiqueta="Dirección" error={errores.direccion}>
            {texto('direccion')}
          </Campo>
          <Campo etiqueta="Ciudad" error={errores.ciudad}>
            {texto('ciudad')}
          </Campo>
          <Campo etiqueta="Días de entrega" error={errores.diasEntrega} ayuda="De 0 a 365.">
            {texto('diasEntrega')}
          </Campo>
        </div>

        {error && (
          <Notice variant="danger" title="No se pudo guardar el proveedor" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar proveedor'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
