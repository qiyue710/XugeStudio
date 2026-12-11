# 生成内置模板（组件组合）。坐标：asGroup=false 时为整个画面坐标；否则相对组合框左上角。
import json, os
OUT='/home/claude/xs2/XugeStudio/library/prefabs'
def T(id,x,y,w,h,text,size=40,weight=400,color='text',align='left',anim=None,**p):
    return {'id':id,'type':'text','x':x,'y':y,'w':w,'h':h,'props':{'text':text,'size':size,'weight':weight,'color':color,'align':align,**p},'anim':anim or []}
def N(id,type,x,y,w,h,props=None,anim=None,**kw):
    d={'id':id,'type':type,'x':x,'y':y,'w':w,'h':h,'props':props or {},'anim':anim or []}; d.update(kw); return d
A=lambda preset,at,**o: dict(preset=preset,at=at,**o)
P=[]
P.append({'id':'title-left','name':'开场标题（左对齐）','category':'标题与字幕','desc':'栏目标签 + 引导短线 + 大标题 + 副标题，依次出现。占满整个画面左侧。','asGroup':False,'layers':[
 T('kicker',560,330,800,50,'栏目 / 主题',28,700,'accent',letterSpacing=0.08,anim=[A('fadeIn',0.2)]),
 N('rule','rect',200,372,80,6,{'radius':3,'fill':'accent'},[A('wipeIn',0.35,dur=0.5)]),
 T('title',560,470,800,170,'一句话说清**核心问题**',90,900,anim=[A('drawOn',0.5,dur=1)]),
 T('sub',560,600,800,90,'用一句副标题交代背景或悬念',38,400,'muted',anim=[A('rise',1.3)])]})
P.append({'id':'title-center','name':'开场标题（居中）','category':'标题与字幕','desc':'居中的栏目、标题、副标题与装饰线，适合片头与章节开头。','asGroup':False,'layers':[
 T('kicker',960,380,1200,50,'第一章',30,700,'accent','center',letterSpacing=0.12,anim=[A('fadeIn',0.2)]),
 T('title',960,490,1500,150,'为什么**天空**是蓝色的',100,900,'text','center',anim=[A('blurIn',0.4,dur=0.9)]),
 N('line','line',960,590,240,20,{'color':'accent','width':4,'arrowEnd':'none'},[A('drawOn',1.0,dur=0.6)]),
 T('sub',960,660,1200,70,'一束阳光里藏着的秘密',40,400,'muted','center',anim=[A('rise',1.3)])]})
P.append({'id':'chapter','name':'章节号标题','category':'标题与字幕','desc':'大号章节数字 + 章节名，左侧滑入，适合分段。','asGroup':True,'size':[1100,260],'layers':[
 T('num',150,130,300,240,'01',200,900,'accent','center',anim=[A('slideIn',0,dir='left',dist=120)]),
 N('bar','rect',330,130,8,170,{'radius':4,'fill':'line'},[A('wipeIn',0.25,dir='down',dur=0.4)]),
 T('name',730,95,760,100,'章节标题',72,900,anim=[A('slideIn',0.3,dir='right',dist=80)]),
 T('desc',730,180,760,60,'这一章要回答的问题',34,400,'muted',anim=[A('fadeIn',0.6)])]})
P.append({'id':'lower-third','name':'下方信息条','category':'标题与字幕','desc':'画面左下的标注条（人物、地点、术语解释），不随镜头运动。','asGroup':True,'size':[760,130],'fixed':True,'layers':[
 N('bg','rect',380,65,760,130,{'radius':14,'fill':'panel','fillOpacity':0.88},[A('wipeIn',0,dur=0.5)]),
 N('acc','rect',6,65,12,130,{'radius':4,'fill':'accent'},[A('fadeIn',0.1)]),
 T('t',395,46,700,56,'术语或名称',40,700,anim=[A('fadeIn',0.25)]),
 T('s',395,96,700,40,'一句话解释',28,400,'muted',anim=[A('fadeIn',0.4)])]})
