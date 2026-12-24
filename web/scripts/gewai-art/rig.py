# 《格外》21 隻格靈的骨架畫法：改這裡的參數可以重新產生全部動作。預覽：python3 rig.py 輸出.png
import math,json,re,sys
S=math.sin;C=math.cos;TAU=math.tau
class G:
    def __init__(s,w,h): s.w,s.h=w,h; s.g=[["."]*w for _ in range(h)]
    def p(s,x,y,c):
        x,y=int(round(x)),int(round(y))
        if 0<=x<s.w and 0<=y<s.h: s.g[y][x]=c
    def e(s,x,y,a,b,c,y0=-99,y1=99):
        for j in range(s.h):
            for i in range(s.w):
                if ((i-x)/a)**2+((j-y)/b)**2<=1 and y0<=j<=y1: s.g[j][i]=c
    def r(s,x,y,w,h,c):
        for j in range(int(round(h))):
            for i in range(int(round(w))): s.p(x+i,y+j,c)
    def l(s,x0,y0,x1,y1,w,c):
        n=int(max(abs(x1-x0),abs(y1-y0))*2)+1
        for k in range(n+1):
            x=x0+(x1-x0)*k/n;y=y0+(y1-y0)*k/n
            for a in range(w):
                for b in range(w): s.p(x+a-(w-1)/2,y+b-(w-1)/2,c)
    def poly(s,P,c):
        for j in range(s.h):
            X=[]
            for (x0,y0),(x1,y1) in zip(P,P[1:]+P[:1]):
                if (y0<=j)!=(y1<=j): X.append(x0+(j-y0)/(y1-y0)*(x1-x0))
            X.sort()
            for a,b in zip(X[::2],X[1::2]):
                for i in range(int(math.ceil(a-.5)),int(math.floor(b+.5))+1): s.p(i,j,c)
    def leg(s,x,y,g,ph,mv,c,w=2,st=3,bend=1.5,foot=None):
        a=S(TAU*ph)*st*mv; up=max(0,C(TAU*ph))*2.2*mv; fx,fy=x+a,g-up
        kx,ky=(x+fx)/2+bend,(y+fy)/2; s.l(x,y,kx,ky,w,c); s.l(kx,ky,fx,fy,w,c)
        if foot: s.r(fx-(w-1)/2,fy,w+1,1,foot)
    def rows(s): return ["".join(r) for r in s.g]
def mochi(p,m,x=0):
    g=G(24,24); q=S(TAU*p)*m; w,h=10.4-q*1.2,8+q*1.2; b=22-h-max(0,q)*1.5
    g.r(6,22-max(0,q)*2,3,1,"d"); g.r(14,22-max(0,q)*2,3,1,"d"); g.e(11.5,b,w,h,"b"); g.e(11.5,b+h*.62,w*.86,h*.34,"t" if x=="toasty" else "s")
    g.l(6,b+1,4,b+5,1,"s"); g.l(17,b+1,19,b+5,1,"s")
    t=b-h*.62; g.e(11.5,t,6.6,4.8,"r",-99,t); g.r(5,t,14,2,"h"); g.poly([(8,t-5),(3-q,t-7),(4,t-3)],"r"); g.e(3-q*1.5,t-7+q,2,2,"h")
    for i in range(6,18,3): g.p(i,t-3,"R"); g.p(i+1,t-2,"R")
    for X in(12,17): g.r(X,t+4,2,2,"E")
    g.r(14,t+7,3,1,"R"); g.p(10,t+6,"c"); g.p(20,t+6,"c")
    return g
def capy(p,m,x=0):
    g=G(38,26)
    for X,o in((8,.5),(24,0)): g.leg(X+1,17,25,p+o,m,"d",3,2.4,.4)
    g.e(15,14,13.5,8,"b"); g.r(6,13,21,7,"b"); g.poly([(22,8),(28,5),(34,7),(37,11),(37,16),(30,18),(23,19)],"b"); g.e(26,5,1.8,1.8,"d")
    for X,o in((6,0),(21,.5)): g.leg(X+1,18,25,p+o,m,"e",3,2.4,.4)
    g.r(34,11,3,4,"n"); g.l(30,16,36,16,1,"d"); g.r(29,9,3,1,"E"); g.l(4,18,24,20,1,"e"); g.l(10,8,18,7,1,"f")
    g.e(30,3,2.6,2.4,"y"); g.r(30,0,2,1,"l")
    if x=="soak": g.r(25,5,10,2,"w")
    return g
