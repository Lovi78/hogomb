// All GLSL. Shading inside the globe happens in the globe's own frame; the
// glass, the pedestal and the room live in the world frame.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;

const NOISE = `
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hash1(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
`;

// The room: a wall with out-of-focus fairy lights, a table, a window behind you.
const ROOM = NOISE + `
uniform vec3 uRoom0,uRoom1,uBokeh0,uBokeh1,uBokeh2,uTable,uKey,uKeyDir,uSky1;
uniform vec4 uObj;      // globe centre, height above the table in w
uniform float uTime,uDay;
const float TABLE=-1.055;
vec3 garlands(vec2 p){
  vec3 c=vec3(0);
  for(int g=0;g<3;g++){
    float fg=float(g), sp=.62+.12*fg, row=2.15-1.3*fg;
    float id0=floor(p.x/sp);
    for(int k=-1;k<=1;k++){
      float id=id0+float(k), h=hash1(id*7.3+fg*31.7+11.), h2=hash1(id*3.1+fg*17.+5.);
      float x=(id+.5+.35*(h-.5))*sp, sag=.5*pow(abs(fract(x/5.2+fg*.37)-.5)*2.,2.)+.35*(h2-.5);
      vec2 d=p-vec2(x,row+sag);
      float r=.17+.12*h2, l=length(d), disc=smoothstep(r,r-.045,l);
      float ring=.72+.5*smoothstep(r*.55,r*.95,l);
      float tw=.75+.25*sin(uTime*(.5+h)+h*40.);
      vec3 col=h<.45?uBokeh0:(h<.75?uBokeh1:uBokeh2);
      c+=col*disc*ring*tw*(.35+.5*h);
    }
  }
  return c;
}
vec3 wall(vec3 ro,vec3 rd){
  float t=(-5.2-ro.z)/min(rd.z,-.05); vec2 p=(ro+rd*t).xy;
  float g=smoothstep(-1.6,3.4,p.y);
  vec3 c=mix(uRoom1,uRoom0,g);
  c*=1.-.35*smoothstep(1.5,6.,abs(p.x));
  c+=garlands(p)*mix(.85,.45,uDay)*smoothstep(-1.4,-.6,p.y)*mix(1.,.16,smoothstep(-1.5,-2.5,p.x)*smoothstep(-1.,-.4,p.y));
  return c;
}
vec3 softbox(vec3 rd){ // four-paned window behind the viewer
  if(rd.z<.05) return vec3(0);
  vec2 p=rd.xy/rd.z-vec2(-.95,.95); p.x+=p.y*.08;
  vec2 b=smoothstep(vec2(.42,.55),vec2(.38,.51),abs(p));
  vec2 m=smoothstep(vec2(.018),vec2(.034),abs(p));
  return mix(uKey,vec3(1.1),.45)*b.x*b.y*m.x*m.y*(.7+.5*p.y);
}
vec3 table(vec3 p,vec3 rd){
  vec2 q=p.xz*vec2(.55,5.5); float g=fbm(q*2.2+vec2(0,.6*vnoise(p.xz*1.3)));
  vec3 wood=uTable*(.55+.8*g)*(.85+.3*vnoise(vec2(p.x*.6,p.z*34.)));
  vec2 d=p.xz-uObj.xz; float lift=uObj.w;
  float l=length(d*vec2(1.,1.)); 
  float contact=1.-.88*smoothstep(1.32+lift*.5,.82-lift*.4,l)*exp(-lift*1.4);
  vec2 sd=d+uKeyDir.xz/max(uKeyDir.y,.3)*(.62+lift);
  float shade=1.-.5*smoothstep(1.35+lift*.5,.35,length(sd*vec2(.92,.8)));
  vec3 lit=wood*(uKey*.42*shade+mix(uRoom1,vec3(.5),.15)*.75)*contact;
  // light gathered by the ball of water
  vec2 cd=d+uKeyDir.xz/max(uKeyDir.y,.3)*(1.5+lift);
  lit+=wood*uSky1*1.6*exp(-dot(cd,cd)*3.6)*(.7+.6*fbm(d*5.+uTime*.05));
  vec3 r=reflect(rd,vec3(0,1,0)); r.y=abs(r.y);
  float F=.04+.5*pow(1.-max(-rd.y,0.),5.);
  lit+=wall(p,normalize(vec3(r.x,r.y*1.25+.02,r.z)))*F*.62*contact;
  return lit;
}
vec3 room(vec3 ro,vec3 rd){
  vec3 c;
  if(rd.z>0.){ float g=smoothstep(-.6,.8,rd.y); c=mix(uRoom1,uRoom0,g)*.6; if(rd.y<-.2) c=mix(c,uTable*.35,smoothstep(-.2,-.5,rd.y)); }
  else c=wall(ro,rd);
  if(rd.y<-.001){
    float t=(TABLE-ro.y)/rd.y; vec3 p=ro+rd*t;
    if(t>0.) c=mix(c,table(p,rd),smoothstep(-4.4,-2.2,p.z)*(1.-smoothstep(3.,8.,abs(p.x)))*(1.-smoothstep(1.2,3.,p.z)*step(0.,rd.z)));
  }
  return c;
}
`;

