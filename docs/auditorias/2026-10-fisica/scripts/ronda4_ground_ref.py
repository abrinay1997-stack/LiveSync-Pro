"""Ronda 4 (2026-10-18): referencia independiente de la reflexión de suelo con onda esférica.

Ejecutar: python3 -I docs/auditorias/2026-10-fisica/scripts/ronda4_ground_ref.py   (necesita scipy)

Convención temporal e^{-i w t} (Attenborough, Li & Horoshenkov, "Predicting Outdoor Sound",
Taylor & Francis 2007, cap. 2 y 5):
  p/p_directo = 1 + Q·(R1/R2)·e^{i k (R2 - R1)}
  Q   = Rp + (1 - Rp)·F(w)                         (Chien & Soroka, JSV 43(1), 1975)
  Rp  = (cos θ - β)/(cos θ + β),  cos θ = (hs + hr)/R2,  β = 1/Z
  F   = 1 + i·√π·w·W(w),  W = Faddeeva (scipy.special.wofz)
  w   = ½(1 + i)·√(k R2)·(cos θ + β)
  Z   = 1 + 9.08 (f/σ)^-0.75 + i·11.9 (f/σ)^-0.73   (Delany & Bazley, Appl. Acoust. 3, 1970; σ en kPa·s/m²)
"""
import cmath
import math

from scipy.special import wofz

C = 343.0


def z_db(f, sigma):
    x = f / sigma
    return complex(1 + 9.08 * x ** -0.75, 11.9 * x ** -0.73)


def q_sph(f, r2, cos_t, sigma, c=C):
    if sigma is None:
        return 1 + 0j
    beta = 1 / z_db(f, sigma)
    rp = (cos_t - beta) / (cos_t + beta)
    k = 2 * math.pi * f / c
    w = 0.5 * (1 + 1j) * math.sqrt(k * r2) * (cos_t + beta)
    F = 1 + 1j * math.sqrt(math.pi) * w * wofz(w)
    return rp + (1 - rp) * F


def ratio(hs, hr, d, f, sigma, c=C):
    r1 = math.hypot(d, hs - hr)
    r2 = math.hypot(d, hs + hr)
    k = 2 * math.pi * f / c
    q = q_sph(f, r2, (hs + hr) / r2, sigma, c)
    return 1 + q * (r1 / r2) * cmath.exp(1j * k * (r2 - r1))


def ea_db(hs, hr, d, f, sigma, c=C):
    return 20 * math.log10(abs(ratio(hs, hr, d, f, sigma, c)))


def first_null(hs, hr, d, sigma, c=C):
    r1 = math.hypot(d, hs - hr)
    r2 = math.hypot(d, hs + hr)
    f1 = c / (2 * (r2 - r1))
    # mínimo local en [0.5 f1, 1.5 f1] por búsqueda fina + sección áurea
    lo, hi = 0.5 * f1, 1.5 * f1
    n = 2000
    best = min(((ea_db(hs, hr, d, lo + (hi - lo) * i / n, sigma, c), lo + (hi - lo) * i / n) for i in range(n + 1)))
    a, b = best[1] - (hi - lo) / n, best[1] + (hi - lo) / n
    g = (math.sqrt(5) - 1) / 2
    for _ in range(80):
        x1, x2 = b - g * (b - a), a + g * (b - a)
        if ea_db(hs, hr, d, x1, sigma, c) < ea_db(hs, hr, d, x2, sigma, c):
            b = x2
        else:
            a = x1
    fm = (a + b) / 2
    return fm, ea_db(hs, hr, d, fm, sigma, c), f1


print("Faddeeva (scipy): W(1) =", wofz(1 + 0j), " W(i) =", wofz(1j), " W(2-1i) =", wofz(2 - 1j), " W(0.5+3i) =", wofz(0.5 + 3j))
print("\nQ esférico (hs 6 m, hr 1.7 m):")
for (d, f, sig) in [(10, 100, 200.0), (10, 500, 200.0), (30, 250, 200.0), (30, 1000, 200.0), (30, 500, 12.5), (10, 100, 200000.0)]:
    r2 = math.hypot(d, 7.7)
    q = q_sph(f, r2, 7.7 / r2, sig)
    print(f"  d {d} m f {f} Hz σ {sig}: Q = {q.real:.6f} {q.imag:+.6f}i |Q| {abs(q):.6f}")

print("\nPrimer nulo (hs 6 m, hr 1.7 m):")
for name, sig in [("rígido", None), ("hormigón σ=200000", 200000.0), ("hierba σ=200", 200.0), ("muy blando σ=12.5", 12.5)]:
    for d in (5, 8, 10, 30):
        fm, depth, f1 = first_null(6, 1.7, d, sig)
        print(f"  {name:20s} d {d:3d} m: f1 = {f1:8.2f} Hz, nulo en {fm:8.2f} Hz, {depth:7.2f} dB")
print("\nEA a frecuencias fijas (hs 6, hr 1.7, d 30, hierba σ=200):")
for f in (63, 125, 250, 500, 1000, 2000):
    print(f"  {f} Hz: {ea_db(6, 1.7, 30, f, 200.0):.4f} dB")
print("\nAntes (código anterior): hormigón 20·log10(1−0.95) =", round(20 * math.log10(0.05), 2), "dB")
