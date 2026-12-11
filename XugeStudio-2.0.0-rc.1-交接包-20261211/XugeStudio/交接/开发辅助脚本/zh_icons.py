# 中文关键词 → 图标名（人工整理的常用概念），脚本会剔除图标库中不存在的名字
import json,sys
L='/home/claude/xs2/XugeStudio/library/icons/'
sets={s:json.load(open(L+s+'.json'))['icons'] for s in ['tb','pi','md','fc']}
M = {
'用户 人 个人':'tb:user pi:user-duotone fc:businessman','用户群 人群 团队':'tb:users pi:users-three-duotone fc:conference-call','客户 消费者':'tb:user-heart tb:shopping-bag','商户 商家 店铺 商店':'tb:building-store pi:storefront-duotone fc:shop',
'银行':'tb:building-bank pi:bank-duotone md:account-balance fc:library','钱 货币 现金':'tb:cash pi:money-duotone fc:money-transfer','银行卡 信用卡 刷卡 支付卡':'tb:credit-card pi:credit-card-duotone md:credit-card','钱包':'tb:wallet pi:wallet-duotone',
'硬币 金币':'tb:coin pi:coins-duotone','人民币 元':'tb:currency-yuan pi:currency-cny-duotone','美元':'tb:currency-dollar pi:currency-dollar-duotone','收据 账单 发票':'tb:receipt pi:receipt-duotone fc:document','转账 汇款':'tb:transfer pi:arrows-left-right-duotone fc:money-transfer',
'手机 智能手机':'tb:device-mobile pi:device-mobile-duotone md:smartphone','电脑 笔记本':'tb:device-laptop pi:laptop-duotone md:laptop','台式机 显示器':'tb:device-desktop pi:desktop-duotone','平板':'tb:device-tablet pi:device-tablet-duotone',
'服务器':'tb:server tb:server-2 pi:hard-drives-duotone md:dns','数据库':'tb:database pi:database-duotone fc:database','云 云端 云服务':'tb:cloud pi:cloud-duotone fc:cloud','网络 互联网 全球':'tb:world pi:globe-hemisphere-east-duotone fc:globe',
'路由器':'tb:router pi:router-duotone md:router','无线 Wi-Fi 信号':'tb:wifi pi:wifi-high-duotone','天线 基站 信号塔':'tb:antenna pi:cell-tower-duotone md:cell-tower','卫星':'tb:satellite md:satellite-alt pi:planet-duotone',
'GPS 定位 位置 地点':'tb:map-pin pi:map-pin-duotone md:location-on','地图':'tb:map pi:map-trifold-duotone fc:globe','导航 指南针':'tb:compass pi:compass-duotone','雷达':'tb:radar pi:radar md:radar',
'芯片 处理器 CPU':'tb:cpu pi:cpu-duotone md:memory','内存':'tb:device-sd-card md:memory','硬盘 磁盘 存储':'tb:device-floppy pi:hard-drive-duotone md:storage','文件 文档':'tb:file pi:file-duotone fc:document','文件夹':'tb:folder pi:folder-duotone fc:folder',
'删除 垃圾桶 回收站':'tb:trash pi:trash-duotone fc:full-trash','恢复 还原':'tb:restore pi:clock-counter-clockwise-duotone','锁 加密 安全':'tb:lock pi:lock-duotone fc:lock','解锁':'tb:lock-open pi:lock-open-duotone','钥匙 密钥':'tb:key pi:key-duotone',
'盾牌 防护':'tb:shield-check pi:shield-check-duotone','警告 注意':'tb:alert-triangle pi:warning-duotone','错误 失败':'tb:circle-x pi:x-circle-duotone','成功 正确 完成':'tb:circle-check pi:check-circle-duotone fc:ok','问号 疑问':'tb:help-circle pi:question-duotone',
'灯泡 想法 创意':'tb:bulb pi:lightbulb-duotone fc:idea','设置 齿轮':'tb:settings pi:gear-duotone fc:settings','工具 扳手':'tb:tool pi:wrench-duotone','代码 编程':'tb:code pi:code-duotone','软件 应用 程序':'tb:apps pi:app-window-duotone',
'开源 免费软件':'tb:brand-open-source pi:git-branch-duotone','捐赠 赞助':'tb:heart-handshake pi:hand-heart-duotone','广告':'tb:ad pi:megaphone-duotone','订阅':'tb:receipt-refund pi:repeat-duotone','会员 高级版':'tb:crown pi:crown-duotone',
'时钟 时间':'tb:clock pi:clock-duotone fc:clock','日历 日期':'tb:calendar pi:calendar-duotone fc:calendar','沙漏 等待':'tb:hourglass pi:hourglass-duotone','计时器 秒表':'tb:stopwatch pi:timer-duotone','历史':'tb:history pi:clock-counter-clockwise-duotone',
'公交 公交车 巴士':'tb:bus pi:bus-duotone md:directions-bus','汽车 车':'tb:car pi:car-duotone','火车 列车 地铁':'tb:train pi:train-duotone','飞机 航班':'tb:plane pi:airplane-duotone md:flight','船 轮船':'tb:ship pi:boat-duotone','自行车':'tb:bike pi:bicycle-duotone','卡车 货车 物流':'tb:truck pi:truck-duotone',
'包裹 快递 箱子':'tb:package pi:package-duotone fc:package','仓库':'tb:building-warehouse pi:warehouse-duotone','工厂':'tb:building-factory pi:factory-duotone fc:factory','房子 家 住宅':'tb:home pi:house-duotone fc:home','城市 建筑':'tb:building-skyscraper pi:city-duotone',
'学校 教育':'tb:school pi:graduation-cap-duotone','医院 医疗':'tb:building-hospital pi:first-aid-kit-duotone','书 书籍 知识':'tb:book pi:book-open-duotone','实验 化学 烧瓶':'tb:flask pi:flask-duotone','显微镜':'tb:microscope pi:microscope-duotone',
'原子 物理':'tb:atom pi:atom-duotone','磁铁 磁场':'tb:magnet pi:magnet-duotone','电 闪电 电力':'tb:bolt pi:lightning-duotone','电池':'tb:battery-3 pi:battery-high-duotone','插头 电源':'tb:plug pi:plug-duotone','光 太阳 阳光':'tb:sun pi:sun-duotone','月亮 夜晚':'tb:moon pi:moon-duotone',
'温度 温度计':'tb:temperature pi:thermometer-duotone','水 水滴':'tb:droplet pi:drop-duotone','火 火焰':'tb:flame pi:fire-duotone','风':'tb:wind pi:wind-duotone','雪 冰':'tb:snowflake pi:snowflake-duotone','云朵 天气':'tb:cloud pi:cloud-sun-duotone',
'地球 世界':'tb:world pi:globe-duotone','星星 恒星':'tb:star pi:star-duotone','行星 宇宙 太空':'tb:planet pi:planet-duotone','火箭 发射':'tb:rocket pi:rocket-duotone','望远镜':'tb:telescope pi:binoculars-duotone',
'波 波形 声波':'tb:wave-sine pi:wave-sine-duotone','声音 音量 喇叭':'tb:volume pi:speaker-high-duotone','麦克风 录音':'tb:microphone pi:microphone-duotone','耳机 听':'tb:headphones pi:headphones-duotone','音乐':'tb:music pi:music-notes-duotone','眼睛 看 视觉':'tb:eye pi:eye-duotone','耳朵':'tb:ear pi:ear-duotone',
'相机 照片 拍摄':'tb:camera pi:camera-duotone','视频 摄像':'tb:video pi:video-camera-duotone','电视 屏幕':'tb:device-tv pi:television-duotone','图片 图像':'tb:photo pi:image-duotone','画笔 设计':'tb:brush pi:paint-brush-duotone','调色板 颜色':'tb:palette pi:palette-duotone',
'邮件 信件 消息':'tb:mail pi:envelope-duotone','聊天 对话':'tb:message-circle pi:chat-circle-duotone','电话':'tb:phone pi:phone-duotone','通知 铃铛':'tb:bell pi:bell-duotone','分享':'tb:share pi:share-network-duotone','链接':'tb:link pi:link-duotone','二维码 扫码':'tb:qrcode pi:qr-code-duotone',
'搜索 查找':'tb:search pi:magnifying-glass-duotone','放大镜':'tb:zoom-in pi:magnifying-glass-plus-duotone','筛选 过滤':'tb:filter pi:funnel-duotone','排序':'tb:arrows-sort pi:sort-ascending-duotone','下载':'tb:download pi:download-duotone','上传':'tb:upload pi:upload-duotone','同步 刷新':'tb:refresh pi:arrows-clockwise-duotone',
'图表 统计 数据':'tb:chart-bar pi:chart-bar-duotone fc:combo-chart','趋势 增长 上升':'tb:trending-up pi:trend-up-duotone fc:line-chart','下降 减少':'tb:trending-down pi:trend-down-duotone','饼图 占比':'tb:chart-pie pi:chart-pie-duotone fc:pie-chart','百分比':'tb:percentage pi:percent-duotone',
'目标 靶心':'tb:target pi:target-duotone','旗帜 里程碑':'tb:flag pi:flag-duotone','奖杯 冠军':'tb:trophy pi:trophy-duotone','礼物':'tb:gift pi:gift-duotone','购物车 购物':'tb:shopping-cart pi:shopping-cart-duotone','标签 价格':'tb:tag pi:tag-duotone',
'握手 合作':'tb:heart-handshake pi:handshake-duotone','心 爱心 健康':'tb:heart pi:heart-duotone','大脑 思考 智能':'tb:brain pi:brain-duotone','机器人 人工智能 AI':'tb:robot pi:robot-duotone','魔法 自动':'tb:wand pi:magic-wand-duotone',
'齿轮组 机械':'tb:settings-2 pi:gear-six-duotone','发动机 引擎':'tb:engine pi:engine-duotone','螺丝 零件':'tb:screwdriver pi:screwdriver-duotone','管道':'tb:pipeline pi:pipe-duotone','阀门':'tb:valve','过滤器 滤芯':'tb:filter pi:funnel-duotone',
'窗户':'tb:window pi:frame-corners-duotone','门':'tb:door pi:door-duotone','楼梯':'tb:stairs pi:steps-duotone','桥 桥梁':'tb:building-bridge pi:bridge-duotone','山 山峰':'tb:mountain pi:mountains-duotone','树 植物':'tb:tree pi:tree-duotone','叶子 环保':'tb:leaf pi:leaf-duotone','海 海洋 波浪':'tb:ripple pi:waves-duotone',
'光缆 光纤 电缆':'tb:route pi:path-duotone','线缆 网线':'tb:plug-connected pi:plugs-connected-duotone','光 光线 激光':'tb:sun-high pi:flashlight-duotone','棱镜 光谱':'tb:prism-light','透镜':'tb:circle-half pi:aperture-duotone',
'箭头 向右':'tb:arrow-right pi:arrow-right-duotone','箭头 向左':'tb:arrow-left','箭头 向上':'tb:arrow-up','箭头 向下':'tb:arrow-down','循环 往返':'tb:repeat pi:repeat-duotone','交换 双向':'tb:arrows-exchange pi:arrows-left-right-duotone','分支 分流':'tb:arrows-split pi:git-fork-duotone','合并 汇聚':'tb:arrows-join pi:git-merge-duotone',
'加号 增加':'tb:plus pi:plus-circle-duotone','减号':'tb:minus','乘号':'tb:x','等号':'tb:equal','播放':'tb:player-play pi:play-circle-duotone','暂停':'tb:player-pause','停止':'tb:player-stop',
'公式 数学 函数':'tb:math-function pi:function-duotone','计算器 计算':'tb:calculator pi:calculator-duotone','尺子 测量':'tb:ruler pi:ruler-duotone','天平 平衡 公平':'tb:scale pi:scales-duotone','骰子 概率 随机':'tb:dice-5 pi:dice-five-duotone','拼图':'tb:puzzle pi:puzzle-piece-duotone',
'灯塔':'tb:building-lighthouse pi:lighthouse-duotone','伞 保险':'tb:umbrella pi:umbrella-duotone','合同 签名':'tb:writing-sign pi:signature-duotone','法律 法规':'tb:gavel pi:gavel-duotone','政府':'tb:building-community','新闻 报纸':'tb:news pi:newspaper-duotone',
'指纹 身份 认证':'tb:fingerprint pi:fingerprint-duotone','人脸 识别':'tb:face-id pi:scan-duotone','病毒 细菌':'tb:virus pi:virus-duotone','药 药丸':'tb:pill pi:pill-duotone','DNA 基因':'tb:dna pi:dna-duotone','食物 餐':'tb:tools-kitchen-2 pi:fork-knife-duotone','咖啡':'tb:coffee pi:coffee-duotone',
}
out={}; miss=[]
for kws,ids in M.items():
    ok=[i for i in ids.split() if i.split(':')[1] in sets[i.split(':')[0]]]
    miss+=[i for i in ids.split() if i not in ok]
    for k in kws.split(): out.setdefault(k,[]); out[k]+= [i for i in ok if i not in out[k]]
out={k:v for k,v in out.items() if v}
json.dump(out,open(L+'zh.json','w'),ensure_ascii=False,indent=0)
print(len(out),'keywords;', sum(len(v) for v in out.values()),'links; missing',len(miss),miss[:40])
