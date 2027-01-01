# 《格外》四隻守關 Boss 和 11 種物件的畫法，共用 rig.py 的筆。預覽：python3 big.py 輸出.png；寫回資料：python3 big.py --write
import json,re,sys,os,math
sys.dont_write_bytecode=True; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from rig import G,S,C,TAU
HERE=os.path.dirname(os.path.abspath(__file__)); DATA=os.path.join(HERE,"../../public/gewai/data/")

class Low(G): # 整張往下移 14 格，頭頂才不會被切掉（poly 逐格呼叫 p，不能再移一次）
    def poly(s,P,c):
        for j in range(-14,s.h-14):
            X=sorted(x0+(j-y0)/(y1-y0)*(x1-x0) for (x0,y0),(x1,y1) in zip(P,P[1:]+P[:1]) if (y0<=j)!=(y1<=j))
            for a,b in zip(X[::2],X[1::2]):
                for i in range(int(math.ceil(a-.5)),int(math.floor(b+.5))+1): s.p(i,j,c)
    def p(s,x,y,c): super().p(x,y+14,c)
    def e(s,x,y,a,b,c): super().e(x,y+14,a,b,c)
def overlord(p,pose=None):
    g=Low(116,106); q=S(TAU*p); down=pose=="down"; warn=pose=="warn"; b=q*1.2 if not down else 3; hy=(16 if down else -5 if warn else 0)+q*1.0
    # 遠側翅膀、尾巴
    w=14 if down else -8 if warn else q*3
    g.poly([(48,44+b),(30,10+w),(20,4+w),(24,22+w),(12,16+w),(20,34+w),(8,34+w),(26,50+b),(44,54+b)],"w")
    for X,Y in((20,4+w),(12,16+w),(8,34+w)): g.l(48,45+b,X,Y,2,"d")
    g.l(20,4+w,18,1+w,2,"k")
    P=[(38,66),(24,76),(12,80),(4,76-q*2),(2,68-q*3)]
    for i,(a,c) in enumerate(zip(P,P[1:])): g.l(a[0],a[1],c[0],c[1],12-i*3,"r")
    g.poly([(1,70-q*3),(-1,60-q*3),(4,64-q*3),(7,58-q*3),(7,70-q*3)],"G")
    for i,(x,y) in enumerate(((30,66),(21,71),(13,74))): g.poly([(x-3,y+1),(x-1,y-6),(x+3,y+1)],"k")
    # 遠側的腳
    g.e(62,74,8,11,"d"); g.r(56,82,15,6,"d"); 
    # 身體＝辦公大樓，肚子是亮著的窗戶
    g.e(52,58+b,23,24,"r"); g.poly([(46,40+b),(66,36+b),(74,56+b),(70,78+b),(52,82+b)],"r")
    g.poly([(58,40+b),(68,40+b),(75,58+b),(70,79+b),(56,81+b),(52,60+b)],"o")
    for j in range(6):
        for i in range(4):
            x=56+i*4+(1 if 1<j<5 else 0); y=44+b+j*6
            if g.g[int(y)+14][int(x)]=="o": g.r(x,y,3,4,"G" if (i*3+j*5+(2 if warn else 0))%4 and not (down and (i+j)%2) else "k")
    # 近側的腳
    g.e(46,72,11,13,"r"); g.e(47,73,8,9,"e"); g.r(38,83,20,6,"r"); 
    for i in range(3): g.poly([(52+i*4,86),(57+i*4,88),(52+i*4,89)],"y")
    for i in range(3): g.poly([(66+i*3,86),(70+i*3,88),(66+i*3,89)],"y")
    # 脖子、襯衫領、領帶
    nx=70; g.poly([(48,42+b),(56,28+hy),(68,18+hy),(78,24+hy),(70,46+b),(60,50+b)],"r")
    for i in range(5): g.poly([(47+i*3.4,42+b-i*5+hy*i/5),(42+i*3.6,36+b-i*5.6+hy*i/5),(51+i*3.4,37+b-i*5+hy*i/5)],"k")
    g.poly([(58,42+b),(74,36+b),(75,41+b),(60,48+b)],"s"); g.poly([(67,41+b),(72,40+b),(74,56+b+q),(70,61+b+q),(66,55+b+q)],"n"); g.r(68,40+b,4,3,"N")
    # 頭
    Y=hy
    if warn: g.poly([(74,27+Y),(96,36+Y),(98,40+Y),(80,38+Y),(70,32+Y)],"r"); g.poly([(80,25+Y),(100,26+Y),(96,36+Y),(80,32+Y)],"G")
    else: g.poly([(72,27+Y),(98,28+Y),(97,32+Y),(78,34+Y),(70,31+Y)],"e")
    g.poly([(62,14+Y),(72,8+Y),(86,10+Y),(102,18+Y),(105,23+Y),(102,27+Y),(76,29+Y),(64,28+Y)],"r"); g.poly([(84,10+Y),(102,18+Y),(105,22+Y),(90,20+Y)],"o")
    for i in range(5): g.poly([(82+i*4,26+Y),(85+i*4,26+Y),(84+i*4,30+Y)],"s")
    g.poly([(70,10+Y),(60,0+Y),(50,-2+Y),(60,8+Y),(66,16+Y)],"k"); g.poly([(76,9+Y),(70,0+Y),(64,-3+Y),(70,8+Y)],"d"); g.p(101,20+Y,"k"); g.r(99,19+Y,2,1,"k")
    if down: g.l(80,16+Y,87,19+Y,1,"k"); g.l(80,19+Y,87,16+Y,1,"k")
    else: g.r(80,15+Y,8,4,"k"); g.r(82,16+Y,5,2,"E"); g.l(78,12+Y,89,16+Y,2,"e"); g.r(80,19+Y,8,2,"p")
    # 便利貼皇冠
    for i,(x,h) in enumerate(((66,0),(71,-3),(76,-1))): g.r(x,5+Y+h-6,5,7,"yYy"[i]); g.r(x+1,7+Y+h-6,3,1,"k"); g.r(x+1,9+Y+h-6,2,1,"k")
    # 手拿咖啡
    a=(-10 if warn else 6 if down else q); g.l(62,52+b,78,60+b+a,5,"r"); g.l(78,60+b+a,84,56+b+a,4,"r"); g.r(82,46+b+a,10,11,"s"); g.r(82,46+b+a,10,2,"k"); g.r(92,49+b+a,3,1,"s"); g.r(94,49+b+a,1,5,"s"); g.r(92,53+b+a,3,1,"s"); g.r(85,51+b+a,4,3,"r")
    return g
