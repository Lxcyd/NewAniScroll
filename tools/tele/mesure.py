"""Quel lecteur peut se diffuser sur une tele ? (champ `tele` de lib/lecteurs.json)
Usage : python3 tools/tele/mesure.py <dossier>
Le dossier contient une reponse de /api/v2/source par lecteur : megaplay.json,
frembed.json, ansembed.json, vidmoly.json, anizone.json (UNE demande chacune, a la
main : jamais de boucle sur le site, cf. CLAUDE.md). Demande curl et ffprobe."""
import json,re,subprocess,sys,urllib.parse,concurrent.futures as cf
S=sys.argv[1].rstrip("/")+"/"
UA="Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 CrKey/1.56.500000"
G=["-H","Origin: https://www.gstatic.com","-H","Referer: https://www.gstatic.com/"]
T=["-H","Origin: https://tv.aniscroll.com","-H","Referer: https://tv.aniscroll.com/"]
T0=["-H","Origin: https://tv.aniscroll.com"]
def get(u,h=(),rng=None):
    c=["curl","-sSL","-m","15","-A",UA,"-D","-","-o","-",*h]
    if rng:c+=["-r",rng]
    p=subprocess.run(c+[u],capture_output=True);b=p.stdout
    st=ct=ac=None
    while b.startswith(b"HTTP/"):
        i=b.find(b"\r\n\r\n");hd=b[:i].decode("latin1");b=b[i+4:]
        st=hd.split()[1];ac=(re.search(r"(?im)^access-control-allow-origin:\s*(.+)$",hd) or [0,None])[1];ct=(re.search(r"(?im)^content-type:\s*(.+)$",hd) or [0,None])[1]
    return st,(ac or "-").strip(),(ct or "-").strip(),b
def first(u,b):
    return [urllib.parse.urljoin(u,l) for l in b.decode("utf8","replace").splitlines() if l and not l.startswith("#")]
def check(name,m):
    out=["== "+name]
    for lab,h in(("google",G),("tv",T),("tv sans referer",T0)):
        s,a,c,b=get(m,h);out.append(f" {lab:16} master {s} acao={a} {c}")
        if s!="200" or not b.startswith(b"#EXTM3U"): continue
        if lab=="google": out+=["   "+l[:170] for l in b.decode().splitlines() if "STREAM-INF" in l or "TYPE=AUDIO" in l][:4]
        v=first(m,b)
        if not v: continue
        s,a,c,b2=get(v[0],h);out.append(f" {lab:16} variante {s} acao={a}")
        sg=first(v[0],b2)
        k=re.search(r"#EXT-X-(MAP|KEY).*",b2.decode("utf8","replace"))
        if sg:
            s,a,c,d=get(sg[0],h,"0-400000");out.append(f" {lab:16} segment {s} acao={a} {c} {len(d)}o {k[0][:90] if k else ''}")
            if lab=="google" and s in("200","206"):
                f=S+name+".seg";open(f,"wb").write(d)
                p=subprocess.run(["ffprobe","-v","error","-show_entries","stream=codec_name,profile,level,channels","-of","csv=p=0",f],capture_output=True,text=True);out.append("   ffprobe "+" | ".join(p.stdout.split())+p.stderr[:100])
    return "\n".join(out)
def embed(n):
    e=json.load(open(S+n+".json"))["clientExtract"]["embedUrl"]
    for h in (T,):
        s,a,c,b=get(e,h);t=b.decode("utf8","replace");m=re.search(r"https?://[^'\"\s]+\.m3u8[^'\"\s]*",t)
        print(n,"embed",s,"acao",a,len(t),"m3u8",bool(m),flush=True)
        return m and m[0]
jobs={}
j=json.load(open(S+"megaplay.json"));u=j["streams"][0]["url"]
jobs["megaplay"]="https://proxy.aniscroll.com?url="+urllib.parse.quote(u,safe="")+"&referer="+urllib.parse.quote(j["referer"],safe="")
jobs["frembed"]=json.load(open(S+"frembed.json"))["streams"][0]["url"]
jobs["anizone"]=json.load(open(S+"anizone.json"))["streams"][0]["url"]
with cf.ThreadPoolExecutor(5) as x:
    for n,m in zip(["ansembed","vidmoly"],x.map(embed,["ansembed","vidmoly"])):
        if m: jobs[n]=m
    for r in x.map(lambda k:check(k,jobs[k]),jobs): print(r)