def rat(p,m,x=0):
    g=G(28,28); b=abs(S(TAU*p))*m
    g.l(9,20,4,23,1,"p"); g.l(4,23,1,18+S(TAU*p)*2,1,"p"); g.leg(11,20-b,27,p,m,"d",2,3.4,1,"k"); g.leg(15,20-b,27,p+.5,m,"e",2,3.4,1,"k")
    g.poly([(8,20-b),(9,12-b),(13,9-b),(18,11-b),(18,20-b)],"c"); g.poly([(15,11-b),(18,11-b),(18,19-b),(16,19-b)],"w"); g.l(17,12-b,17,17-b,1,"r")
    g.e(15,7-b,5,4.3,"g"); g.poly([(17,5-b),(24,8-b),(18,11-b)],"g"); g.p(24,8-b,"p"); g.e(11,3-b,3,3,"g"); g.e(11,3-b,1.6,1.6,"p"); g.e(17,2.6-b,2.4,2.6,"u")
    g.r(18,6-b,2,1,"G" if x=="wired" else "E"); g.p(18,7-b,"u"); a=S(TAU*p)*2*m; g.l(12,13-b,10-a,18-b,2,"u"); g.r(6-a,18-b,6,5,"k"); g.r(8-a,17-b,2,1,"k")
    return g
def sheep(p,m,x=0):
    g=G(34,28); b=abs(S(TAU*p))*.8*m
    for X,o in((11,.5),(23,0)): g.leg(X,18-b,27,p+o,m,"k",1,3,.8)
    g.e(16,14-b,12.5,7.5,"g")
    for i in range(3,30,2): g.l(i,14-b-7*math.sqrt(max(0,1-((i-16)/12.5)**2)),i+(1 if i%4 else -1),10.5-b-7*math.sqrt(max(0,1-((i-16)/12.5)**2))-(i*7%3),1,"l" if i%3 else "g")
    for i in range(5,27,3): g.p(i,18-b-(i%2),"l"); g.p(i+1,13-b+(i%3),"l"); g.l(i,20-b,i,22-b+(i*5%3),1,"s")
    for X,o in((8,0),(20,.5)): g.leg(X,19-b,27,p+o,m,"d",2,3,.8)
    d=5 if x=="munch" else 0; g.poly([(24,8-b+d),(29,7-b+d),(33,13-b+d),(31,17-b+d),(26,16-b+d)],"h"); g.r(29,10-b+d,1,2,"E"); g.p(33,14-b+d,"n"); g.l(25,8-b+d,22,5-b+d,2,"o"); g.l(22,5-b+d,20,8-b+d,2,"o"); g.l(20,8-b+d,23,10-b+d,1,"o"); g.l(26,10-b+d,23,12-b+d,1,"n")
    if x=="munch": g.l(32,20,34,25,1,"l")
    return g
def camel(p,m,x=0):
    g=G(40,38); b=abs(S(TAU*p))*m
    for X,o in((11,.5),(25,0)): g.leg(X,21-b,37,p+o,m,"e",2,4,1.2,"d")
    g.e(17,19-b,12,6,"c"); g.e(15,13-b,6.5,7,"c"); g.poly([(25,17-b),(30,12-b),(32,5-b),(35,5-b),(34,14-b),(28,23-b)],"c"); g.poly([(31,3-b),(35,2-b),(39,5-b),(39,8-b),(33,8-b)],"c"); g.p(32,1-b,"e"); g.p(33,1-b,"e")
    g.r(35,4-b,2,1,"E"); g.l(36,7-b,39,7-b,1,"e"); g.l(5,17-b,3,24-b,1,"e"); g.r(2,24-b,2,2,"e"); g.poly([(9,14-b),(21,14-b),(22,24-b),(8,24-b)],"r"); g.r(11,16-b,8,7,"w"); g.r(11,16-b,8,2,"k"); g.l(15,19-b,15,21-b,1,"k"); g.r(8,24-b,15,1,"y")
    for X,o in((8,0),(22,.5)): g.leg(X,22-b,37,p+o,m,"c",2,4,1.2,"d")
    return g
