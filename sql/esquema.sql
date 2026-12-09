-- =========================================================
-- ComplexLab · Prototipo 3 · Esquema PostgreSQL (Neon)
-- Ejecutar completo en Neon > SQL Editor. Es idempotente:
-- puede ejecutarse otra vez sin borrar datos.
-- =========================================================

-- Cuentas activas (solo se crean después de verificar el correo).
CREATE TABLE IF NOT EXISTS usuario (
    id              SERIAL PRIMARY KEY,
    nombre          VARCHAR(30)  NOT NULL,
    correo_cifrado  TEXT         NOT NULL,             -- AES-256-GCM (base64)
    correo_huella   CHAR(64)     NOT NULL UNIQUE,      -- HMAC-SHA256 del correo en minúsculas
    password_hash   CHAR(128)    NOT NULL,             -- scrypt, 64 bytes en hex
    password_sal    CHAR(32)     NOT NULL,             -- 16 bytes en hex
    creado_en       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT usuario_nombre_formato CHECK (nombre ~ '^[A-Za-z0-9_.-]{3,30}$')
);

-- El nombre de usuario es único sin distinguir mayúsculas.
CREATE UNIQUE INDEX IF NOT EXISTS usuario_nombre_unico ON usuario (lower(nombre));

-- Registros que esperan la verificación del correo (RN: no pasan a usuario hasta verificar).
CREATE TABLE IF NOT EXISTS registro_pendiente (
    id              UUID         PRIMARY KEY,
    nombre          VARCHAR(30)  NOT NULL,
    correo_cifrado  TEXT         NOT NULL,
    correo_huella   CHAR(64)     NOT NULL,
    password_hash   CHAR(128)    NOT NULL,
    password_sal    CHAR(32)     NOT NULL,
    creado_en       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expira_en       TIMESTAMPTZ  NOT NULL
);

CREATE INDEX IF NOT EXISTS registro_pendiente_expira ON registro_pendiente (expira_en);

-- Códigos de un solo uso; solo se guarda su huella.
CREATE TABLE IF NOT EXISTS codigo_verificacion (
    id                     SERIAL PRIMARY KEY,
    registro_pendiente_id  UUID        NOT NULL REFERENCES registro_pendiente(id) ON DELETE CASCADE,
    codigo_huella          CHAR(64)    NOT NULL,
    expira_en              TIMESTAMPTZ NOT NULL,
    usado                  BOOLEAN     NOT NULL DEFAULT false,
    intentos               SMALLINT    NOT NULL DEFAULT 0,
    creado_en              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS codigo_verificacion_pendiente
    ON codigo_verificacion (registro_pendiente_id, creado_en DESC);

-- Historial de exámenes. Cada intento se guarda una sola vez (intento_id).
CREATE TABLE IF NOT EXISTS progreso (
    id          SERIAL PRIMARY KEY,
    usuario_id  INTEGER     NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
    intento_id  UUID        NOT NULL,
    modulo      VARCHAR(20) NOT NULL,
    puntuacion  SMALLINT    NOT NULL,
    total       SMALLINT    NOT NULL,
    fecha       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT progreso_intento_unico UNIQUE (usuario_id, intento_id),
    CONSTRAINT progreso_rango CHECK (total > 0 AND puntuacion BETWEEN 0 AND total)
);

CREATE INDEX IF NOT EXISTS progreso_usuario_fecha ON progreso (usuario_id, fecha DESC);
