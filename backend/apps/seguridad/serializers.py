"""Credenciales de la ruta pública de login (S4: solo correo y contraseña).

``POST /api/v1/auth/token/`` acepta **solo** ``{"email": ..., "password": ...}``.
``username`` deja de ser una credencial pública: el campo heredado de
``simplejwt`` se retira del contrato y cualquier petición que envíe la clave
``username`` en el nivel superior —sola, junto al correo o vacía— se rechaza con
un 400 de validación y no emite tokens. En la base de datos ``username`` sigue
siendo la identidad interna de Django; el cliente nunca la envía.

El correo se resuelve **sin distinguir mayúsculas** y solo cuando identifica a
exactamente una fila guardada. Con una coincidencia única, se inyecta el
``username`` interno y se autentica por el camino de siempre
(``authenticate()`` de Django a través de ``simplejwt``); ese nombre interno no
se devuelve ni se acepta como entrada. Sin coincidencia única —ninguno o varios
registros— **no se autentica a nadie**: se paga un hash de contraseña real sobre
un ``Usuario`` sin guardar, igual que hace ``ModelBackend`` con un usuario
inexistente, y se lanza el mismo fallo genérico de ``simplejwt``
(``no_active_account``) para que el 401 sea idéntico al de una contraseña
incorrecta o una cuenta inactiva. Ni la resolución ni el relleno escriben en la
base de datos.

La emisión de tokens sigue siendo la de ``simplejwt`` (no cambia
``USERNAME_FIELD``, ni el tope de intentos, ni la vida de los tokens).
"""

from collections.abc import Mapping
from typing import Any

from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from apps.usuarios.models import Usuario

MENSAJE_USUARIO_NO_ADMITIDO = "El inicio de sesión acepta solo correo y contraseña."
# Mismo código que usa ``simplejwt`` al rechazar unas credenciales: el envelope
# del 401 no lo publica, pero el fallo es exactamente el mismo objeto.
CODIGO_SIN_CUENTA = "no_active_account"


class CredencialesSerializer(TokenObtainPairSerializer):
    """Credenciales públicas del login: ``email`` y ``password``."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        """Sustituye el campo ``username`` heredado por ``email``.

        ``TokenObtainSerializer.__init__`` declara ``username`` y ``password``;
        aquí se retira el identificador heredado y se declara ``email`` como
        único identificador público y obligatorio. El esquema OpenAPI se genera
        con esta misma declaración, así que publica solo ``email`` y
        ``password`` como requeridos.
        """
        super().__init__(*args, **kwargs)
        self.fields.pop(self.username_field, None)
        self.fields["email"] = serializers.CharField(
            required=True,
            write_only=True,
            help_text=(
                "Correo de la cuenta, sin distinguir mayúsculas. Único "
                "identificador público; también requiere `password`."
            ),
        )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        """Rechaza ``username`` externo y resuelve el correo único antes de autenticar."""
        # El campo se retiró del contrato, así que un ``username`` en el cuerpo
        # se rechaza explícitamente antes de delegar en la autenticación: no se
        # cuela como credencial ni en peticiones mixtas ni vacío.
        if (
            isinstance(self.initial_data, Mapping)
            and self.username_field in self.initial_data
        ):
            raise serializers.ValidationError(
                {self.username_field: [MENSAJE_USUARIO_NO_ADMITIDO]}
            )
        correo = attrs["email"]
        username = self._username_unico(correo)
        if username is None:
            # Sin coincidencia única no se autentica a nadie: se paga el hash
            # de relleno y se falla con el 401 genérico de ``simplejwt``.
            self._pagar_hash_de_relleno(attrs["password"])
            raise AuthenticationFailed(
                self.error_messages["no_active_account"], CODIGO_SIN_CUENTA
            )
        attrs[self.username_field] = username
        attrs.pop("email", None)
        return super().validate(attrs)

    @staticmethod
    def _username_unico(correo: str) -> str | None:
        """``username`` interno de la única fila con ese correo, o ``None``."""
        # Dos filas visibles bastan para saber que la coincidencia no es única.
        nombres = list(
            Usuario.objects.filter(email__iexact=correo).values_list(
                Usuario.USERNAME_FIELD, flat=True
            )[:2]
        )
        return nombres[0] if len(nombres) == 1 else None

    @staticmethod
    def _pagar_hash_de_relleno(clave: str) -> None:
        """Gasta el mismo hash que ``ModelBackend`` con un usuario inexistente.

        ``ModelBackend.authenticate`` hace ``UserModel().set_password(password)``
        cuando no encuentra la cuenta; aquí se hace lo mismo sobre un ``Usuario``
        sin guardar, así el intento con un correo desconocido o ambiguo cuesta lo
        mismo que uno con contraseña incorrecta. No hay ``save()`` ni escritura.
        """
        Usuario().set_password(clave)