def dragon(p,m,x=0):
    g=G(38,34); b=abs(S(TAU*p))*m; q=S(TAU*p)
    g.poly([(12,20),(4,25),(0,20+q*2),(2,28),(12,28)],"r"); g.p(0,19+q*2,"G"); g.p(1,20+q*2,"G"); g.leg(21,24-b,33,p+.5,m,"d",3,3.4,1,"k")
    g.poly([(14,14-b),(4,4-b-q),(3,13-b),(9,19-b)],"w"); g.l(14,14-b,4,4-b-q,1,"d"); g.l(13,15-b,3,13-b,1,"d")
    g.e(17,21-b,8,8.5,"r"); g.poly([(17,16-b),(20,7-b),(26,6-b),(25,17-b)],"r"); g.poly([(20,3-b),(28,3-b),(36,7-b),(36,10-b),(27,12-b),(20,10-b)],"r")
    g.poly([(20,14-b),(25,17-b),(24,27-b),(18,28-b)],"o"); g.poly([(20,17-b),(23,19-b),(22,25-b),(19,26-b)],"G"); g.l(21,3-b,16,0-b+1,2,"k"); g.l(25,3-b,21,0,1,"k"); g.r(27,6-b,3,1,"E"); g.r(27,7-b,3,1,"u"); g.l(30,10-b,36,10-b,1,"d"); g.p(35,7-b,"d")
    for i in range(4): g.poly([(17-i*2,9-b+i*4),(14-i*2,8-b+i*4),(16-i*2,12-b+i*4)],"k")
    g.leg(15,25-b,33,p,m,"r",3,3.4,1,"k"); g.l(23,18-b,27,21-b,2,"r"); g.p(28,21-b,"k"); return g
def sheet(p,m,x=0):
    g=G(24,32); q=S(TAU*p)
    P=[(5,10),(7,4),(12,1),(17,4),(19,10)]; R=[]
    for i in range(9): R.append((20.5-i*2.3+S(TAU*p+i*.9)*1.4,28+S(TAU*p*1+i*1.7)*3))
    g.poly(P+[(21,20)]+R+[(3,20)],"w"); 
    for i in range(4): g.l(6+i*4,12+i%2*3,5+i*4+S(TAU*p+i)*1.6,28,1,"s")
    for j in range(13,26,5):
        for i in range(5,20,4): g.p(i+(j%2),j,"b")
    g.e(12,9,2,2.6,"k"); g.e(17,9,1.6,2.4,"k"); g.r(12,9,1,2,"G"); g.r(17,9,1,2,"G"); g.poly([(19,13),(23,16+q*2),(20,18)],"w"); g.r(8,0,1,3,"p"); g.r(15,0,1,3,"p"); return g
def crab(p,m,x=0):
    g=G(36,30); b=abs(S(TAU*p))*m
    for i,X in enumerate((8,13,22,27)): g.leg(X,24-b,29,p+i*.25,m,"s",1,2,(-2 if X<18 else 2))
    g.r(8,1-b,20,23,"m"); g.r(9,2-b,18,2,"c"); g.r(10,5-b,11,13,"k")
    for j in range(3):
        for i in range(4): g.r(11+i*2.6,6-b+j*4,1,3,"GYBG"[(i+j)%4])
    g.r(23,5-b,3,4,"l"); g.r(24,11-b,1,2,"Y"); g.r(10,20-b,12,2,"k"); g.r(8,22-b,20,2,"c"); g.e(18,25-b,11,3.6,"o"); g.l(23,22-b,24,19-b,1,"o"); g.l(27,22-b,28,20-b,1,"o"); g.r(24,18-b,2,2,"E"); g.r(28,19-b,2,2,"E")
    q=S(TAU*p)*1.5*max(m,.3); g.l(28,25-b,32,21-b+q,2,"o"); g.e(33,18-b+q,2.6,3.4,"o"); g.l(34,17-b+q,35,14-b+q,1,"k"); g.l(8,25-b,4,22-b-q,2,"o"); g.e(3,19-b-q,2.6,3.4,"o"); return g
