# 《格外》原型「第一隻」的圖：吃石頭拉香菇的牠、石頭、香菇、果叢、鍋子、裂縫。寫回：python3 seed.py --write；預覽：python3 seed.py 輸出.png
import json,sys,os
sys.dont_write_bytecode=True; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rig import G,S,C,TAU
from big import trim,pal
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"../../public/gewai/data/seed.json")
def beast(p,pose=None):
    g=G(42,32); m=1 if pose is None else 0; b=abs(S(TAU*p))*m; q=S(TAU*p); fat=2 if pose=="chew" else 0; push=pose=="push"; b=-1 if push else b
    for X,o in((12,.5),(26,0)): g.leg(X,22-b,31,p+o,m,"d",4,2.4,.3)
    g.e(18,16-b,14+fat*.5,10+fat*.6,"b"); g.e(17,20-b,11+fat,6,"l"); g.poly([(5,12-b),(12,5-b),(22,5-b),(28,10-b),(20,9-b),(10,11-b)],"m")
    for x,h in((9,3),(15,5),(21,4)): g.r(x,8-h-b,2,h,"s"); g.e(x+.5,7-h-b,2.8,1.9,"c"); g.p(x,6-h-b,"w")
    for i in range(6,26,4): g.p(i,11-b+(i%3),"g")
    # 頭：很大的下巴，拿來咬石頭
    o=6 if pose=="eat" else 0; g.poly([(25,9-b),(33,7-b),(39,11-b),(39,16-b),(26,17-b)],"b"); 
    if o: g.poly([(27,16-b),(39,15-b),(38,21-b),(28,21-b)],"k"); 
    g.poly([(25,16-b+o),(39,16-b+o),(40,20-b+o),(35,24-b+o*.6),(26,22-b+o*.6)],"l")
    for i in range(4): g.r(28+i*3,15-b,2,2,"w"); 
    if o:
        for i in range(3): g.r(29+i*3,20-b,2,2,"w")
    if fat: g.e(33,19-b,6,5,"l")
    g.r(33,10-b,2,1 if push or pose=="chew" else 3,"E"); g.r(38,11-b,2,2,"k"); g.poly([(26,9-b),(23,3-b),(29,6-b)],"b"); g.p(25,6-b,"p")
    for X,o2 in((9,0),(23,.5)): g.leg(X,23-b,31,p+o2,m,"b",4,2.4,.3)
    g.e(4,15-b-(2 if push else 0),2.6,2.6,"d"); return g
BP=dict(b="#8d8096",d="#544a68",l="#b9aab4",m="#5f8f4a",g="#8fbf5a",s="#f0dfc4",c="#d8553f",w="#fff4e0",k="#231a30",E="#1a1220",p="#d98a92")
def stone(p):
    g=G(12,12); g.e(5.5,5.5,5,5,"a"); g.e(4.6,4.4,3,2.8,"b"); g.r(7,7,2,2,"d"); g.r(3,8,2,1,"d"); g.p(4,3,"w"); return g
def shroom(p):
    g=G(14,13); g.r(5,7,4,5,"s"); g.e(6.5,5,6.2,4.6,"c",-9,7); g.r(1,7,12,1,"d"); g.r(4,3,2,2,"w"); g.r(9,4,2,1,"w"); g.p(7,1,"w"); return g
def bush(n):
    g=G(30,22); g.e(9,14,8.4,7,"n"); g.e(20,14,8.6,7,"n"); g.e(15,10,9.5,8.5,"g"); g.e(12,8,4.5,3.4,"l"); g.r(13,18,3,4,"t")
    if n:
        for x,y in((8,13),(14,9),(20,12),(17,16),(11,17)): g.e(x,y,1.9,1.9,"r"); g.p(x-1,y-1,"w")
    return g
def pot(n):
    g=G(34,28); g.l(3,26,8,16,1,"t"); g.l(30,26,25,16,1,"t"); g.l(11,27,22,25,2,"t"); g.l(22,27,11,25,2,"t"); g.poly([(13,25),(16,20),(20,25)],"G"); g.e(16.5,16,10.5,7.5,"k",12); g.r(5,11,24,2,"i"); g.r(8,13,2,5,"i")
    if n:
        for x,y in((11,9),(17,8),(22,9)): g.e(x,y,3.4,2.6,"c",-9,11); g.p(x-1,y-1,"w")
    return g
def crack():
    g=G(16,14); g.poly([(0,0),(16,0),(13,5),(10,4),(9,10),(6,12),(6,6),(2,5)],"k"); g.l(4,2,8,9,1,"p"); g.l(11,2,8,6,1,"p"); return g
P=dict(n="#2f6b48",a="#8a90b4",b="#b4bad8",d="#5c6088",w="#fff6e4",s="#f3e4c8",c="#dc5a40",g="#4c9a50",l="#86c860",t="#6e4a38",r="#e8475a",G="#ffb84a",k="#231c34",i="#565078",p="#7f78b0")
def one(*F): A=trim([f.rows() for f in F]); return dict(palette=pal(A,P),frames=A)
def make():
    A=trim([beast(0,"idle").rows()]+[beast(i/6).rows() for i in range(6)]+[beast(0,k).rows() for k in("eat","chew","push")])
    return dict(beast=dict(palette=pal(A,BP),frames=A[:1],walk=A[1:7],poses=dict(eat=dict(rows=A[7]),chew=dict(rows=A[8]),push=dict(rows=A[9]))),stone=one(stone(0)),shroom=one(shroom(0)),bush0=one(bush(0)),bush1=one(bush(1)),pot0=one(pot(0)),pot1=one(pot(1)),crack=one(crack()))
if __name__=="__main__":
    D=make()
    if "--write" in sys.argv: json.dump(D,open(OUT,"w",encoding="utf8"),ensure_ascii=False,indent=1)
    else:
        from PIL import Image
        im=Image.new("RGB",(1300,320),(70,70,110)); x=8;y=8
        for s in D.values():
            for a in s["frames"]+s.get("walk",[])[1:3]+[v["rows"] for v in s.get("poses",{}).values()]:
                if x+len(a[0])*4>1290: x=8;y+=140
                for j,r in enumerate(a):
                    for i,c in enumerate(r):
                        if c!=".": im.paste(tuple(int(s["palette"][c][q:q+2],16) for q in(1,3,5)),(x+i*4,y+j*4,x+i*4+4,y+j*4+4))
                x+=len(a[0])*4+10
        im.save(sys.argv[1])
