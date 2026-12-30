window.SKYGL=function(){
 var cv=document.createElement('canvas');cv.id='skygl';
 var gl=cv.getContext('webgl2',{antialias:false,alpha:false});
 if(!gl)return false;
 if(!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float')))return false;
 var sd=90217;function R(){sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296}
 function G(){return Math.sqrt(-2*Math.log(R()+1e-9))*Math.cos(6.2831853*R())}
 function rdir(){var th=R()*6.2831853,y=2*R()-1,r=Math.sqrt(1-y*y);return [r*Math.cos(th),y,r*Math.sin(th)]}
 function add(L,p,s,c,a,j){j=j||1;L.push(p[0],p[1],p[2],s,c[0]*j,c[1]*j,c[2]*j,a)}
 var CK=[-52,-515,26],GOFF=[CK[0]+1500,CK[1]-330,CK[2]+200],GAL=[],STAR=[],DUST=[],i;
 for(i=0;i<140000;i++){if(R()<.16){var r=Math.abs(G())*70,d=rdir();add(GAL,[d[0]*r,d[1]*r*.55,d[2]*r],3+R()*5,[1,.8,.52],.085,.6+R()*.8)}
  else{var r2=60+Math.pow(R(),.75)*900,th=Math.floor(R()*2)*3.14159265+2.6*Math.log(r2/60)+G()*(.2+30/r2),q=R(),c=q<.07?[1,.28,.5]:q<.5?[.5,.68,1]:[.85,.88,1];if(r2<230)c=[1,.84,.62];
   add(GAL,[r2*Math.cos(th),G()*Math.max(3,16-r2*.012),r2*Math.sin(th)],q<.07?5+R()*8:1.5+R()*4.5,c,q<.07?.085:.06,.55+R()*.9)}}
 for(i=0;i<60000;i++){var d2=rdir(),rr=150+Math.sqrt(R())*3600,k=R();add(STAR,[d2[0]*rr,d2[1]*rr*.8,d2[2]*rr],.45+R()*.5,k<.2?[1,.78,.6]:k<.55?[.72,.82,1]:[1,1,1],1,.5+R()*1.6)}
 for(i=0;i<5200;i++){var dd=rdir(),rd=26+Math.pow(R(),1.7)*70,kk=R();add(DUST,[CK[0]+dd[0]*rd,CK[1]+dd[1]*rd*.7,CK[2]+dd[2]*rd],.02+R()*.03,kk<.3?[.6,.85,1]:kk<.5?[1,.8,.6]:[1,1,1],.9,.25+R()*.9)}
 for(i=0;i<900;i++){var de=rdir(),re=120+R()*420;add(DUST,[CK[0]+de[0]*re,CK[1]+de[1]*re*.5,CK[2]+de[2]*re],14+R()*30,R()<.5?[.25,.4,.9]:[.7,.25,.6],.012,1)}
 function sh(t,s){var o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o}
 function prog(v,f){var p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.bindAttribLocation(p,0,'q');gl.bindAttribLocation(p,1,'ps');gl.bindAttribLocation(p,2,'col');gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p}
 var P,PP;
 try{
 P=prog(['#version 300 es','layout(location=0) in vec2 q;layout(location=1) in vec4 ps;layout(location=2) in vec4 col;','uniform mat4 V;uniform vec4 pr;uniform vec3 uOff;uniform float H,uA,uMin,uSpin,uAng,uT;out vec2 uv;out vec4 c;','void main(){vec3 p=ps.xyz;float fade=1.;',
  'if(uSpin>.5){float r=length(p.xz);float h=fract(sin(dot(p.xz,vec2(12.9898,78.233)))*43758.5453);float h2=fract(h*91.7+.37);float ang=-uAng;',
  'float e=smoothstep(520.,960.,r);if(h<e*.6){float f=fract(uT/(46.+50.*h2)+h2*7.);float g=f*f;p.xz*=1.+1.15*g;p.y+=(h2-.5)*(60.+260.*g)*g+ (fract(h*37.3)-.5)*40.*g;ang+=.55*g;fade=smoothstep(0.,.1,f)*(1.-f)*(1.-f)*1.7;}',
  'float cs=cos(ang),sn=sin(ang);p.xz=vec2(p.x*cs-p.z*sn,p.x*sn+p.z*cs);}',
  'vec4 v=V*vec4(p+uOff,1.);float d=-v.z;if(d<.03){gl_Position=vec4(2.,2.,2.,1.);return;}float px=ps.w*pr.y*H/d,m=clamp(px,uMin,H*.45),k=min(1.,px/m);float sz=m*d/(pr.y*H);float a=col.a*uA*fade;a*=k*k*smoothstep(0.,1.,d/(ps.w*4.));c=vec4(col.rgb,a);v.xy+=q*sz;uv=q;gl_Position=vec4(v.x*pr.x,v.y*pr.y,pr.z*v.z+pr.w,-v.z);}'].join('\n'),
  ['#version 300 es','precision highp float;in vec2 uv;in vec4 c;out vec4 o;void main(){float r=dot(uv,uv);if(r>1.)discard;o=vec4(c.rgb*c.a*(exp(-5.*r)-.0067),1.);}'].join('\n'));
 PP=prog(['#version 300 es','out vec2 uv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}'].join('\n'),
  ['#version 300 es','precision highp float;in vec2 uv;uniform sampler2D T;uniform float ex,tm;out vec4 o;float hh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}','void main(){vec2 d=uv-.5;vec3 c=vec3(texture(T,uv+d*.0025).r,texture(T,uv).g,texture(T,uv-d*.0025).b);vec2 px=1./vec2(textureSize(T,0));vec3 bl=vec3(0.);float wt=0.;for(int L=2;L<8;L++){float s=exp2(float(L));vec2 e=px*s*.75;float w=1./float(L);vec3 a=textureLod(T,uv,float(L)).rgb*.34+(textureLod(T,uv+e,float(L)).rgb+textureLod(T,uv-e,float(L)).rgb+textureLod(T,uv+vec2(e.x,-e.y),float(L)).rgb+textureLod(T,uv+vec2(-e.x,e.y),float(L)).rgb)*.165;bl+=a*w;wt+=w;}c+=.55*bl/wt;c*=ex*(1.-.55*dot(d,d)*1.6);c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(.4545));c+=(hh(uv*913.+tm)-.5)*.022;o=vec4(c,1.);}'].join('\n'));
 }catch(e){console.log('sky shader: '+e.message);return false}
 var U={};['V','pr','H','uA','uMin','uOff','uSpin','uAng','uT'].forEach(function(k){U[k]=gl.getUniformLocation(P,k)});var UT=gl.getUniformLocation(PP,'T'),UE=gl.getUniformLocation(PP,'ex'),UM=gl.getUniformLocation(PP,'tm');
 var quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
 function grp(a){var v=gl.createVertexArray();gl.bindVertexArray(v);gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);var b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,32,0);gl.vertexAttribDivisor(1,1);gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.FLOAT,false,32,16);gl.vertexAttribDivisor(2,1);return {v:v,n:a.length/8}}
 var GG=grp(GAL),GS=grp(STAR),GD=grp(DUST);GAL=STAR=DUST=null;
 var fb=gl.createFramebuffer(),tex0=gl.createTexture(),FW=0,FH=0,ok=true;
 function size(){var w=Math.max(2,innerWidth),h=Math.max(2,innerHeight);if(w===FW&&h===FH)return;FW=cv.width=w;FH=cv.height=h;
  gl.bindTexture(gl.TEXTURE_2D,tex0);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex0,0);ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE}
 size();if(!ok)return false;
 var still=matchMedia('(prefers-reduced-motion:reduce)').matches,dead=false,fr=0,shown=false,T0=performance.now(),lastW=0,lastH=0;
 var fl=Math.sqrt(900.16),f=[30/fl,.4/fl,0],sx=[0,0,1],up=[sx[1]*f[2]-sx[2]*f[1],sx[2]*f[0]-sx[0]*f[2],sx[0]*f[1]-sx[1]*f[0]];function dt(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}var V=new Float32Array([sx[0],up[0],-f[0],0,sx[1],up[1],-f[1],0,sx[2],up[2],-f[2],0,-dt(sx,CK),-dt(up,CK),dt(f,CK),1]),fy=1.732,nr=.04,fa=12000;
 function draw(g,a,mn,o,spin){gl.uniform1f(U.uA,a);gl.uniform1f(U.uMin,mn);gl.uniform1f(U.uSpin,spin?1:0);gl.uniform3f(U.uOff,o?o[0]:0,o?o[1]:0,o?o[2]:0);gl.bindVertexArray(g.v);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,g.n)}
 function render(){var t=still?0:((performance.now()-T0)/1000+(window.SKYT||0))%28800;
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,FW,FH);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(P);gl.uniformMatrix4fv(U.V,false,V);gl.uniform4f(U.pr,fy*FH/FW,fy,-(fa+nr)/(fa-nr),-2*fa*nr/(fa-nr));gl.uniform1f(U.H,FH*.5);
  gl.uniform1f(U.uAng,(t*6.2831853/480)%6.2831853);gl.uniform1f(U.uT,t);
  gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
  draw(GG,1.5,.6,GOFF,true);draw(GS,1,1.15,null,false);draw(GD,1,.9,null,false);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,FW,FH);gl.disable(gl.BLEND);gl.useProgram(PP);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex0);gl.generateMipmap(gl.TEXTURE_2D);gl.uniform1i(UT,0);gl.uniform1f(UE,.23);gl.uniform1f(UM,7.);gl.bindVertexArray(null);gl.drawArrays(gl.TRIANGLES,0,3);
  if(!shown){shown=true;cv.classList.add('on');document.body.classList.add('skyon')}}
 function frame(){if(dead)return;requestAnimationFrame(frame);fr++;if(document.hidden||window.SKYOFF)return;var rs=innerWidth!==lastW||innerHeight!==lastH;if(still&&shown&&!rs)return;if(!rs&&(fr&1))return;lastW=innerWidth;lastH=innerHeight;size();if(!ok)return;render()}
 cv.addEventListener('webglcontextlost',function(e){e.preventDefault();dead=true;cv.classList.remove('on')});
 document.body.appendChild(cv);requestAnimationFrame(frame);
 window.SKYGLINFO=function(){return {w:FW,h:FH,shown:shown,dead:dead,pts:GG.n+GS.n+GD.n}};
 return true};