def seen(p,m,x=0):
    g=G(26,13); q=S(TAU*p); k="G" if x=="read" else "w"; g.poly([(7,6),(0,1+q),(2,6+q),(0,12+q)],"s"); g.e(14,6.5,10,4.6,"b"); g.poly([(11,3),(15,0),(18,3)],"s"); g.poly([(13,9),(11,12+q*.5),(17,10)],"s"); g.r(20,5,1,2,"E"); g.l(18,3,17,10,1,"s")
    for o in(0,3): g.l(7+o,6,8+o,8,1,k); g.l(8+o,8,11+o,4,1,k)
    return g
def jelly(p,m,x=0):
    g=G(24,32); q=S(TAU*p); w=10-q*1.3; g.e(12,10,w,9+q*.8,"j",-9,11)
    for i in range(6):
        for j in range(17-i%2*4): g.p(4+i*3.1+S(TAU*p-j*.35+i)*1.5,12+j,"t" if j<9 else "u")
    g.r(12-w,10,w*2,2,"l"); g.e(12,6.6,4.6,4.2,"d"); a=p*TAU
    for k in range(16):
        t=a-k/16*TAU; g.p(12+C(t)*4.4,6.6+S(t)*4,"G" if k<9 else "j")
    g.r(8,11,1,1,"E"); g.r(16,11,1,1,"E"); return g
def danm(p,m,x=0):
    g=G(20,10); q=S(TAU*p); g.poly([(6,5),(0,1+q),(1,5),(0,9+q)],"t"); g.e(11,5,7.5,3.8,"y"); g.r(6,4,3,1,"k"); g.r(10,4,2,1,"k"); g.r(7,6,5,1,"k"); g.r(15,4,1,1,"E"); g.poly([(9,1),(12,0),(13,2)],"t"); return g
def bat(p,m,x=0):
    g=G(38,22); q=C(TAU*p); u=10-q*8
    for sg in(-1,1):
        X=lambda d:19+sg*d
        g.poly([(X(3),9),(X(11),u-1),(X(18),u+4),(X(15),u+8),(X(12),u+6),(X(9),13+q),(X(6),12),(X(3),15)],"v"); g.l(X(3),9,X(11),u-1,1,"p"); g.l(X(11),u-1,X(18),u+4,1,"p"); g.l(X(11),u-1,X(12),u+6,1,"p"); g.l(X(11),u-1,X(8),12,1,"p")
    g.e(19,12,4,5.6,"p"); g.e(19,7,4,3.6,"p"); g.poly([(15,6),(15,0),(18,4)],"p"); g.poly([(23,6),(23,0),(20,4)],"p"); g.poly([(17,10),(22,10),(20,16),(19,16)],"w"); g.r(18,11,1,1,"r"); g.r(20,11,1,1,"r"); g.p(19,11,"r"); g.r(18,6,2,2,"g"); g.r(21,6,2,2,"g"); g.p(20,6,"d"); g.p(19,6,"E"); g.p(22,6,"E"); g.p(18,18,"d"); g.p(20,18,"d"); return g
def bone(p,m,x=0):
    g=G(22,34); b=abs(S(TAU*p))*m
    g.leg(12,20-b,33,p+.5,m,"n",1,4,1.2,"n"); g.leg(9,20-b,33,p,m,"w",1,4,1.2,"w"); g.l(11,11-b,10,20-b,1,"w")
    for j in range(4): g.l(7+j*.5,12-b+j*2,14-j*.5,12-b+j*2,1,"w" if j%2==0 else "n")
    g.l(8,20-b,13,20-b,1,"w"); a=S(TAU*p)*4*max(m,.25); g.l(8,12-b,5-a*.3,16-b,1,"w"); g.l(5-a*.3,16-b,6-a,20-b,1,"w"); g.l(13,12-b,16+a*.3,16-b,1,"n"); g.l(16+a*.3,16-b,17+a,19-b,1,"n")
    g.e(12,5.5-b,5,4.6,"w"); g.r(9,9-b,6,2,"w"); g.r(11,5-b,2,2,"k"); g.r(15,5-b,2,2,"k"); g.p(12,6-b,"G"); g.p(15,6-b,"G"); g.p(14,8-b,"k")
    for i in(10,12,14): g.p(i,10-b,"k")
    g.e(12,3.4-b,5.6,3.2,"c",-9,3.4-b); g.r(2,3-b,6,2,"c"); g.poly([(9,11-b),(3,13+S(TAU*p)-b),(2,16+S(TAU*p)*2-b),(9,14-b)],"r"); return g
