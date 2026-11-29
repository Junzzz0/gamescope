# GameScope · 全球游戏市场与口碑探索

An interactive exploration of 1980–2016 video game sales and ratings, with a reproducible Python data pipeline and a TypeScript dashboard. Compare regional preferences, platform lifecycles, publisher concentration, and the relationship between ratings and sales.

GameScope 是一个可离线展示的探索性数据分析与可视化项目。项目以 1980—2016 年游戏平台版本记录为分析单位，连接媒体与玩家评分，用七个研究专题观察发行年代、地区结构、平台演变、发行商集中度和评分与销量的关系。

## 从源码运行

需要 Node.js ≥ 22.13 和 Python ≥ 3.11。首次运行会下载依赖和销量、评分的固定快照。

```sh
npm ci
python -m pip install -r requirements.txt
npm run data
npm run dev
```

打开终端显示的本地地址（通常为 `http://127.0.0.1:5173`）。也可用 `npm run build` 和 `npm start` 生成并运行离线版本。Windows 上，构建完成后可双击 **启动网站.cmd**。

## 七个研究专题

- **全球总览：** 深色世界地图呈现北美、欧洲、日本三个地理锚点和独立的“其他地区”汇总。选择地区后，KPI、代表游戏、类型偏差、平台 CR3、畅销作品和头部游戏地区构成使用同一地区销量口径重算。类型主场图层显示 LQ，但不把地理锚点解释为国家销量。
- **发行年代：** 全站唯一的年份播放专题。年度切片、代表游戏与动态平台排行同步变化；趋势图保留整个筛选区间作为上下文。
- **地区偏好：** 两地区类型份额镜像比较、平台版本案例、四地区热力图、相对偏好和销量构成桑基图。
- **平台演变：** 最多三个平台的类型构成、评分覆盖、发行窗口、年度热力图和份额曲线。
- **发行商结构：** 矩形树图、CR5、HHI、最高 1% 作品贡献、集中度趋势与洛伦兹曲线。
- **评分探索：** 媒体／玩家评分、线性／`log1p` 销量、散点框选、评价分歧、相关性和四象限案例。
- **数据说明：** 清洗与连接审计、来源校验值、异常记录，以及销量、评分、底图和展示媒体之间的边界。

全局筛选支持年份、类型、平台、发行商、销量地区和排除当前样本最高 1% 记录。筛选变化会清空旧框选。样本浏览器提供搜索、排序、分页、详情、记录 CSV 与汇总 CSV；图表可导出带口径说明的 PNG。

## DeepSeek AI 数据助手

右下角的“AI 数据助手”读取当前专题、筛选条件和框选样本，并通过本地统计工具回答问题。普通模式使用 `deepseek-v4-flash`，深度分析使用 `deepseek-v4-pro`。模型可以生成专题或筛选建议，但页面只在用户点击“应用到页面”后改变；外部筛选变化会使旧建议失效。

首次使用时复制 `.env.example` 为 `.env`，填入自己的 Key，然后重新启动：

```powershell
Copy-Item .env.example .env
# 编辑 .env，填写 DEEPSEEK_API_KEY
npm run dev
```

正式离线构建也可直接双击 **启动网站.cmd**。Key 只由本机 Node 代理读取，固定发送到 `https://api.deepseek.com/chat/completions`，不会进入浏览器脚本或 `dist/client`。未配置 Key、断网、余额不足或 DeepSeek 异常时，只有 AI 问答不可用，其余七个专题继续运行。

每次问题会向 DeepSeek 发送用户文本、当前专题和筛选摘要，以及模型按需请求的有限聚合结果或最多 10 条平台版本排名。完整 16,287 行数据、原始 CSV、底图和封面不会发送。对话只保存在当前页面内存，刷新即清空；项目不记录问题、回答或认证头。DeepSeek API 费用和额度由使用者账户承担。

## 世界销量版图与媒体素材

世界地图只展示数据中真实存在的北美、欧洲、日本和其他地区字段。“其他地区”不映射到虚构地理中心，也不解释为某个国家或单一市场。

地区结构剖面使用以下计算：

- 地区类型份额 = 该地区该类型销量 / 该地区总销量。
- 四地区类型基准份额 = 该类型四地区销量 / 全样本四地区销量。
- 百分点差 = 地区类型份额 − 四地区类型基准份额。
- LQ = 地区类型份额 / 四地区类型基准份额。
- 平台 CR3 = 所选地区前三平台销量 / 所选地区总销量。

