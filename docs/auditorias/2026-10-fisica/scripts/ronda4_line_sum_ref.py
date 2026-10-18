"""Ronda 4 (2026-10-18): referencia independiente de la suma por bandas de splEngine.

Ejecutar: python3 -I docs/auditorias/2026-10-fisica/scripts/ronda4_line_sum_ref.py

1) Línea recta de 12 fuentes omnidireccionales (h = 0.35 m) en la mediatriz, la
   configuración de la fila MED "Omni sources..." del INFORME: suma compleja exacta
   promediada en potencia en 5 subfrecuencias de 1/3 de octava (puntos medios de 5 tramos
   logarítmicos), sin aire, c = 343 m/s. Nivel en dB re una caja a 1 m. Se compara con
   los modelos antiguos (+20·log10 N y +10·log10 N con 1/r esférico).
2) 12 subgraves omni en el suelo a 1.5 m (línea en x), oyente en (0, 30, 1.7) m,
   bandas exactas base 2 de 31.5 a 100 Hz (6), aire ISO 9613-1 (20 °C, 50 % HR,
   101.325 kPa), SPL de semiespacio 145 dB (KS28 del catálogo).
"""
import cmath
import math

C = 343.0


def sub_freqs(fc, n=5):
    return [fc * 2 ** ((j + 0.5) / (3 * n) - 1 / 6) for j in range(n)]


def line_band_db(n_src, h, d, fc, c=C, air=False):
    zs = [(i - (n_src - 1) / 2) * h for i in range(n_src)]
    p2 = 0.0
    for f in sub_freqs(fc):
        k = 2 * math.pi * f / c
        a_np = iso9613_alpha_db_per_m(f) * math.log(10) / 20 if air else 0.0
        s = sum(cmath.exp(-1j * k * math.hypot(d, z)) * math.exp(-a_np * math.hypot(d, z)) / math.hypot(d, z) for z in zs)
        p2 += abs(s) ** 2
    return 10 * math.log10(p2 / 5)


# ISO 9613-1:1993, ec. (3)-(5) y Anexo B (h por HR)
def iso9613_alpha_db_per_m(f, t_c=20.0, rh=50.0, p_kpa=101.325):
    T = t_c + 273.15
    T0, T01, pr = 293.15, 273.16, 101.325
    pa = p_kpa
    C_ = -6.8346 * (T01 / T) ** 1.261 + 4.6151
    psat = 10 ** C_
    h = rh * psat * (pr / pa)  # (%) en pr; psat ya es p_sat/p_r
    frO = (pa / pr) * (24 + 4.04e4 * h * (0.02 + h) / (0.391 + h))
    frN = (pa / pr) * (T / T0) ** -0.5 * (9 + 280 * h * math.exp(-4.170 * ((T / T0) ** (-1 / 3) - 1)))
    a = 8.686 * f ** 2 * (1.84e-11 * (pr / pa) * (T / T0) ** 0.5
                          + (T / T0) ** -2.5 * (0.01275 * math.exp(-2239.1 / T) / (frO + f ** 2 / frO)
                                                + 0.1068 * math.exp(-3352.0 / T) / (frN + f ** 2 / frN)))
    return a


print("1) Línea de 12 omni, h = 0.35 m, mediatriz (dB re 1 caja a 1 m)")
print(" f(Hz)  d(m)   exacta  +20logN  err   +10logN  err")
for fc in (250, 1000, 4000, 8000):
    for d in (5, 10, 20, 40, 80):
        ex = line_band_db(12, 0.35, d, fc)
        pk = 20 * math.log10(12) - 20 * math.log10(d)
        pg = 10 * math.log10(12) - 20 * math.log10(d)
        print(f"{fc:5d} {d:5d} {ex:8.3f} {pk:8.2f} {pk - ex:5.1f} {pg:8.2f} {pg - ex:5.1f}   con aire ISO 9613-1 (20 °C, 50 %): {line_band_db(12, 0.35, d, fc, air=True):8.3f}")


def subs_level(c=343.99, spl=145.0, n=12, spacing=1.5, obs=(0.0, 30.0, 1.7)):
    xs = [(i - (n - 1) / 2) * spacing for i in range(n)]
    bands = [1000 * 2 ** (m / 3) for m in range(-15, -9)]
    tot = 0.0
    for fc in bands:
        p2 = 0.0
        for f in sub_freqs(fc):
            k = 2 * math.pi * f / c
            a_np = iso9613_alpha_db_per_m(f) * math.log(10) / 20
            s = 0j
            for x in xs:
                r = math.sqrt((obs[0] - x) ** 2 + obs[1] ** 2 + obs[2] ** 2)
                s += cmath.exp(-1j * k * r) * math.exp(-a_np * r) / r
            p2 += abs(s) ** 2
        tot += p2 / 5
    return spl + 10 * math.log10(tot / len(bands))


print("\n2) 12 subgraves omni en línea (1.5 m), (0, 30, 1.7) m, 6 bandas 31.5-100 Hz")
lv = subs_level()
old = 145 + 10 * math.log10(12) - 20 * math.log10(math.hypot(30, 1.7))
print(f"   suma por bandas exacta {lv:.3f} dB pico (LEQ {lv - 12:.3f}); antes 'program' {old:.2f} dB")
print(f"   1 sub a 30 m (control): {subs_level(n=1):.3f} dB (= 145 - 20log10(30.05) = {145 - 20 * math.log10(math.hypot(30, 1.7)):.3f} sin aire)")


# 3) Ponderación A (IEC 61672-1:2013, ec. E.6) aplicada banda a banda (ronda 4, corrección 4)
def a_weight_db(f):
    f1, f2, f3, f4 = 20.598997, 107.65265, 737.86223, 12194.217
    ra = (f4 ** 2 * f ** 4) / ((f ** 2 + f1 ** 2) * math.sqrt((f ** 2 + f2 ** 2) * (f ** 2 + f3 ** 2)) * (f ** 2 + f4 ** 2))
    return 20 * math.log10(ra) + 2.0


def subs_level_a(c=343.99, spl=145.0, n=12, spacing=1.5, obs=(0.0, 30.0, 1.7)):
    xs = [(i - (n - 1) / 2) * spacing for i in range(n)]
    bands = [1000 * 2 ** (m / 3) for m in range(-15, -9)]
    tot = 0.0
    for fc in bands:
        p2 = 0.0
        for f in sub_freqs(fc):
            k = 2 * math.pi * f / c
            a_np = iso9613_alpha_db_per_m(f) * math.log(10) / 20
            s = 0j
            for x in xs:
                r = math.sqrt((obs[0] - x) ** 2 + obs[1] ** 2 + obs[2] ** 2)
                s += cmath.exp(-1j * k * r) * math.exp(-a_np * r) / r
            p2 += abs(s) ** 2
        tot += p2 / 5 * 10 ** (a_weight_db(fc) / 10)
    return spl + 10 * math.log10(tot / len(bands))


la = subs_level_a()
print(f"\n3) Mismos 12 subs ponderados A: {la:.3f} dB(A) de pico (LAeq {la - 12:.3f})")
print("   A(1 kHz) =", round(a_weight_db(1000), 3), " A(63 Hz) =", round(a_weight_db(63), 2), " A(62.5 Hz) =", round(a_weight_db(62.5), 2))
