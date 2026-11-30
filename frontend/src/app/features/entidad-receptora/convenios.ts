import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ESTADO_APROBACION } from '../../core/demo';
import type { AprobacionEntidad } from '../../core/demo';
import { cargando } from '../../core/estado-ui';
import { Aviso, Insignia, Tarjeta } from '../../shared/ui';
import type { TipoInsignia } from '../../shared/ui';
import { EntidadReceptoraApi } from './entidad-receptora.api';
import type { FilaEntidad } from './entidad-receptora.model';
import { aEstado, fechaCorta, textoInstrumento } from './entidad-receptora.util';
import { EstadoPantalla } from './ui/estado-pantalla';

/** N2 · Convenios y cartas de compromiso: solo consulta; la gestión está fuera del MVP (proyecto R). */
@Component({
  selector: 'app-convenios',
  imports: [Tarjeta, Insignia, Aviso, EstadoPantalla],
  templateUrl: './convenios.html',
  styleUrl: './pantalla.css',
})
export class Convenios {
  private readonly api = inject(EntidadReceptoraApi);
  protected readonly estado = toSignal(aEstado(this.api.entidades(), (lista) => lista.length === 0), { initialValue: cargando<FilaEntidad[]>() });

  protected readonly fecha = fechaCorta;
  protected readonly textoInstrumento = textoInstrumento;
  protected readonly textoAprobacion = (a: AprobacionEntidad): string => ESTADO_APROBACION[a];
  protected readonly tipoAprobacion = (a: AprobacionEntidad): TipoInsignia => (a === 'aprobado' ? 'ok' : 'warn');
  protected readonly cantidad = (n: number): string => `${n} ${n === 1 ? 'documento' : 'documentos'}`;
}
