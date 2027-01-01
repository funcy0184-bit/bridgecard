# 《格外》守夜的怪物和建築，共用 rig.py 的筆。寫回資料：python3 night.py --write；預覽：python3 night.py 輸出.png
import json,sys,os
sys.dont_write_bytecode=True; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rig import G,S,C,TAU
from big import trim,pal
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"../../public/gewai/data/vigil.json")
def crawl(p):
    g=G(28,24); q=S(TAU*p); b=abs(q)
    for i,X in enumerate((7,12,17,22)): g.leg(X,17-b,23,p+i*.25,1,"d",1,3,(-1 if X<14 else 1))
    g.poly([(4,10-b),(8,5-b),(13,7-b),(18,3-b),(24,8-b),(25,17-b),(18,20-b),(8,20-b),(3,16-b)],"b"); g.poly([(8,5-b),(7,0-b+q),(12,6-b)],"b"); g.poly([(18,4-b),(21,-1-b-q),(22,7-b)],"b"); g.r(5,12-b,3,3,"d"); g.r(10,16-b,4,2,"d")
    g.r(16,9-b,3,4,"G"); g.r(22,9-b,2,4,"G"); g.l(15,16-b,24,16-b,1,"m"); 
    for i in(16,18,20,22): g.p(i,15-b,"w")
    return g
def runner(p):
    g=G(30,20); q=S(TAU*p); b=abs(q)*1.5
    for X,o in((8,.5),(20,0),(10,0),(22,.5)): g.leg(X,12-b,19,p+o,1,"d",1,5,1)
    g.poly([(3,10-b),(12,5-b),(22,4-b),(29,9-b),(24,13-b),(8,14-b)],"b"); g.poly([(4,10-b),(0,4-b+q*2),(8,8-b)],"d"); g.poly([(20,5-b),(17,0-b),(24,5-b)],"b"); g.r(22,7-b,4,2,"G"); g.l(23,11-b,28,10-b,1,"w"); return g
def flyer(p):
    g=G(36,24); q=C(TAU*p); u=9-q*7
    for sg in(-1,1):
        X=lambda d:18+sg*d
        g.poly([(X(2),11),(X(9),u),(X(17),u+3),(X(13),u+7),(X(10),u+6),(X(7),13+q)],"d"); g.l(X(2),11,X(9),u,1,"b"); g.l(X(9),u,X(17),u+3,1,"b")
    g.e(18,13,5.5,6,"b"); g.poly([(14,8),(13,2),(18,7)],"b"); g.poly([(22,8),(23,2),(18,7)],"b"); g.r(15,11,2,3,"G"); g.r(20,11,2,3,"G"); g.l(16,17,20,17,1,"w"); g.l(18,19,18+q*2,23,1,"d"); return g
def brute(p):
    g=G(48,50); q=S(TAU*p); b=abs(q)*1.5
    for X,o in((15,.5),(30,0)): g.leg(X,36-b,49,p+o,1,"d",7,4,1,"b")
    g.poly([(6,18-b),(14,8-b),(30,6-b),(41,14-b),(43,30-b),(36,41-b),(12,41-b),(5,32-b)],"b"); g.poly([(24,10-b),(27,0-b),(33,1-b),(36,10-b)],"b"); 
    for x,y in((10,16),(17,30),(12,24),(27,34),(34,31)): g.r(x,y-b,5,4,"d")
    g.r(26,13-b,5,4,"G"); g.r(36,13-b,4,4,"G"); g.poly([(24,22-b),(42,21-b),(40,29-b),(27,30-b)],"k"); 
    for i in range(4): g.poly([(26+i*4,22-b),(29+i*4,22-b),(27.5+i*4,26-b)],"w")
    a=q*4; g.l(9,20-b,3+a,32-b,6,"d"); g.l(3+a,32-b,4+a,41-b,7,"b"); g.l(40,20-b,45-a,32-b,5,"b"); g.l(45-a,32-b,43-a,41-b,6,"d"); g.r(20,14-b,2,8,"m"); g.r(18,17-b,6,2,"m"); return g
DARK=dict(b="#4a3a78",d="#2c2150",m="#8a2f7a",k="#140d22",w="#f0e4ff",G="#ff4fd0")
def wall(lv,hurt=0):
    h=[18,34,44,54][lv]; g=G(20,58); t=58-h
    if lv==0:
        for x in(3,14): g.r(x,46,2,12,"d")
        g.l(3,50,15,48,1,"d"); return g
    n=[0,3,4,4][lv]; w=[0,5,4,4][lv]
    for i in range(n):
        x=1+i*(w+(0 if lv>1 else 1)); y=t+(i%2)*3; g.r(x,y+3,w,58,"w" if lv<3 else "s"); g.poly([(x,y+4),(x+w/2-.5,y-1),(x+w-1,y+4)],"w" if lv<3 else "s"); g.r(x+w-1,y+3,1,58,"d"); 
    g.r(0,t+13,18,3,"r" if lv<3 else "y"); g.r(0,46,18,3,"r" if lv<3 else "y")
    if lv>1:
        for x in(2,8,14): g.r(x,t+14,1,1,"k")
    if lv==3: g.r(7,t+22,5,6,"G"); g.r(6,t+21,7,1,"y"); g.r(6,t+28,7,1,"y")
    return g
