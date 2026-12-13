"use strict";
// ============================================================================
// Delivery Rush — GLSL ES 3.00 shaders
// Defines injected at compile time: Q (0 low..3 ultra), MAXL, EXT (city size), NB (blocks)
// ============================================================================
const GLSL_COMMON = `
precision highp float;
precision highp int;
uniform vec3 uRealSun, uMoonDir, uZenith, uHorizon, uSunGlow, uFogCol, uSkyAmb, uGndAmb;
uniform float uNight, uRain, uWet, uTime, uCloud, uFlash, uFogD;
const float PI = 3.14159265;
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float hash13(vec3 p3){p3=fract(p3*.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+17.1;a*=.5;}return s;}
vec3 skyColor(vec3 d, bool detail){
  float t=max(d.y,0.);
  vec3 c=mix(uHorizon,uZenith,pow(t,.55));
  if(d.y<0.) c=mix(uHorizon,uGndAmb*.5,smoothstep(0.,-.25,d.y));
  float s=max(dot(d,uRealSun),0.);
  c+=uSunGlow*(pow(s,6.)*.18+pow(s,48.)*.45)*(1.-uCloud*.6);
  if(detail){
    c+=uSunGlow*smoothstep(.99955,.99975,s)*40.*(1.-uCloud*.85);
    float m=dot(d,uMoonDir);
    c+=vec3(.85,.9,1.)*(smoothstep(.9994,.9996,m)*3.+pow(max(m,0.),300.)*.25)*uNight*(1.-uCloud*.8);
    if(d.y>0.&&uNight>.01){
      vec3 sd=d*220.;vec3 cell=floor(sd);float h=hash13(cell);
      float st=step(.996,h)*smoothstep(.45,.0,length(fract(sd)-.5))*(.6+.4*sin(uTime*3.+h*90.));
      c+=vec3(.9,.95,1.)*st*uNight*2.5*(1.-uCloud)*smoothstep(0.,.15,d.y);
    }
    if(d.y>-.02){
      vec2 uv=d.xz/(d.y+.12)*1.1+vec2(uTime*.006,uTime*.002);
      float f=fbm(uv*1.6)*.65+fbm(uv*4.1+3.)*.35;
      float cov=mix(.62,.22,uCloud);
      float cl=smoothstep(cov,cov+.28,f)*smoothstep(-.02,.22,d.y);
      vec3 lit=uSkyAmb*1.6+uSunGlow*.35*(.4+.6*pow(s,4.));
      vec3 dark=uSkyAmb*.55;
      vec3 cc=mix(lit,dark,smoothstep(.3,1.,uCloud)*smoothstep(cov,cov+.5,f));
      c=mix(c,cc,cl*(.85+.15*uCloud));
    }
  }
  c+=uFlash*vec3(.55,.6,.8)*(.4+.6*t);
  return c;
}
vec3 applyFog(vec3 col, vec3 p, vec3 eye){
  vec3 dv=p-eye; float d=length(dv);
  float hf=exp(-max(p.y,0.)*.018);
  float f=1.-exp(-d*uFogD*hf);
  vec3 vd=dv/max(d,1e-3);
  vec3 fc=uFogCol+uSunGlow*pow(max(dot(vd,uRealSun),0.),8.)*.35*(1.-uNight);
  return mix(col,fc,clamp(f,0.,1.));
}
`;

// --------------------------------------------------------------------------
const WORLD_VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in float aM; layout(location=4) in vec3 aBW;
uniform mat4 uVP,uM,uL;
uniform mat4 uBones[13]; uniform float uSkin;
out vec3 vW,vN,vC; out float vM; out vec4 vL;
void main(){vec4 p=vec4(aP,1.);vec3 n=aN;
if(uSkin>.5){mat4 S=uBones[int(aBW.x+.5)]*aBW.z+uBones[int(aBW.y+.5)]*(1.-aBW.z);p=S*p;n=mat3(S)*n;}
vec4 w=uM*p;vW=w.xyz;vN=mat3(uM)*n;vC=pow(max(aC,vec3(0.)),vec3(2.2));vM=aM;vL=uL*w;gl_Position=uVP*w;}`;

const WORLD_FS = GLSL_COMMON + `
in vec3 vW,vN,vC; in float vM; in vec4 vL;
uniform vec3 uEye,uTint,uKeyDir,uKeyCol;
uniform float uAlpha,uEmis,uSMs,uCarLights,uBrake,uHdr,uReflPass,uShadowK,uReflOn,uLamps;
uniform highp sampler2DShadow uSM;
uniform sampler2D uRefl;
uniform vec2 uRes;
uniform vec4 uLP[MAXL],uLC[MAXL],uLD[MAXL];
uniform int uNL;
out vec4 o;

