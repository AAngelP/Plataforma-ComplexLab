#!/usr/bin/env python3
"""
construir.py — genera las vistas de teoría (vistas/tema-*.html).

Las fuentes están en herramientas/teoria/fuentes/ y son HTML normal
donde las fórmulas se escriben en un subconjunto de LaTeX:

    $ ... $     fórmula en línea
    $$ ... $$   fórmula centrada (bloque)

El script convierte cada fórmula a MathML, que el navegador dibuja
sin bibliotecas externas, y escribe el resultado en vistas/.

Uso (desde la raíz del proyecto, solo necesita Python 3):

    python3 herramientas/teoria/construir.py

Comandos admitidos dentro de las fórmulas:
    \\frac{a}{b}  \\sqrt{x}  \\sqrt[n]{x}  x^{2}  x_{0}  \\bar{z}
    \\text{...}  \\mathbb{C}  \\left( \\right)  \\begin{cases} ... \\end{cases}
    \\oint \\int \\sum \\lim  (con _ y ^ como límites)
    \\hl{...} \\ok{...} \\mal{...}   (resaltado azul / verde / rojo)
    \\boxed{...}  letras griegas, operadores (\\cdot \\le \\to \\Rightarrow ...)
    nombres de función: \\sen \\cos \\Log \\Res \\Arg \\ln \\exp \\Re \\Im
"""
import html
import pathlib
import re
import sys

RAIZ = pathlib.Path(__file__).resolve().parents[2]
FUENTES = pathlib.Path(__file__).resolve().parent / "fuentes"
DESTINO = RAIZ / "vistas"

SIMBOLOS = {
    # griegas
    "alpha": "α", "beta": "β", "gamma": "γ", "delta": "δ", "Delta": "Δ", "epsilon": "ε",
    "theta": "θ", "lambda": "λ", "mu": "μ", "pi": "π", "rho": "ρ", "sigma": "σ",
    "phi": "φ", "varphi": "φ", "omega": "ω", "Omega": "Ω",
}
OPERADORES = {
    "cdot": "·", "times": "×", "le": "≤", "leq": "≤", "ge": "≥", "geq": "≥",
    "neq": "≠", "ne": "≠", "to": "→", "rightarrow": "→", "Rightarrow": "⇒",
    "Longrightarrow": "⟹", "iff": "⟺", "approx": "≈", "in": "∈", "notin": "∉",
    "pm": "±", "mp": "∓", "infty": "∞", "partial": "∂", "nabla": "∇",
    "ldots": "…", "cdots": "⋯", "circ": "∘", "equiv": "≡", "checkmark": "✓",
    "mid": "|", "lt": "<", "gt": ">", "subset": "⊂", "cap": "∩", "cup": "∪",
}
# ∞, ∂, ∇ se escriben como identificadores, no como operadores.
IDENTIFICADORES_OP = {"infty", "partial", "nabla", "checkmark"}
FUNCIONES = {"sen", "cos", "tan", "arctan", "Log", "log", "ln", "exp", "Res", "Arg", "arg",
             "Re", "Im", "senh", "cosh", "max", "min"}
GRANDES = {"oint": "∮", "int": "∫", "sum": "∑", "prod": "∏"}
ESPACIOS = {",": "0.17em", ";": "0.28em", ":": "0.22em", "quad": "1em", "qquad": "2em", " ": "0.25em"}
BB = {"C": "ℂ", "R": "ℝ", "Z": "ℤ", "N": "ℕ", "Q": "ℚ"}


class ErrorFormula(Exception):
    pass


def tokenizar(texto):
    tokens = []
    i = 0
    while i < len(texto):
        c = texto[i]
        if c.isspace():
            i += 1
        elif c == "\\":
            m = re.match(r"\\([A-Za-z]+|.)", texto[i:])
            nombre = m.group(1)
            i += len(m.group(0))
            if nombre in ("text", "mathrm", "mathbb", "begin", "end") and texto[i:i + 1] == "{":
                fin = texto.index("}", i)
                tokens.append(("crudo", (nombre, texto[i + 1:fin])))
                i = fin + 1
            else:
                tokens.append(("cmd", nombre))
        elif c.isdigit() or (c == "." and i + 1 < len(texto) and texto[i + 1].isdigit()):
            m = re.match(r"[0-9]*\.?[0-9]+", texto[i:])
            tokens.append(("num", m.group(0)))
            i += len(m.group(0))
        elif c in "{}^_&":
            tokens.append((c, c))
            i += 1
        elif c.isalpha():
            tokens.append(("letra", c))
            i += 1
        else:
            tokens.append(("op", c))
            i += 1
    return tokens