P.append({'id':'quote','name':'金句卡','category':'标题与字幕','desc':'引号图标 + 金句（荧光笔强调）+ 出处。','asGroup':True,'size':[1300,420],'layers':[
 N('mark','icon',90,80,140,140,{'icon':'tb:quote','color':'accent'},[A('popIn',0)]),
 T('q',700,200,1100,220,'复杂的事情，拆成**看得见**的步骤，就不再复杂。',60,700,markStyle='marker',lineHeight=1.4,anim=[A('drawOn',0.3,dur=1.4)]),
 T('src',800,360,900,50,'—— 出处 / 人名',30,400,'muted','right',anim=[A('fadeIn',1.6)])]})
P.append({'id':'flow3','name':'三步流程（横向）','category':'图解','desc':'三张卡片 + 两条带数据包的连线。改卡片文字与图标即可。','asGroup':True,'size':[1640,240],'layers':[
 N('c1','card',220,120,400,180,{'title':'第一步','subtitle':'说明文字','icon':'tb:circle-number-1','accentBar':'left'},[A('slideIn',0,dir='left')],fx={'shadow':0.45}),
 N('c2','card',820,120,400,180,{'title':'第二步','subtitle':'说明文字','icon':'tb:circle-number-2','accentBar':'left','accent':'accent2','iconColor':'accent2'},[A('popIn',0.7)],fx={'shadow':0.45}),
 N('c3','card',1420,120,400,180,{'title':'第三步','subtitle':'说明文字','icon':'tb:circle-number-3','accentBar':'left','accent':'accent3','iconColor':'accent3'},[A('slideIn',1.4,dir='right')],fx={'shadow':0.45}),
 N('l1','connector',0,0,10,10,{'from':'c1','to':'c2','packets':2},[A('drawOn',0.45,dur=0.5)]),
 N('l2','connector',0,0,10,10,{'from':'c2','to':'c3','packets':2,'color':'accent2'},[A('drawOn',1.15,dur=0.5)])]})
P.append({'id':'hub','name':'中心辐射图','category':'图解','desc':'中心概念 + 四个关联要素，连线依次点亮。','asGroup':True,'size':[1500,800],'layers':[
 N('core','icon',750,400,220,220,{'icon':'tb:bulb','badge':'circle','badgeColor':'accent','color':'bg','padding':0.26},[A('popIn',0)],fx={'glow':0.25}),
 T('coreT',750,550,400,60,'核心概念',40,900,'text','center',anim=[A('fadeIn',0.3)]),
 N('a','card',230,140,380,140,{'title':'要素一','icon':'tb:user','accentBar':'left'},[A('fadeIn',0.6)]),
 N('b','card',1270,140,380,140,{'title':'要素二','icon':'tb:world','accentBar':'left','accent':'accent2','iconColor':'accent2'},[A('fadeIn',0.8)]),
 N('c','card',230,660,380,140,{'title':'要素三','icon':'tb:server','accentBar':'left','accent':'accent3','iconColor':'accent3'},[A('fadeIn',1.0)]),
 N('d','card',1270,660,380,140,{'title':'要素四','icon':'tb:shield-check','accentBar':'left','accent':'good','iconColor':'good'},[A('fadeIn',1.2)]),
 *[N('k'+k,'connector',0,0,10,10,{'from':'core','to':k,'route':'straight','dash':True,'flow':1,'arrowEnd':'dot','color':'muted','gap':14},[A('drawOn',0.5+i*0.2,dur=0.5)]) for i,k in enumerate('abcd')]]})
