# Ronda 3C (2026-10-17): referencia independiente del STI, IEC 60268-16:2011 (ed. 4).
# Ejecutar: python3 docs/auditorias/2026-10-fisica/scripts/ronda3c_sti_ref.py
# Independent reference implementation of IEC 60268-16:2011 (ed.4) STI, indirect method
import math
F = [0.63,0.8,1,1.25,1.6,2,2.5,3.15,4,5,6.3,8,10,12.5]
bands = [125,250,500,1000,2000,4000,8000]
alpha = [0.085,0.127,0.230,0.233,0.309,0.224,0.173]
beta  = [0.085,0.078,0.065,0.011,0.047,0.095]
spec  = [2.9,2.9,-0.8,-6.8,-12.8,-18.8,-24.8]
thr   = [46,27,12,6.5,7.5,8,12]
def amdb(L):
    if L < 63: return 0.5*L-65
    if L < 67: return 1.8*L-146.9
    if L < 100: return 0.5*L-59.8
    return -10.0
def mtf(f,T,q,snr):
    x = 2*math.pi*f*T/13.8
    if math.isinf(q): mr = 1.0
    else: mr = abs(q + 1/(1+1j*x))/(1+q)
    mn = 1.0 if math.isinf(snr) else 1/(1+10**(-snr/10))
    return mr*mn
def ti(m):
    if m >= 1: return 1.0
    if m <= 0: return 0.0
    s = 10*math.log10(m/(1-m)); s = max(-15,min(15,s)); return (s+15)/30
def sti(T, q, snr=None, Ls=None, Ln=None):
    Tk = T if isinstance(T,list) else [T]*7
    qk = q if isinstance(q,list) else [q]*7
    mti=[]
    for k in range(7):
        if Ls is not None:
            s = Ls[k]-Ln[k] if Ln is not None else math.inf
            Ik = 10**(Ls[k]/10) + (10**(Ln[k]/10) if Ln is not None else 0)
            if k>0:
                Ikm1 = 10**(Ls[k-1]/10) + (10**(Ln[k-1]/10) if Ln is not None else 0)
                Lkm1 = 10*math.log10(Ikm1)
                Iam = Ikm1*10**(amdb(Lkm1)/10)
            else: Iam = 0
            Irt = 10**(thr[k]/10)
            corr = Ik/(Ik+Iam+Irt)
        else:
            s = snr; corr = 1
        tis = [ti(mtf(f,Tk[k],qk[k],s)*corr) for f in F]
        mti.append(sum(tis)/len(tis))
    v = sum(alpha[k]*mti[k] for k in range(7)) - sum(beta[k]*math.sqrt(mti[k]*mti[k+1]) for k in range(6))
    return max(0,min(1,v)), mti
print('check sum alpha-beta', sum(alpha)-sum(beta))
Aw=[-16.1,-8.6,-3.2,0,1.2,1.0,-1.1]
print('speech spectrum A-weighted sum dB', 10*math.log10(sum(10**((spec[k]+Aw[k])/10) for k in range(7))))
x=2*math.pi*1*2/13.8; print('m(F=1,T=2,q=1)', abs(1+1/(1+1j*x))/2)
for T in [0.5,1,2,4]:
    print('T',T,'diffuse SNR20', round(sti(T,0,20)[0],4), 'q=1', round(sti(T,1,20)[0],4), 'q=4', round(sti(T,4,20)[0],4))
print('T=2 q=1 SNR=inf', sti(2,1,math.inf)[0])
V=6000; Q=10; r=20
Tb=[2,1.8,1.5,1.4,1.3,1.1,0.9]
qk=[Q*(0.161*V/T)/(16*math.pi*r*r) for T in Tb]
Ls=[75+s for s in spec]; Ln=[45+s for s in spec]
res=sti(Tb,qk,None,Ls,Ln)
print('indoor V6000 Q10 r20 75/45: q1k', qk[3], 'STI', res[0], [round(m,4) for m in res[1]])
for rr in [5,10,40]:
    qq=[Q*(0.161*V/T)/(16*math.pi*rr*rr) for T in Tb]
    print('r',rr,'STI',sti(Tb,qq,None,Ls,Ln)[0])
for LA,LN in [(105,45),(70,60),(60,math.nan),(105,85),(80,45),(65,45)]:
    Ls=[LA+s for s in spec]
    Ln=None if math.isnan(LN) else [LN+s for s in spec]
    r=sti(0,math.inf,None,Ls,Ln)
    print('free field LA',LA,'LN',LN,'STI',round(r[0],4),[round(m,3) for m in r[1]])
