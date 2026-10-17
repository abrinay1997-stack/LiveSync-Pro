# Ronda 3C (2026-10-17): conteo independiente de modos de una sala rectangular rígida.
# f = (c/2)·√((p/L)² + (q/W)² + (r/H)²)  (Rayleigh; Kuttruff, Room Acoustics, 5ª ed., ec. 3.13)
# Control asintótico (Weyl / Bolt): N(f) ≈ (4π/3)·V·(f/c)³ + (π/4)·S·(f/c)² + (Lt/8)·(f/c)
# (Kuttruff ec. 3.15/3.16; S = superficie total, Lt = suma de aristas = 4(L+W+H)).
# Ejecutar: python3 docs/auditorias/2026-10-fisica/scripts/ronda3c_modes_ref.py
import math

def count(L, W, H, fmax, c=343.0):
    n = 0; axial = 0; tang = 0; obl = 0; highest = 0.0
    k = (2 * fmax / c) ** 2
    for p in range(int(2 * L * fmax / c) + 1):
        for q in range(int(2 * W * fmax / c) + 1):
            for r in range(int(2 * H * fmax / c) + 1):
                if p == q == r == 0:
                    continue
                s = (p / L) ** 2 + (q / W) ** 2 + (r / H) ** 2
                if s <= k:
                    n += 1
                    z = (p == 0) + (q == 0) + (r == 0)
                    if z == 2: axial += 1
                    elif z == 1: tang += 1
                    else: obl += 1
                    highest = max(highest, c / 2 * math.sqrt(s))
    return n, axial, tang, obl, highest

def weyl(L, W, H, f, c=343.0):
    V = L * W * H; S = 2 * (L * W + L * H + W * H); Lt = 4 * (L + W + H); x = f / c
    return 4 * math.pi / 3 * V * x ** 3 + math.pi / 4 * S * x ** 2 + Lt / 8 * x

for dims in [(30, 20, 10), (10, 8, 4)]:
    n, a, t, o, hi = count(*dims, 200)
    print(dims, 'N(200 Hz) =', n, 'axial', a, 'tangential', t, 'oblique', o, 'highest %.2f' % hi, 'Weyl %.1f' % weyl(*dims, 200))
n4 = 0
for p in range(5):
    for q in range(5):
        for r in range(5):
            if p == q == r == 0: continue
            f = 343 / 2 * math.sqrt((p / 30) ** 2 + (q / 20) ** 2 + (r / 10) ** 2)
            if f <= 200: n4 += 1
print('antes (p,q,r <= 4) 30x20x10:', n4)
print('Schroeder 2000*sqrt(T/V): T=4.5 V=6000 ->', 2000 * math.sqrt(4.5 / 6000))
