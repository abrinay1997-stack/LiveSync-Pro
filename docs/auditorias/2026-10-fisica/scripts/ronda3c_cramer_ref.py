# Ronda 3C (2026-10-17). Ejecutar: python3 docs/auditorias/2026-10-fisica/scripts/ronda3c_cramer_ref.py
# Independent Cramer (1993) speed of sound, JASA 93(5) 2510-2516, Table III coefficients.
# Water vapour mole fraction via Davis (1992) / Giacomo (1982) psv and enhancement factor.
import math
def cramer(tC, rh, p=101325.0, xc=0.0004):
    T = tC + 273.15
    f = 1.00062 + 3.14e-8 * p + 5.6e-7 * tC ** 2
    psv = math.exp(1.2378847e-5 * T ** 2 - 1.9121316e-2 * T + 33.93711047 - 6.3431645e3 / T)
    xw = rh / 100 * f * psv / p
    a = [331.5024, 0.603055, -0.000528, 51.471935, 0.1495874, -0.000782, -1.82e-7, 3.73e-8,
         -2.93e-10, -85.20931, -0.228525, 5.91e-5, -2.835149, -2.15e-13, 29.179762, 0.000486]
    t = tC
    c = (a[0] + a[1] * t + a[2] * t * t + (a[3] + a[4] * t + a[5] * t * t) * xw
         + (a[6] + a[7] * t + a[8] * t * t) * p + (a[9] + a[10] * t + a[11] * t * t) * xc
         + a[12] * xw * xw + a[13] * p * p + a[14] * xc * xc + a[15] * xw * p * xc)
    return c, xw, psv
def old(tC, rh):
    T = tC + 273.15
    return math.sqrt(1.4 * 287.05 * T) * (1 + 0.0016 * (rh / 100) * (T / 293.15))
for tC, rh in [(0, 0), (20, 0), (20, 50), (35, 80), (30, 90), (10, 50)]:
    c, xw, psv = cramer(tC, rh)
    o = old(tC, rh)
    print(tC, rh, 'cramer %.4f' % c, 'xw %.5f' % xw, 'psv %.1f' % psv, 'old %.4f' % o, 'diff %.3f' % (o - c),
          'ms/100m %.3f' % ((100 / o - 100 / c) * 1000))
print('0 C dry 314 ppm', cramer(0, 0, 101325, 0.000314)[0])
# headwind 5 m/s on a straight 100 m path, 20C 50%
c = cramer(20, 50)[0]
print('100 m: still %.4f ms, headwind 5 %.4f ms, tailwind %.4f ms' % (100 / c * 1000, 100 / (c - 5) * 1000, 100 / (c + 5) * 1000))