export const FULL_VS = HEAD + `
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,1.,1.); }`;

export const ROOM_FS = HEAD + ROOM + `
in vec2 vUv; out vec4 o; uniform vec3 uEye; uniform mat4 uInvVP;
void main(){ vec4 h=uInvVP*vec4(vUv*2.-1.,1.,1.); o=vec4(room(uEye,normalize(h.xyz/h.w-uEye)),1.); }`;

export const SKY_FS = HEAD + NOISE + `
in vec2 vUv; out vec4 o;
uniform vec3 uEye,uSky0,uSky1,uKey,uKeyL; uniform mat4 uInvVP; uniform mat3 uToLocal; uniform float uTime,uStars,uAurora,uWriting,uDay;
void main(){
  vec4 h=uInvVP*vec4(vUv*2.-1.,1.,1.); vec3 rd=normalize(h.xyz/h.w-uEye);
  // where the ray leaves the ball of water: that point is the sky
  float b=dot(uEye,rd), c=dot(uEye,uEye)-.94, D=b*b-c; vec3 p=uEye+rd*(-b+sqrt(max(D,0.)));
  vec3 d=normalize(uToLocal*p);
  float y=d.y; float a=atan(d.z,d.x);
  vec3 col=mix(uSky1,uSky0,smoothstep(-.35,.62,y));
  float cl=fbm(vec2(a*1.6+uTime*.012,y*5.+3.)); cl=smoothstep(.45,.85,cl)*smoothstep(.75,.0,y);
  col=mix(col,mix(uSky1,uKey,.35)*.9,cl*.35);
  if(uStars>0.){
    vec2 sp=vec2(a*22.,asin(clamp(y,-1.,1.))*22.); vec2 id=floor(sp); float r=hash(id);
    vec2 f=fract(sp)-.5-.6*(vec2(hash(id+7.),hash(id+13.))-.5);
    col+=uStars*step(.72,r)*exp(-dot(f,f)*(220.+900.*hash(id+3.)))*(.7+.5*sin(uTime*(1.+2.*r)+r*90.))*vec3(1.,.96,.86)*1.4*smoothstep(-.1,.25,y)*step(abs(y),.93);
  }
  if(uAurora>0.){
    float s=0.; vec3 ac=vec3(0);
    for(int i=0;i<3;i++){ float fi=float(i);
      float w=.17+.13*fi+.09*sin(a*2.+fi*1.9+uTime*.07)+.05*sin(a*5.-uTime*.11+fi);
      float e=y-w, ray=.55+.45*vnoise(vec2(a*26.+uTime*.25+fi*9.,fi)); float band=exp(-max(e,0.)*7.5)*smoothstep(-.035,.02,e)*ray;
      ac+=band*mix(vec3(.12,.95,.5),vec3(.5,.22,.9),clamp(e*4.,0.,1.))*(.6-.13*fi); }
    col+=ac*uAurora*.85;
  }
  col=mix(col,col*mix(vec3(.62),vec3(.3,.42,.6),uDay),uWriting*smoothstep(-.35,.1,y)); // a cloud passes, so the words can be read
  o=vec4(col,1.);
}`;

