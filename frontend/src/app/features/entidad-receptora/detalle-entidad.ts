import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { horasValidadas } from '../../core/demo';
import { cargando } from '../../core/estado-ui';
import { Aviso, Insignia, Tarjeta, Vacio } from '../../shared/ui';
import { EntidadReceptoraApi } from './entidad-receptora.api';
import type { FilaEntidad } from './entidad-receptora.model';
import {
  aEstado,
  estadoPorEntidad,
  fechaCorta,
  HOY_TEXTO,
  instrumentoConReferencia,
  nombreCorto,
  textoCantidadPracticas,
  textoEstadoPractica,
  textoPractica,
  textoVigencia,
  tipoEstadoPractica,
  tipoVigencia,
} from './entidad-receptora.util';
import { EstadoPantalla } from './ui/estado-pantalla';

/** N1 · Detalle de la entidad (`?e=`): datos del instrumento y prácticas vigentes, en solo lectura. */
@Component({
  selector: 'app-detalle-entidad',
  imports: [RouterLink, Tarjeta, Insignia, Aviso, Vacio, EstadoPantalla],
  templateUrl: './detalle-entidad.html',
  styleUrl: './pantalla.css',
})
export class DetalleEntidadPantalla {
  private readonly api = inject(EntidadReceptoraApi);
  protected readonly estado = estadoPorEntidad((id) => this.api.entidad(id));
  protected readonly catalogo = toSignal(aEstado(this.api.entidades()), { initialValue: cargando<FilaEntidad[]>() });

  protected readonly hoy = HOY_TEXTO;
  protected readonly fecha = fechaCorta;
  protected readonly nombreCorto = nombreCorto;
  protected readonly instrumento = instrumentoConReferencia;
  protected readonly textoVigencia = textoVigencia;
  protected readonly tipoVigencia = tipoVigencia;
  protected readonly textoPractica = textoPractica;
  protected readonly textoEstado = textoEstadoPractica;
  protected readonly tipoEstado = tipoEstadoPractica;
  protected readonly cantidad = textoCantidadPracticas;
  protected readonly validadas = horasValidadas;
}