P.append({'id':'compare','name':'左右对比','category':'图解','desc':'两栏对比（旧/新、甲/乙），中间 VS 标记，要点依次出现。','asGroup':True,'size':[1640,700],'layers':[
 N('L','rect',400,350,760,680,{'radius':26,'fill':'panel','fillOpacity':0.85,'stroke':'line','strokeWidth':2},[A('slideIn',0,dir='left')]),
 N('R','rect',1240,350,760,680,{'radius':26,'fill':'panel','fillOpacity':0.85,'stroke':'accent','strokeWidth':2},[A('slideIn',0.2,dir='right')]),
 N('iL','icon',400,130,120,120,{'icon':'tb:hourglass','badge':'circle','color':'muted'},[A('popIn',0.4)]),
 N('iR','icon',1240,130,120,120,{'icon':'tb:bolt','badge':'circle','color':'accent'},[A('popIn',0.6)]),
 T('hL',400,250,600,70,'原来的方式',46,900,'muted','center',anim=[A('fadeIn',0.5)]),
 T('hR',1240,250,600,70,'新的方式',46,900,'accent','center',anim=[A('fadeIn',0.7)]),
 N('sL','steps',400,480,620,300,{'items':['特点一','特点二','特点三'],'marker':'dot','size':34,'color':'muted','connect':False},[A('drawOn',0.9,dur=0.9)]),
 N('sR','steps',1240,480,620,300,{'items':['优势一','优势二','优势三'],'marker':'check','size':34,'connect':False},[A('drawOn',1.4,dur=0.9)]),
 N('vs','icon',820,350,120,120,{'icon':'tb:arrows-right','badge':'circle','badgeColor':'accent2','color':'bg','padding':0.28},[A('popIn',1.0)])]})
P.append({'id':'iconlist','name':'图标要点列表','category':'图解','desc':'三行“图标 + 标题 + 说明”，依次滑入。','asGroup':True,'size':[1000,560],'anim':[{'preset':'slideIn','at':0,'stagger':0.25,'dir':'left','dist':60}],'layers':[
 *[N('r%d'%i,'card',500,90+i*190,1000,160,{'title':t,'subtitle':s,'icon':ic,'fillOpacity':0.0,'borderWidth':0,'iconColor':c}) for i,(t,s,ic,c) in enumerate([('要点一','一句话解释这一点','tb:target','accent'),('要点二','一句话解释这一点','tb:chart-line','accent2'),('要点三','一句话解释这一点','tb:shield-check','accent3')])]]})
P.append({'id':'roundtrip','name':'双向往返','category':'图解','desc':'两个节点之间一去一回两条弧线（请求/响应、货物/货款、信号/回执）。','asGroup':True,'size':[1500,500],'layers':[
 N('A','card',250,250,420,170,{'title':'甲方','subtitle':'发起','icon':'tb:user','accentBar':'left'},[A('slideIn',0,dir='left')],fx={'shadow':0.45}),
 N('B','card',1250,250,420,170,{'title':'乙方','subtitle':'回应','icon':'tb:building','accentBar':'left','accent':'accent2','iconColor':'accent2'},[A('slideIn',0.3,dir='right')],fx={'shadow':0.45}),
 N('go','connector',0,0,10,10,{'from':'A','to':'B','fromSide':'top','toSide':'top','route':'arc','curvature':0.35,'packets':3,'label':'去程'},[A('drawOn',0.8,dur=0.7)]),
 N('back','connector',0,0,10,10,{'from':'B','to':'A','fromSide':'bottom','toSide':'bottom','route':'arc','curvature':0.35,'color':'accent2','packets':3,'packetColor':'accent','label':'回程'},[A('drawOn',1.6,dur=0.7)])]})
P.append({'id':'bignum','name':'大数字强调','category':'数据','desc':'进度环 + 滚动大数字 + 说明，适合突出一个关键数据。','asGroup':True,'size':[1300,460],'layers':[
 N('ring','arc',230,230,400,400,{'start':-90,'end':198,'thickness':0.14,'color':'accent'},[A('drawOn',0.2,dur=1.6)]),
 N('pct','counter',230,230,300,140,{'from':0,'to':80,'suffix':'%','size':110,'align':'center','color':'text'},[A('drawOn',0.2,dur=1.6)]),
 T('k',850,150,800,60,'关键数据',32,700,'accent',letterSpacing=0.06,anim=[A('fadeIn',0.4)]),
 T('t',850,250,800,130,'用一句话说明这个数字**意味着什么**',54,900,anim=[A('drawOn',0.7,dur=1)]),
 T('s',850,360,800,60,'数据来源 / 统计口径',26,400,'muted',anim=[A('fadeIn',1.6)])]})