def whale(p,pose=None):
    g=G(128,72); q=S(TAU*p); down=pose=="down"; warn=pose=="warn"; t=q*4 if not down else 9
    g.poly([(26,34),(14,28+t),(4,14+t),(0,8+t),(12,12+t),(18,20+t),(22,10+t),(32,4+t),(30,16+t),(28,24+t)],"d"); g.poly([(14,27+t*.7),(40,18),(48,46),(26,42)],"b")
    g.e(76,34,46,24,"b"); g.poly([(26,28),(70,11),(60,54),(30,42)],"b"); g.poly([(60,12),(70,2),(78,3),(80,12)],"d")
    # 肚皮和喉摺
    for j in range(72):
        for i in range(128):
            if g.g[j][i]=="b" and j>42+4*S(i/18) and i>46: g.g[j][i]="w"
    for k in range(6): 
        for i in range(62+k*3,119-k*4): g.p(i,45+k*2.4+3*S((i-60)/19) if g.g[min(71,int(45+k*2.4+3*S((i-60)/19)))][i]=="w" else -5,"s")
    # 嘴
    o=7 if warn else 0
    for i in range(82,123): g.p(i,40+3.4*S((i-82)/13),"k")
    if warn: g.poly([(94,41),(122,36),(118,50),(100,50)],"k"); 
    if warn:
        for i in range(6): g.r(97+i*4,41,2,4,"s")
    # 斑點、藤壺、船錨疤
    for x,y in((60,18),(66,24),(54,27),(88,14),(95,17),(103,20),(47,33),(72,16)): g.r(x,y,3,2,"l"); g.p(x+1,y-1,"l")
    for x,y in((110,22),(113,25),(107,24)): g.r(x,y,2,2,"s"); g.p(x,y,"k")
    # 已讀的兩個勾
    k="k" if down else "G"
    for d in(0,11): g.l(54+d,31,60+d,38,3,k); g.l(60+d,38,74+d,22,3,k)
    # 眼睛：半睜，看你又不看你
    if down: g.l(97,31,103,35,1,"k"); g.l(97,35,103,31,1,"k")
    else: g.e(100,33,5,3.6,"k"); g.r(98,33,3 if not warn else 5,3,"E"); g.r(95,29,11,2 if not warn else 1,"d")
    g.poly([(78,48),(70,62+q*3),(60,68+q*4),(66,56+q*2),(68,47)],"d"); g.poly([(80,48),(74,58+q*3),(66,63+q*4),(72,50)],"b")
    # 尾巴旁邊的漂流瓶（沒回的訊息）
    for i,(x,y) in enumerate(((118,8),(124,16))): g.r(x,y+S(TAU*(p+i*.4))*2,4,3,"p"); g.p(x+1,y+3+S(TAU*(p+i*.4))*2,"p")
    return g
