// Feature M2-002
import { useState, type FormEvent } from 'react';
import { ErrorApi } from '../../api/http';
import type {
  AreaJaula,
  CategoriaImpuesto,
  DatosJaula,
  JaulaAdministrativa,
  TamanoJaula,
} from '../../api/jaulas';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { esDecimalValido } from '../../lib/importes';
import { AREAS, CATEGORIAS, TAMANOS } from './etiquetas-jaulas';

const NUEVA_JAULA: DatosJaula = {
  codigo: '',
  area: 'GENERAL',
  tamanoMaximo: 'GRANDE',
  tarifaNoche: '',
  categoriaImpuesto: 'GENERAL',
};
const PATRON_CODIGO = /^[A-Z0-9-]{2,10}$/;

interface Props {
  jaula?: JaulaAdministrativa;
  sede: string;
  ocupado: boolean;
  error: Error | null;
  alCerrar(): void;
  alGuardar(datos: DatosJaula): void;
}

function opciones(etiquetas: Record<string, string>) {
  return Object.entries(etiquetas).map(([valor, etiqueta]) => (
    <option value={valor} key={valor}>
      {etiqueta}
    </option>
  ));
}

const opcionesArea = opciones(AREAS);
const opcionesTamano = opciones(TAMANOS);
const opcionesCategoria = opciones(CATEGORIAS);

export function EditarJaulaModal({ jaula, sede, ocupado, error, alCerrar, alGuardar }: Props) {
  const [datos, setDatos] = useState<DatosJaula>(jaula ?? NUEVA_JAULA);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const campos = erroresPorCampo(error);
  if (error instanceof ErrorApi && error.codigoError === 'TARIFA_INVALIDA') {
    campos.tarifaNoche = error.message;
  }

  function cambiar<K extends keyof DatosJaula>(campo: K, valor: DatosJaula[K]) {
    setDatos((actual) => ({ ...actual, [campo]: valor }));
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const tarifaNoche = datos.tarifaNoche.trim();
    const detalles: Record<string, string> = {};
    if (!PATRON_CODIGO.test(datos.codigo))
      detalles.codigo = 'Use de 2 a 10 letras mayúsculas, dígitos o guiones.';
    if (!esDecimalValido(tarifaNoche))
      detalles.tarifaNoche = 'Escriba un importe desde cero y con máximo dos decimales.';
    setErrores(detalles);
    if (Object.keys(detalles).length > 0) return;
    const { codigo, area, tamanoMaximo, categoriaImpuesto } = datos;
    alGuardar({ codigo, area, tamanoMaximo, tarifaNoche, categoriaImpuesto });
  }

  return (
    <Modal
      titulo={jaula ? `Editar jaula ${jaula.codigo}` : 'Nueva jaula'}
      descripcion={sede}
      onCerrar={ocupado ? undefined : alCerrar}
      acciones={
        <>
          <Button variant="secondary" disabled={ocupado} onClick={alCerrar}>
            Cancelar
          </Button>
          <Button type="submit" form="formulario-jaula" disabled={ocupado}>
            {ocupado ? 'Guardando…' : 'Guardar jaula'}
          </Button>
        </>
      }
    >
      <form id="formulario-jaula" className={pantalla.formulario} onSubmit={enviar} noValidate>
        {error ? <Notice variant="danger" title={error.message} /> : null}
        <div className={pantalla.rejilla}>
          <Campo etiqueta="Código" obligatorio error={errores.codigo ?? campos.codigo}>
            {(control) => (
              <input
                {...control}
                value={datos.codigo}
                maxLength={10}
                required
                disabled={ocupado}
                onChange={(e) => cambiar('codigo', e.target.value.toUpperCase())}
              />
            )}
          </Campo>
          <Campo etiqueta="Área" obligatorio error={campos.area}>
            {(control) => (
              <select
                {...control}
                value={datos.area}
                disabled={ocupado || jaula?.ocupada}
                onChange={(e) => cambiar('area', e.target.value as AreaJaula)}
              >
                {opcionesArea}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Tamaño máximo" obligatorio error={campos.tamanoMaximo}>
            {(control) => (
              <select
                {...control}
                value={datos.tamanoMaximo}
                disabled={ocupado || jaula?.ocupada}
                onChange={(e) => cambiar('tamanoMaximo', e.target.value as TamanoJaula)}
              >
                {opcionesTamano}
              </select>
            )}
          </Campo>
          <Campo
            etiqueta="Tarifa por noche (COP)"
            obligatorio
            error={errores.tarifaNoche ?? campos.tarifaNoche}
          >
            {(control) => (
              <input
                {...control}
                inputMode="decimal"
                value={datos.tarifaNoche}
                required
                disabled={ocupado}
                onChange={(e) => cambiar('tarifaNoche', e.target.value.replace(',', '.'))}
              />
            )}
          </Campo>
          <Campo etiqueta="Categoría de impuesto" obligatorio error={campos.categoriaImpuesto}>
            {(control) => (
              <select
                {...control}
                value={datos.categoriaImpuesto}
                disabled={ocupado}
                onChange={(e) => cambiar('categoriaImpuesto', e.target.value as CategoriaImpuesto)}
              >
                {opcionesCategoria}
              </select>
            )}
          </Campo>
        </div>
      </form>
    </Modal>
  );
}
