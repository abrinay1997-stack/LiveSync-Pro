# Ronda 5B (2026-10-20): cotejo del STI de LiveSync Pro con una implementación de
# referencia PUBLICADA e independiente: pyrato 1.1.0 (pyfar, PyPI), módulo
# pyrato/parameters.py, funciones `_sti_calc` (α/β, TI, recorte ±15 dB, Σα·MTI − Σβ·√…)
# y `_ambient_noise_correction` (I_k = voz + ruido, umbral de recepción, enmascaramiento),
# que citan IEC 60268-16:2020 (ed. 5; tablas α/β de voz masculina, umbral y amdB
# iguales que la ed. 4).
#
# Uso (pyrato NO se importa entero: necesita pyfar; se extraen solo esas dos funciones
# con `ast`, que dependen solo de numpy):
#   python3 -m pip download pyrato==1.1.0 --no-deps -d /tmp/pyrato   # o curl desde PyPI
#   (descomprimir el .whl) → python3 -I ronda5b_sti_pyrato.py <ruta>/pyrato/parameters.py
#
# Casos: matrices de MTF (7 × 14) construidas con la forma cerrada de campo directo +
# reverberante exponencial (Houtgast & Steeneken, JASA 77(3), 1985; Schroeder, Acustica
# 49, 1981):  m = |q + 1/(1 + j·2πF·T/13.8)| / (1 + q) · [1 + 10^(−SNR/10)]⁻¹
import ast
import math
import sys

import numpy as np

src_path = sys.argv[1]
tree = ast.parse(open(src_path, encoding="utf-8").read())
wanted = {"_sti_calc", "_ambient_noise_correction"}
mod = ast.Module(body=[n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in wanted],
                 type_ignores=[])
ns = {"np": np}
exec(compile(mod, src_path, "exec"), ns)
sti_calc = ns["_sti_calc"]
anc_published = ns["_ambient_noise_correction"]

F = np.array([0.63, 0.8, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10, 12.5])
SPEC = np.array([2.9, 2.9, -0.8, -6.8, -12.8, -18.8, -24.8])  # voz masculina, ed. 4
THR = np.array([46, 27, 12, 6.5, 7.5, 8, 12])


def mtf_matrix(T, q, snr):
    T = np.broadcast_to(np.asarray(T, float), (7,))
    q = np.broadcast_to(np.asarray(q, float), (7,))
    snr = np.broadcast_to(np.asarray(snr, float), (7,))
    m = np.ones((7, 14))
    for k in range(7):
        if T[k] > 0 and math.isfinite(q[k]):
            x = 2 * np.pi * F * T[k] / 13.8
            m[k] = np.abs(q[k] + 1 / (1 + 1j * x)) / (1 + q[k])
        m[k] *= 1 / (1 + 10 ** (-snr[k] / 10))
    return m


def amdb(L):
    # IEC 60268-16:2011 Tabla A.1 / 2020 Tabla A.2 (enmascaramiento por nivel)
    return np.where(L < 63, 0.5 * L - 65, np.where(L < 67, 1.8 * L - 146.9,
                    np.where(L < 100, 0.5 * L - 59.8, -10.0)))


def anc_lower_band(mtf, level, snr):
    """Lectura de LiveSync: amdB en función del nivel TOTAL de la banda k−1 (el enmascarador)."""
    Ik = 10 ** (level / 10) + 10 ** ((level - snr) / 10)
    Lk = 10 * np.log10(Ik)
    Iam = np.zeros(7)
    Iam[1:] = Ik[:-1] * 10 ** (amdb(Lk[:-1]) / 10)
    Irt = 10 ** (THR / 10)
    return mtf * (Ik / (Ik + Iam + Irt))[:, None]


print("pyrato _sti_calc con m = 1 en todo:", sti_calc(np.ones((7, 14))))
print("\n# Campo difuso puro (q = 0), sin ruido: STI por T (pyrato _sti_calc)")
for T in [0.3, 0.5, 1.0, 1.5, 2.0, 3.0, 4.0]:
    print(f"T = {T:>4} s  STI = {sti_calc(mtf_matrix(T, 0, np.inf)):.6f}")
print("\n# Casos de la ronda 3C (sin enmascaramiento): pyrato _sti_calc")
for T, q, snr in [(2, 1, 20), (2, 0, 20), (2, 4, 20), (0.5, 1, 20), (1, 1, 20), (4, 1, 20)]:
    print(f"T={T} q={q} SNR={snr}: STI = {sti_calc(mtf_matrix(T, q, snr)):.6f}")

print("\n# Con niveles absolutos (enmascaramiento + umbral)")
for LA, LN in [(70, 60), (105, 45), (65, 45), (80, 45), (95, 45)]:
    level = LA + SPEC
    snr = np.full(7, LA - LN, float)
    m = mtf_matrix(0, np.inf, snr)
    s_ours = sti_calc(anc_lower_band(m.copy(), level, snr))
    s_pub = sti_calc(np.clip(anc_published(m.copy(), level, snr, "acoustical"), 0, 1))
    print(f"campo libre voz {LA} dB(A), ruido {LN} dB(A): banda k−1 {s_ours:.6f} | pyrato publicado {s_pub:.6f}")

Tb = np.array([2, 1.8, 1.5, 1.4, 1.3, 1.1, 0.9])
for r in [5, 10, 20, 40]:
    q = 10 * (0.161 * 6000 / Tb) / (16 * np.pi * r * r)
    level = 75 + SPEC
    snr = np.full(7, 30.0)
    m = mtf_matrix(Tb, q, snr)
    s_ours = sti_calc(anc_lower_band(m.copy(), level, snr))
    s_pub = sti_calc(np.clip(anc_published(m.copy(), level, snr, "acoustical"), 0, 1))
    print(f"sala V=6000 Q=10 r={r}: banda k−1 {s_ours:.6f} | pyrato publicado {s_pub:.6f}")

# Comprobación numérica de la forma cerrada (Schroeder 1981, definición de la MTF):
# h²(t) = e^(−13.8 t/T) → m(F) = |∫h² e^(−j2πFt) dt| / ∫h² dt = 1/√(1 + (2πF T/13.8)²)
print("\n# MTF de campo puramente reverberante: integral de Schroeder vs forma cerrada")
dt = 1e-5
t = np.arange(0, 30, dt)
for T in [0.5, 1.0, 2.0]:
    h2 = np.exp(-13.8 * t / T)
    for f in [0.63, 1.0, 4.0, 12.5]:
        num = abs(np.sum(h2 * np.exp(-2j * np.pi * f * t)) * dt)
        den = np.sum(h2) * dt
        closed = 1 / math.sqrt(1 + (2 * math.pi * f * T / 13.8) ** 2)
        print(f"T={T} F={f}: integral {num/den:.6f}  cerrada {closed:.6f}")