def lamp(lv):
    g=G(20,56)
    if lv==0:
        g.r(8,50,3,6,"d"); g.l(5,55,14,55,1,"d"); return g
    g.r(8,16,3,40,"w"); g.r(10,16,1,40,"d"); g.r(5,53,9,3,"s"); g.l(9,26,15,20,2,"w"); g.r(3,2,13,2,"r"); g.poly([(4,2),(9.5,-3),(15,2)],"r"); g.r(4,4,11,11,"k"); g.r(5,5,9,9,"G"); g.r(9,4,1,11,"k"); g.r(3,15,13,2,"r")
    if lv>1: g.r(1,6,2,7,"G"); g.r(16,6,2,7,"G"); g.r(0,5,4,1,"y"); g.r(15,5,4,1,"y")
    return g
def glow(p):
    g=G(16,18); q=S(TAU*p)*1.2; g.l(8,17,8+q,7,1,"g"); g.l(8,14,3+q*.5,10,1,"g"); g.l(8,13,13+q*.5,9,1,"g"); g.e(8+q,5,2.6,2.6,"G"); g.e(3+q*.5,9,1.3,1.3,"G"); g.e(13+q*.5,8,1.3,1.3,"G"); g.p(8+q,4,"w"); return g
WOOD=dict(w="#a8703f",d="#5e3a2c",r="#7a4a30",k="#2a1822",s="#8088ac",y="#e0a83e",G="#ffd06a")
def pack(F,P): A=trim([f.rows() for f in F]); return dict(palette=pal(A,P),frames=A)
def walk(f): return pack([f(i/6) for i in range(6)],DARK)
def solo(f): A=[r for r in f.rows()]; w=[i for r in A for i,c in enumerate(r) if c!="."]; y=next(i for i,r in enumerate(A) if r.strip(".")); B=[r[min(w):max(w)+1] for r in A[y:]]; return dict(palette=pal([B],WOOD),frames=[B])
D=dict(crawl=walk(crawl),runner=walk(runner),flyer=walk(flyer),brute=walk(brute),**{f"wall{i}":solo(wall(i)) for i in range(4)},**{f"lamp{i}":solo(lamp(i)) for i in range(3)},glow=pack([glow(i/6) for i in range(6)],dict(g="#4c8a5a",G="#ffe07a",w="#fffbe0")))
DIM=dict(id="vigil",name="營地",text="",law="",size=[1500,520],gravity=[0,1],drag=0.02,bounce=0,timeScale=1,night="cycle",sky=dict(day=["#176f8a","#ffe39a"],dusk=["#3b1268","#ff6f3d"],night=["#080c34","#2f6fd0"]),music=dict(root=196,scale=[0,3,5,7,10,12],wave="triangle",bpm=84),
 biomes=[dict(id="snow",name="雪山腳",scenery="peaks",width=1,surface=.76,amp=0,freq=.01,top="snow",topDepth=4,sub="soil",subDepth=30,deep="stone",caves=0,ridge=["#a9c3dd","#c9dcec"],tufts=dict(cells=["snow"],chance=.25),features=[dict(tree=dict(trunk="wood",leaf="leaf",h=[18,30],r=[7,10],shape="pine",cap="snow"),every=52,chance=.75)]),
  dict(id="alley",name="營地",scenery="forest",width=1.5,surface=.76,amp=0,freq=.01,top="grass",topDepth=2,sub="soil",subDepth=30,deep="stone",caves=0,ridge=["#8fbf9a","#b5d8b4"],tufts=dict(cells=["leaf","leaf","berry"],chance=.28),features=[dict(tree=dict(trunk="wood",leaf="leaf",h=[16,24],r=[8,12],shape="round",fruit=.03),every=74,chance=.6)]),
  dict(id="town",name="便利鎮外",scenery="city",width=1,surface=.76,amp=0,freq=.01,top="concrete",topDepth=3,sub="soil",subDepth=30,deep="stone",caves=0,ridge=["#8aa6b8","#b2c8d2"],tufts=dict(cells=["leaf"],chance=.06),features=[dict(stamp="powerpole",every=130,chance=.8),dict(stamp="conbini",every=150,chance=.7),dict(stamp="lamppost",every=110,chance=.6)])],
 camp=dict(x=.5,flat=150,tree=False,stamps=[["ship",-52],["tent",34]],props=[]))
if "--write" in sys.argv: json.dump(dict(dim=DIM,art=D),open(OUT,"w",encoding="utf8"),ensure_ascii=False,indent=1)
elif len(sys.argv)>1:
    from PIL import Image
    im=Image.new("RGB",(1300,330),(52,60,110)); x=8;y=8
    for k,s in D.items():
        for a in s["frames"][:3]:
            for j,r in enumerate(a):
                for i,c in enumerate(r):
                    if c!=".": im.paste(tuple(int(s["palette"][c][q:q+2],16) for q in(1,3,5)),(x+i*3,y+j*3,x+i*3+3,y+j*3+3))
            x+=len(a[0])*3+9
            if x>1200: x=8;y+=165
    im.save(sys.argv[1])
