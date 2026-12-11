// Extract icon vector data from react-icons sets into compact JSON for the Canvas renderer.
const fs=require('fs'),path=require('path'),Module=require('module');
const base='/opt/npm-tools/node_modules/react-icons';
const out=process.argv[2];
const SETS={tb:'Tabler Icons (MIT)',pi:'Phosphor Icons (MIT)',fc:'Flat Color Icons (MIT)',md:'Material Design Icons (Apache-2.0)'};
function loadSet(id){
  const file=path.join(base,id,'index.js');const src=fs.readFileSync(file,'utf8');
  const m=new Module(file,null);m.filename=file;m.paths=[];
  const fakeRequire=(p)=>({GenIcon:(data)=>()=>data});
  const fn=new Function('require','module','exports',src);fn(fakeRequire,m,m.exports);return m.exports;
}
function n(v){return Math.round(parseFloat(v)*100)/100}
function elToPath(tag,a){
  switch(tag){
    case 'path':return a.d;
    case 'circle':{const cx=n(a.cx||0),cy=n(a.cy||0),r=n(a.r||0);if(!r)return null;return `M${cx-r} ${cy}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;}
    case 'ellipse':{const cx=n(a.cx||0),cy=n(a.cy||0),rx=n(a.rx||0),ry=n(a.ry||0);if(!rx||!ry)return null;return `M${cx-rx} ${cy}a${rx} ${ry} 0 1 0 ${2*rx} 0a${rx} ${ry} 0 1 0 ${-2*rx} 0Z`;}
    case 'rect':{const x=n(a.x||0),y=n(a.y||0),w=n(a.width||0),h=n(a.height||0);let rx=n(a.rx||a.ry||0),ry=n(a.ry||a.rx||0);if(!w||!h)return null;rx=Math.min(rx,w/2);ry=Math.min(ry,h/2);
      if(!rx)return `M${x} ${y}h${w}v${h}h${-w}Z`;
      return `M${x+rx} ${y}h${w-2*rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h-2*ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${-(w-2*rx)}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}v${-(h-2*ry)}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z`;}
    case 'line':return `M${n(a.x1||0)} ${n(a.y1||0)}L${n(a.x2||0)} ${n(a.y2||0)}`;
    case 'polyline':case 'polygon':{const p=(a.points||'').trim().split(/[\s,]+/).map(Number);if(p.length<4)return null;let d=`M${p[0]} ${p[1]}`;for(let i=2;i+1<p.length;i+=2)d+=`L${p[i]} ${p[i+1]}`;return tag==='polygon'?d+'Z':d;}
  }
  return null;
}
function col(v,inh){if(v===undefined)return inh;if(v==='none'||v==='transparent')return null;if(v==='currentColor'||v==='currentcolor')return 'c';return v;}
function walk(node,st,acc){
  const a=node.attr||{};
  const s={fill:col(a.fill,st.fill),stroke:col(a.stroke,st.stroke),sw:a.strokeWidth!==undefined?n(a.strokeWidth):st.sw,
    op:(a.opacity!==undefined?parseFloat(a.opacity):1)*(st.op??1),fo:a.fillOpacity!==undefined?parseFloat(a.fillOpacity):st.fo,
    cap:a.strokeLinecap||st.cap,join:a.strokeLinejoin||st.join,rule:a.fillRule||a.clipRule||st.rule};
  if(node.tag==='g'||node.tag==='svg'){for(const c of node.child||[])walk(c,s,acc);return;}
  if(['defs','title','desc','clipPath','mask','linearGradient','radialGradient','style'].includes(node.tag))return;
  const d=elToPath(node.tag,a);if(!d)return;
  if(s.fill===null&&(s.stroke===null||s.stroke===undefined))return; // invisible bounding boxes
  const e=[d];const o={};
  if(s.fill!==null&&s.fill!==undefined&&s.fill!=='c')o.f=s.fill; else if(s.fill===null)o.f=0;
  if(s.stroke!==null&&s.stroke!==undefined){o.s=s.stroke==='c'?1:s.stroke;o.w=s.sw||1;if(s.cap&&s.cap!=='butt')o.lc=s.cap;if(s.join&&s.join!=='miter')o.lj=s.join;}
  const op=(s.op??1)*(s.fo??1);if(op<1)o.o=Math.round(op*100)/100;
  if(s.rule==='evenodd')o.r='e';
  if(Object.keys(o).length)e.push(o);acc.push(e);
}
function kebab(name,prefix){return name.slice(prefix.length).replace(/([a-z0-9])([A-Z])/g,'$1-$2').replace(/([A-Z])([A-Z][a-z])/g,'$1-$2').replace(/([a-zA-Z])([0-9])/g,'$1-$2').toLowerCase();}
const summary={};
for(const [id,label] of Object.entries(SETS)){
  const ex=loadSet(id);const prefix={tb:'Tb',pi:'Pi',fc:'Fc',md:'Md'}[id];const icons={};let count=0;
  for(const [k,f] of Object.entries(ex)){
    if(typeof f!=='function')continue;const tree=f();const vb=(tree.attr&&tree.attr.viewBox)||'0 0 24 24';
    const root={fill:tree.attr&&tree.attr.fill!==undefined?col(tree.attr.fill,'c'):'c',stroke:tree.attr&&tree.attr.stroke!==undefined?col(tree.attr.stroke,null):null,sw:tree.attr&&tree.attr.strokeWidth?n(tree.attr.strokeWidth):1,op:1,
      cap:tree.attr&&tree.attr.strokeLinecap,join:tree.attr&&tree.attr.strokeLinejoin};
    const acc=[];for(const c of tree.child||[])walk(c,root,acc);
    if(!acc.length)continue;icons[kebab(k,prefix)]=[vb.split(/\s+/).map(Number),acc];count++;
  }
  fs.writeFileSync(path.join(out,id+'.json'),JSON.stringify({set:id,label,icons}));summary[id]={label,count};
}
fs.writeFileSync(path.join(out,'sets.json'),JSON.stringify(summary,null,1));console.log(JSON.stringify(summary));
