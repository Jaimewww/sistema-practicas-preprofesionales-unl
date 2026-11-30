import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { INSTRUMENTOS } from '../../core/demo';
import type { InstrumentoEntidad } from '../../core/demo';
import { cargando } from '../../core/estado-ui';
import { Contador, Insignia, Tarjeta, Vacio } from '../../shared/ui';
import { EntidadReceptoraApi } from './entidad-receptora.api';
import type { FilaEntidad } from './entidad-receptora.model';
import { aEstado, fechaCorta, HOY_TEXTO, textoInstrumento, textoVigencia, tipoVigencia } from './entidad-receptora.util';
import { EstadoPantalla } from './ui/estado-pantalla';

type FiltroVigencia = '' | 'vigente' | 'vencido';

/** N1 · Catálogo de entidades receptoras: consulta con filtros por instrumento, vigencia y prácticas vigentes mínimas. */
@Component({
  selector: 'app-catalogo',
  imports: [FormsModule, RouterLink, Tarjeta, Insignia, Contador, Vacio, EstadoPantalla],
  templateUrl: './catalogo.html',
  styleUrl: './pantalla.css',
})
export class Catalogo {
  private readonly api = inject(EntidadReceptoraApi);
  protected readonly estado = toSignal(aEstado(this.api.entidades(), (lista) => lista.length === 0), { initialValue: cargando<FilaEntidad[]>() });

  protected readonly instrumento = signal<'' | InstrumentoEntidad>('');
  protected readonly vigencia = signal<FiltroVigencia>('');
  protected readonly minimo = signal(0);

  protected readonly instrumentos = Object.entries(INSTRUMENTOS) as [InstrumentoEntidad, string][];
  protected readonly hoy = HOY_TEXTO;
  protected readonly tipoVigencia = tipoVigencia;
  protected readonly textoVigencia = textoVigencia;
  protected readonly textoInstrumento = textoInstrumento;
  protected readonly fecha = fechaCorta;

  /** Las filas que cumplen los tres filtros (los vacíos no filtran). */
  protected readonly visibles = computed(() => {
    const e = this.estado();
    if (e.tipo !== 'exito') return [];
    const vigencia = this.vigencia();
    return e.datos.filter(
      (f) =>
        (!this.instrumento() || f.entidad.instrumento === this.instrumento()) &&
        (!vigencia || (vigencia === 'vigente') === f.vigente) &&
        f.practicasVigentes >= (this.minimo() ?? 0),
    );
  });

  protected valor(evento: Event): string {
    return (evento.target as HTMLSelectElement).value;
  }

  protected limpiar(): void {
    this.instrumento.set('');
    this.vigencia.set('');
    this.minimo.set(0);
  }
}