P.append({'id':'barconclude','name':'柱状图 + 结论','category':'数据','desc':'左侧柱状图生长并高亮最后一项，右侧给出结论。','asGroup':True,'size':[1640,640],'layers':[
 N('ch','barChart',480,320,900,600,{'data':[['甲',32],['乙',45],['丙',51],['丁',78]],'highlight':4,'unit':''},[A('drawOn',0.2,dur=1.4)]),
 T('k',1290,190,640,50,'结论',30,700,'accent2',anim=[A('fadeIn',1.2)]),
 T('t',1290,290,640,170,'最后一项**明显更高**',60,900,anim=[A('drawOn',1.4,dur=0.9)]),
 T('s',1290,420,640,100,'补充一句原因或含义',32,400,'muted',anim=[A('fadeIn',2.0)])]})
P.append({'id':'waffle','name':'百分比方格','category':'数据','desc':'10×10 方格逐个点亮表示百分比，配大数字与图例。','asGroup':True,'size':[1400,600],'layers':[
 N('g','cellGrid',300,300,560,560,{'rows':10,'cols':10,'value':80,'valueColor':'accent'},[A('drawOn',0.2,dur=1.5)]),
 N('n','counter',1000,220,600,170,{'from':0,'to':80,'suffix':'%','size':140,'color':'accent'},[A('drawOn',0.2,dur=1.5)]),
 T('l',1000,360,700,80,'每 100 份里有 80 份',40,700,anim=[A('fadeIn',1.4)]),
 T('s',1000,440,700,60,'一个方格代表 1%',28,400,'muted',anim=[A('fadeIn',1.8)])]})
P.append({'id':'history','name':'时间轴段落','category':'数据','desc':'标题 + 时间轴，事件依次出现，可对“当前事件”打关键帧逐个讲解。','asGroup':True,'size':[1700,560],'layers':[
 T('h',850,50,1200,80,'发展历程',56,900,'text','center',anim=[A('fadeIn',0)]),
 N('tl','timeline',850,330,1600,380,{'events':[['1950','起点','第一次尝试'],['1970','突破','关键技术出现'],['1995','普及','走进大众'],['2020','今天','无处不在']]},[A('drawOn',0.3,dur=2.2)])]})
P.append({'id':'explode3d','name':'三维拆解展示','category':'结构与三维','desc':'实时三维模型缓慢环绕并拆开，配两处引线标注。换成自己的 GLB 模型并填写部件名即可。','asGroup':True,'size':[1600,800],'layers':[
 N('m','model3d',800,400,1000,760,{'asset':'builtin:coupling.glb','pitch':16,'spin':40,'parts':[['socket',-0.06],['seal',-0.02],['spacer',0.02],['collar',0.06]],'axis':'Z','rig':'warmCool'},[A('fadeIn',0,dur=0.8)],keys={'props.explode':[[0.8,0],[2.6,1.4,'inOut']]}),
 N('c1','callout',1300,190,380,80,{'text':'外部接口','tx':-260,'ty':120},[A('drawOn',2.4,dur=0.9)]),
 N('c2','callout',300,620,380,80,{'text':'密封元件','tx':290,'ty':-110},[A('drawOn',2.8,dur=0.9)])]})
for p in P:
    d=dict(p); d.setdefault('asGroup',True)
    json.dump(d,open(os.path.join(OUT,p['id']+'.json'),'w',encoding='utf-8'),ensure_ascii=False,indent=1)
print(len(P),'prefabs')