// ---- inside the globe ------------------------------------------------------
export const SCENE_VS = HEAD + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec3 aCol; layout(location=3) in float aMat;
uniform mat4 uVP,uModel,uPose; uniform sampler2D uCover; uniform float uDensity;
out vec3 vP,vN,vC; flat out float vM; out float vCov;
void main(){
  vec4 p=uPose*vec4(aPos,1.); vec3 n=normalize(mat3(uPose)*aNrm); int m=int(aMat);
  float cov=texture(uCover,p.xz*.5+.5).r/uDensity;
  if(m==2){ p.y+=mix(-.005,aCol.r*.0155*min(cov,1.5),smoothstep(.1,.7,cov)); }
  if(m==3){ p.y+=.007*min(cov,1.6); }
  vP=p.xyz; vN=n; vC=aCol; vM=aMat; vCov=cov; gl_Position=uVP*uModel*p;
}`;
export const DEPTH_FS = HEAD + `flat in float vM; in float vCov; void main(){ if(int(vM)==2&&vCov<.12) discard; }`;

export const SCENE_FS = HEAD + NOISE + `
in vec3 vP,vN,vC; flat in float vM; in float vCov; out vec4 o;
uniform sampler2D uCover,uSite,uGlow; uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowM; uniform vec3 uEyeL,uKeyL,uKey,uAmb0,uAmb1,uSky0,uSky1; uniform float uDensity,uTime,uWin,uLit,uWhale,uDay;
float shadow(vec3 p,vec3 n){
  vec4 s=uShadowM*vec4(p+n*.006,1.); vec3 q=s.xyz*.5+.5; q.z-=.0012; float a=0.; float t=1./2048.;
  float r=hash(gl_FragCoord.xy)*6.283; mat2 R=mat2(cos(r),sin(r),-sin(r),cos(r));
  const vec2 K[8]=vec2[8](vec2(-.33,.42),vec2(.62,.17),vec2(-.71,-.35),vec2(.16,-.75),vec2(.31,.85),vec2(-.92,.24),vec2(.86,-.45),vec2(-.1,-.12));
  for(int i=0;i<8;i++) a+=texture(uShadow,vec3(q.xy+R*K[i]*t*2.2,q.z));
  return a/8.;
}
float fish(vec2 p){ // the shape under the ice
  p.x=-p.x; float body=length(vec2(p.x*.95,p.y*(2.9+1.6*p.x)))-.3;
  vec2 q=p-vec2(-.36,0.); float tail=max(abs(q.y)-.17+abs(q.x+.03)*1.2,abs(q.x+.03)-.075);
  vec2 f=vec2(p.x-.07,abs(p.y)-.12); float fin=length(vec2(f.x+f.y*.7,f.y)*vec2(2.6,1.))-.12;
  return min(min(body,tail),fin);
}
void main(){
  vec3 V=normalize(uEyeL-vP), N=normalize(vN); if(dot(N,V)<0.) N=-N;
  int m=int(vM); float ph=fract(vM); vec3 alb=vC; vec2 uv=vP.xz*.5+.5;
  vec4 site=texture(uSite,uv+N.xz*.007);
  float cov=texture(uCover,uv).r/uDensity;
  float n1=vnoise(vP.xz*70.), n2=vnoise(vP.xz*140.+vec2(vP.y,-vP.y)*50.), white=0., gloss=0., spec=30.; vec3 emit=vec3(0);
  if(m==1){ // window: curtains, somebody's lamp
    float on=smoothstep(ph,ph+.03,uLit*1.05); float fl=.86+.14*sin(uTime*(.6+ph*2.)+ph*60.);
    emit=mix(vec3(1.,.5,.16),vec3(1.,.68,.34),fract(ph*7.3))*(1.5+1.3*fract(ph*13.7))*uWin*fl*on; alb=mix(vec3(.05,.07,.1),vec3(.3,.18,.08),on); gloss=.5;
  } else if(m==5){ float on=smoothstep(ph,ph+.03,uLit*1.05); emit=vC*(1.1+3.6*pow(.5+.5*sin(uTime*1.7+ph*44.),3.))*on; }
  else if(m==7){ emit=vC*2.6*mix(.15,1.,uLit)*mix(1.,.6,uDay); }
  else if(m==2){ if(vCov<.12) discard; white=1.; N=normalize(N+vec3(n1-.5,0,n2-.5)*.16); }
  else if(m==3){
    float road=site.a, k=vnoise(vP.xz*34.);
    vec3 grass=mix(vec3(.05,.075,.028),vec3(.13,.115,.05),k)*(.7+.6*n2);
    vec2 cb=vP.xz*62.; cb.x+=.5*mod(floor(cb.y),2.); vec2 cf=abs(fract(cb)-.5); float stone=smoothstep(.5,.36,max(cf.x,cf.y));
    vec3 cobble=mix(vec3(.045,.04,.038),vec3(.2,.18,.165)*(.7+.6*hash(floor(cb))),stone);
    alb=mix(grass,cobble,smoothstep(.3,.7,road));
    cov=max(cov,1.1*smoothstep(.76,.85,length(vP.xz)+(k-.5)*.07)); cov=max(cov,step(vP.y,-.47));
    white=smoothstep(.12,.62,cov+(n1-.5)*.35-road*.12);
    N=normalize(N+vec3(n1-.5,0,vnoise(vP.zx*70.+9.)-.5)*.22*white);
  } else if(m==4){
    vec2 q=vC.rg*2.-1.; float r=length(q);
    vec2 cp=vP.xz*17.; float c1=abs(vnoise(cp)+.5*vnoise(cp*2.1)-.75), c2=abs(vnoise(cp*1.7+40.)-.5);
    float crack=smoothstep(.02,.0,c1)*.5+smoothstep(.012,.0,c2)*.3, deep=smoothstep(1.,.3,r);
    alb=mix(vec3(.3,.44,.5),vec3(.045,.13,.19),deep)+crack*vec3(.28,.34,.36);
    if(uWhale>0.){ float a=uTime*.12; vec2 wq=q-vec2(.16*sin(a*2.),.16*cos(a*1.4)); float w=.5*sin(a)+.3; wq=mat2(cos(w),-sin(w),sin(w),cos(w))*wq; wq.y+=.05*sin(wq.x*5.+uTime*1.3)*smoothstep(.1,-.5,-wq.x);
      float d=fish(wq*.92); float in0=smoothstep(.03,-.03,d); alb=mix(alb,vec3(.01,.03,.05),in0*.85); emit+=vec3(.12,.75,.8)*(exp(-max(d,0.)*9.)*.42*(1.-in0)+in0*.05*step(.8,vnoise(wq*40.)))*(.8+.2*sin(uTime*.9)); }
    white=smoothstep(.55,1.5,cov*(.35+.9*vnoise(vP.xz*13.+5.))+smoothstep(.8,1.05,r)*.9); if(uWhale>0.) white*=.25+.75*smoothstep(.62,1.,r);
    gloss=.75*(1.-white); spec=160.;
  } else if(m==6){ gloss=.55; spec=60.; }
  else if(m==0){ white=smoothstep(.2,.75,cov+(n1-.5)*.3)*smoothstep(.3,.62,N.y+(n2-.5)*.3); }
  alb=mix(alb,vec3(.86,.9,.97),white);
  float y=vP.y;
  float ao=exp(-max(0.,site.g-y)*8.)*exp(-max(0.,site.b-y)*5.5);
  float ndl=dot(N,uKeyL), sh=shadow(vP,vN); 
  float dif=mix(max(ndl,0.),max(ndl*.8+.2,0.),white)*sh;
  vec3 amb=mix(uAmb1,uAmb0,N.y*.5+.5)*mix(.25,1.,ao);
  vec3 glow=texture(uGlow,uv+N.xz*.012).rgb*exp(-max(0.,y-site.r-.004)*13.)*uLit*uWin; glow/=1.+.9*max(glow.r,glow.g);
  vec3 c=alb*(uKey*dif+amb+glow*3.6);
  // light bleeding through the snow
  c+=white*alb*uSky0*.12*(1.-sh);
  vec3 H=normalize(uKeyL+V); float sp=pow(max(dot(N,H),0.),spec), F=pow(1.-max(dot(N,V),0.),5.);
  vec3 R=reflect(-V,N);
  c+=gloss*(uKey*sp*sh*1.3+mix(uSky1,uSky0,clamp(R.y,0.,1.))*(.08+.9*F)*ao);
  if(white>.4){ // glitter
    vec2 g=vP.xz*520.; vec2 id=floor(g); float h=hash(id); vec2 f=fract(g)-.5;
    float tw=sin(h*400.+dot(V,vec3(61.,37.,53.))*3.+uTime*.6);
    c+=step(.955,h)*smoothstep(.93,1.,tw)*exp(-dot(f,f)*14.)*(uKey*sh*1.6+glow*5.+amb*.8)*white;
  }
  c+=emit;
  float dist=length(uEyeL-vP); vec3 fog=mix(uSky1,uSky0,smoothstep(-.4,.7,y));
  c=mix(c,fog,(1.-exp(-max(0.,dist-length(uEyeL)+.55)*.3))*mix(1.,.45,step(.01,dot(emit,vec3(1)))));
  o=vec4(c,1.);
}`;

export const FLAKE_VS = HEAD + `
layout(location=0) in vec4 aP;
uniform mat4 uVP,uModel; uniform sampler2D uGlow,uSite; uniform vec3 uKey,uAmb0,uSky1; uniform float uPx,uLit,uWin,uKind,uWriting,uDay;
out vec4 vC; out float vSoft;
void main(){
  vec4 w=uModel*vec4(aP.xyz,1.); gl_Position=uVP*w;
  vec2 uv=aP.xz*.5+.5; vec3 g=texture(uGlow,uv).rgb*uLit*uWin*exp(-max(0.,aP.y-texture(uSite,uv).r)*9.);
  float s=abs(aP.w); vec3 c=uAmb0*1.25+uKey*.42+uSky1*.12+g*3.;
  if(uKind>.5){ // chimney smoke
    gl_PointSize=uPx*.05*s/gl_Position.w; vC=vec4(mix(uAmb0,uKey,.25)+uSky1*.35,.17*(1.-smoothstep(.75,1.3,s))*smoothstep(.12,.35,s)); vSoft=1.; return; }
  bool ink=aP.w<0.;
  float near=smoothstep(.25,.95,w.z);
  float px=uPx*(ink?.0082:.0104)*s*(1.+(ink?0.:1.1*near*near))/gl_Position.w;
  float a=ink?1.:mix(.95,.42,near*near)*mix(1.,.38,uWriting);
  if(px<1.6){ a*=px*px/2.56; px=1.6; }
  gl_PointSize=px; vSoft=ink?.25:mix(.35,1.,near);
  if(ink) c=mix(vec3(1.,.97,.92)*mix(1.25,1.6,uDay)*(.75+.45*fract(s*17.)),c,.2);
  vC=vec4(c,a);
}`;
export const FLAKE_FS = HEAD + `
in vec4 vC; in float vSoft; out vec4 o;
void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); if(r>1.) discard; float a=mix(smoothstep(1.,.45,r),pow(1.-r,1.4),vSoft)*vC.a; o=vec4(vC.rgb*a,a); }`;

// ---- glass, pedestal -------------------------------------------------------
export const GLASS_VS = HEAD + `
layout(location=0) in vec3 aPos; uniform mat4 uVP,uModel; out vec3 vW,vL; void main(){ vec4 w=uModel*vec4(aPos,1.); vW=w.xyz; vL=aPos; gl_Position=uVP*w; }`;
export const GLASS_FS = HEAD + ROOM + `
in vec3 vW,vL; out vec4 o; uniform vec3 uEye,uSky0; uniform sampler2D uInside; uniform vec2 uRes,uCentre; uniform float uVeil,uFrost; uniform mat3 uView3;
void main(){
  vec3 n=normalize(vW-uObj.xyz), v=normalize(vW-uEye);
  float ndv=max(dot(n,-v),0.), r=sqrt(max(0.,1.-ndv*ndv));
  vec2 uv=gl_FragCoord.xy/uRes, d=uv-uCentre;
  float e=max(0.,(r-.84)/.16), k=1.-.45*e*e*e;
  float ca=.0025*r*r+.006*e*e;
  vec3 c=vec3(texture(uInside,uCentre+d*(k-ca)).r,texture(uInside,uCentre+d*k).g,texture(uInside,uCentre+d*(k+ca)).b);
  vec3 veil=mix(uSky1,vec3(.9,.94,1.),.55)*(.75+.35*fbm(vL.xy*3.+vL.z+uTime*.2));
  c=mix(c,veil,uVeil);
  // the thick edge of the ball bends the room itself into view
  vec3 rf=refract(v,n,1./1.45); rf=refract(rf,normalize(-n+rf*.9),1.2); if(dot(rf,rf)<.1) rf=reflect(v,n);
  float edge=smoothstep(.925,.995,r);
  c=mix(c,room(vW,normalize(rf))*.9+uSky0*.1,edge*.75);
  c*=1.-.28*smoothstep(.8,.96,r)*(1.-edge);
  // frost creeping up from the rim
  float az=atan(vL.z,vL.x), fr=fbm(vec2(az*9.,vL.y*9.))*.6+fbm(vec2(az*34.,vL.y*30.))*.4;
  float f=smoothstep(.0,.16,fr*.3-(vL.y+.47))*uFrost;
  c=mix(c,mix(uSky1,vec3(.85,.92,1.),.6)*(uKey*.3+.35),f*.55);
  vec3 R=reflect(v,n); float F=.035+.9*pow(1.-ndv,5.);
  c+=room(vW,R)*F*.8+softbox(R)*mix(.2,.75,F)*(1.-.5*f);
  c+=uKey*pow(max(dot(R,uKeyDir),0.),900.)*3.;
  o=vec4(c,1.);
}`;

export const BASE_VS = HEAD + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec3 aCol; layout(location=3) in float aMat;
uniform mat4 uVP,uModel,uPose; out vec3 vW,vN,vC,vL; flat out float vM;
void main(){ vec4 l=uPose*vec4(aPos,1.); vec4 w=uModel*l; vL=aPos; vW=w.xyz; vN=mat3(uModel)*mat3(uPose)*aNrm; vC=aCol; vM=aMat; gl_Position=uVP*w; }`;
export const BASE_FS = HEAD + ROOM + `
in vec3 vW,vN,vC,vL; flat in float vM; out vec4 o; uniform vec3 uEye; uniform sampler2D uPlate; uniform float uLit,uWin;
void main(){
  vec3 N=normalize(vN),v=normalize(vW-uEye); if(dot(N,v)>0.) N=-N; vec3 alb=vC; float metal=0.,rough=.25; int m=int(vM);
  if(m==0){ float a=atan(vL.z,vL.x); float g=fbm(vec2(a*2.2,vL.y*26.+fbm(vec2(a*3.,vL.y*3.))*3.)); alb*=.55+.85*g; }
  else { metal=1.; rough=.3; }
  if(m==9){ // the engraved plate; colour carries uv
    float t=texture(uPlate,vC.xy).r, t2=texture(uPlate,vC.xy+vec2(.0016,-.008)).r; alb=vec3(.83,.6,.28)*(.92+.16*vnoise(vec2(vC.x*8.,vC.y*240.)));
    vec2 b=min(vC.xy,1.-vC.xy)*vec2(3.6,1.); float line=smoothstep(.012,.0,abs(min(b.x,b.y)-.085)); 
    alb*=1.-.88*max(t,line*.6); alb+=vec3(.5,.4,.22)*max(0.,t2-t)*.9; metal=1.-.8*t; }
  float ndv=max(dot(N,-v),0.); vec3 R=reflect(v,N);
  float ndl=max(dot(N,uKeyDir),0.); vec3 H=normalize(uKeyDir-v);
  float occ=smoothstep(-1.12,-.8,vW.y-uObj.y+uObj.w*.6)*.6+.4;
  vec3 env=room(vW,R)+softbox(R)*1.7;
  vec3 dif=alb*(uKey*ndl*.62+mix(uRoom1,vec3(.4),.25)*.75*occ+uSky1*.22*smoothstep(-.9,-.45,vL.y));
  float F=.04+.6*pow(1.-ndv,5.);
  vec3 c=mix(dif+env*F+uKey*pow(max(dot(N,H),0.),90.)*.5, alb*(env*1.05+uKey*(ndl*.35+pow(max(dot(N,H),0.),36.)*.9)+mix(uRoom1,vec3(.5),.4)*.55*occ), metal);
  o=vec4(c,1.);
}`;