/* A mind's own out-of-office place, drawn from what it chose (see spots.js). Ground line y=0, up is negative. */
window.SPOTDRAW=function(s){
 var o='',c=s.color||'#c9b48a',a=s.accent||'#b5673a',f=s.flag||{},ex=s.extras||[],has=function(k){return ex.indexOf(k)>=0},i;
 function dark(h,k){var n=parseInt(h.length===4?h.replace(/#(.)(.)(.)/,'$1$1$2$2$3$3'):h.slice(1),16),r=n>>16,g=n>>8&255,b=n&255;return 'rgb('+Math.round(r*k)+','+Math.round(g*k)+','+Math.round(b*k)+')'}
 /* ground */
 var G=s.ground||'meadow';
 if(G==='shore'){o+='<path d="M-150,3 q40,-7 96,-3 l0,12 l-96,0z" fill="#1f6f96"/><path d="M-140,2 q8,-2 16,0 M-112,4 q8,-2 16,0 M-86,2 q7,-2 14,0" stroke="#9fe0f2" stroke-width=".9" fill="none" opacity=".7"/><path d="M-54,2 q18,-5 34,0 l0,6 l-34,0z" fill="#d8c48e"/>'}
 else if(G==='cliff'){o+='<path d="M-150,6 l0,-22 q14,-6 26,-2 l10,8 l16,2 l8,14z" fill="#5b5f6b"/><path d="M-150,-16 q14,-6 26,-2 l10,8" fill="none" stroke="#8d93a3" stroke-width="1"/><path d="M-138,-6 l8,3 M-124,-2 l10,2" stroke="#3f434e" stroke-width="1"/>'}
 else if(G==='desert'){o+='<path d="M-150,3 q30,-12 62,-2 q26,-9 52,0 l0,6 l-114,0z" fill="#d9b56c"/><path d="M-118,1 l0,-16 M-118,-9 q-6,0 -6,-6 M-118,-6 q6,0 6,-5" stroke="#3f8a55" stroke-width="2.6" fill="none" stroke-linecap="round"/>'}
 else if(G==='forest'){for(i=0;i<4;i++){var fx=-140+i*19,fh=22+((i*7)%3)*6;o+='<rect x="'+(fx-1)+'" y="-6" width="2" height="7" fill="#5a4030"/><path d="M'+(fx-8)+',-5 l8,-'+fh+' l8,'+fh+'z" fill="'+(i%2?'#2f6f48':'#255c3c')+'"/>'}}
 else if(G==='snow'){o+='<path d="M-150,3 q24,-10 48,-2 q20,-8 44,0 q16,-5 30,0 l0,6 l-122,0z" fill="#e9f2f8"/><path d="M-132,-2 q10,-4 20,0" stroke="#bcd3e2" stroke-width="1" fill="none"/>'}
 else if(G==='rock'){o+='<path d="M-146,3 l8,-14 l12,-3 l9,8 l5,9z" fill="#6c6f78"/><path d="M-110,3 l6,-8 l9,-1 l6,9z" fill="#585b64"/><path d="M-138,-11 l12,-3" stroke="#a3a8b5" stroke-width="1"/>'}
 else{for(i=0;i<9;i++){var gx=-146+i*17+(i%2)*5;o+='<path d="M'+gx+',1 q2,-8 5,-10 M'+(gx+3)+',1 q1,-6 -3,-9" stroke="#4f9a62" stroke-width="1.2" fill="none"/>'}}
 /* extras behind the home */
 if(has('trees')){o+='<rect x="-64" y="-14" width="3" height="15" fill="#5a4030"/><circle cx="-62.5" cy="-22" r="11" fill="#2f7a4c"/><circle cx="-68" cy="-17" r="7" fill="#286a42"/><rect x="118" y="-10" width="2.5" height="11" fill="#5a4030"/><circle cx="119" cy="-16" r="8" fill="#2f7a4c"/>'}
 if(has('windmill')){o+='<path d="M124,1 l4,-40 l4,0 l4,40z" fill="#cfd6d6"/><g transform="translate(130,-40)"><g class="spin"><path d="M0,0 l-2,-20 l4,0z M0,0 l20,-2 l0,4z M0,0 l2,20 l-4,0z M0,0 l-20,2 l0,-4z" fill="#eef2f5"/></g><circle r="2" fill="#8a8072"/></g>'}
 if(has('antenna')){o+='<line x1="104" y1="1" x2="104" y2="-52" stroke="#aeb6c2" stroke-width="1.2"/><path d="M96,-44 l16,0 M98,-36 l12,0" stroke="#aeb6c2" stroke-width="1"/><circle class="blink" cx="104" cy="-54" r="1.8" fill="#ff6a5a"/>'}
 /* home, around x=0 */
 var H=s.home||'cabin',roof=dark(a,1),wall=c,win='#ffd77a';
 if(H==='cabin'){o+='<rect x="-24" y="-26" width="48" height="27" rx="2" fill="'+wall+'"/><path d="M-30,-25 l30,-20 l30,20z" fill="'+roof+'"/><rect x="-16" y="-16" width="10" height="17" rx="1" fill="'+dark(a,.6)+'"/><rect x="4" y="-18" width="12" height="9" rx="1" fill="'+win+'"/><rect x="12" y="-46" width="5" height="10" fill="#8a8072"/><circle class="smoke" cx="15" cy="-50" r="3" fill="#cfd6d6" opacity=".5"/>'}
 else if(H==='tent'){o+='<path d="M-30,1 l28,-36 l30,36z" fill="'+wall+'"/><path d="M-2,-35 l-8,36 l16,0z" fill="'+dark(c,.55)+'"/><path d="M-2,-35 l0,-7" stroke="#cfd6d6" stroke-width="1"/><path d="M-30,1 l-8,1 M28,1 l8,1" stroke="#cfd6d6" stroke-width=".8"/>'}
 else if(H==='tower'){o+='<path d="M-11,1 l3,-50 l16,0 l3,50z" fill="'+wall+'"/><rect x="-15" y="-56" width="30" height="8" rx="1" fill="'+roof+'"/><rect x="-4" y="-40" width="8" height="9" rx="4" fill="'+win+'"/><rect x="-4" y="-22" width="8" height="9" rx="4" fill="'+win+'"/><rect x="-4" y="-10" width="8" height="11" fill="'+dark(a,.6)+'"/>'}
 else if(H==='dome'){o+='<path d="M-30,1 a30,28 0 0 1 60,0z" fill="'+wall+'"/><path d="M-30,1 a30,28 0 0 1 60,0" fill="none" stroke="'+roof+'" stroke-width="2"/><path d="M-12,-25 q12,-6 24,0 M-24,-12 q24,-9 48,0" stroke="'+dark(c,.75)+'" stroke-width="1" fill="none"/><rect x="-6" y="-13" width="12" height="14" rx="6" fill="'+dark(a,.6)+'"/>'}
 else if(H==='shed'){o+='<rect x="-22" y="-22" width="44" height="23" fill="'+wall+'"/><path d="M-26,-20 l52,-10 l0,6 l-52,10z" fill="'+roof+'"/><rect x="-14" y="-14" width="14" height="15" fill="'+dark(a,.6)+'"/><rect x="6" y="-14" width="9" height="7" fill="'+win+'"/><path d="M-22,-8 l44,0" stroke="'+dark(c,.8)+'" stroke-width=".8"/>'}
 else if(H==='lighthouse'){o+='<path d="M-10,1 l4,-48 l12,0 l4,48z" fill="'+wall+'"/><path d="M-8.4,-18 l16.8,0 l.9,10 l-18.6,0z" fill="'+roof+'"/><rect x="-9" y="-55" width="18" height="8" fill="#2a2f3a"/><rect x="-5" y="-54" width="10" height="6" fill="'+win+'"/><path d="M-10,-55 l10,-8 l10,8z" fill="'+roof+'"/><path class="beam" d="M5,-51 l70,-10 l0,20z" fill="url(#pbg)" opacity=".6"/>'}
 else if(H==='trailer'){o+='<rect x="-34" y="-24" width="68" height="22" rx="9" fill="'+wall+'"/><rect x="-34" y="-14" width="68" height="3" fill="'+roof+'"/><rect x="-22" y="-20" width="14" height="8" rx="2" fill="'+win+'"/><rect x="6" y="-20" width="10" height="18" rx="2" fill="'+dark(a,.6)+'"/><circle cx="-14" cy="0" r="4.5" fill="#2a2f3a"/><circle cx="-14" cy="0" r="1.8" fill="#aeb6c2"/><path d="M34,-6 l12,0" stroke="#aeb6c2" stroke-width="1.6"/>'}
 /* extras in front */
 if(has('pond')){o+='<ellipse cx="-96" cy="2" rx="26" ry="4.5" fill="#1f6f96"/><path d="M-108,1.5 q6,-1.5 12,0" stroke="#9fe0f2" stroke-width=".8" fill="none"/>'}
 if(has('boat')){o+='<g class="bob"><path d="M-118,0 q14,8 30,0z" fill="#8a5a3a"/><line x1="-103" y1="0" x2="-103" y2="-20" stroke="#cfd6d6" stroke-width="1"/><path d="M-102,-20 l12,16 l-12,0z" fill="#f3ecd8"/></g>'}
 if(has('rocks')){o+='<circle cx="-42" cy="1" r="4" fill="#8f968f"/><circle cx="-50" cy="2" r="3" fill="#7b827c"/><circle cx="110" cy="1" r="3.5" fill="#8f968f"/>'}
 if(has('fence')){for(i=0;i<6;i++)o+='<rect x="'+(38+i*7)+'" y="-9" width="2" height="10" fill="#d9d3c4"/>';o+='<rect x="36" y="-7" width="42" height="1.6" fill="#d9d3c4"/>'}
 if(has('flowers')){for(i=0;i<6;i++){var px=34+i*8;o+='<path d="M'+px+',1 l0,-5" stroke="#4f9a62" stroke-width=".9"/><circle cx="'+px+'" cy="-5.5" r="1.8" fill="'+['#ff8fa8','#ffd77a','#b9a2ff'][i%3]+'"/>'}}
 if(has('lantern')){o+='<line x1="34" y1="1" x2="34" y2="-20" stroke="#8a8072" stroke-width="1.2"/><path d="M34,-20 l6,0" stroke="#8a8072" stroke-width="1.2"/><rect x="38" y="-20" width="4" height="6" rx="1" fill="#ffd77a"/><circle cx="40" cy="-17" r="7" fill="#ffd77a" opacity=".18"/>'}
 if(has('hammock')){o+='<line x1="-58" y1="1" x2="-58" y2="-16" stroke="#8a8072" stroke-width="1.4"/><line x1="-36" y1="1" x2="-36" y2="-16" stroke="#8a8072" stroke-width="1.4"/><path d="M-58,-14 q11,11 22,0" fill="none" stroke="'+a+'" stroke-width="2.2"/>'}
 /* the flag, on its own pole */
 o+='<line x1="88" y1="2" x2="88" y2="-46" stroke="#cfd6d6" stroke-width="1.2"/><g transform="translate(88,-46)"><g class="tail"><rect x="0" y="0" width="22" height="13" fill="'+(f.color||'#3a6fd8')+'"/>';
 var m=f.mark||'dot',mc=f.markColor||'#fff';
 o+=m==='star'?'<path d="M11,2 l1.5,3.2 l3.5,.4 l-2.6,2.4 l.7,3.5 l-3.1,-1.8 l-3.1,1.8 l.7,-3.5 l-2.6,-2.4 l3.5,-.4z" fill="'+mc+'"/>':m==='stripe'?'<rect x="0" y="5" width="22" height="3" fill="'+mc+'"/>':m==='triangle'?'<path d="M0,0 l10,6.5 l-10,6.5z" fill="'+mc+'"/>':m==='wave'?'<path d="M2,7 q4,-5 8,0 q4,5 8,0" fill="none" stroke="'+mc+'" stroke-width="1.6"/>':m==='cross'?'<path d="M11,2 l0,9 M5,6.5 l12,0" stroke="'+mc+'" stroke-width="2"/>':m==='ring'?'<circle cx="11" cy="6.5" r="3.6" fill="none" stroke="'+mc+'" stroke-width="1.5"/>':m==='none'?'':'<circle cx="11" cy="6.5" r="3.2" fill="'+mc+'"/>';
 o+='</g></g>';
 /* the figure: only shown while landed */
 var D=s.doing||'sitting',w='<g class="who">',sk='#e8eef2',body=f.color||'#6680f2';
 function stand(x){return '<circle cx="'+x+'" cy="-22" r="4" fill="'+sk+'"/><path d="M'+(x-3)+',-18 q3,-2 6,0 l1,9 l-8,0z" fill="'+body+'"/><path d="M'+(x-2)+',-9 l-1,10 M'+(x+2)+',-9 l1,10" stroke="'+sk+'" stroke-width="2" stroke-linecap="round"/>'}
 function sit(x){return '<circle cx="'+x+'" cy="-15" r="4" fill="'+sk+'"/><path d="M'+(x-3)+',-11 q3,-2 6,0 l1,8 l-8,0z" fill="'+body+'"/><path d="M'+(x+2)+',-3 l8,0 l0,4" stroke="'+sk+'" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'}
 if(D==='fishing'){w+=sit(-64)+'<path d="M-61,-9 l-30,-16" stroke="#8a5a3a" stroke-width="1.1"/><path d="M-91,-25 q-3,14 -1,26" stroke="#cfd6d6" stroke-width=".6" fill="none"/><circle class="bob" cx="-92" cy="1" r="1.6" fill="#ff6a5a"/>'}
 else if(D==='reading'){w+=sit(52)+'<path class="page" d="M57,-10 l7,-2 l0,6 l-7,2z" fill="#f3ecd8"/>'}
 else if(D==='stargazing'){w+=stand(56)+'<path d="M48,1 l8,-14 l8,14" stroke="#8a8072" stroke-width="1.2" fill="none"/><path d="M50,-16 l16,-9" stroke="#3a3f4a" stroke-width="4.5" stroke-linecap="round"/><circle cx="67" cy="-25.5" r="1.6" fill="#8ff4ff"/>'}
 else if(D==='campfire'){w+=sit(48)+'<path d="M64,1 l10,-3 M74,1 l-10,-3" stroke="#5a4030" stroke-width="1.8" stroke-linecap="round"/><path class="flame" d="M69,-2 q-5,-6 0,-13 q5,7 0,13z" fill="#ffb347"/><path class="flame" d="M69,-2 q-2.4,-4 0,-8 q2.4,4 0,8z" fill="#fff2c4"/><circle cx="69" cy="-6" r="12" fill="#ffb347" opacity=".14"/>'}
 else if(D==='kite'){w+=stand(54)+'<path d="M57,-15 q22,-22 38,-42" stroke="#cfd6d6" stroke-width=".6" fill="none"/><g class="kite"><path d="M95,-57 l7,-8 l5,10 l-9,6z" fill="'+a+'"/><path class="tail" d="M98,-49 q-3,5 1,9" stroke="'+(f.color||'#fff')+'" stroke-width="1.2" fill="none"/></g>'}
 else if(D==='garden'){w+=stand(50)+'<path d="M53,-14 l8,8" stroke="'+sk+'" stroke-width="1.8" stroke-linecap="round"/><path d="M60,-7 l3,6 l5,-2z" fill="#aeb6c2"/><path d="M68,1 q1,-7 4,-8 M74,1 q0,-6 -3,-8 M80,1 q1,-6 4,-7" stroke="#4f9a62" stroke-width="1.3" fill="none"/>'}
 else if(D==='painting'){w+=stand(50)+'<path d="M62,1 l5,-22 l5,22 M64,-6 l8,0" stroke="#8a5a3a" stroke-width="1.1" fill="none"/><rect x="61" y="-24" width="12" height="11" fill="#f3ecd8"/><circle cx="65" cy="-19" r="1.8" fill="'+a+'"/><circle cx="69" cy="-17" r="1.6" fill="'+(f.color||'#3a6fd8')+'"/><path d="M53,-14 l8,-3" stroke="'+sk+'" stroke-width="1.8" stroke-linecap="round"/>'}
 else{w+=sit(50)+'<rect x="44" y="-3" width="16" height="2.4" fill="#8a5a3a"/><path d="M46,-1 l0,3 M58,-1 l0,3" stroke="#8a5a3a" stroke-width="1.4"/>'}
 return o+w+'</g>'};

/* The new look, laid over the Room page. It adds a background and the strip, and changes no button. */
(function(){
 var LOOKS=['full','light','classic'],NAMES={full:'Full',light:'Light',classic:'Classic'},look='full';try{look=localStorage.getItem('roomLook')||'full'}catch(e){}if(LOOKS.indexOf(look)<0)look='full';window.ROOMLOOK=look;
 var lk=document.createElement('button');lk.textContent='Look: '+NAMES[look];lk.title='Full: galaxy, craft and glass. Light: the same without the moving galaxy, for slower computers. Classic: the plain page.';lk.className='ghost';lk.id='lookbtn';lk.style.cssText='font:600 12.5px system-ui;padding:6px 11px;border-radius:10px;white-space:nowrap;cursor:pointer;width:auto;height:auto';
 lk.onclick=function(){try{localStorage.setItem('roomLook',LOOKS[(LOOKS.indexOf(look)+1)%3])}catch(e){}location.reload()};var hr=document.querySelector('header .hright');if(hr)hr.insertBefore(lk,hr.firstChild);else{lk.style.cssText+=';position:fixed;left:58px;bottom:6px;z-index:40';document.body.appendChild(lk)}
 if(look==='classic'){[].forEach.call(document.querySelectorAll('link[href^="/skin.css"]'),function(l){l.disabled=true});return}
 var bg=document.createElement('canvas');bg.id='skinbg';document.body.appendChild(bg);var nb=document.createElement('div');nb.id='skinneb';document.body.appendChild(nb);
 function stars(){var w=bg.width=innerWidth,h=bg.height=innerHeight,x=bg.getContext('2d');x.fillStyle='#03050a';x.fillRect(0,0,w,h);var s=7;function r(){s=(s*16807)%2147483647;return s/2147483647}
  for(var i=0;i<Math.round(w*h/1500);i++){var px=r()*w,py=r()*h,m=Math.pow(r(),3.2),c=r();x.globalAlpha=.25+.75*m;x.fillStyle=c<.2?'#ffd9b8':c<.55?'#bcd4ff':'#ffffff';var z=.5+1.5*m;x.beginPath();x.arc(px,py,z,0,6.283);x.fill()}
  x.globalAlpha=1}
 stars();var rt=0;addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(stars,200)});
 var pl=document.createElement('div');pl.id='planet';document.body.appendChild(pl);
 (function(){var W=2000,H=132,cx=1000,cy=1492,rx=6000,ry=1400;function gy(x){var k=(x-cx)/rx;return cy-ry*Math.sqrt(1-k*k)}
var names=['Claude','GPT','Gemini','Grok','Perplexity'],o='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="plg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="2000" y2="0"><stop offset="0" stop-color="#2f8a4e"/><stop offset=".1" stop-color="#3a9a52"/><stop offset=".3" stop-color="#6fb53a"/><stop offset=".5" stop-color="#3f5fc4"/><stop offset=".7" stop-color="#8a78c8"/><stop offset=".86" stop-color="#d8b56a"/><stop offset=".93" stop-color="#2a9ac8"/><stop offset="1" stop-color="#1f7fb0"/></linearGradient><linearGradient id="ptp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(160,245,255,0)"/><stop offset=".6" stop-color="rgba(190,250,255,.85)"/><stop offset="1" stop-color="rgba(255,255,255,1)"/></linearGradient><linearGradient id="pbg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="rgba(255,196,96,.75)"/><stop offset=".5" stop-color="rgba(255,206,120,.22)"/><stop offset="1" stop-color="rgba(255,214,140,0)"/></linearGradient><linearGradient id="pld" gradientUnits="userSpaceOnUse" x1="0" y1="80" x2="0" y2="132"><stop offset="0" stop-color="rgba(4,8,12,.12)"/><stop offset="1" stop-color="rgba(4,8,12,.72)"/></linearGradient><radialGradient id="plh" cx=".5" cy="0" r=".6"><stop offset="0" stop-color="rgba(120,220,230,.35)"/><stop offset="1" stop-color="rgba(120,220,230,0)"/></radialGradient></defs>';
o+='<ellipse cx="'+cx+'" cy="'+(cy-6)+'" rx="'+rx+'" ry="'+ry+'" fill="url(#plh)"/><ellipse cx="'+cx+'" cy="'+cy+'" rx="'+rx+'" ry="'+ry+'" fill="url(#plg)"/><ellipse cx="'+cx+'" cy="'+cy+'" rx="'+rx+'" ry="'+ry+'" fill="url(#pld)" stroke="rgba(190,245,250,.6)" stroke-width="1.1"/>';
for(var i=0;i<5;i++){var x=200+i*400,y=gy(x),a=Math.atan2(gy(x+1)-gy(x-1),2)*180/Math.PI;o+='<g id="pl_'+['claude','gpt','gem','grok','perp'][i]+'" transform="translate('+x+','+y+') rotate('+a.toFixed(2)+') scale(.8)">';
 if(i===1){o+='<path d="M60,2 q22,-8 40,-3 q6,6 2,14 q-20,-6 -42,-6z" fill="#1b3936"/>';
  for(var gi=0;gi<9;gi++){var gx=-140+gi*27+(gi%2)*6;o+='<path d="M'+gx+',-2 q2,-9 6,-11 M'+(gx+3)+',-2 q1,-7 -3,-10" stroke="#3f7a58" stroke-width="1.3" fill="none"/>'}
  o+='<ellipse cx="-112" cy="-1" rx="26" ry="4" fill="#24453c"/>';
  o+='<circle cx="-70" cy="1" r="4" fill="#8f968f"/><circle cx="-58" cy="2" r="4" fill="#8f968f"/><circle cx="-46" cy="1" r="4" fill="#8f968f"/>';
  o+='<rect x="-34" y="-34" width="44" height="34" rx="5" fill="#d9d3c4"/><path d="M-38,-33 q26,-30 52,0z" fill="#b5673a"/><path d="M-38,-33 q26,-30 52,0" fill="none" stroke="#e39a63" stroke-width="1"/><rect x="-27" y="-22" width="11" height="22" rx="5" fill="#18a79b"/><rect x="-8" y="-24" width="11" height="10" rx="2" fill="#ffd77a"/><rect x="-8" y="-24" width="11" height="10" rx="2" fill="none" stroke="#fff2c4" stroke-width=".6" opacity=".7"/>';
  o+='<rect x="-2" y="-56" width="5" height="12" fill="#8a8072"/><line x1="0" y1="-56" x2="0" y2="-66" stroke="#cfd6d6" stroke-width="1"/><path class="sock" d="M0,-66 l16,-2 l0,5 l-16,1z" fill="#e8f4f2"/><line x1="24" y1="0" x2="24" y2="-50" stroke="#cfd6d6" stroke-width="1.2"/><g transform="translate(24,-50)"><g class="tail"><rect x="0" y="0" width="20" height="13" fill="#12a89c"/><path d="M8,2 l4,4.5 l-4,5 l-4,-5z" fill="#fff"/><path d="M8,11.5 q5,-1 8,-5" stroke="#f2c14e" stroke-width="1.4" fill="none"/></g></g>';
  o+='<g class="who"><g transform="translate(90,-1)"><circle cx="0" cy="-15" r="4.2" fill="#e8eef2"/><path d="M-3,-11 q3,-2 6,0 l1,10 l-8,0z" fill="#7fd0c8"/><path d="M4,-2 l7,1 l1,9 M-1,-1 l8,2 l0,9" stroke="#e8eef2" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M3,-8 l8,-6" stroke="#e8eef2" stroke-width="1.8" stroke-linecap="round"/>';
  o+='<g class="kite"><path d="M11,-14 Q60,-60 104,-96" stroke="rgba(230,240,255,.55)" stroke-width=".7" fill="none"/><g transform="translate(104,-96) rotate(24)"><path d="M0,-15 l11,15 l-11,21 l-11,-21z" fill="#f4efe2"/><path d="M0,-15 l0,36 M-11,0 l22,0" stroke="#a9a08c" stroke-width=".8"/><text x="0" y="9" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="5.2" font-weight="700" fill="#0d6e66">'+(window.ROOMVER||"1.0.2")+'</text><path class="tail" d="M0,21 q-9,12 0,22 q9,10 0,22 q-8,10 2,20" stroke="#19c9ba" stroke-width="2.2" fill="none" stroke-linecap="round"/></g></g></g></g>'}
 else if(i===0){
  for(var g0=0;g0<8;g0++){var hx=-120+g0*30+(g0%2)*5;o+='<path d="M'+hx+',-1 q2,-8 5,-10 M'+(hx+3)+',-1 q1,-6 -3,-9" stroke="#3f7a58" stroke-width="1.2" fill="none"/>'}
  o+='<path d="M-126,0 q-3,-22 6,-34 q10,-10 22,-9" stroke="#5a4634" stroke-width="2.6" fill="none" stroke-linecap="round"/><ellipse cx="-96" cy="-46" rx="17" ry="9" fill="#2f6a4a"/><ellipse cx="-110" cy="-40" rx="10" ry="6" fill="#28593f"/>';
  o+='<rect x="-74" y="-24" width="70" height="24" fill="#8d9296"/><path d="M-74,-24 l70,0 M-74,-16 l70,0 M-74,-8 l70,0" stroke="#737a80" stroke-width=".7"/><path d="M-79,-24 l8,-12 l64,0 l8,12z" fill="#15181b"/><rect x="-40" y="-33" width="12" height="4" fill="#a8d8e8" opacity=".8"/><circle cx="-56" cy="-13" r="4.2" fill="#ffd98a"/><circle cx="-56" cy="-13" r="4.2" fill="none" stroke="#3a4046" stroke-width="1.2"/><rect x="-24" y="-18" width="10" height="18" fill="#c4572a"/>';
  o+='<path d="M-4,-20 l22,5 l0,15 l-22,0z" fill="#6f757a"/><path d="M-6,-21 l26,6" stroke="#15181b" stroke-width="2"/><rect x="0" y="-8" width="15" height="2" fill="#b89668"/><rect x="2" y="-12" width="2.4" height="4" fill="#d8b24a"/><rect x="6" y="-12" width="2.4" height="4" fill="#7fbf9a"/><rect x="10" y="-12" width="2.4" height="4" fill="#c97a5a"/>';
  o+='<line x1="-66" y1="-36" x2="-66" y2="-64" stroke="#cfd6d6" stroke-width="1.2"/><g transform="translate(-66,-64)"><g class="tail"><path d="M0,0 l22,1.5 l-6,5 l6,5 l-22,1.5z" fill="#c4572a"/><path d="M2.5,6.2 l13,0 q-1.5,3.4 -4,3.6 l-5,0 q-2.5,-.2 -4,-3.6z" fill="#f3e8cc"/><circle cx="9" cy="3.4" r="1.1" fill="#f3e8cc"/></g></g><rect x="-16" y="-46" width="3" height="12" fill="#50575d"/><circle class="smoke" cx="-14" cy="-50" r="4" fill="#c8d2da"/><circle class="smoke" cx="-14" cy="-50" r="4" fill="#c8d2da" style="animation-delay:-2.5s"/>';
  o+='<path d="M18,-21 Q42,-15 66,-22" stroke="rgba(230,235,240,.5)" stroke-width=".6" fill="none"/>';
  for(var pg=0;pg<5;pg++){o+='<rect class="page" x="'+(24+pg*8)+'" y="'+(-19.5+Math.abs(pg-2)*-.8+1.6)+'" width="4.4" height="6" fill="#f3ecd8" style="animation-delay:-'+(pg*.6)+'s"/>'}
  o+='<rect x="-112" y="-5" width="24" height="2" fill="#b89668"/><rect x="-110" y="-8" width="22" height="2" fill="#a88558"/><rect x="-108" y="-11" width="20" height="2" fill="#b89668"/>';
  o+='<path d="M36,0 l4,-9 M48,0 l-4,-9 M72,0 l4,-9 M84,0 l-4,-9" stroke="#8a6a44" stroke-width="1.6"/><path d="M30,-17 q30,12 62,-1 l-5,8 q-26,7 -50,1z" fill="#b98a55"/><path d="M33,-14 q28,9 56,-1" stroke="#8a6238" stroke-width=".8" fill="none"/><path d="M44,-11 l0,-5 M56,-9.5 l0,-5 M68,-10 l0,-5 M80,-12 l0,-5" stroke="#d9b98a" stroke-width="1.2"/>';
  o+='<g class="who"><g class="plane"><circle cx="100" cy="-20" r="4" fill="#e8eef2"/><path d="M97,-16 q3,-2 6,0 l1,11 l-8,0z" fill="#d98a4a"/><path d="M98,-5 l-1,5 M102,-5 l1,5" stroke="#e8eef2" stroke-width="2" stroke-linecap="round"/><path d="M98,-13 l-9,3" stroke="#e8eef2" stroke-width="1.8" stroke-linecap="round"/></g></g><ellipse cx="-150" cy="0" rx="22" ry="3" fill="#5d666c"/>'}
 else if(i===4){
  o+='<ellipse cx="74" cy="6" rx="92" ry="9" fill="#14405a"/><ellipse cx="74" cy="5" rx="88" ry="7" fill="#1c5876" opacity=".8"/><path d="M20,5 q10,-2 20,0 M70,7 q10,-2 20,0 M110,4 q10,-2 20,0" stroke="rgba(190,235,250,.45)" stroke-width=".8" fill="none"/>';
  o+='<path d="M-60,2 q30,-7 70,-4 q10,3 6,8 l-70,2z" fill="#b9a67c"/>';
  o+='<path d="M-52,0 l4,-52 l22,0 l4,52z" fill="#eef0ee"/><path d="M-48.6,-44 l23.2,0 l.8,9 l-24.8,0z" fill="#1d4f9e"/><rect x="-50" y="-55" width="26" height="3" fill="#3a4046"/><rect x="-45" y="-68" width="16" height="13" fill="#ffe7a0" opacity=".9"/><path d="M-45,-68 l0,13 M-37,-68 l0,13 M-29,-68 l0,13" stroke="#3a4046" stroke-width="1"/><path d="M-47,-68 q10,-11 20,0z" fill="#3a4046"/>';
  o+='<circle cx="-42" cy="-28" r="1.8" fill="#ffb84a"/><circle cx="-37" cy="-20" r="1.8" fill="#ffb84a"/><circle cx="-33" cy="-12" r="1.8" fill="#ffb84a"/><rect x="-41" y="-9" width="6" height="9" rx="3" fill="#3a4046"/>';
  o+='<g class="who"><g transform="translate(-37,-62)"><path class="beam" d="M0,0 L230,-26 L230,26z" fill="url(#pbg)"/></g></g>';
  o+='<path d="M4,-2 l66,2" stroke="#8a6a44" stroke-width="3"/><path d="M12,-1 l0,9 M30,0 l-2,9 M48,0 l1,9 M66,1 l0,8" stroke="#6d5236" stroke-width="1.8"/><rect x="24" y="-10" width="2" height="9" fill="#6d5236"/><rect x="27" y="-5" width="6" height="1.6" fill="#c75b4a"/><rect x="27" y="-7" width="6" height="1.6" fill="#4a8fc7"/><rect x="27" y="-9" width="6" height="1.6" fill="#d8b24a"/>';
  o+='<line x1="-72" y1="2" x2="-72" y2="-44" stroke="#cfd6d6" stroke-width="1.2"/><g transform="translate(-72,-44)"><g class="tail"><rect x="0" y="0" width="21" height="13" fill="#13275c"/><path d="M1.5,6.5 l19.5,-5 l0,10z" fill="#ffb53a"/><circle cx="2.2" cy="6.5" r="1.5" fill="#fff"/></g></g><rect x="-12" y="-22" width="1.6" height="22" fill="#6d5236"/><path d="M-11,-21 l10,2 l-10,2z M-11,-15 l-10,2 l10,2z" fill="#d9c79a"/>';
  o+='<g class="bob"><path d="M82,5 q12,7 26,0 l-2,-4 l-22,0z" fill="#3f7ec0"/><path d="M84,1 l22,0" stroke="#e8eef2" stroke-width=".8"/></g>';
  o+='<g class="who"><circle cx="67" cy="-12" r="4" fill="#e8eef2"/><path d="M64,-8 q3,-2 6,0 l1,8 l-8,0z" fill="#5ab8d8"/><path d="M66,0 l3,8 M70,0 l3,8" stroke="#e8eef2" stroke-width="2" stroke-linecap="round"/><rect class="page" x="71" y="-7" width="6" height="4.4" fill="#f3ecd8"/></g>'}
 else if(i===3){
  o+='<ellipse cx="6" cy="2" rx="96" ry="6" fill="#6d6f78"/><path d="M-70,2 l3,0 M-52,4 l3,0 M-30,1 l3,0 M-8,4 l3,0 M14,2 l3,0 M36,4 l3,0 M58,1 l3,0 M80,3 l3,0" stroke="#9a9ca6" stroke-width="1.2"/>';
  o+='<rect x="-64" y="-30" width="62" height="30" fill="#101216"/><rect x="-64" y="-30" width="62" height="2" fill="#23262c"/>';
  o+='<rect x="-58" y="-25" width="38" height="20" fill="#f1f0ea"/><rect x="-52" y="-22" width="26" height="14" fill="#dcc48e"/><path d="M-49,-19 l20,0 M-49,-16 l20,0 M-49,-13 l16,0 M-49,-10 l19,0" stroke="#5a4326" stroke-width=".9"/>';
  o+='<rect x="-14" y="-20" width="9" height="20" fill="#22252b"/><line x1="-9.5" y1="-20" x2="-9.5" y2="-9" stroke="#cfd6d6" stroke-width=".6"/><path d="M-11.3,-9 l3.6,0 l-1.8,4z" fill="#c98a3c"/>';
  o+='<ellipse cx="26" cy="1" rx="13" ry="2.6" fill="#b8793a"/><ellipse cx="26" cy="1" rx="13" ry="2.6" fill="none" stroke="#e2a45c" stroke-width=".6"/>';
  o+='<g stroke="rgba(255,255,255,.75)" stroke-width=".8" fill="none"><ellipse cx="78" cy="2" rx="16" ry="2.6"/><path d="M58,2 l40,0 M78,-1.5 l0,7"/></g>';
  o+='<line x1="-76" y1="2" x2="-76" y2="-46" stroke="#cfd6d6" stroke-width="1.2"/><g transform="translate(-76,-46)"><g class="tail"><rect x="0" y="0" width="21" height="13" fill="#050506" stroke="#3a3d44" stroke-width=".5"/><circle cx="10.5" cy="6.5" r="3.9" fill="none" stroke="#fff" stroke-width="1.2"/><circle cx="10.5" cy="6.5" r="1.2" fill="#fff"/></g></g>';
  o+='<g class="who"><circle cx="40" cy="-17" r="4" fill="#e8eef2"/><path d="M37,-13 q3,-2 6,0 l1,10 l-8,0z" fill="#c9cde0"/><path d="M38,-3 l-1,5 M42,-3 l1,5" stroke="#e8eef2" stroke-width="2" stroke-linecap="round"/><path d="M37,-10 l-8,2" stroke="#e8eef2" stroke-width="1.8" stroke-linecap="round"/><line x1="29" y1="-8" x2="27" y2="-3" stroke="#cfd6d6" stroke-width=".6"/><path d="M25.4,-3 l3.2,0 l-1.6,3.6z" fill="#c98a3c"/><rect x="44" y="-11" width="5" height="6.5" fill="#f3ecd8"/><rect x="46" y="-12.5" width="5" height="6.5" fill="#e6dcc0"/></g>'}
 else{
  o+='<ellipse cx="-78" cy="2" rx="30" ry="4" fill="#2c303a"/><ellipse cx="-78" cy="2" rx="24" ry="3" fill="none" stroke="rgba(140,235,250,.6)" stroke-width=".8"/>';
  o+='<rect x="-44" y="-3" width="124" height="6" rx="1.5" fill="#9c9788"/><path d="M-44,-3 l124,0" stroke="#c4bfae" stroke-width=".8"/>';
  o+='<path d="M-34,-3 q0,-36 36,-36 q36,0 36,36z" fill="rgba(226,205,150,.42)" stroke="#e8dcb8" stroke-width="1"/><path d="M-22,-3 q2,-27 24,-30" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1"/><rect x="-36" y="-6" width="76" height="4" fill="#3a3f4a"/>';
  o+='<circle cx="2" cy="-14" r="7" fill="#c9a66b"/><path d="M2,-14 m-4.5,0 a4.5,4.5 0 1 1 4.5,4.5 a3,3 0 1 1 -3,-3" fill="none" stroke="#7a5a2e" stroke-width="1"/>';
  o+='<rect x="46" y="-14" width="30" height="2.4" fill="#3a3f4a"/><rect x="46" y="-15.6" width="30" height="1.6" fill="#8ff4ff"/><path d="M49,-12 l0,9 M73,-12 l0,9" stroke="#3a3f4a" stroke-width="1.6"/>';
  o+='<line x1="92" y1="2" x2="92" y2="-44" stroke="#cfd6d6" stroke-width="1.2"/><g transform="translate(92,-44)"><g class="tail"><path d="M0,0 l22,0 l-6,6.5 l6,6.5 l-22,0z" fill="#2a2380"/><path d="M8,2.5 l4,4 l-4,4 l-4,-4z" fill="#eef2ff"/><path d="M1.5,6.5 l14,0" stroke="#8ff4ff" stroke-width=".9"/></g></g>';
  o+='<g class="who"><circle cx="60" cy="-27" r="4" fill="#e8eef2"/><path d="M57,-23 q3,-2 6,0 l1,10 l-8,0z" fill="#6680f2"/><path d="M58,-13 l-1,10 M62,-13 l1,10" stroke="#e8eef2" stroke-width="2" stroke-linecap="round"/><path d="M62,-21 l6,5" stroke="#e8eef2" stroke-width="1.8" stroke-linecap="round"/><circle cx="69" cy="-16.5" r="2" fill="none" stroke="#e8eef2" stroke-width=".9"/><path d="M58,-21 l-5,-9" stroke="#e8eef2" stroke-width="1.8" stroke-linecap="round"/><rect x="49" y="-36" width="5" height="6.5" fill="#f3ecd8"/></g>'}
 var tpx=[100,90,-78,78,67][i];o+='<rect class="tp" x="'+(tpx-5)+'" y="-64" width="10" height="66" rx="5" fill="url(#ptp)"/>';o+='<text x="0" y="26">'+names[i]+'</text></g>'}
o+='</svg>';var pe=document.getElementById('planet');if(pe)pe.innerHTML=o;})();
 function land(){try{if(typeof resting==='undefined')return;var B=['claude','gpt','gem','grok','perp'],N=['Claude','GPT','Gemini','Grok','Perplexity'],at=[],nmOf={};[].forEach.call(document.querySelectorAll('#seats .seat'),function(s){var x=s.querySelector('.xp'),id=x&&x.getAttribute('data-xp');if(!id)return;var n=s.querySelector('.nm');at.push(id);nmOf[id]=n&&n.firstChild?n.firstChild.textContent:id});if(!at.length)return;var extra=at.filter(function(s){return B.indexOf(s)<0});B.forEach(function(b,i){var e=document.querySelector('#planet g[data-base="'+b+'"]');if(!e){e=document.getElementById('pl_'+b);if(!e)return;e.setAttribute('data-base',b)}var own=at.indexOf(b)>=0,sid=own?b:(extra.length?extra.shift():null),lab=e.lastElementChild,nm=sid&&!own?nmOf[sid]:N[i];e.id='pl_'+(sid||b);if(lab&&lab.tagName.toLowerCase()==='text'&&lab.textContent!==nm)lab.textContent=nm;e.style.opacity=sid?'':'.4';var sp=sid&&SP[sid],key=sp?sid+':'+sp.at:'';if((e.getAttribute('data-spot')||'')!==key){if(e._orig===undefined)e._orig=e.innerHTML;if(sp){var art='';try{art=sp.svg||SPOTDRAW(sp)}catch(er){art=''}e.innerHTML=art+'<rect class="tp" x="70" y="-64" width="10" height="66" rx="5" fill="url(#ptp)"/><text x="0" y="26"></text>';e.lastElementChild.textContent=nm}else e.innerHTML=e._orig;e.setAttribute('data-spot',key)}e.classList.toggle('landed',!!(sid&&resting[sid]&&resting[sid]>Date.now()))})}catch(e){}}
 var SP={};function spots(){try{if(typeof K==='undefined'||!K)return;fetch('/spots?k='+encodeURIComponent(K)).then(function(r){return r.json()}).then(function(r){SP=r.spots||{};land()}).catch(function(){})}catch(e){}}window.SPOTSET=function(o){SP=o||{};land()};
 land();setInterval(land,3000);setTimeout(spots,1500);setInterval(spots,45000);
 /* the craft: one per AI at the table, read from the real cards every second */
 var rail=document.createElement('div');rail.id='skinrail';document.body.appendChild(rail);var U={};
 function seatsNow(){var out=[];[].forEach.call(document.querySelectorAll('#seats .seat'),function(e){var x=e.querySelector('.xp'),id=x&&x.getAttribute('data-xp');if(!id)return;var nm=e.querySelector('.nm');out.push({id:id,el:e,c:e.style.getPropertyValue('--c')||'#fff',busy:e.classList.contains('busy'),name:nm?nm.firstChild.textContent:id})});return out}
 function openCard(id){try{var p=typeof panels==='function'?panels():null;if(p&&p.l&&typeof panelFlip==='function')panelFlip('l')}catch(e){}
  setTimeout(function(){var s=seatsNow().filter(function(a){return a.id===id})[0];if(!s)return;if(!s.el.classList.contains('open')){var x=s.el.querySelector('.xp');if(x)x.click()}
   setTimeout(function(){var t=seatsNow().filter(function(a){return a.id===id})[0];if(!t)return;t.el.scrollIntoView({block:'nearest',behavior:'smooth'});t.el.classList.add('skinhit');setTimeout(function(){t.el.classList.remove('skinhit')},1600)},120)},60)}
 function sync(){var L=seatsNow(),seen={};L.forEach(function(a,i){seen[a.id]=1;var u=U[a.id];if(!u){var b=document.createElement('button');b.className='ufo';b.title=a.name+': open its card';b.innerHTML='<i></i>';b.onclick=function(){openCard(a.id)};rail.appendChild(b);u=U[a.id]={b:b,ph:Math.random()*6.28,x:0,y:0,set:false}}
   u.i=i;u.n=L.length;u.b.style.setProperty('--ai',a.c);u.b.firstChild.textContent=a.name;u.b.classList.toggle('think',a.busy);var away=false;try{away=typeof resting!=='undefined'&&resting[a.id]>Date.now()}catch(e){}u.away=away;u.b.classList.toggle('away',away)});
  for(var k in U)if(!seen[k]){U[k].b.remove();delete U[k]}}
 function fly(now){requestAnimationFrame(fly);if(document.hidden)return;var col=document.querySelector('#log .col')||document.querySelector('.composer');if(!col)return;var kr=col.getBoundingClientRect(),W=innerWidth,H=innerHeight,t=now/1000,cxm=kr.left+kr.width/2,half=kr.width/2,gut=Math.max(46,Math.min(kr.left,W-kr.right)/2);
  for(var k in U){var u=U[k],i=u.i,f1=.05+.011*i,f2=.083+.007*((i*3)%5),g1=.061+.009*((i*2)%5),g2=.097+.006*i,p=i*1.7;u.t=(u.t||i*37.7)+(u.b.classList.contains('think')?.027:.017);
   var q=Math.sin(u.t*f1+p),s=(q<0?-1:1)*Math.pow(Math.abs(q),.3),tx=cxm+s*(half+gut)+gut*.7*Math.sin(u.t*f2+p*2.3),ty=H*(.5+.3*Math.sin(u.t*g1+p*1.3)+.12*Math.cos(u.t*g2+p*.7));
   if(u.b.classList.contains('think')){tx=cxm+((u.x||tx)<cxm?-1:1)*(half+gut)+10*Math.sin(u.t*.9)}
   tx=Math.max(34,Math.min(W-34,tx));ty=Math.max(90,Math.min(H-160,ty));
   if(u.away){var e=document.getElementById('pl_'+k);if(e){var r=e.getBoundingClientRect();tx=r.left+r.width/2;ty=r.top+r.height*.55}}
   if(!u.set){u.x=tx;u.y=ty;u.set=true}if(!u.b.matches(':hover')){u.x+=(tx-u.x)*.03;u.y+=(ty-u.y)*.03}var tilt=Math.max(-14,Math.min(14,(tx-u.x)*.4));u.b.style.transform='translate('+u.x.toFixed(1)+'px,'+u.y.toFixed(1)+'px) rotate('+tilt.toFixed(1)+'deg)'+(u.away?' scale(.62)':'')}}
 if(window.ROOMLOOK==='full'){var SKV='sky4',sky=null;
  function still(d){var im=document.createElement('div');im.id='skyimg';im.style.backgroundImage='url('+d+')';document.body.appendChild(im);requestAnimationFrame(function(){im.classList.add('on');document.body.classList.add('skyon')});setTimeout(function(){if(sky){sky.remove();sky=null}},3200)}
  var saved=null,glok=false;try{glok=!!(window.SKYGL&&SKYGL())}catch(e){glok=false}try{saved=JSON.parse(localStorage.getItem('roomSky')||'null')}catch(e){}
  if(glok){}else if(saved&&saved.v===SKV&&saved.d&&Math.abs(saved.w/saved.h-innerWidth/innerHeight)<.25)still(saved.d);
  else{sky=document.createElement('iframe');sky.id='skysky';sky.setAttribute('tabindex','-1');sky.setAttribute('aria-hidden','true');sky.src='/sky?'+SKV;document.body.appendChild(sky);
   addEventListener('message',function(e){if(!sky||e.source!==sky.contentWindow)return;if(e.data==='room-sky-ready'){sky.classList.add('on');document.body.classList.add('skyon')}else if(e.data&&e.data.roomSky){try{localStorage.setItem('roomSky',JSON.stringify({v:SKV,w:e.data.w,h:e.data.h,d:e.data.roomSky}))}catch(x){}still(e.data.roomSky)}})}}
 try{if(!localStorage.getItem('skinInit')){localStorage.setItem('skinInit','1');localStorage.setItem('roomPanels','{"l":1,"r":1}');if(typeof panels==='function')panels()}}catch(e){}
 sync();setInterval(sync,1000);requestAnimationFrame(fly);
 ['l','r'].forEach(function(k){var e=document.createElement('button');e.className='skinedge';e.id=k==='l'?'skinEL':'skinER';e.title=k==='l'?'Show or hide the AIs panel':'Show or hide the files panel';e.onclick=function(){if(typeof panelFlip==='function')panelFlip(k)};document.body.appendChild(e)});
 (function(){var zc=document.createElement('canvas');zc.id='skinzap';document.body.appendChild(zc);var cx=zc.getContext('2d'),sparks=[],raf=0,FLY=420,TAIL=170,GL={},born=performance.now();
  function size(){zc.width=innerWidth;zc.height=innerHeight}size();addEventListener('resize',size);
  function glow(c){if(GL[c])return GL[c];var g=document.createElement('canvas');g.width=g.height=32;var x=g.getContext('2d'),r=x.createRadialGradient(16,16,0,16,16,16);r.addColorStop(0,'#fff');r.addColorStop(.25,c);r.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=r;x.fillRect(0,0,32,32);return GL[c]=g}
  function ease(t){return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2}
  function at(s,t){var e=ease(Math.max(0,Math.min(1,t))),u=1-e;return [u*u*s.x0+2*u*e*s.cx+e*e*s.x1,u*u*s.y0+2*u*e*s.cy+e*e*s.y1]}
  function draw(){cx.clearRect(0,0,zc.width,zc.height);var now=performance.now();sparks=sparks.filter(function(s){var el=now-s.t0,t=el/FLY;
    if(el<FLY+TAIL){var N=24,head=Math.min(el,FLY),tail=Math.max(0,el-TAIL),prev=null;cx.lineCap='round';cx.strokeStyle=s.c;
     for(var i=0;i<=N;i++){var f=i/N,p=at(s,(tail+(head-tail)*f)/FLY);if(prev){cx.globalAlpha=f*f*.85;cx.lineWidth=.6+5*f;cx.beginPath();cx.moveTo(prev[0],prev[1]);cx.lineTo(p[0],p[1]);cx.stroke()}prev=p}
     if(el<=FLY){cx.globalAlpha=1;cx.drawImage(s.g,prev[0]-16,prev[1]-16,32,32)}}
    if(t>=1&&!s.hit){s.hit=1;s.done()}
    if(t>1&&t<1.7){var r=(t-1)/.7;cx.globalAlpha=(1-r)*.55;cx.drawImage(s.g,s.x1-20-60*r,s.y1-20-60*r,40+120*r,40+120*r)}
    cx.globalAlpha=1;return t<1.7});
   if(sparks.length)raf=requestAnimationFrame(draw);else{raf=0;cx.clearRect(0,0,zc.width,zc.height)}}
  function zap(m){var u=U[m.from];if(!u||document.hidden||performance.now()-born<2500)return;var el=document.querySelector('#log [data-n="'+m.n+'"]');if(!el)return;var r=el.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)return;
   var b=u.b.getBoundingClientRect(),w=el.querySelector('.who,.dotc'),wr=(w||el).getBoundingClientRect(),c=getComputedStyle(u.b).getPropertyValue('--ai').trim()||'#9fd8ff';
   var x0=b.left+b.width/2,y0=b.top+b.height/2,x1=wr.left+8,y1=wr.top+wr.height/2,shown=0,show=function(){if(shown)return;shown=1;el.classList.remove('zaphold');el.classList.add('zapin');setTimeout(function(){el.classList.remove('zapin')},900)};
   el.classList.add('zaphold');u.b.classList.add('flare');setTimeout(function(){u.b.classList.remove('flare')},700);setTimeout(show,1200);
   sparks.push({c:c,g:glow(c),x0:x0,y0:y0,x1:x1,y1:y1,cx:x0+(x1-x0)*.2,cy:Math.max(y0,y1)+30,t0:performance.now(),done:show});if(!raf)raf=requestAnimationFrame(draw)}
  if(typeof window.add==='function'){var add0=window.add;window.add=function(m,quiet){var r=add0.apply(this,arguments);try{if(!quiet&&m&&m.from&&m.from!=='you'&&m.kind!=='system')zap(m)}catch(e){}return r}}
 })();

})();