def clock(p,m,x=0):
    ring=x=="ringing"; g=G(24,28); b=abs(S(TAU*p))*2*m; o=(1 if int(p*8)%2 else -1) if ring else 0
    g.leg(8,21-b,27,p,m,"k",1,2,-.5,"k"); g.leg(16,21-b,27,p+.5,m,"k",1,2,.5,"k"); g.e(6+o,6-b,4,3.2,"y",-9,7-b); g.e(18+o,6-b,4,3.2,"y",-9,7-b); g.r(11+o*2,2-b,2,4,"k"); g.e(12+o,14-b,9.6,9.2,"r"); g.e(12+o,14-b,7.4,7,"w"); 
    for t in range(12): g.p(12+o+C(t*TAU/12)*6,14-b+S(t*TAU/12)*5.6,"k")
    g.l(12+o,14-b,12+o,9.6-b,1,"G" if ring else "k"); g.l(12+o,14-b,9+o,15-b,1,"k"); g.r(14+o,11-b,1,2,"E"); g.r(9+o,11-b,1,2,"E"); g.r(11+o,18-b,3,2 if ring else 1,"k"); return g
def bear(p,m,x=0):
    g=G(22,26); q=S(TAU*p)*m; b=max(0,q)*2; g.e(5,5-b,3,3,"g"); g.e(16,5-b,3,3,"g"); g.e(7,22-b*.6,3.4,3,"d"); g.e(15,22-b*.6,3.4,3,"d"); g.e(10.8,17-b,8-q*.7,7+q*.6,"g"); g.e(10.8,9-b,7.4,6.4,"g"); g.e(3.6,15-b-q*2,2.4,3.2,"g"); g.e(18.4,15-b+q*2,2.4,3.2,"g"); g.e(11,18-b,4,4,"l"); g.e(13,11-b,3,2,"l"); g.r(13,10-b,2,1,"k"); g.r(10,8-b,1,2,"E"); g.r(16,8-b,1,2,"E"); g.l(6,6-b,8,4-b,1,"h"); g.p(5,14-b,"h"); g.p(5,15-b,"h"); return g