class Analizador:
    def __init__(self, texto):
        self.texto = texto
        self.tokens = tokenizar(texto)
        self.p = 0

    def ver(self):
        return self.tokens[self.p] if self.p < len(self.tokens) else (None, None)

    def tomar(self, tipo=None):
        tk = self.ver()
        if tk[0] is None or (tipo and tk[0] != tipo):
            raise ErrorFormula(f"Se esperaba {tipo} en: {self.texto}")
        self.p += 1
        return tk

    def lista(self, fin=None):
        """Lee elementos hasta '}' / fin de texto / un comando de cierre."""
        partes = []
        while True:
            tk = self.ver()
            if tk[0] is None or tk[0] == "}" or tk[0] == "&":
                break
            if tk == ("cmd", "\\") or tk == ("cmd", "right") or (tk[0] == "crudo" and tk[1][0] == "end"):
                break
            if tk[0] == "op" and tk[1] in "+-" and self.es_prefijo(partes):
                self.tomar()
                partes.append(f'<mo form="prefix">{"−" if tk[1] == "-" else "+"}</mo>')
                continue
            partes.append(self.con_indices())
        return "".join(partes)

    @staticmethod
    def es_prefijo(partes):
        """Un signo es de prefijo (sin espacios) al inicio o tras otro operador."""
        if not partes:
            return True
        previo = partes[-1]
        if not previo.startswith("<mo"):
            return False
        cierre = re.search(r">([^<]*)</mo>$", previo)
        if cierre and cierre.group(1) == "|":
            # Barra de apertura (número impar de barras hasta aquí): «|-1|».
            barras = sum(1 for p in partes if re.search(r">\|</mo>$", p))
            return barras % 2 == 1
        return not (cierre and cierre.group(1) in (")", "]", "′", "&#x2061;"))

    def grupo(self):
        """{...} o un solo elemento."""
        if self.ver()[0] == "{":
            self.tomar("{")
            contenido = self.lista()
            self.tomar("}")
            return f"<mrow>{contenido}</mrow>"
        return self.elemento()

    def con_indices(self):
        tk = self.ver()
        # operadores grandes y lim: índices debajo/encima
        if tk[0] == "cmd" and (tk[1] in GRANDES or tk[1] == "lim"):
            self.tomar()
            if tk[1] == "lim":
                base = '<mo movablelimits="false">lim</mo>'
            else:
                base = f'<mo largeop="true" movablelimits="false">{GRANDES[tk[1]]}</mo>'
            sub = sup = None
            while self.ver()[0] in ("_", "^"):
                cual = self.tomar()[0]
                if cual == "_":
                    sub = self.grupo()
                else:
                    sup = self.grupo()
            if tk[1] in ("oint", "int"):
                if sub and sup:
                    return f"<msubsup>{base}{sub}{sup}</msubsup>"
                if sub:
                    return f"<msub>{base}{sub}</msub>"
                if sup:
                    return f"<msup>{base}{sup}</msup>"
                return base
            if sub and sup:
                return f"<munderover>{base}{sub}{sup}</munderover>"
            if sub:
                return f"<munder>{base}{sub}</munder>"
            return base

        base = self.elemento()
        sub = sup = None
        while self.ver()[0] in ("_", "^"):
            cual = self.tomar()[0]
            if cual == "_":
                sub = self.grupo()
            else:
                sup = self.grupo()
        if sub and sup:
            return f"<msubsup>{base}{sub}{sup}</msubsup>"
        if sub:
            return f"<msub>{base}{sub}</msub>"
        if sup:
            return f"<msup>{base}{sup}</msup>"
        return base

    def elemento(self):
        tipo, valor = self.tomar()
        if tipo == "num":
            return f"<mn>{valor}</mn>"
        if tipo == "letra":
            return f"<mi>{valor}</mi>"
        if tipo == "{":
            contenido = self.lista()
            self.tomar("}")
            return f"<mrow>{contenido}</mrow>"
        if tipo == "op":
            if valor == "'":
                return "<mo>′</mo>"
            if valor == "|":
                return '<mo stretchy="false" lspace="0" rspace="0">|</mo>'
            if valor in "()[]":
                return f'<mo stretchy="false">{html.escape(valor)}</mo>'
            if valor == "-":
                return "<mo>−</mo>"
            if valor == "/":
                return '<mo lspace="0.05em" rspace="0.05em">/</mo>'
            return f"<mo>{html.escape(valor)}</mo>"
        if tipo == "cmd":
            return self.comando(valor)
        if tipo == "crudo":
            return self.crudo(*valor)
        raise ErrorFormula(f"Símbolo inesperado {valor!r} en: {self.texto}")

    def comando(self, nombre):
        if nombre in SIMBOLOS:
            return f"<mi>{SIMBOLOS[nombre]}</mi>"
        if nombre in OPERADORES:
            simbolo = OPERADORES[nombre]
            if nombre in IDENTIFICADORES_OP:
                return f'<mi mathvariant="normal">{simbolo}</mi>'
            return f"<mo>{html.escape(simbolo)}</mo>"
        if nombre in FUNCIONES:
            # Espacio fino entre el nombre y su argumento, salvo si sigue un paréntesis.
            siguiente = self.ver()
            espacio = "" if siguiente in (("op", "("), ("op", "["), ("cmd", "left"), ("^", "^"), ("_", "_")) \
                else '<mspace width="0.17em"/>'
            return f'<mi mathvariant="normal">{nombre}</mi><mo>&#x2061;</mo>{espacio}'
        if nombre in ("big", "Big", "bigg", "Bigg"):
            return ""  # el paréntesis que sigue se dibuja normal
        if nombre in ESPACIOS:
            return f'<mspace width="{ESPACIOS[nombre]}"/>'
        if nombre in ("{", "}"):
            return f"<mo>{nombre}</mo>"
        if nombre in ("frac", "dfrac"):
            num, den = self.grupo(), self.grupo()
            return f"<mfrac>{num}{den}</mfrac>"
        if nombre == "sqrt":
            if self.ver() == ("op", "["):
                self.tomar()
                indice = []
                while self.ver() != ("op", "]"):
                    indice.append(self.con_indices())
                self.tomar()
                return f"<mroot>{self.grupo()}<mrow>{''.join(indice)}</mrow></mroot>"
            return f"<msqrt>{self.grupo()}</msqrt>"
        if nombre in ("bar", "overline"):
            return f'<mover accent="true">{self.grupo()}<mo>‾</mo></mover>'
        if nombre in ("hl", "ok", "mal"):
            return f'<mrow class="m-{nombre}">{self.grupo()}</mrow>'
        if nombre == "boxed":
            return f'<menclose notation="box" class="m-caja">{self.grupo()}</menclose>'
        if nombre == "left":
            abre = self.delimitador()
            contenido = self.lista()
            self.tomar("cmd")  # \right
            cierra = self.delimitador()
            return f"<mrow>{abre}{contenido}{cierra}</mrow>"
        raise ErrorFormula(f"Comando no admitido \\{nombre} en: {self.texto}")

    def crudo(self, nombre, contenido):
        if nombre == "text":
            # Los espacios de los bordes se pierden en <mtext>: se usan no separables.
            texto = re.sub(r"^ +| +$", lambda m: "\u00a0" * len(m.group(0)), contenido)
            return f"<mtext>{html.escape(texto)}</mtext>"
        if nombre == "mathrm":
            return f'<mi mathvariant="normal">{html.escape(contenido)}</mi>'
        if nombre == "mathbb":
            return f'<mi mathvariant="normal">{BB.get(contenido.strip(), contenido)}</mi>'
        if nombre == "begin" and contenido == "cases":
            filas = []
            while True:
                celdas = [self.lista()]
                while self.ver()[0] == "&":
                    self.tomar("&")
                    celdas.append(self.lista())
                filas.append("<mtr>" + "".join(
                    f'<mtd columnalign="left">{c}</mtd>' for c in celdas) + "</mtr>")
                if self.ver() == ("cmd", "\\"):
                    self.tomar()
                    continue
                self.tomar("crudo")  # \end{cases}
                break
            return ('<mrow><mo>{</mo><mtable columnspacing="1.2em" rowspacing="0.5em">'
                    + "".join(filas) + "</mtable></mrow>")
        raise ErrorFormula(f"No admitido: \\{nombre}{{{contenido}}} en: {self.texto}")

    def delimitador(self):
        tipo, valor = self.tomar()
        if tipo == "op" and valor == ".":
            return ""
        if tipo == "cmd" and valor in ("{", "}"):
            return f"<mo>{valor}</mo>"
        if tipo == "cmd" and valor in ("lvert", "rvert"):
            return "<mo>|</mo>"
        return f"<mo>{html.escape(valor)}</mo>"

    def todo(self):
        resultado = self.lista()
        if self.p != len(self.tokens):
            raise ErrorFormula(f"Sobran símbolos ({self.ver()}) en: {self.texto}")
        return resultado


