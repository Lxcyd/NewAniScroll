# Le montage d'une banniere. Une image trop courte est prolongee : son reflet, de plus en plus flou, jamais une couleur unie.
import numpy as np
from PIL import Image,ImageFilter
W,H=960,290
def monte(im,fx,fy,fh,fond,cx=.485,kmax=9):
  w,h=im.size;k=max(min(.86*H/(fh*h),kmax),H/h);im=im.resize((round(w*k),round(h*k)),Image.LANCZOS);w,h=im.size
  x=round(W*cx-fx*w);y=min(0,max(H-h,round(H*.5-fy*h)))
  g=max(0,x);d=max(0,W-(x+w));a=np.asarray(im.crop((max(0,-x),-y,min(w,W-x),H-y)).convert('RGB'))
  while g or d:
    n=a.shape[1]-1;gg,dd=min(g,n),min(d,n);a=np.pad(a,((0,0),(gg,dd),(0,0)),'reflect');g-=gg;d-=dd
  g=max(0,x);d=max(0,W-(x+w));o=a.astype(float);X=np.arange(W,dtype=float)
  s=lambda a,b:(lambda u:u*u*(3-2*u))(np.clip((X-a)/(b-a),0,1))
  if g>8 or d>8:
    nets=Image.fromarray(a)
    for r,t in((6,0),(18,26),(40,70)):
      f=np.asarray(nets.filter(ImageFilter.GaussianBlur(r)),float);m=np.zeros(W)
      if d>8:m=np.maximum(m,s(W-d-40+t,W-d+10+t))
      if g>8:m=np.maximum(m,1-s(g-10-t,g+40-t))
      o=o*(1-m[None,:,None])+f*m[None,:,None]
  al=(.20+.80*s(W*.20,W*.40))*(.24+.76*(1-s(W*.62,W*.84)))
  F=np.zeros((H,W,3));F[:]=np.array(fond)*255;al=al[None,:,None]
  return Image.fromarray((o*al+F*(1-al)).clip(0,255).astype('uint8'))
