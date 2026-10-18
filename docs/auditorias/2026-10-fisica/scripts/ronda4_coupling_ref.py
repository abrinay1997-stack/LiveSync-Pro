"""Ronda 4 (2026-10-18): referencia independiente de calculateFrequencyDependentCoupling.

Ejecutar: python3 -I docs/auditorias/2026-10-fisica/scripts/ronda4_coupling_ref.py

Implementación desde cero (sin el código TS):
- Centros de cara por la forma equivalente de la cadena con pivote frontal:
  C_{i+1} - C_i = h*cos(ds/2) * u((t_i + t_{i+1})/2), u(t) = (-sin t, -cos t)
  (arrayGeometry.ts, Ureda JAES 52(5) 2004).
- Directividad vertical: P(x) = sinc(x) si |x| <= pi/2, 1/|x| fuera; x = k*h_ef/2*sin|off|,
  h_ef = min(h, 4/(k*sin(theta_nom/2))) (elementDirectivity.ts; Olson 1957; Urban/Heil/Bauman 2003).
  Techo -30 dB.
- Campo lejano: G = 10*log10(mean_j |sum_i D_i exp(j k_j u.C_i)|^2), u = (cos th, -sin th),
  5 subfrecuencias f_c*2^((j+1/2)/15 - 1/6).
"""
import cmath
import math

C = 343.99
N, H = 12, 0.35
SPLAYS = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]
NOM_V = 10.0


def tilts(n, splays):
    out, cum = [], 0.0
    for i in range(n):
        cum += splays[i] if i < len(splays) else 0.0
        out.append(cum)
    return out


def centres(n, splays, h):
    t = tilts(n, splays)
    pts = [(0.0, 0.0)]
    for i in range(n - 1):
        mid = math.radians((t[i] + t[i + 1]) / 2)
        step = h * math.cos(math.radians(t[i + 1] - t[i]) / 2)
        y, z = pts[-1]
        pts.append((y - step * math.sin(mid), z - step * math.cos(mid)))
    return pts, t


def lobe(x):
    ax = abs(x)
    if ax < 1e-9:
        return 1.0
    return math.sin(ax) / ax if ax <= math.pi / 2 else 1.0 / ax


def d_vertical(off_deg, f, h, nom):
    k = 2 * math.pi * f / C
    h_ef = min(h, 4.0 / (k * math.sin(math.radians(nom) / 2)))
    x = k * h_ef / 2 * math.sin(math.radians(min(90.0, abs(off_deg))))
    g = lobe(x)
    return max(10 ** (-30 / 20), min(1.0, g))


def coupling(theta_deg, fc, n=N, splays=SPLAYS, h=H, nom=NOM_V):
    pts, t = centres(n, splays, h)
    uy, uz = math.cos(math.radians(theta_deg)), -math.sin(math.radians(theta_deg))
    amps = [d_vertical(-theta_deg + t[i], fc, h, nom) for i in range(n)]
    proj = [uy * y + uz * z for (y, z) in pts]
    p2 = 0.0
    for j in range(5):
        f = fc * 2 ** ((j + 0.5) / 15 - 1 / 6)
        k = 2 * math.pi * f / C
        s = sum(a * cmath.exp(1j * k * p) for a, p in zip(amps, proj))
        p2 += abs(s) ** 2
    return 10 * math.log10(max(p2 / 5, 1e-6))


theta = math.degrees(math.atan((6 - 1.7) / 30))
print(f"theta = {theta:.4f} deg")
for fc in (1000, 8000):
    print(f"{fc} Hz: abajo {coupling(theta, fc):.4f} dB | arriba {coupling(-theta, fc):.4f} dB")
# Arreglo con splay constante 5 deg (J que apunta hacia abajo), 8 kHz, +-20 deg
const5 = [0] + [5] * 11
print(f"J 0,5x11 @8k: +20 (abajo) {coupling(20, 8000, splays=const5):.4f} | -20 (arriba) {coupling(-20, 8000, splays=const5):.4f}")
# Array recto, 63 Hz, 8 deg: forma cerrada |sin(N x)/sin x| (factor de array discreto)
pw = 0.0
for j in range(5):
    f = 63 * 2 ** ((j + 0.5) / 15 - 1 / 6)
    k = 2 * math.pi * f / C
    x = k * H * math.sin(math.radians(8)) / 2
    pw += (math.sin(N * x) / math.sin(x)) ** 2
d63 = d_vertical(8, 63, H, NOM_V)
print(f"recto 63 Hz 8 deg (c={C}): {10 * math.log10(pw / 5 * d63 ** 2):.4f} dB")