def a_mathml(latex, bloque):
    cuerpo = Analizador(latex).todo()
    atributos = ' display="block"' if bloque else ""
    return f"<math{atributos}>{cuerpo}</math>"


def convertir(texto):
    # Fórmulas en bloque primero, luego en línea.
    texto = re.sub(r"\$\$(.+?)\$\$", lambda m: a_mathml(html.unescape(m.group(1)), True), texto, flags=re.S)
    texto = re.sub(r"\$(.+?)\$", lambda m: a_mathml(html.unescape(m.group(1)), False), texto, flags=re.S)
    return texto


AVISO = ("<!-- Archivo generado por herramientas/teoria/construir.py a partir de "
         "herramientas/teoria/fuentes/{nombre}. Edita la fuente y vuelve a construir. -->\n")


def main():
    archivos = sorted(FUENTES.glob("tema-*.html"))
    if not archivos:
        print("No hay fuentes en", FUENTES)
        return 1
    for fuente in archivos:
        try:
            salida = convertir(fuente.read_text(encoding="utf-8"))
        except ErrorFormula as e:
            print(f"✗ {fuente.name}: {e}")
            return 1
        (DESTINO / fuente.name).write_text(AVISO.format(nombre=fuente.name) + salida, encoding="utf-8")
        print(f"✓ vistas/{fuente.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
