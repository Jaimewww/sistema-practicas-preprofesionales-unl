"""DTO del historial persistido de una práctica (RF-10)."""

from rest_framework import serializers

from apps.auditoria.models import HistorialEstado


class HistorialEstadoSerializer(serializers.Serializer):
    """Un evento leído, sin convertirlo en una transición nueva."""

    estado_anterior = serializers.CharField(allow_null=True)
    estado_anterior_display = serializers.SerializerMethodField()
    estado_nuevo = serializers.CharField()
    estado_nuevo_display = serializers.SerializerMethodField()
    autor = serializers.SerializerMethodField()
    fecha = serializers.DateTimeField()
    motivo = serializers.CharField(allow_blank=True)

    def get_autor(self, evento: HistorialEstado) -> str:
        return evento.autor.nombre

    def get_estado_anterior_display(self, evento: HistorialEstado) -> str:
        if evento.estado_anterior is None:
            return ""
        return evento.get_estado_anterior_display()

    def get_estado_nuevo_display(self, evento: HistorialEstado) -> str:
        return evento.get_estado_nuevo_display()
