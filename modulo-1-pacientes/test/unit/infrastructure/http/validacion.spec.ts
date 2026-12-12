// Feature BASE
import 'reflect-metadata';
import type { ArgumentMetadata } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { DatosInvalidosError } from '../../../../src/domain/errors/error-dominio';
import { ConsultaPaginadaDto } from '../../../../src/infrastructure/adapters/in/http/validacion/paginacion.dto';
import {
  aplanarErroresDeValidacion,
  crearPipeValidacion,
} from '../../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import {
  EsCantidadTexto,
  EsImporteTexto,
  EsPorcentajeTexto,
} from '../../../../src/infrastructure/adapters/in/http/validacion/validadores-decimal';
import { validate } from 'class-validator';

class LineaDto {
  @EsImporteTexto() precio!: string;
  @EsCantidadTexto() cantidad!: string;
  @EsPorcentajeTexto() descuento!: string;
}

class ComprobanteDto {
  @IsString() nombre!: string;
  @ValidateNested({ each: true }) @Type(() => LineaDto) lineas!: LineaDto[];
}

describe('validación de entrada', () => {
  it('el pipe vuelve los errores en DATOS_INVALIDOS con campo anidado y problema', async () => {
    const pipe = crearPipeValidacion();
    try {
      await pipe.transform(
        { nombre: 5, lineas: [{ precio: '10.001', cantidad: '0', descuento: '101' }] },
        { type: 'body', metatype: ComprobanteDto },
      );
      fail('debía lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(DatosInvalidosError);
      const campos = (error as DatosInvalidosError).detalles!.map((d) => d.campo);
      expect(campos).toEqual(
        expect.arrayContaining([
          'nombre',
          'lineas.0.precio',
          'lineas.0.cantidad',
          'lineas.0.descuento',
        ]),
      );
    }
  });

  it('rechaza propiedades que el DTO no declara (forbidNonWhitelisted)', async () => {
    const pipe = crearPipeValidacion();
    await expect(
      pipe.transform(
        { nombre: 'x', lineas: [], extra: 1 },
        { type: 'body', metatype: ComprobanteDto },
      ),
    ).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'extra', problema: expect.any(String) }],
    });
  });

  it.each<{ nombre: string; valor: unknown; metadata: ArgumentMetadata; campo: string }>([
    {
      nombre: 'el cuerpo',
      valor: { nombre: 'Luna\u0000', lineas: [] },
      metadata: { type: 'body', metatype: ComprobanteDto },
      campo: 'nombre',
    },
    {
      nombre: 'un arreglo anidado',
      valor: { lineas: [{ nombre: '\u0000Luna' }] },
      metadata: { type: 'body' },
      campo: 'lineas.0.nombre',
    },
    {
      nombre: 'la consulta',
      valor: { buscar: 'Lu\u0000na' },
      metadata: { type: 'query' },
      campo: 'buscar',
    },
    {
      nombre: 'un parámetro de ruta',
      valor: 'Luna\u0000',
      metadata: { type: 'param', data: 'mascota', metatype: String },
      campo: 'mascota',
    },
  ])('rechaza el carácter nulo en $nombre', async ({ valor, metadata, campo }) => {
    await expect(crearPipeValidacion().transform(valor, metadata)).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [{ campo, problema: 'No puede contener el carácter nulo.' }],
    });
  });

  it('devuelve un detalle por campo, aunque un campo contenga varios caracteres nulos', async () => {
    await expect(
      crearPipeValidacion().transform(
        { lineas: ['\u0000\u0000', 'Luna', { nombre: 'Sol\u0000' }] },
        { type: 'body' },
      ),
    ).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [
        { campo: 'lineas.0', problema: 'No puede contener el carácter nulo.' },
        { campo: 'lineas.2.nombre', problema: 'No puede contener el carácter nulo.' },
      ],
    });
  });

  it('acepta saltos de línea, tabuladores y retornos de carro', async () => {
    const valor = { nombre: 'linea 1\nlinea 2\tfin', lineas: [] };
    const pipe = crearPipeValidacion();
    await expect(
      pipe.transform(valor, { type: 'body', metatype: ComprobanteDto }),
    ).resolves.toMatchObject(valor);
    await expect(pipe.transform('linea 1\rlinea 2', { type: 'query' })).resolves.toBe(
      'linea 1\rlinea 2',
    );
  });

  it('deja intacto el valor de un decorador propio', async () => {
    const valor = { nombre: 'Luna\u0000', lineas: [] };
    await expect(
      crearPipeValidacion().transform(valor, { type: 'custom', metatype: ComprobanteDto }),
    ).resolves.toBe(valor);
  });

  it('acepta decimales válidos en texto', async () => {
    const r = await validate(
      plainToInstance(LineaDto, { precio: '60000.00', cantidad: '1.5', descuento: '10' }),
    );
    expect(r).toHaveLength(0);
  });

  it('rechaza números JSON en campos de dinero', async () => {
    const r = await validate(
      plainToInstance(LineaDto, { precio: 60000, cantidad: 1, descuento: 10 }),
    );
    expect(
      aplanarErroresDeValidacion(r)
        .map((d) => d.campo)
        .sort(),
    ).toEqual(['cantidad', 'descuento', 'precio']);
  });

  it('ConsultaPaginadaDto convierte la query a números y aplica los valores por defecto', async () => {
    const pipe = crearPipeValidacion();
    const dto = (await pipe.transform(
      { pagina: '2' },
      { type: 'query', metatype: ConsultaPaginadaDto },
    )) as ConsultaPaginadaDto;
    expect(dto).toMatchObject({ pagina: 2, tamanoPagina: 20 });
    const sinNada = (await pipe.transform(
      {},
      { type: 'query', metatype: ConsultaPaginadaDto },
    )) as ConsultaPaginadaDto;
    expect(sinNada).toMatchObject({ pagina: 1, tamanoPagina: 20 });
  });

  it.each([{ pagina: '0' }, { tamanoPagina: '101' }, { pagina: 'x' }, { tamanoPagina: '2.5' }])(
    'ConsultaPaginadaDto rechaza %j',
    async (query) => {
      await expect(
        crearPipeValidacion().transform(query, { type: 'query', metatype: ConsultaPaginadaDto }),
      ).rejects.toBeInstanceOf(DatosInvalidosError);
    },
  );
});