def tower(p,pose=None):
    g=G(84,112); q=S(TAU*p); down=pose=="down"; warn=pose=="warn"; l=(3 if down else -2 if warn else q*1.0)
    X=lambda x,y:x+l*(100-y)/50
    # 腳
    for x in(24,48): g.r(x,98,12,8,"d"); g.e(x+7,107,10,4.6,"p"); g.r(x-3,107,20,4,"p"); g.r(x-2,106,18,1,"P")
    # 塔身
    g.poly([(18,102),(X(22,44),44),(X(62,44),44),(66,102)],"b"); g.poly([(50,102),(X(50,44),44),(X(62,44),44),(66,102)],"s")
    for j in range(48,101,6):
        g.r(X(21,j)-1,j,43,1,"d")
        for i in range(24+(j//6%2)*4,64,9): g.r(X(i,j),j+1,1,5,"d")
    g.r(X(16,42),41,52,4,"y"); g.r(X(14,40),39,56,2,"d"); g.r(15,100,54,3,"y")
    # 門＝嘴巴，裡面掛一口鐘
    h=16 if warn else 11 if not down else 7; g.poly([(32,98),(32,98-h),(36,92-h),(48,92-h),(52,98-h),(52,98)],"k")
    g.poly([(42-6,95),(42-4,95-h*.6),(42+4,95-h*.6),(42+6,95)],"y"); g.r(41+q*2,95,3,3,"Y")
    # 鐘面＝臉
    cx,cy=X(42,62),64; g.e(cx,cy,20,20,"y"); g.e(cx,cy,17,17,"w")
    for t in range(12): g.r(cx+C(t*TAU/12)*14-.5,cy+S(t*TAU/12)*14-.5,2,2,"k" if t%3 else "r")
    if down:
        for x in(-7,6): g.l(cx+x-3,cy-4,cx+x+3,cy,1,"k"); g.l(cx+x-3,cy,cx+x+3,cy-4,1,"k")
    elif warn:
        for x in(-7,6): g.e(cx+x,cy-3,4,4,"k"); g.r(cx+x-1,cy-4,3,3,"G")
    else:
        for x in(-7,6): g.r(cx+x-4,cy-3,8,2,"k"); g.r(cx+x-3,cy-1,6,2,"E"); g.r(cx+x-4,cy+2,7,1,"v")
    a=p*TAU/4 if not warn else -.4; g.l(cx,cy+4,cx+S(a)*10,cy+4-C(a)*9,2,"G" if warn else "r"); g.l(cx,cy+4,cx-7,cy+7,2,"k"); g.e(cx,cy+4,2,2,"k")
    if not warn and not down: g.e(cx+13,cy+9,2+q,2+q,"c")
    # 屋頂＝睡帽
    k=q*3 if not warn else -6
    g.poly([(X(13,40),40),(X(28,16),20),(X(44,8),10),(X(58,14),13),(X(71,40),40)],"p"); g.poly([(X(44,8),10),(X(58,14),12),(74,22+k),(78,34+k),(70,30+k),(X(58,22),24)],"p"); g.e(77,38+k,5,5,"w")
    for i in range(4): g.poly([(X(18+i*13,36),39),(X(22+i*11,24),26),(X(26+i*11,24),26),(X(24+i*13,36),39)],"P")
    # 皇冠
    for i in range(3): g.poly([(X(30+i*8,14),18-i*2),(X(33+i*8,4),6-i*2),(X(37+i*8,14),17-i*2)],"y"); g.p(X(33+i*8,4),6-i*2,"Y")
    # 手＝鐘槌
    for sx,o in((-1,0),(1,.5)):
        a=S(TAU*(p+o))*3+(-26 if warn else 8 if down else 0); x0=X(42,56)+sx*22; g.l(x0,58,x0+sx*8,70+a*.5,4,"d"); g.l(x0+sx*8,70+a*.5,x0+sx*8,80+a,3,"d"); g.r(x0+sx*8-5,78+a,11,9,"y"); g.r(x0+sx*8-5,78+a,11,2,"Y")
    return g
def colossus(p,pose=None):
    g=G(108,104); q=S(TAU*p); down=pose=="down"; warn=pose=="warn"; b=q*1.6+(7 if down else 0); f=lambda k:S(TAU*(p+k))*2+(5 if down else 0)
    def slab(x,y,w,h,c="s",t="d"):
        g.r(x,y,w,h,c); g.r(x,y+h-3,w,3,t); g.r(x,y,2,h,t)
    # 腳：兩疊浮著的方塊
    for x,k in((32,.1),(60,.4)): slab(x,82+f(k)*.4,15,9); slab(x-3,94,21,9,"m")
    g.r(36,88,4,2,"G"); g.r(66,89,3,2,"G")
    # 遠側的手
    u=-22 if warn else 0; slab(86,42+f(.6)+u*.4,13,15); slab(89,60+f(.8)+u*.8,14,14,"m"); slab(86,77+f(.9)+u*1.4,18,13); g.r(92,57+f(.7)+u*.6,4,3,"G")
    # 身體＝壞掉的瀏覽器視窗
    g.r(24,34+b,62,46,"d"); g.r(26,36+b,58,42,"w"); g.r(26,36+b,58,8,"m")
    for i,c in enumerate("ryg"): g.r(29+i*5,38+b,3,3,c)
    g.r(46,38+b,34,3,"s")
    D={"4":["#..#","#..#","#..#","####","...#","...#","...#"],"0":["####","#..#","#..#","#..#","#..#","#..#","####"]}
    for n,ch in enumerate("404"):
        for j,row in enumerate(D[ch]):
            for i,c in enumerate(row):
                if c=="#": g.r(32+n*16+i*3,49+b+j*3,3,3,"k" if down else "G" if warn or n!=1 else "k")
    g.r(33,73+b,26,1,"s"); g.r(33,75+b,16,1,"s")
    # 缺角：棋盤格的虛空
    for j in range(16):
        for i in range(18-j):
            if ((i//3)+(j//3))%2: g.p(85-i,34+b+j,"G" if (i+j)%7 else "k")
            else: g.p(85-i,34+b+j,"k")
    for i,(x,y) in enumerate(((90,28),(95,34),(88,20),(100,24))): g.r(x+f(i*.2),y-f(i*.3),4,4,"G" if i%2 else "w")
    # 頭：另一個視窗，臉是 :(
    hx,hy=36+(q if not down else 3),6+b*1.2; g.r(hx,hy,34,25,"d"); g.r(hx+2,hy+2,30,21,"k"); g.r(hx,hy,34,4,"m"); g.r(hx+27,hy+1,4,2,"r")
    c="s" if down else "G"
    if down: 
        for x in(8,21): g.l(hx+x,hy+8,hx+x+4,hy+12,1,c); g.l(hx+x,hy+12,hx+x+4,hy+8,1,c)
    else:
        for x in(8,21): g.r(hx+x,hy+(8 if not warn else 7),5,(4 if not warn else 7),"E")
    g.r(hx+12,hy+17,11,2,c); g.r(hx+10,hy+19,2,2,c); g.r(hx+23,hy+19,2,2,c); g.r(hx+15,31+b,8,4,"d")
    # 近側的手：抓著一張破掉的圖
    v=-30 if warn else 0; slab(10,40+f(.3)+v*.3,15,17); slab(5,60+f(.5)+v*.7,15,15,"m"); slab(1,78+f(.7)+v*1.3,20,14); g.r(13,57+f(.4)+v*.5,4,3,"G")
    g.r(4,66+f(.7)+v*1.3,14,12,"w"); g.poly([(6,76+f(.7)+v*1.3),(10,70+f(.7)+v*1.3),(15,76+f(.7)+v*1.3)],"g"); g.r(12,68+f(.7)+v*1.3,3,3,"y"); g.l(4,66+f(.7)+v*1.3,17,77+f(.7)+v*1.3,1,"k")
    return g
BOSS=dict(
 overlord=(overlord,dict(r="#8a2230",e="#5e182a",d="#481428",o="#c8472a",G="#ffc23c",w="#5a1c40",k="#241022",y="#e8b84a",Y="#ff8a5a",s="#e6dccb",n="#27345c",N="#3a4a80",p="#3c1230",E="#fff0b0")),
 whale=(whale,dict(b="#4a7fa8",d="#2f5a84",w="#d3e2ea",s="#8aa8c0",l="#7fb0cc",k="#121a30",G="#5fe6ff",p="#d8d2bc",E="#e8fbff")),
 tower=(tower,dict(b="#8a5a78",s="#6e4468",d="#432a4c",y="#d99a3e",Y="#ffdf8a",w="#efe2cf",k="#281a36",r="#c23a4a",p="#3f5aa0",P="#6f8ed0",c="#9fd4ea",v="#c9a8a8",G="#ff5a4a",E="#efe2cf")),
 colossus=(colossus,dict(s="#6a6288",d="#383052",m="#544a78",w="#cfc8e0",k="#15101f",G="#ff3fc8",r="#d8485a",y="#e8b84a",g="#4fae7a",E="#ff8ae0")))

# ---- 物件 ----
def ob(w,h): return G(w,h)
def campfire(p,x=0):
    g=ob(22,20); q=S(TAU*p); 
    for i in(0,1,2): g.e(3+i*8,18,3,2,"s")
    g.l(3,17,18,13,3,"b"); g.l(18,17,3,13,3,"d"); g.r(3,12,2,2,"t"); g.r(17,12,2,2,"t")
    g.poly([(4,14),(6,8+q),(9,10),(11+q,0+abs(q)),(13,8),(16,6-q),(18,14),(11,17)],"o"); g.poly([(7,14),(9,9),(11+q*.6,4+abs(q)),(14,10),(15,14),(11,16)],"G"); g.poly([(9,14),(11,9+q),(13,14)],"w"); g.p(5+q*2,4,"o"); g.p(17,2-q,"o"); return g
def boba(p,x=0):
    g=ob(14,21); g.l(8,0,7,6,2,"p"); g.r(1,5,12,2,"l"); g.r(2,4,10,1,"l"); g.poly([(2,7),(12,7),(10,20),(4,20)],"t"); g.poly([(2,7),(12,7),(12,10),(2,10)],"m"); g.l(3,8,4,18,1,"l"); 
    for a,b in((5,18),(8,18),(6,15),(9,15),(5,13),(8,12)): g.r(a,b,2,2,"k")
    g.r(5,11,4,1,"r"); return g
def shroom(p,x=0):
    g=ob(26,22); g.poly([(9,12),(17,12),(18,20),(8,20)],"c"); g.r(8,20,10,1,"n"); g.e(12.5,9,12,8.4,"r",-9,11); g.r(1,11,24,2,"s"); 
    for a,b,c in((7,5,2.4),(14,3.4,1.8),(19,8,2),(4,9,1.3),(12,8.6,1.6)): g.e(a,b,c,c*.8,"w")
    for i in range(3,23,3): g.r(i,13,1,1,"n")
    g.r(11,15,1,2,"E"); g.r(16,15,1,2,"E"); g.r(13,18,2,1,"n"); return g
def fan(p,x=0):
    g=ob(20,26); g.r(9,17,3,6,"g"); g.r(4,23,13,2,"c"); g.r(6,22,9,1,"g"); g.r(8,20,2,1,"G"); g.e(10,9,9.4,9,"g"); g.e(10,9,8.2,7.8,"k")
    for i in range(3):
        a=TAU*(i/3+p/3); 
        for r in range(2,8): g.e(10+C(a+r*.09)*r,9+S(a+r*.09)*r,1.7,1.7,"b")
    g.e(10,9,1.8,1.8,"r")
    for i in range(0,8): a=TAU*i/8; g.p(10+C(a)*7.6,9+S(a)*7.4,"c")
    return g
def cardbox(p,x=0):
    g=ob(26,18); g.poly([(3,6),(0,1),(9,2),(12,6)],"b"); g.poly([(22,6),(25,1),(16,2),(13,6)],"b"); g.r(3,5,20,3,"d"); g.r(3,7,20,11,"c"); g.r(17,7,6,11,"s"); g.r(10,7,4,7,"t"); g.r(5,12,3,1,"k"); g.r(5,14,3,1,"k"); g.r(6,11,1,3,"k"); g.r(19,10,2,3,"k"); return g
def coffee(p,x=0):
    g=ob(18,20); q=S(TAU*p); g.l(6+q,0,5-q,4,1,"v"); g.l(10-q,1,10+q,5,1,"v"); g.r(1,6,13,2,"l"); g.poly([(2,8),(13,8),(12,19),(3,19)],"w"); g.poly([(2,11),(13,11),(12,16),(3,16)],"b"); g.r(14,9,3,1,"w"); g.r(16,9,1,5,"w"); g.r(13,14,4,1,"w"); g.r(6,12,2,1,"r"); g.r(9,12,2,1,"r"); g.r(6,13,5,1,"r"); g.r(7,14,3,1,"r"); return g
def pine(p,x=0):
    g=ob(18,27); 
    for a,b,c in((3,1,8),(14,1,9),(6,0,8),(11,0,9),(1,5,7),(16,5,10)): g.l(c,10,a,b,2,"g" if a%2 else "l")
    g.e(8.5,17.5,7.4,8.4,"y")
    for j in range(9,27,3):
        for i in range(1,18,3):
            X=i+(j//3%2); 
            if 0<=j<27 and X<18 and g.g[j][X]=="y": g.g[j][X]="o"; 
            if j+1<27 and X+1<18 and g.g[j+1][X+1]=="y": g.g[j+1][X+1]="s"
    return g
def bhole(p,x=0):
    g=ob(20,22); a=TAU*p; g.e(9.5,6,8,5.4,"p"); g.e(9.5,6,5.6,3.8,"k")
    for i in range(9): t=a+i*.36; g.p(9.5+C(t)*7,6+S(t)*4.6,"G"); 
    g.r(2,10,16,2,"m"); g.r(3,12,14,8,"r"); g.r(2,20,16,2,"m"); g.r(5,13,3,6,"m"); g.e(11.5,16,2.6,2.6,"k"); g.p(11,15,"G"); g.r(3,12,1,8,"s"); return g
def portal(p,x=0):
    g=ob(18,18); a=TAU*p
    for i in range(40): t=i/40*TAU; g.r(8+C(t)*7.6,8+S(t)*7.6,2,2,"rgb"[int((t+a)/TAU*3)%3])
    g.e(8.6,8.6,6.6,6.6,"k")
    for i in range(16): t=a*1+i*.42; r=6-i*.36; g.p(8.6+C(t)*r,8.6+S(t)*r,"G")
    g.r(8,8,2,2,"w"); return g
def snack(p,x=0):
    g=ob(18,23); 
    for i in range(0,17,2): g.p(i,0,"g"); g.p(i,22,"g")
    g.r(0,1,17,21,"g"); g.r(13,1,4,21,"d"); g.r(1,2,2,18,"l"); g.e(8,9,5.4,5.4,"w"); g.r(5,8,2,2,"k"); g.r(9,8,2,2,"k"); g.l(6,12,10,12,1,"k"); g.r(3,16,11,4,"y"); 
    for i in(4,7,10): g.r(i,17,2,2,"r")
    return g
def fruit(p,x=0):
    g=ob(12,13); g.e(5.5,7.6,5.2,5,"r"); g.l(6,3,7,0,1,"w"); g.poly([(7,2),(11,0),(10,3)],"g"); g.r(3,5,2,2,"l"); g.l(8,10,9,8,1,"s"); return g
def keeper(p,pose=None): # 格主：斗篷、圍巾、提著一顆發光的格子
    g=G(26,32); m=0 if pose else 1; b=abs(S(TAU*p))*m; q=S(TAU*p); th=pose=="throw"
    g.leg(11,23-b,31,p+.5,m,"d",2,4,.8,"k"); g.leg(14,23-b,31,p,m,"n",2,4,.8,"k")
    g.poly([(12,12-b),(6,18-b+q),(1,17-b+q*2),(4,21-b+q),(1,24-b-q),(8,25-b),(13,22-b)],"r"); g.poly([(9,12-b),(16,12-b),(18,25-b),(7,26-b)],"c"); g.poly([(9,13-b),(11,13-b),(10,26-b),(7,26-b)],"s"); g.l(8,25-b,17,24-b,1,"y")
    g.e(13,7-b,5.6,5.6,"h"); g.poly([(8,7-b),(4,2-b),(12,1-b)],"h"); g.e(15,8-b,3.6,3.4,"f"); g.r(15,7-b,1,2,"E"); g.r(18,7-b,1,2,"E"); g.l(8,12-b,17,12-b,2,"r"); g.l(9,3-b,16,2-b,1,"l")
    if th: g.l(15,15-b,22,9,2,"s"); g.r(22,6,3,3,"f")
    else: a=S(TAU*p)*1.5*m; g.l(15,15-b,19,19-b+a,2,"s"); g.r(18,20-b+a,7,7,"q"); g.r(19,21-b+a,5,5,"G"); g.r(21,20-b+a,1,7,"q"); g.r(18,23-b+a,7,1,"q")
    return g
KEEP=dict(d="#2a2140",n="#3a2e56",k="#1b1428",r="#d8433a",c="#3d5a86",s="#2b3f68",y="#e0a83e",h="#4a6fa0",l="#86a8d0",f="#f2cfae",q="#1e4a5e",G="#7ff0e0",E="#1a1220")
OBJ=dict(campfire=(campfire,6,dict(o="#e8622a",G="#ffc64a",w="#fff2c0",b="#7a4a34",d="#523028",t="#c98f5e",s="#5c5a78")),
 boba=(boba,1,dict(p="#e0508a",l="#f3eadf",m="#e3c6a2",t="#b98455",k="#2a1822",r="#e0508a")),
 boingshroom=(shroom,1,dict(r="#cf3f3f",s="#8e2a3a",w="#fbeedd",c="#ead2b4",n="#b08c80",E="#2a1c2c")),
 fan=(fan,4,dict(g="#6d7494",k="#262440",c="#a8b0c8",b="#6fb0e0",r="#d84a4a",G="#8fffb0")),
 cardbox=(cardbox,1,dict(b="#d8a868",d="#4e3228",c="#b98048",s="#946038",t="#e2c890",k="#5e3c2a")),
 coffee=(coffee,4,dict(v="#e9f0f488",l="#4a3030",w="#f1e8da",b="#8a5a3c",r="#f1e8da")),
 pineapple=(pine,1,dict(g="#3f8a4a",l="#6fb858",y="#e8a835",o="#a8641e",s="#ffd468")),
 blackholecan=(bhole,8,dict(p="#5a3fae",k="#0d0a18",G="#c79bff",m="#b4bcd0",r="#4a3a8a",s="#7a6ac0")),
 deadpixel=(portal,8,dict(r="#ff4d4d",g="#4dff88",b="#4d7bff",k="#0d0b14",w="#ffffff",G="#9fe8ff")),
 obeysnack=(snack,1,dict(g="#3f9a4a",d="#2a6e3c",l="#8fdc84",w="#fbf1da",k="#241c30",y="#ffd24a",r="#d0392e")),
 fruit=(fruit,1,dict(r="#d8383a",l="#ff9a86",s="#96243a",g="#5aa845",w="#5e3c30")))
def trim(A):
    x0=min(next(i for i,c in enumerate(r) if c!=".") for a in A for r in a if r.strip(".")); x1=max(len(r.rstrip(".")) for a in A for r in a); y0=min(next(i for i,r in enumerate(a) if r.strip(".")) for a in A); y1=max(max(i for i,r in enumerate(a) if r.strip(".")) for a in A)+1
    return [[r[x0:x1] for r in a[y0:y1]] for a in A]
def pal(A,P):
    u=set("".join("".join(a) for a in A))-{"."}; assert u<=set(P),u-set(P); return {k:v for k,v in P.items() if k in u}
def boss(k):
    f,P=BOSS[k]; A=trim([f(i/6).rows() for i in range(6)]+[f(0,"warn").rows(),f(0,"down").rows()]); return dict(anim="none",palette=pal(A,P),frames=A[:6],poses=dict(warn=dict(rows=A[6]),down=dict(rows=A[7])))
def obj(k):
    f,n,P=OBJ[k]; A=trim([f(i/n).rows() for i in range(n)]); return dict(palette=pal(A,P),frames=A)
def keep():
    A=trim([keeper(0,"idle").rows()]+[keeper(i/6).rows() for i in range(6)]+[keeper(0,"throw").rows()]); return dict(palette=pal(A,KEEP),frames=A[:1],walk=A[1:7],poses=dict(throw=dict(rows=A[7])))
if __name__=="__main__":
    if "--write" in sys.argv:
        J=lambda v:json.dumps(v,ensure_ascii=False)
        def put(f,sp):
            s=open(f,encoding="utf8").read(); old=json.loads(s)["sprite"]; an=sp.get("anim") or old.get("anim"); fr=lambda a,i:"[\n"+",\n".join(" "*(i+2)+J(r) for r in a)+"\n"+" "*i+"]"
            t='  "sprite": {\n'+(f'    "anim": "{an}",\n' if an else "")+'    "palette": '+J(sp["palette"])+',\n    "frames": [\n'+",\n".join("      "+fr(a,6) for a in sp["frames"])+"\n    ]"
            if "poses" in sp: t+=',\n    "poses": {\n'+",\n".join(f'      "{k}": {{ "rows": '+fr(v["rows"],6)+" }" for k,v in sp["poses"].items())+"\n    }"
            t+="\n  }"; i=s.index('  "sprite": {'); d=0
            for j in range(i+11,len(s)):
                d+=(s[j]=="{")-(s[j]=="}")
                if d==0 and s[j]=="}": break
            s=s[:i]+t+s[j+1:]; json.loads(s); open(f,"w",encoding="utf8").write(s)
        json.dump(dict(id="keeper",name="格主",text="就是你。",elements=["spirit"],tags=["lamp"],sprite=keep()),open(DATA+"keeper.json","w",encoding="utf8"),ensure_ascii=False,indent=1)
        for k in OBJ: put(DATA+f"species/{k}.json",obj(k))
        for k in BOSS:
            if os.path.exists(DATA+f"bosses/{k}.json"): put(DATA+f"bosses/{k}.json",boss(k))
    else:
        from PIL import Image
        im=Image.new("RGB",(1640,1500),(66,60,100)); x=y=8; H=0
        for sp in [keep()]+[boss(k) for k in BOSS]+[obj(k) for k in OBJ]:
            for a in [sp["frames"][0]]+[sp["frames"][len(sp["frames"])//3]]*(len(sp["frames"])>1)+sp.get("walk",[])[1:4]+[v["rows"] for v in sp.get("poses",{}).values()]:
                if x+len(a[0])*4>1630: x=8;y+=H+10;H=0
                H=max(H,len(a)*4 if len(a)<40 else len(a)*3); z=4 if len(a)<40 else 3
                for j,r in enumerate(a):
                    for i,c in enumerate(r):
                        if c!=".": v=tuple(int(sp["palette"][c][q:q+2],16) for q in(1,3,5)); im.paste(v,(x+i*z,y+j*z,x+i*z+z,y+j*z+z))
                x+=len(a[0])*z+14
        im.save(sys.argv[1])