公开仓库使用空的 `public/data/game-media.json`，游戏卡片显示文字和统计数据。原设计支持本地封面清单，图片仅用于展示。如有适当授权，可在本地准备封面及来源记录，存放在 `public/media/games/`。

游戏卡片链接到官方产品页或可追溯资料页。地区画像中的 ESA、Video Games Europe 和 CESA 链接仅供行业背景阅读，不参与本项目计算；其年份范围和统计定义可能与当前历史销量快照不同。

## 数据与口径

固定快照：原始 16,539 行；完全重复移除 1 行；缺失年份或范围外等排除 251 行；分析样本 16,287 行。评分键匹配成功 16,243 行，歧义 2 行，未匹配 42 行；媒体评分可用 7,893 行，玩家评分可用 7,368 行，双评分可用 6,809 行。

**年份是游戏发行年份，销量是快照中的累计销量。** 按发行年求和不能解释为当年的市场销售额。后期作品的累计窗口更短，2016 年是观察截止边界。

地区构成以四地区销量合计为分母；原全球字段单独保留。全球字段合计 8,811.63 百万份，四地区合计 8,807.18 百万份，差额来自源数据舍入。游戏排名以平台版本记录为单位，同名不同平台不合并。

评分连接先对名称和平台进行 NFKC、大小写折叠与空白规范化，再与发行年组成键；只匹配唯一键。歧义键不补充评分，评分缺失和 `tbd` 不填零。Spearman 只使用成对完整样本，要求至少 30 条且两个变量都存在变化。更多字段和公式见 [DATA_DICTIONARY.md](DATA_DICTIONARY.md)。

## 开发、测试和复现

环境：Node.js ≥ 22.13，Python ≥ 3.11。Node 依赖由 `package-lock.json` 锁定，Python 依赖见 `requirements.txt`。

```powershell
npm ci
python -m pip install -r requirements.txt
python scripts/build_data.py
npm test
python -m unittest discover -s tests -p "test_*.py"
npm run typecheck
npm run lint
npm run build
npm start
```

`build_data.py` 首次运行会下载缺失的快照并校验 SHA-256，以后重用本地文件。`--refresh` 显式重新获取上游数据。销量和评分 CSV、分析 JSON 和审计 CSV 均在本地生成。正式离线展示使用 `dist/client`。

```text
app/                    页面、布局和主题
components/             世界地图、专题视图和界面组件
lib/analytics.ts        筛选、统计、相关性和 CSV 纯函数
lib/research.ts         地区画像、差异、排名和评分案例纯函数
lib/assistant.ts        AI 工具校验、有限统计结果与 SSE 分片解析
lib/media.ts            展示媒体接口、匹配和地区外链
data/raw/               原始销量、评分、底图及来源元数据
data/*audit.csv         匹配与清洗审计
public/data/            分析 JSON、清洗清单、本地底图和媒体清单
public/media/games/     可选的本地 WebP 封面
scripts/build_data.py   可复现清洗、连接与参考结果
scripts/build_media.py  媒体资源下载、转换、校验和清单生成
scripts/build.mjs       正式网站构建入口
scripts/serve.mjs       无依赖本地静态服务
scripts/deepseek-proxy.mjs  同源 DeepSeek 流式代理与工具定义
tests/                  前后端计算与资源完整性测试
dist/client/            可离线运行的正式网站
启动网站.cmd             Windows 一键启动
```

## 数据与资料来源

- 销量快照来源：https://github.com/raghav-19/Video-Games-Sales-Data-Analysis
- 评分数据说明：https://www.kaggle.com/datasets/rush4ratio/video-game-sales-with-ratings
- 评分快照镜像：https://github.com/prasertcbs/basic-dataset/blob/master/Video_Games_Sales_as_at_22_Dec_2016.csv
- Natural Earth 底图：https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_admin_0_countries.geojson
- Natural Earth 使用条款：https://www.naturalearthdata.com/about/terms-of-use/

原始文件的来源、已知下载时间和 SHA-256 保存在相邻 `.source.json` 和生成的 `public/data/manifest.json`。所有结论应限定在当前历史样本中，评分与销量的相关关系不能推断因果。
