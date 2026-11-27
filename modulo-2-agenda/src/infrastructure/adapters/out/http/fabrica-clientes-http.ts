// Feature BASE
// Crea (una vez por módulo destino) los clientes HTTP declarados en `clientesRest` de
// modulo.config.ts, con la URL y el timeout de las variables de entorno. Las features de tipo
// cliente piden uno con `fabrica.para('PACIENTES')` y lo envuelven en su puerto.
import { HttpService } from '@nestjs/axios';
import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ContextoPeticionService } from '../../in/http/contexto/contexto-peticion.service';
import { ENTORNO, type Entorno } from '../../../config/entorno';
import { MODULO } from '../../../config/modulo.config';
import type { ConfiguracionModulo } from '../../../config/modulo.config.tipos';
import { CONFIGURACION_MODULO } from '../messaging/outbox.repository';
import { ClienteHttpBase } from './cliente-http-base';

@Injectable()
export class FabricaClientesHttp implements OnModuleDestroy {
  private readonly clientes = new Map<string, ClienteHttpBase>();

  constructor(
    private readonly http: HttpService,
    private readonly contexto: ContextoPeticionService,
    @Inject(ENTORNO) private readonly entorno: Entorno,
    @Inject(CONFIGURACION_MODULO) private readonly modulo: ConfiguracionModulo = MODULO,
  ) {}

  /** Cliente hacia el módulo cuyo `prefijoEnv` es `prefijo` (`PLATAFORMA`, `PACIENTES`, ...). */
  para(prefijo: string): ClienteHttpBase {
    const existente = this.clientes.get(prefijo);
    if (existente) return existente;

    const config = this.modulo.clientesRest.find((c) => c.prefijoEnv === prefijo);
    const env = this.entorno.clientes.find((c) => c.prefijoEnv === prefijo);
    if (!config || !env) {
      throw new Error(
        `El servicio ${this.modulo.servicio} no declara un cliente REST hacia ${prefijo}`,
      );
    }
    const cliente = new ClienteHttpBase(this.http, this.contexto, {
      baseUrl: env.baseUrl,
      timeoutMs: env.timeoutMs,
      codigoNoDisponible: config.codigoNoDisponible,
      moduloCliente: this.modulo.codigoOrigen,
    });
    this.clientes.set(prefijo, cliente);
    return cliente;
  }

  onModuleDestroy(): void {
    for (const cliente of this.clientes.values()) cliente.cerrar();
  }
}
