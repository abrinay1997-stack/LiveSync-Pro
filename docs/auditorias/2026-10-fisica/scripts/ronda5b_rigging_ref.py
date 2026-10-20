# Ronda 5B (2026-10-20): referencia independiente del CdG, reparto entre motores y carga por
# eslabón de un line array colgado (sólido rígido plano). Código distinto del de rigging.ts:
# - cada caja es un polígono (4 esquinas) girado con una matriz de rotación y su CdG sale de la
#   fórmula del centroide de un polígono (shoelace);
# - la bisagra siguiente es la esquina frontal inferior de la caja anterior;
# - motores y eslabones se resuelven como sistemas lineales (numpy.linalg.solve) con el
#   equilibrio de fuerzas y de momentos respecto del ORIGEN (no de la bisagra).
# Ejecutar: python3 -I docs/auditorias/2026-10-fisica/scripts/ronda5b_rigging_ref.py
import math

import numpy as np


def rot(theta_deg):
    t = math.radians(theta_deg)
    # giro horario de θ en el plano (y, z): apuntar la caja θ hacia abajo
    return np.array([[math.cos(t), math.sin(t)], [-math.sin(t), math.cos(t)]])


def polygon_centroid(pts):
    a = cx = cy = 0.0
    for i in range(len(pts)):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % len(pts)]
        cr = x0 * y1 - x1 * y0
        a += cr
        cx += (x0 + x1) * cr
        cy += (y0 + y1) * cr
    a *= 0.5
    return np.array([cx / (6 * a), cy / (6 * a)])


def array(n, splays, h, d):
    hinge = np.zeros(2)
    tilt = 0.0
    boxes = []
    for i in range(n):
        tilt += splays[i] if i < len(splays) else 0.0
        R = rot(tilt)
        down = R @ np.array([0.0, -1.0])
        back = R @ np.array([-1.0, 0.0])
        ft = hinge.copy()
        fb = ft + h * down
        bb = fb + d * back
        bt = ft + d * back
        boxes.append({"tilt": tilt, "hinge": ft, "cog": polygon_centroid([ft, bt, bb, fb]), "down": down, "back": back})
        hinge = fb
    return boxes


def solve(n, m, splays, h, d, bumper=0.0, xb=None, extra=0.0, pick=None, fd=1.0, dr=None):
    dr = d if dr is None else dr
    xb = d / 2 if xb is None else xb
    boxes = array(n, splays, h, d)
    back0 = boxes[0]["back"]
    pts = [(m, b["cog"]) for b in boxes] + [(bumper + extra, xb * back0)]
    M = sum(w for w, _ in pts)
    G = sum(w * p for w, p in pts) / M
    out = {"M": M, "G": G, "x_single": -G[0] / back0[0] * -1 if False else (G[0] / back0[0])}
    if pick:
        Pf, Pr = pick[0] * back0, pick[1] * back0
        W = M * fd
        A = np.array([[1.0, 1.0], [Pf[0], Pr[0]]])
        Ff, Fr = np.linalg.solve(A, np.array([W, W * G[0]]))
        out["motors"] = (Ff, Fr)
    links = []
    for k in range(n):
        below = boxes[k:]
        Wb = m * len(below) * fd
        Gb = sum(b["cog"] for b in below) / len(below)
        H = boxes[k]["hinge"]
        R_pt = H + dr * boxes[k]["back"]
        a = -boxes[k]["down"]  # tracción del eslabón trasero tira hacia arriba de la cara
        # incógnitas: Py, Pz (pasador en H), T (eslabón en R_pt, dirección a)
        # ΣFy: Py + T a_y = 0 ; ΣFz: Pz + T a_z − Wb = 0
        # ΣM_origen: H×P + R_pt×(T a) + Gb×(0, −Wb) = 0, con r×F = r_y F_z − r_z F_y
        A = np.array([
            [1.0, 0.0, a[0]],
            [0.0, 1.0, a[1]],
            [-H[1], H[0], R_pt[0] * a[1] - R_pt[1] * a[0]],
        ])
        b = np.array([0.0, Wb, Gb[0] * Wb])
        Py, Pz, T = np.linalg.solve(A, b)
        links.append((Wb, T, math.hypot(Py, Pz)))
    out["links"] = links
    return out


print("# Caso a mano: 2 cajas de 50 kg, h = 0.4 m, d = 0.5 m, sitio 0°, splay 10°, motores en 0 y 0.5 m")
r = solve(2, 50, [0, 10], 0.4, 0.5, pick=(0.0, 0.5))
print("CdG", r["G"], "pickpoint único", r["x_single"], "motores", r["motors"])
for i, (Wb, T, P) in enumerate(r["links"]):
    print(f"eslabón {i}: W_b {Wb:.4f}  T {T:.6f}  pasador {P:.6f}")

print("\n# 12 × K2 (56 kg; h 0.354, d 0.400 m), splays del proyecto de referencia 1,1,2,2,3,3,4,4,5,5,6,")
print("# bumper 100 kg + cable 2.4 kg a d/2, factor dinámico 1.25, motores en 0 y 1.2 m")
spl = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]
r = solve(12, 56, spl, 0.354, 0.400, bumper=100, extra=2.4, pick=(0.0, 1.2), fd=1.25)
print("masa", r["M"], "CdG", r["G"], "pickpoint único", r["x_single"], "motores", r["motors"])
for i, (Wb, T, P) in enumerate(r["links"]):
    print(f"eslabón {i}: W_b {Wb:.3f}  T {T:.4f}  pasador {P:.4f}")

print("\n# 12 cajas rectas (sitio 0, splays 0): simetría")
r = solve(12, 56, [0] * 12, 0.354, 0.400, bumper=100, pick=(0.0, 0.4))
print("CdG", r["G"], "motores", r["motors"], "eslabón 0", r["links"][0])