float shadowAt(float ndl){
  vec3 p=vL.xyz/vL.w*.5+.5;
  if(p.x<0.||p.x>1.||p.y<0.||p.y>1.||p.z>1.)return 1.;
  float b=.0006+.0018*(1.-ndl);
  float s=0.;
#if Q==0
  s=texture(uSM,vec3(p.xy,p.z-b));
#elif Q==1
  vec2 t=vec2(.75/uSMs);
  s=(texture(uSM,vec3(p.xy+vec2(-t.x,-t.y),p.z-b))+texture(uSM,vec3(p.xy+vec2(t.x,-t.y),p.z-b))+texture(uSM,vec3(p.xy+vec2(-t.x,t.y),p.z-b))+texture(uSM,vec3(p.xy+vec2(t.x,t.y),p.z-b)))*.25;
#else
  float r=hash12(gl_FragCoord.xy)*6.2831;mat2 R=mat2(cos(r),sin(r),-sin(r),cos(r));
  for(int i=0;i<8;i++){float a=float(i)*2.3999;float rr=sqrt((float(i)+.5)/8.);vec2 o2=R*vec2(cos(a),sin(a))*rr*1.8/uSMs;s+=texture(uSM,vec3(p.xy+o2,p.z-b));}
  s/=8.;
#endif
  float e=max(abs(p.x-.5),abs(p.y-.5));
  return mix(s,1.,smoothstep(.44,.5,e));
}
float D_GGX(float nh,float a){float a2=a*a;float d=nh*nh*(a2-1.)+1.;return a2/(PI*d*d+1e-5);}
float V_SL(float nl,float nv,float r){float k=(r+1.)*(r+1.)/8.;return 1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);}
vec3 brdf(vec3 N,vec3 V,vec3 L,vec3 alb,float rough,vec3 F0,out vec3 spec){
  vec3 H=normalize(V+L);float nl=max(dot(N,L),0.),nv=max(dot(N,V),1e-3),nh=max(dot(N,H),0.),vh=max(dot(V,H),0.);
  float a=max(rough*rough,.003);
  vec3 F=F0+(1.-F0)*pow(1.-vh,5.);
  spec=min(D_GGX(nh,a)*V_SL(nl,nv,rough)*F*nl,vec3(60.));
  return alb*nl*(1.-F);
}
// analytic street lamps (lamps sit on a regular grid along every road)
const vec3 LAMPC=vec3(1.,.66,.36)*11.;
vec3 lampAt(vec3 lp,vec3 p,vec3 N,vec3 V,vec3 alb,float rough,vec3 F0){
  vec3 L=lp-p;float d2=dot(L,L);
  if(d2>380.)return vec3(0.);
  L*=inversesqrt(d2);
  float att=(1./(d2+1.5))*smoothstep(380.,120.,d2)*smoothstep(.05,.45,L.y);
  vec3 sp;vec3 df=brdf(N,V,L,alb,rough,F0,sp);
  return (df+sp)*LAMPC*att;
}
vec3 streetLamps(vec3 p,vec3 N,vec3 V,vec3 alb,float rough,vec3 F0){
  vec3 acc=vec3(0.);
  // roads along X: lines z=j*40, lamps at x = i*40+8 and i*40+32, z offset +-5.4
  float zl=floor(p.z/40.+.5)*40.;float jz=zl/40.;
  float bx=floor(p.x/40.)*40.;
  float xl=floor(p.x/40.+.5)*40.;float jx=xl/40.;
  float bz=floor(p.z/40.)*40.;
  for(int s=0;s<2;s++){
    float sd=s==0?-1.:1.;
    bool okz=!((jz<.5&&sd<0.)||(jz>NB-.5&&sd>0.))&&jz>-.5&&jz<NB+.5;
    bool okx=!((jx<.5&&sd<0.)||(jx>NB-.5&&sd>0.))&&jx>-.5&&jx<NB+.5;
#if Q==0
    for(int k=1;k<3;k++){
#else
    for(int k=0;k<4;k++){
#endif
      float off=k==0?-8.:k==1?8.:k==2?32.:48.;
      float lx=bx+off; if(okz&&lx>0.&&lx<EXT) acc+=lampAt(vec3(lx,5.8,zl+sd*5.4),p,N,V,alb,rough,F0);
      float lz=bz+off; if(okx&&lz>0.&&lz<EXT) acc+=lampAt(vec3(xl+sd*5.4,5.8,lz),p,N,V,alb,rough,F0);
    }
  }
  return acc;
}
void main(){
  vec3 N=normalize(vN);
  int m=int(vM+.5);
  vec3 alb=vC*uTint; float rough=.85, metal=0., ao=1., refl=0., sss=0., sheen=0.; vec3 emis=vec3(0.);
  vec3 V=normalize(uEye-vW);
  float wetK=0.;
  if(uReflPass>.5&&vW.y<.22)discard;
  if(m==1||(m>=20&&m<=22)){ // building facades: 1 plaster, 20 brick, 21 concrete, 22 glass curtain wall
    rough=.9;
    float dcam=length(vW-uEye);
    if(abs(N.y)<.5){
      vec3 T=abs(N.x)>.5?vec3(0.,0.,sign(N.x)):vec3(-sign(N.z),0.,0.);
      float u=dot(vW,T); float yb=vW.y;
      // weathering: dirt at the base, rain streaks
      float streak=fbm(vec2(u*2.1,yb*.12))*smoothstep(0.,20.,yb);
      alb*=mix(.72,1.,smoothstep(.3,4.,yb))*(.92+.12*streak);
      if(m==20){ // brick
        float fade=smoothstep(70.,25.,dcam);
        float row=floor(yb/.085); float bx=u/.25+mod(row,2.)*.5;
        vec2 bf=vec2(fract(bx),fract(yb/.085));
        float mort=1.-smoothstep(.0,.06,bf.x)*smoothstep(1.,.94,bf.x)*smoothstep(0.,.14,bf.y)*smoothstep(1.,.86,bf.y);
        float bh=hash12(vec2(floor(bx),row));
        alb=mix(alb,alb*(.78+.4*bh),fade); alb=mix(alb,vec3(.55,.52,.48),mort*fade*.85); rough=.92;
      } else if(m==21){ // concrete panels
        float jy=abs(fract((yb-.5)/3.2)-.5), jx=abs(fract(u/5.2)-.5);
        float joint=smoothstep(.49,.495,max(jy,jx)); alb*=1.-joint*.35; alb*=.9+.15*fbm(vec2(u,yb)*.6); rough=.85;
      }
      bool glassW=m==22;
      float cw=glassW?1.6:2.6, ch=glassW?3.4:3.2, y0=glassW?3.6:3.7;
      if(yb>y0){
        float y=yb-y0;
        vec2 cell=vec2(floor(u/cw),floor(y/ch)); vec2 f=vec2(fract(u/cw),fract(y/ch));
        float wx0=glassW?.03:.18, wx1=glassW?.97:.82, wy0=glassW?.22:.24, wy1=glassW?.98:.8;
        float fr=glassW?.015:.035; // frame width (cell units)
        float h=hash12(cell+N.xz*13.1+floor(vW.xz/40.)*3.7);
        float hb=hash12(floor(vW.xz/12.)+N.xz*3.3);
        if(f.x>wx0-fr&&f.x<wx1+fr&&f.y>wy0-fr*1.5&&f.y<wy1+fr){
          if(f.x>wx0&&f.x<wx1&&f.y>wy0&&f.y<wy1){
            // ---- interior mapping: ray-trace a room behind the glass ----
            vec2 q=vec2((f.x-wx0)/(wx1-wx0),(f.y-wy0)/(wy1-wy0));
            float rw=cw*(wx1-wx0), rh=ch*(wy1-wy0), D=3.5+2.*fract(h*5.1);
            vec3 pr=vec3(q.x*rw,q.y*rh,0.); vec3 dr=vec3(dot(-V,T),-V.y,dot(-V,-N)); dr.z=max(dr.z,.05);
            float tx=dr.x>0.?(rw-pr.x)/dr.x:-pr.x/min(dr.x,-1e-4);
            float ty=dr.y>0.?(rh-pr.y)/dr.y:-pr.y/min(dr.y,-1e-4);
            float tz=D/dr.z; float t=min(tx,min(ty,tz)); vec3 hp=pr+dr*t;
            vec3 wallc=mix(vec3(.75,.7,.6),vec3(.55,.65,.72),fract(h*3.7)); if(fract(h*11.)>.7) wallc=vec3(.7,.75,.62);
            vec3 ic;
            if(t==tz){ ic=wallc*.9; if(abs(hp.x-rw*.5)<rw*.22&&hp.y<rh*.55&&fract(h*17.)>.4) ic=vec3(.25,.18,.12); }
            else if(t==tx) ic=wallc*.7;
            else if(dr.y>0.) ic=vec3(.85,.84,.8); else ic=mix(vec3(.32,.22,.14),vec3(.5,.48,.45),fract(h*23.));
            float depthK=exp(-hp.z*.18);
            float lit=step(h*1.12,uNight*.8+.03*sin(uTime*.05+h*40.));
            vec3 lc=h>.6?vec3(1.,.78,.52):h>.25?vec3(1.,.9,.78):vec3(.7,.82,1.);
            vec3 dayI=ic*(uSkyAmb*.55+uKeyCol*.04)*depthK;
            vec3 nightI=ic*lc*(1.1+1.4*fract(h*13.))*(t==ty&&dr.y>0.?1.6:1.)*depthK;
            if(fract(h*37.)>.94) nightI=vec3(.35,.5,1.)*(.6+.4*sin(uTime*7.+h*20.))*depthK;
            emis=dayI*(1.-uNight*.7)+nightI*lit*uNight;
            // curtains / blinds in the glass plane
            float cur=fract(h*7.3);
            if(cur>.55){ float cm=smoothstep(.2,.17,q.x)+smoothstep(.8,.83,q.x); vec3 cc=mix(vec3(.75,.68,.55),vec3(.55,.2,.18),fract(h*31.)); emis=mix(emis,cc*(uSkyAmb*.5+lit*uNight*lc*.9),clamp(cm,0.,1.)); }
            else if(cur<.18){ float bl=step(.5,fract(q.y*14.))*step(.35,q.y); emis=mix(emis,vec3(.8,.78,.72)*(uSkyAmb*.5+lit*uNight*lc*.6),bl*.85); }
            alb=vec3(.015,.02,.025); rough=.04; refl=1.; metal=0.;
            if(!glassW&&abs(q.x-.5)<.012) {alb=vec3(.85);emis=vec3(0.);rough=.5;refl=0.;} // mullion
            if(glassW) alb=mix(vec3(.02,.03,.04),vC*.25,.3);
          } else { // frame
            alb=glassW?vec3(.12,.13,.15):(hb>.5?vec3(.88,.87,.84):vec3(.18,.18,.2)); rough=.45; metal=glassW?1.:0.;
          }
          // sill
          if(!glassW&&f.y<wy0-fr*.2&&f.y>wy0-fr*1.6) {alb=vec3(.8,.78,.74);rough=.6;}
        } else if(glassW){ alb=vC*.35; rough=.25; metal=.6; refl=1.; } // spandrel panels
        else if(f.y<.06) alb*=.82; // floor line
      }
    }
  } else if(m>=2&&m<=4){ // roads
    float n=fbm(vW.xz*1.7)*.6+hash12(floor(vW.xz*14.))*.4; alb=vC*(.78+.3*n); rough=.78;
    if(m!=4){
      float acr=m==2?vW.z:vW.x; float alo=m==2?vW.x:vW.z; float d=abs(acr-floor(acr/40.+.5)*40.);
      if(d<.13&&fract(alo/5.)<.55) {alb=vec3(.85,.62,.12);rough=.5;}
      if(abs(d-5.3)<.1) {alb=vec3(.72);rough=.5;}
      float lo=abs(alo-floor(alo/40.+.5)*40.);
      if(lo>6.7&&lo<8.9&&d<5.6&&fract(acr/1.1)<.5){alb=vec3(.78);rough=.55;}
      if(lo>9.25&&lo<9.6&&d<5.6&&(acr-floor(acr/40.+.5)*40.)*(alo-floor(alo/40.+.5)*40.)*(m==2?1.:-1.)>0.){alb=vec3(.8);rough=.5;}
      float tyre=smoothstep(.7,0.,abs(d-2.9))*.25+smoothstep(.6,0.,abs(d-1.6))*.15; alb*=1.-tyre*.5;
    } else {
    }
    float pud=smoothstep(.48,.68,fbm(vW.xz*.07+5.));
    wetK=uWet*(.4+.6*pud);
    refl=1.;
  } else if(m==5){ // grass
    float n=fbm(vW.xz*.35);alb=vC*(.7+.55*n)*vec3(1.,1.+.1*hash12(floor(vW.xz*4.)),1.);rough=.95;wetK=uWet*.3;
  } else if(m==6){ // unlit emissive (markers)
    vec3 c=vC*uTint*uEmis; o=vec4(c*uHdr,uAlpha);return;
  } else if(m==7){ alb=vC*.4; rough=.05; refl=1.;
  } else if(m==8){ emis=vC*(.4+uNight*14.); alb=vec3(.1);
  } else if(m==9){ emis=vC*(.8+uCarLights*12.); alb=vec3(.2); rough=.1;
  } else if(m==10){ emis=vC*(.35+uCarLights*2.5+uBrake*9.); alb=vec3(.1); rough=.1;
  } else if(m==11){ rough=.28; refl=1.; wetK=uWet*.5;
  } else if(m==12){ // water
    alb=vec3(.02,.06,.08); rough=.04; refl=1.;
    float wd=length(vW-uEye); float wk=smoothstep(400.,30.,wd);
    vec2 wp=vW.xz*.35+uTime*vec2(.3,.2); vec2 wq=vW.xz*.09-uTime*vec2(.05,.08);
    N=normalize(N+vec3(vnoise(wp)-.5+vnoise(wq)-.5,0.,vnoise(wp+7.3)-.5+vnoise(wq+3.1)-.5)*(.12*wk+.02));
  } else if(m==13){ metal=1.; rough=.32; refl=1.;
  } else if(m==14){ // sidewalk tiles
    vec2 g=fract(vW.xz/1.6); float j=step(.05,g.x)*step(.05,g.y);
    alb=vC*(.82+.18*hash12(floor(vW.xz/1.6)))*mix(.7,1.,j); rough=.75;
    float pud=smoothstep(.55,.72,fbm(vW.xz*.11+2.)); wetK=uWet*(.3+.5*pud); refl=1.;
  } else if(m==15){ // shopfront glass, warm interior at night
    float seg=floor((abs(N.x)>.5?vW.z:vW.x)/5.5); float h=hash12(vec2(seg,floor(vW.x+vW.z)*.0+seg*3.1)+N.xz);
    float fx=fract((abs(N.x)>.5?vW.z:vW.x)/5.5);
    alb=vec3(.03,.04,.05); rough=.05; refl=1.;
    if(fx<.06){alb=vC;rough=.6;refl=0.;}
    else{ vec3 ic=h>.5?vec3(1.,.82,.6):vec3(.8,.92,1.); emis=ic*(.08+uNight*(.5+.6*h))*smoothstep(.3,1.2,vW.y)*(h>.15?1.:0.); }
  } else if(m==16){ emis=vC*(1.2+uNight*7.); alb=vec3(.05);
  } else if(m==17){ rough=.92; alb=vC;
  } else if(m==18){ float n=hash12(floor(vW.xz*6.));alb=vC*(.85+.25*n);rough=.95;
  } else if(m==19){ // skin / cloth
    rough=.7;
  } else if(m==23){ // human skin: soft subsurface wrap + oily sheen
    rough=.48; sss=1.; wetK=uWet*.15;
  } else if(m==24){ // fabric: fine weave + rim sheen
    rough=.9; sheen=1.; float wv=hash12(floor(vW.xz*180.+vW.y*150.)); alb*=.93+.09*wv; wetK=uWet*.25;
  } else if(m==25){ // hair: strand streaks, soft highlight
    rough=.36; alb*=.75+.5*vnoise(vec2(vW.y*220.,(vW.x+vW.z)*14.)); sheen=.4;
  }
  // wetness
  if(wetK>0.){
    alb*=mix(1.,.42,wetK); rough=mix(rough,.05,wetK);
    if(uRain>.01&&N.y>.9){
      vec2 gp=vW.xz*2.2; vec2 ci=floor(gp); vec2 cf=fract(gp)-.5;
      float ph=fract(uTime*1.3+hash12(ci)); float r=length(cf);
      float ring=sin((r-ph*.5)*40.)*smoothstep(.5*ph+.08,.5*ph,r)*(1.-ph);
      N=normalize(N+vec3(cf.x,0.,cf.y)*ring*.5*uRain*wetK);
    }
  }
  vec3 F0=mix(vec3(.04),alb,metal);
  vec3 diffA=alb*(1.-metal);
  float ndl=max(dot(N,uKeyDir),0.);
  float sh=mix(1.,shadowAt(ndl),uShadowK);
  vec3 sp; vec3 df=brdf(N,V,uKeyDir,diffA,rough,F0,sp);
  vec3 col=(df+sp)*uKeyCol*sh;
  // hemisphere ambient with vertex-baked AO
  vec3 amb=mix(uGndAmb,uSkyAmb,N.y*.5+.5);
  col+=diffA*amb;
  if(sss>0.){ float wr=max(0.,(dot(N,uKeyDir)+.55)/1.55)-ndl; col+=alb*vec3(1.,.38,.26)*max(wr,0.)*uKeyCol*.32*mix(.35,1.,sh); }
  if(sheen>0.){ float fr=pow(1.-max(dot(N,V),0.),4.); col+=alb*fr*(amb*.9+uKeyCol*sh*.12)*sheen; }
  // environment reflection
  float nv=max(dot(N,V),0.);
  vec3 Fe=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-nv,5.);
  vec3 R=reflect(-V,N);
  vec3 env=skyColor(R,false);
  if(R.y<.1) env=mix(uGndAmb*.6,env,smoothstep(-.1,.1,R.y));
#ifdef REFL
  if(uReflOn>.5&&N.y>.9&&refl>.5){
    vec2 suv=gl_FragCoord.xy/uRes+N.xz*.04;
    vec3 rc=texture(uRefl,suv).rgb/uHdr;
    env=mix(env,rc,clamp(wetK*1.6+.25,0.,1.));
  }
#endif
  col+=env*Fe*(1.-rough*.85)*mix(.25,1.,refl);
  // dynamic lights (headlights, flashes)
  for(int i=0;i<MAXL;i++){
    if(i>=uNL)break;
    vec3 L=uLP[i].xyz-vW; float d2=dot(L,L); float r2=uLP[i].w*uLP[i].w;
    if(d2>r2)continue;
    L*=inversesqrt(d2);
    float att=(1./(d2+1.))*smoothstep(r2,r2*.3,d2);
    float cs=uLD[i].w; if(cs>-1.){float sd=dot(-L,uLD[i].xyz);att*=smoothstep(cs,cs+.12,sd);}
    vec3 s2; vec3 d=brdf(N,V,L,diffA,rough,F0,s2);
    col+=(d+s2)*uLC[i].rgb*att;
  }
  if(uNight>.03&&uLamps>.5) col+=streetLamps(vW,N,V,diffA,rough,F0)*smoothstep(.03,.4,uNight);
  col+=emis+alb*uFlash*.6;
  col=applyFog(col,vW,uEye);
  if(any(isnan(col))||any(isinf(col))) col=vec3(0.);
  o=vec4(min(col,vec3(500.))*uHdr,uAlpha);
}`;

const SHADOW_VS = `layout(location=0) in vec3 aP; layout(location=4) in vec3 aBW; uniform mat4 uL,uM; uniform mat4 uBones[13]; uniform float uSkin;
void main(){vec4 p=vec4(aP,1.);if(uSkin>.5)p=(uBones[int(aBW.x+.5)]*aBW.z+uBones[int(aBW.y+.5)]*(1.-aBW.z))*p;gl_Position=uL*uM*p;}`;
const SHADOW_FS = `precision mediump float; out vec4 o; void main(){o=vec4(1.);}`;

const SKY_VS = `layout(location=0) in vec2 aQ; out vec2 vQ; void main(){vQ=aQ;gl_Position=vec4(aQ,.99999,1.);}`;
const SKY_FS = GLSL_COMMON + `
in vec2 vQ; uniform mat4 uInv; uniform vec3 uEye; uniform float uHdr; out vec4 o;
void main(){vec4 a=uInv*vec4(vQ,1.,1.);vec3 d=normalize(a.xyz/a.w-uEye);
  vec3 c=skyColor(d,true);
  // distant haze toward horizon matches fog
  c=mix(c,uFogCol,smoothstep(.12,0.,abs(d.y))*clamp(uFogD*250.,0.,1.)*.9);
  o=vec4(c*uHdr,1.);}`;

// textured quads (signs, phone screen)
const QUAD_VS = `layout(location=0) in vec3 aP; layout(location=1) in vec2 aU; uniform mat4 uVP,uM; uniform vec4 uUV; out vec2 vU; out vec3 vW;
void main(){vU=uUV.xy+aU*uUV.zw;vec4 w=uM*vec4(aP,1.);vW=w.xyz;gl_Position=uVP*w;}`;
const QUAD_FS = GLSL_COMMON + `in vec2 vU; in vec3 vW; uniform sampler2D uT; uniform float uB,uHdr,uFogOn; uniform vec3 uEye; out vec4 o;
void main(){vec4 t=texture(uT,vU);vec3 c=pow(t.rgb,vec3(2.2))*uB;if(uFogOn>.5)c=applyFog(c,vW,uEye);o=vec4(c*uHdr,1.);}`;

// GPU rain: instanced streaks positioned procedurally around the camera
const RAIN_VS = `layout(location=0) in vec2 aQ;
uniform mat4 uVP; uniform vec3 uEye; uniform float uTime,uBox,uWind; uniform vec2 uRes;
out float vA; out vec2 vQ;
float h1(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){
  float id=float(gl_InstanceID);
  vec3 base=vec3(h1(id),h1(id+.37),h1(id+.71))*uBox;
  float H=22.;
  vec3 p;
  p.x=uEye.x+mod(base.x-uEye.x,uBox)-uBox*.5;
  p.z=uEye.z+mod(base.z-uEye.z,uBox)-uBox*.5;
  float sp=16.+h1(id+.13)*6.;
  p.y=mod(base.y*H-uTime*sp,H)+max(uEye.y-8.,0.);
  vec3 vel=vec3(uWind,-sp,uWind*.4);
  vec3 p1=p-vel*.045;
  vec4 c0=uVP*vec4(p,1.),c1=uVP*vec4(p1,1.);
  vec2 s0=c0.xy/c0.w,s1=c1.xy/c1.w;
  vec2 dir=normalize((s1-s0)*uRes+1e-4);vec2 nrm=vec2(-dir.y,dir.x)/uRes*1.6;
  vec4 c=aQ.y<.5?c0:c1;
  c.xy+=nrm*(aQ.x-.5)*2.*c.w;
  gl_Position=c;
  vA=smoothstep(60.,4.,c0.w)*(.5+.5*h1(id+.9));
  vQ=aQ;
}`;
const RAIN_FS = `precision mediump float; in float vA; in vec2 vQ; uniform vec3 uCol; uniform float uAmt,uHdr; out vec4 o;
void main(){float e=1.-abs(vQ.x-.5)*2.;o=vec4(uCol*vA*uAmt*e*uHdr,0.);}`;

// rain splashes on the ground
const SPLASH_VS = `layout(location=0) in vec2 aQ;
uniform mat4 uVP; uniform vec3 uEye; uniform float uTime;
out vec2 vQ; out float vPh;
float h1(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){
  float id=float(gl_InstanceID); float B=34.;
  float cyc=floor(uTime*1.4+h1(id+.5));
  vec2 base=vec2(h1(id+cyc*1.7),h1(id*1.3+cyc*.9))*B;
  vec2 xz=vec2(uEye.x+mod(base.x-uEye.x,B)-B*.5,uEye.z+mod(base.y-uEye.z,B)-B*.5);
  float dx=abs(xz.x-floor(xz.x/40.+.5)*40.),dz=abs(xz.y-floor(xz.y/40.+.5)*40.);
  float y=(dx<6.||dz<6.)?.03:.23;
  vPh=fract(uTime*1.4+h1(id+.5));
  float r=.08+vPh*.35;
  vec3 p=vec3(xz.x+(aQ.x-.5)*r*2.,y,xz.y+(aQ.y-.5)*r*2.);
  gl_Position=uVP*vec4(p,1.);vQ=aQ;
}`;
const SPLASH_FS = `precision mediump float; in vec2 vQ; in float vPh; uniform vec3 uCol; uniform float uAmt,uHdr; out vec4 o;
void main(){float r=length(vQ-.5)*2.;float ring=smoothstep(.15,0.,abs(r-.8))*(1.-vPh);o=vec4(uCol*ring*uAmt*.6*uHdr,0.);}`;

// CPU particle billboards (smoke, sparks, confetti, coins)
const PART_VS = `layout(location=0) in vec2 aQ; layout(location=1) in vec4 aPos; layout(location=2) in vec4 aCol;
uniform mat4 uVP; uniform vec3 uRight,uUp; out vec4 vCol; out vec2 vQ; flat out float vK;
void main(){vec3 p=aPos.xyz+(uRight*(aQ.x-.5)+uUp*(aQ.y-.5))*abs(aPos.w);gl_Position=uVP*vec4(p,1.);vCol=aCol;vQ=aQ;vK=aPos.w<0.?1.:0.;}`;
const PART_FS = `precision mediump float; in vec4 vCol; in vec2 vQ; flat in float vK; uniform float uHdr; out vec4 o;
void main(){float a;if(vK>.5){a=1.;}else{float r=length(vQ-.5)*2.;a=smoothstep(1.,.2,r);}if(a<.01)discard;o=vec4(vCol.rgb*uHdr,vCol.a*a);}`;

// ---------------- post processing ----------------
const FS_VS = `layout(location=0) in vec2 aQ; out vec2 vUv; void main(){vUv=aQ*.5+.5;gl_Position=vec4(aQ,0.,1.);}`;
const BLOOM_PRE_FS = `precision highp float; in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThr,uHdrInv; out vec4 o;
vec3 k(vec3 c){return c/(1.+max(c.r,max(c.g,c.b))*.25);}
void main(){vec3 a=texture(uTex,vUv+uTexel*vec2(-1,-1)).rgb,b=texture(uTex,vUv+uTexel*vec2(1,-1)).rgb,c=texture(uTex,vUv+uTexel*vec2(-1,1)).rgb,d=texture(uTex,vUv+uTexel*vec2(1,1)).rgb;
 vec3 s=(k(a)+k(b)+k(c)+k(d))*.25*uHdrInv;
 float br=max(s.r,max(s.g,s.b));float soft=clamp(br-uThr+.5,0.,1.);soft=soft*soft*.5;float w=max(soft,br-uThr)/max(br,1e-4);
 o=vec4(s*w,1.);}`;
const BLOOM_DOWN_FS = `precision highp float; in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; out vec4 o;
void main(){vec3 c=texture(uTex,vUv).rgb*.5;
 c+=(texture(uTex,vUv+uTexel*vec2(-1,-1)).rgb+texture(uTex,vUv+uTexel*vec2(1,-1)).rgb+texture(uTex,vUv+uTexel*vec2(-1,1)).rgb+texture(uTex,vUv+uTexel*vec2(1,1)).rgb)*.125;
 o=vec4(c,1.);}`;
const BLOOM_UP_FS = `precision highp float; in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uK; out vec4 o;
void main(){vec2 t=uTexel;vec3 c=texture(uTex,vUv).rgb*4.;
 c+=(texture(uTex,vUv+vec2(-t.x,0)).rgb+texture(uTex,vUv+vec2(t.x,0)).rgb+texture(uTex,vUv+vec2(0,-t.y)).rgb+texture(uTex,vUv+vec2(0,t.y)).rgb)*2.;
 c+=texture(uTex,vUv+vec2(-t.x,-t.y)).rgb+texture(uTex,vUv+vec2(t.x,-t.y)).rgb+texture(uTex,vUv+vec2(-t.x,t.y)).rgb+texture(uTex,vUv+vec2(t.x,t.y)).rgb;
 o=vec4(c/16.*uK,1.);}`;
const SSAO_FS = `precision highp float; in vec2 vUv; uniform highp sampler2D uDepth; uniform vec2 uTexel,uTan; uniform float uNear,uFar; out vec4 o;
float lin(float d){float z=d*2.-1.;return 2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear));}
vec3 vpos(vec2 uv){float z=lin(texture(uDepth,uv).r);return vec3((uv*2.-1.)*uTan*z,-z);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec3 P=vpos(vUv); float z=-P.z;
  if(z>120.||z<.3){o=vec4(1.);return;}
  vec3 N=normalize(cross(dFdx(P),dFdy(P)));
  float r=clamp(1.2,0.,z*.3); float occ=0.; float a0=h(gl_FragCoord.xy)*6.2831;
  for(int i=0;i<10;i++){
    float fi=float(i);float a=a0+fi*2.3999;float rr=(fi+1.)/10.;
    vec3 dir=vec3(cos(a)*rr,sin(a)*rr,sqrt(max(0.,1.-rr*rr)));
    vec3 t=normalize(abs(N.y)<.9?cross(N,vec3(0,1,0)):cross(N,vec3(1,0,0)));vec3 b=cross(N,t);
    vec3 S=P+(t*dir.x+b*dir.y+N*dir.z)*r*rr;
    vec2 suv=(S.xy/(-S.z)/uTan)*.5+.5;
    float sz=lin(texture(uDepth,suv).r);
    float dz=sz-(-S.z);
    occ+=step(dz,-.05)*smoothstep(r*2.,0.,abs(dz));
  }
  float ao=1.-occ/10.;
  o=vec4(mix(ao,1.,smoothstep(60.,120.,z)),0.,0.,1.);
}`;
const COMPOSITE_FS = `precision highp float; in vec2 vUv;
uniform sampler2D uScene,uBloom,uAO; uniform vec2 uTexel;
uniform float uExposure,uBloomK,uAOK,uVig,uSat,uContrast,uBlur,uFlash,uHurt,uHdrInv,uCA,uTime; uniform vec3 uGrade,uLift;
out vec4 o;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 uv=vUv; vec3 c;
  vec2 dc=uv-.5;
  if(uBlur>.001){
    c=vec3(0.);float w=0.;
    for(int i=0;i<8;i++){float t=float(i)/8.;float k=1.-t*.5;c+=texture(uScene,uv-dc*uBlur*t*smoothstep(.05,.5,length(dc))).rgb*k;w+=k;}
    c/=w;
  } else c=texture(uScene,uv).rgb;
  if(uCA>.001){c.r=mix(c.r,texture(uScene,uv-dc*uCA).r,.8);c.b=mix(c.b,texture(uScene,uv+dc*uCA).b,.8);}
  c*=uHdrInv;
  if(uAOK>0.){
    vec2 t=uTexel*1.5;
    float ao=(texture(uAO,uv+vec2(t.x,t.y)).r+texture(uAO,uv+vec2(-t.x,t.y)).r+texture(uAO,uv+vec2(t.x,-t.y)).r+texture(uAO,uv+vec2(-t.x,-t.y)).r)*.25;
    c*=mix(1.,ao,uAOK);
  }
  c+=texture(uBloom,uv).rgb*uBloomK;
  c*=uExposure;
  c=aces(c*uGrade)+uLift;
  float g=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(g),c,uSat);
  c=clamp((c-.5)*uContrast+.5,0.,1.);
  c*=1.-dot(dc,dc)*uVig;
  c=pow(c,vec3(1./2.2));
  c+=uFlash*.25;
  c=mix(c,vec3(.75,.05,.05),uHurt*smoothstep(.25,.75,length(dc)));
  c+=(h(gl_FragCoord.xy+fract(uTime))-.5)/200.;
  o=vec4(c,1.);
}`;