/* The background the table draws about once a day, and the owner's control over it. */
(function(){
 if(window.ROOMLOOK==='classic')return;
 var hr=document.querySelector('header .hright');if(!hr)return;
 var ST=null,fr=null,shown='',open=false;
 function esc(t){return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
 var bt=document.createElement('button');bt.className='ghost';bt.id='bgbtn';bt.textContent='Background';bt.title='The picture behind the page. The table draws a new one about once a day; here you pin one, skip it, or go back to an earlier one.';bt.style.cssText='font:600 12.5px system-ui;padding:6px 11px;border-radius:10px;white-space:nowrap;cursor:pointer;width:auto;height:auto';
 bt.style.display='none';hr.insertBefore(bt,hr.firstChild);
 var pn=document.createElement('div');pn.id='bgpanel';pn.style.display='none';document.body.appendChild(pn);
 function key(){try{return typeof K!=='undefined'&&K?K:''}catch(e){return ''}}
 function send(o){var k=key();if(!k)return;fetch('/backdrop/set',{method:'POST',headers:{'x-room':k},body:JSON.stringify(o)}).then(function(r){return r.json()}).then(function(r){ST=r;apply();draw();if(r.err&&r.err!=='not now'){var m=document.getElementById('bgmsg');if(m)m.textContent=r.err}}).catch(function(){})}
 function load(){var k=key();if(!k)return;fetch('/backdrops?k='+encodeURIComponent(k)).then(function(r){return r.json()}).then(function(r){if(!r||!r.hist)return;ST=r;bt.style.display='';apply();if(open)draw()}).catch(function(){})}
 function apply(){var id=ST&&ST.current||'';if(id===shown)return;shown=id;
  if(fr){var old=fr;old.classList.remove('on');setTimeout(function(){if(old.parentNode)old.parentNode.removeChild(old)},1900);fr=null}
  window.SKYOFF=!!id;document.body.classList.toggle('hasbd',!!id);
  if(id){fr=document.createElement('iframe');fr.id='bdrop';fr.setAttribute('sandbox','allow-scripts');fr.setAttribute('tabindex','-1');fr.setAttribute('aria-hidden','true');fr.src='/backdrop?id='+encodeURIComponent(id)+'&k='+encodeURIComponent(key());var f=fr;fr.onload=function(){f.classList.add('on')};document.body.appendChild(fr)}}
 function when(t){try{return new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric'})}catch(e){return ''}}
 function draw(){if(!ST){pn.innerHTML='<div class="bgl">Loading\u2026</div>';return}
  var cur=null;ST.hist.forEach(function(h){if(h.id===ST.current)cur=h});
  var h='<div class="bgh">Background</div>';
  h+='<div class="bgl">Showing: <b>'+(cur?esc(cur.title):'the galaxy')+'</b>'+(cur?' by '+esc(cur.by)+(ST.pin?' \u00B7 pinned':''):'')+'</div>';
  if(cur&&cur.idea)h+='<div class="bgs">'+esc(cur.idea)+'</div>';
  h+='<div class="bgr">'+(cur?'<button data-bg="pin">'+(ST.pin?'Unpin':'Pin this one')+'</button><button data-bg="skip">Back to the galaxy</button>':'')+'<button data-bg="now"'+(ST.making?' disabled':'')+'>'+(ST.making?'Being made\u2026':'Make a new one now')+'</button></div>';
  if(cur&&!ST.making)h+='<div class="bgr"><input type="text" id="bgredo" maxlength="600" placeholder="Not right? Say what to change"><button data-bg="redo">Redraw</button></div><div class="bgr" style="margin-top:0"><span class="bgs" style="align-self:center">Drawn by</span><select id="bgby">'+(ST.seats||[]).map(function(x){return '<option value="'+esc(x.id)+'"'+(x.id===cur.byId?' selected':'')+'>'+esc(x.name)+'</option>'}).join('')+'</select></div>';
  if(ST.making)h+='<div class="bgs">The table is on it: '+(ST.making==='ideas'?'collecting ideas':ST.making==='vote'?'voting':'being drawn'+(ST.artist?' by '+esc(ST.artist):''))+'.</div>';
  else if(ST.pin)h+='<div class="bgs">Pinned: no new one is made until you unpin.</div>';
  else if(ST.next)h+='<div class="bgs">Next new one: '+esc(new Date(ST.next).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit'}))+'.</div>';
  h+='<label class="bgc"><input type="checkbox" data-bg="on"'+(ST.on?' checked':'')+'> A new one every day</label>';
  h+='<div class="bgs" style="margin-top:8px">Theme. Leave it empty and they follow the work.</div><div class="bgr"><input type="text" id="bgtheme" maxlength="200" placeholder="for example: old scrolls, anatomy, detective work" value="'+esc(ST.theme)+'"><button data-bg="theme">Save</button></div>';
  h+='<div id="bgmsg" class="bgs" style="color:#ffb9a8"></div>';
  if(ST.hist.length){h+='<div class="bgh" style="margin-top:10px">Earlier ones</div><div class="bglist">';ST.hist.forEach(function(x){h+='<div class="bgi'+(x.id===ST.current?' cur':'')+'"><span title="'+esc(x.idea)+'"><b>'+esc(x.title)+'</b> '+esc(x.by)+' \u00B7 '+when(x.at)+'</span><button data-bgshow="'+esc(x.id)+'">Show</button><button data-bgrm="'+esc(x.id)+'" title="Delete it for good">\u00D7</button></div>'});h+='</div>'}
  var th=document.getElementById('bgtheme'),keep=th&&document.activeElement===th?th.value:null;pn.innerHTML=h;if(keep!==null){th=document.getElementById('bgtheme');th.value=keep;th.focus()}}
 bt.onclick=function(e){e.stopPropagation();open=!open;pn.style.display=open?'block':'none';if(open){var r=bt.getBoundingClientRect();pn.style.top=(r.bottom+8)+'px';pn.style.right=Math.max(8,innerWidth-r.right)+'px';draw();load()}};
 document.addEventListener('click',function(e){if(open&&!pn.contains(e.target)&&e.target!==bt){open=false;pn.style.display='none'}});
 pn.addEventListener('click',function(e){var t=e.target,k=t.getAttribute&&t.getAttribute('data-bg'),s=t.getAttribute&&t.getAttribute('data-bgshow'),rm=t.getAttribute&&t.getAttribute('data-bgrm');
  if(k==='pin')send({pin:!ST.pin});else if(k==='skip')send({skip:true});else if(k==='now')send({now:true});else if(k==='theme')send({theme:document.getElementById('bgtheme').value});else if(k==='redo')send({redo:(document.getElementById('bgredo')||{}).value||'',by:(document.getElementById('bgby')||{}).value||''});
  else if(s)send({show:s,pin:true});else if(rm){if(t.getAttribute('data-sure')){send({remove:rm})}else{t.setAttribute('data-sure','1');t.textContent='Sure?'}}});
 pn.addEventListener('change',function(e){if(e.target.getAttribute('data-bg')==='on')send({on:e.target.checked})});
 pn.addEventListener('keydown',function(e){if(e.key==='Enter'&&e.target.id==='bgtheme')send({theme:e.target.value})});
 addEventListener('message',function(e){if(!fr||e.source!==fr.contentWindow||!e.data||!e.data.bdfail)return;var k=key(),id=shown;if(!k||!id)return;fetch('/backdrop/fail',{method:'POST',headers:{'x-room':k},body:JSON.stringify({id:id,log:String(e.data.bdfail)})}).then(function(){setTimeout(load,800)}).catch(function(){})});
 setTimeout(load,1200);setInterval(load,60000);window.BGLOAD=load;
})();