def nf(p,m,x=0):
    g=G(24,32); 
    R=[(21-i*2.6+S(TAU*p+i)*1.3,28+S(TAU*p+i*1.9)*3) for i in range(8)]; g.poly([(4,12),(6,5),(12,1),(18,5),(20,12)]+R,"v")
    for j in range(32):
        for i in range(12,24):
            if g.g[j][i]!=".":
                k=((i//3)+((j+int(p*8))//3))%2; g.g[j][i]="G" if k and (i*7+j*3)%5 else "k"
                if (i-12)*3+(j%5)>30: g.g[j][i]="."
    g.e(9,11,1.6,2.6,"k"); g.r(9,11,1,2,"E"); g.e(16,11,1.6,2.6,"v"); g.r(16,11,1,2,"E"); g.l(7,16,7,27,1,"w"); return g
def cat(p,m,x=0):
    g=G(32,28); q=S(TAU*p)
    for X,o in((9,0),(21,.5)): g.leg(X,24,27,p+o,m,"k",2,2,0)
    for j in range(12): g.p(28+S(j*.35+TAU*p)*2.2,24-j*1.2,"k"); g.p(29+S(j*.35+TAU*p)*2.2,24-j*1.2,"k")
    g.e(15,11,7,6,"k"); g.poly([(8,10),(8,1),(13,6)],"k"); g.poly([(22,10),(22,1),(17,6)],"k"); g.poly([(9,7),(9,4),(11,6)],"p"); g.poly([(21,7),(21,4),(19,6)],"p"); g.r(12,10,2,2,"G"); g.r(18,10,2,2,"G"); g.p(13,10,"k"); g.p(19,10,"k"); g.p(16,13,"p")
    g.poly([(3,15),(27,15),(26,25),(4,25)],"c"); g.poly([(3,15),(0,18+q*.4),(3,19)],"b"); g.poly([(27,15),(30,18-q*.4),(27,19)],"b"); g.r(3,15,25,1,"b"); g.r(13,16,4,9,"t"); g.l(6,20,9,20,1,"d"); g.l(7,18,7,22,1,"d"); g.r(10,14,3,3,"k"); g.r(18,14,3,3,"k"); return g
def been(p,m,x=0):
    g=G(24,28); b=abs(S(TAU*p))*m; g.leg(9,20-b,27,p,m,"d",2,3,.6,"k"); g.leg(15,20-b,27,p+.5,m,"d",2,3,.6,"k"); g.e(12,13-b,9.6,9.4,"y"); g.poly([(4,6-b),(10,3-b),(7,9-b)],"o"); g.l(5,19-b,9,22-b,1,"o"); g.l(18,18-b,15,21-b,1,"o"); g.r(2,9-b,21,1,"k"); g.r(5,9-b,7,4,"k"); g.r(14,9-b,8,4,"k"); g.r(6,10-b,2,1,"G"); g.r(15,10-b,2,1,"G"); g.l(9,17-b,16,18-b,1,"k"); g.p(17,17-b,"k"); g.l(3,14-b,1,18-b+S(TAU*p)*2,1,"d"); g.l(21,14-b,23,17-b-S(TAU*p)*2,1,"d"); return g
def merit(p,m,x=0):
    g=G(32,20); q=S(TAU*p); g.poly([(8,10),(0,3+q*1.5),(3,10+q),(0,17+q*1.5)],"s"); g.e(18,10,12.5,8,"w"); g.poly([(14,3),(19,0),(24,3)],"s"); g.poly([(15,16),(12,19+q),(21,17)],"s"); g.r(20,13,12,2,"k"); g.r(25,7,2,2,"G")
    for i in range(3): g.l(8+i*4,5,10+i*4,10,1,"y"); g.l(10+i*4,10,8+i*4,14,1,"y")
    g.e(25.5,7.5,2.4,2.4,"y"); g.r(25,7,2,2,"E"); g.l(4,11+q,1,14+q*2,1,"r"); return g
def fox(p,m,x=0):
    g=G(44,30); b=abs(S(TAU*p))*m; q=S(TAU*p)
    for X,o in((21,.55),(32,.05)): g.leg(X,18-b,29,p+o,m,"n",1,4.4,.8)
    g.poly([(18,14-b),(10,12-b+q),(4,6+q),(8,3+q),(12,8+q),(19,17-b)],"f"); g.poly([(4,6+q),(8,3+q),(9,5+q),(6,8+q)],"w"); g.l(5,5+q,4,9+q,1,"n"); g.r(1,10+q,7,8,"r"); g.r(2,11+q,5,6,"G"); g.r(1,9+q,7,1,"n"); g.r(2,18+q,5,1,"n"); g.l(4,19+q,4,21+q,1,"y")
    g.poly([(17,13-b),(24,11-b),(33,11-b),(35,16-b),(31,20-b),(20,20-b)],"f"); g.poly([(30,12-b),(34,6-b),(38,8-b),(36,16-b)],"f"); g.poly([(33,6-b),(39,6-b),(43,10-b),(38,12-b),(33,11-b)],"f"); g.poly([(33,7-b),(32,0),(36,5-b)],"f"); g.poly([(36,6-b),(37,1),(39,6-b)],"n"); g.poly([(37,10-b),(43,10-b),(38,12-b),(34,16-b),(33,12-b)],"w"); g.p(43,10-b,"n"); g.r(38,8-b,2,1,"E")
    for X,o in((19,.0),(30,.5)): g.leg(X,18-b,29,p+o,m,"s",2,4.4,.8,"n")
    return g
def cour(p,m,x=0):
    g=G(40,32); q=S(TAU*p); g.r(2,8,12,12,"t"); g.r(2,8,12,2,"y"); g.l(5,13,11,13,1,"y"); g.l(8,11,8,17,1,"y")
    g.poly([(14,22),(16,12),(20,9),(25,12),(26,22)],"w"); g.poly([(14,22),(8,24+q),(13,26+q),(24,25)],"w"); g.l(23,14,31,17,2,"w"); g.e(21,6,5.4,5,"h"); g.r(21,5,6,4,"k"); g.r(23,6,1,2,"G"); g.r(26,6,1,2,"G")
    g.poly([(4,21),(24,23),(30,16),(33,16),(36,24),(30,27),(8,27)],"s"); g.l(31,16,30,12,1,"k"); g.l(28,12,32,12,1,"k"); g.r(35,20,2,2,"G"); g.r(3,22,2,1,"R")
    for X in(9,32): g.e(X,28,3.6,3.4,"k"); a=p*TAU; g.p(X+C(a)*2,28+S(a)*2,"g"); g.p(X-C(a)*2,28-S(a)*2,"g"); g.p(X,28,"g")
    for i in range(3): g.l(1-i,24+i*2,-3+int(p*8)%4,24+i*2,1,"a")
    return g
PAL={
"mochi":dict(b="#fbf3ea",s="#b9aac0",t="#d9984f",r="#b8353a",R="#7e2030",h="#e9d3b4",d="#5a4660",c="#e58a90",E="#1d1626"),
"capybuddha":dict(b="#94603f",e="#6d4433",d="#472b2a",f="#b27a4d",n="#2f1c20",y="#f2a52e",l="#5d9c46",w="#e9e0d0",E="#1a0f14"),
"grindrat":dict(g="#8b7f8e",u="#5c5266",p="#c07c84",c="#3a4668",d="#232a44",e="#2f3854",w="#d9d3d8",r="#d43a42",k="#5a3a2a",G="#ffd83a",E="#ffb0a0"),
"touchgrass":dict(g="#4c8f3c",l="#a4dc4e",s="#2c5f3a",h="#d9c7ae",n="#9a6f66",o="#8a7458",k="#2c2230",d="#43323c",E="#15101c"),
"tomorrowcamel":dict(c="#c18a4e",e="#875a3a",d="#4a2f2a",r="#a02f3c",w="#eadfc8",k="#4a2430",y="#e8a83c",E="#1a1016"),
"burnout":dict(r="#8f2430",d="#561a2c",o="#d9552e",G="#ffc23c",w="#5a1f3a",k="#2a1424",u="#3a1430",E="#ffe9a0"),
"sheetghost":dict(w="#cfc9dd",s="#8f88ae",b="#7f9ccc",k="#1e1830",G="#8ff0ff",p="#a86f3e",E="#8ff0ff"),
"vendcrab":dict(m="#a83240",c="#6f2036",k="#1c1626",G="#5cf0d8",Y="#ffd24a",B="#ff6aa8",l="#d9d3e0",o="#cf6a34",s="#8a3f2c",E="#160e14"),
"seenfish":dict(b="#54809f",s="#35566f",w="#7fb4d8",G="#6ff0ff",E="#0e1420"),
"buffering":dict(j="#4fa3bd",l="#a9ecee",t="#4b90ad",u="#2f6484",d="#1b4460",G="#9ffcff",E="#0c2030"),
"danmaku":dict(y="#eadcb4",t="#c94a78",k="#8f2450",E="#170f1a"),
"properbat":dict(p="#4a3b66",v="#7a4f86",w="#ddd4e4",r="#d83a4a",g="#a9e6f4",d="#241a38",E="#10101c"),
"contrabone":dict(w="#ded5c0",n="#9a8c84",k="#1c1424",G="#7dffb0",c="#2f62b8",r="#b8303f",E="#1c1424"),
"snoozer":dict(r="#c03f44",w="#efe5d2",k="#31243a",y="#e2a03a",G="#ff4a4a",E="#1a1220"),
"gummybear":dict(g="#d23a56",d="#8f2044",l="#ff8a8f",h="#ffd6cf",k="#4a1030",E="#30081e"),
"notfound":dict(v="#c9c2dc",w="#8c84ac",k="#17121f",G="#ff3fd0",E="#ff3fd0"),
"catbox":dict(k="#2a2236",p="#a85a72",G="#ffe04a",c="#a8743f",b="#d09a56",t="#e2c890",d="#6b4428",E="#ffe04a"),
"hasbeen":dict(y="#b8a86a",o="#857648",k="#1c1624",d="#5f5340",G="#ff9ad0",E="#1c1624"),
"meritfish":dict(w="#94402c",s="#632a28",k="#2c1218",y="#e2a640",r="#d43a3a",G="#ffe08a",E="#2c1218"),
"lanternfox":dict(f="#d9682c",s="#a3441f",w="#f0dfc4",n="#3a1c26",r="#b82a2c",G="#ffcf5c",y="#e8a83c",E="#160c12"),
"soulcourier":dict(h="#2f8f86",k="#1a1626",w="#c5d6e2",t="#256f6c",y="#ffe08a",s="#5a5478",g="#9a94b8",G="#8ff0ff",R="#ff4a4a",a="#8ff0ff",E="#8ff0ff")}
FN=dict(mochi=(mochi,6,"toasty"),capybuddha=(capy,6,"soak"),grindrat=(rat,6,"wired"),touchgrass=(sheep,6,"munch"),tomorrowcamel=(camel,6,None),burnout=(dragon,6,None),sheetghost=(sheet,6,None),vendcrab=(crab,6,None),seenfish=(seen,4,"read"),buffering=(jelly,8,None),danmaku=(danm,4,None),properbat=(bat,6,None),contrabone=(bone,6,None),snoozer=(clock,6,"ringing"),gummybear=(bear,6,None),notfound=(nf,6,None),catbox=(cat,6,None),hasbeen=(been,6,None),meritfish=(merit,6,None),lanternfox=(fox,6,None),soulcourier=(cour,4,None))
LOOP={"sheetghost","seenfish","buffering","danmaku","properbat","notfound","meritfish","soulcourier"}
WHEN=dict(toasty=["near:tag:warm"],soak=["inWater"],wired=["has:hyped"],munch=["doing:forage"],read=["watched"],ringing=["doing:ring"])
def build(k):
    f,n,pose=FN[k]; walk=[f(i/n,1).rows() for i in range(n)]
    idle=walk if k in LOOP else [f(0,0).rows()]
    P=f(0,0,pose).rows() if pose else None
    A=idle+walk+([P] if P else []); W=len(A[0][0]); x0=min(min((r.find(next((c for c in r if c!="."),"~")) if r.strip(".") else 99) for r in a) for a in A); x1=max(max(len(r.rstrip(".")) for r in a) for a in A); H=len(A[0]); y0=min(next(i for i,r in enumerate(a) if r.strip(".")) for a in A); y1=max(max(i for i,r in enumerate(a) if r.strip(".")) for a in A)+1
    cut=lambda a:[r[x0:x1] for r in a[y0:y1]]
    used=set("".join("".join(r) for a in A for r in a))-{"."}; pal={c:v for c,v in PAL[k].items() if c in used}; miss=used-set(pal); assert not miss,(k,miss)
    out=dict(palette=pal,frames=[cut(a) for a in idle]); 
    if k not in LOOP: out["walk"]=[cut(a) for a in walk]
    if P: out["poses"]={pose:{"when":WHEN[pose],"rows":cut(P)}}
    return out
if __name__=="__main__":
    from PIL import Image
    im=Image.new("RGB",(1500,1130),(58,52,84)); x=y=10
    for k in FN:
        o=build(k)
        L=[o["frames"][0]]+(o.get("walk") or o["frames"])[1:4]+[p["rows"] for p in o.get("poses",{}).values()]
        for a in L:
            if x+len(a[0])*5>1490: x=10;y+=190
            for j,r in enumerate(a):
                for i,c in enumerate(r):
                    if c!=".":
                        v=tuple(int(o["palette"][c][q:q+2],16) for q in(1,3,5)); im.paste(v,(x+i*4,y+j*4,x+i*4+4,y+j*4+4))
            x+=len(a[0])*4+8
        x+=8
    im.save(sys.argv[1] if len(sys.argv)>1 else "/tmp/gewai-sheet.png")