// ---- light spilling over ---------------------------------------------------
export const DOWN_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPxl; uniform float uFirst;
vec3 g(vec2 d){ vec3 c=min(texture(uT,vUv+d*uPxl).rgb,vec3(24.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.95,2.6,l); c/=1.+l*.06; } return c; }
void main(){ vec3 c=g(vec2(0))*4.+g(vec2(1,1))+g(vec2(-1,1))+g(vec2(1,-1))+g(vec2(-1,-1))+ (g(vec2(2,0))+g(vec2(-2,0))+g(vec2(0,2))+g(vec2(0,-2)))*.5; o=vec4(c/10.,1.); }`;
export const UP_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPxl;
void main(){ vec3 c=vec3(0); for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) c+=texture(uT,vUv+vec2(i,j)*uPxl).rgb*float((2-abs(i))*(2-abs(j))); o=vec4(c/16.,1.); }`;
export const FINAL_FS = HEAD + NOISE + `in vec2 vUv; out vec4 o; uniform sampler2D uT,uB; uniform float uTime,uFade,uAspect; uniform vec3 uVig;
vec3 tone(vec3 x){ x*=.92; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec3 c=texture(uT,vUv).rgb+texture(uB,vUv).rgb*.55;
  vec2 q=(vUv-.5)*vec2(min(uAspect,1.6),1.); c*=mix(vec3(1),uVig,smoothstep(.45,1.15,length(q)));
  c=tone(c); c=pow(c,vec3(1./2.2)); c+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.014;
  o=vec4(c*uFade,1.);
}`;
