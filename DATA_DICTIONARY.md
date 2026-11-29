# 数据字典与计算接口

## 主分析数据

`public/data/games.json` 为 `{ "version": 1, "rows": [...] }`。一行代表一个游戏平台版本记录；同名不同平台不会合并。

| 字段                    | 类型           | 含义                                       |
| ----------------------- | -------------- | ------------------------------------------ |
| id                      | string         | `vg-原始行号`，用于稳定识别和跨图联动      |
| sourceRow               | integer        | 原始 CSV 行号，表头为第 1 行               |
| name                    | string         | 原始游戏名称                               |
| platform                | string         | 平台代码                                   |
| year                    | integer        | 发行年份，默认研究范围 1980—2016           |
| genre                   | string         | 原始英文游戏类型                           |
| publisher               | string         | 发行商                                     |
| global                  | number         | 原始全球累计销量，百万份                   |
| na / eu / jp / other    | number         | 北美／欧洲／日本／其他地区累计销量，百万份 |
| critic                  | number 或 null | 媒体评分，0—100                            |
| user                    | number 或 null | 玩家评分，0—10；`tbd` 转为 null            |
| criticCount / userCount | number 或 null | 对应评分人数                               |
| developer               | string 或 null | 开发商，来自评分扩展快照                   |
| rating                  | string 或 null | 原始内容分级代码                           |
| match                   | string         | `matched`、`unmatched` 或 `ambiguous`      |
| flags                   | string[]       | 业务键冲突、疑似异常年份等质量标记         |

`matched` 仅说明名称、平台和年份规范化键唯一匹配，不保证评分字段非空。销量字段始终来自主销量 CSV，不被评分扩展快照覆盖。四地区之和与原全球字段可能因源数据舍入而不同。

`public/data/manifest.json` 保存构建版本、构建时间、来源、SHA-256、清洗计数、匹配覆盖率及全量参考指标。`data/matching_audit.csv` 列出连接状态；`data/excluded_records.csv` 保存缺年和范围外记录；`data/exact_duplicates.csv` 保存被移除的完全重复记录。

## 展示媒体清单

`public/data/game-media.json` 是独立的 `GameMedia[]`，只为畅销作品卡片提供本地图片和可追溯资料。它不向主数据补充字段，也不参与统计、评分连接或排名。

| 字段            | 含义                                                  |
| --------------- | ----------------------------------------------------- |
| name / platform | 与游戏平台版本精确对应的展示键                        |
| image           | 站内 `/media/games/*.webp` 路径，运行时不请求远程图片 |
| alt             | 图片替代文字                                          |
| imageSourceUrl  | 获取图片的 HTTPS 来源页或文件地址                     |
| detailUrl       | 卡片“查看游戏资料”的 HTTPS 外链                       |
| sourceName      | 来源名称和使用说明                                    |
| retrievedAt     | UTC 获取时间                                          |
| sha256          | 本地 WebP 文件校验值                                  |

名称与平台通过 NFKC、去首尾空格和大小写折叠生成媒体键。媒体清单固定包含当前快照五个销量口径各自前六名去重后的 16 项。找不到本地媒体时，界面显示真实文字排名和明确占位，不重排记录。

## 筛选状态

| 字段                            | 含义                                                          |
| ------------------------------- | ------------------------------------------------------------- |
| start / end                     | 闭区间发行年份，1980—2016                                     |
| year                            | 仅发行年代专题有效；null 表示整个区间                         |
| genres / platforms / publishers | 多选列表，空列表表示全部，维度间取交集                        |
| metric                          | `global`、`na`、`eu`、`jp`、`other`；改变数值口径，不删除记录 |
| trim                            | 按当前指标移除当前样本最高 1% 的记录                          |

筛选顺序：年份和分类 → 可选单年帧 → 可选头部移除 → 列表框选与搜索。筛选变化后清空旧框选。地区比较始终在同一记录集合上计算四个地区指标。

## 基础派生统计

- 数量以平台版本记录为单位；不同名称数单独列示。
- 均值、中位数使用当前销量指标，零销量为有效值；空样本显示缺省。
- 地区份额 = 地区销量 / 四地区销量之和。
- CR5 = 前五家发行商销量 / 当前样本总销量。
- HHI = 所有发行商销量份额平方和，范围 0—1。
- Spearman 使用成对完整数据和并列平均秩；n < 30 或任一变量恒定时返回 null。
- 平台主要发行窗口为当前记录发行年的第 5 和第 95 百分位，只表示样本记录窗口。
- 桑基图按四地区销量合计选取前六发行商，其余合并；每条记录分别贡献到发行商→类型和类型→地区，两层流量守恒。
- 头部移除按所选指标降序、同销量按 id 排序，删除前 `ceil(n × 0.01)` 条。

所有空值保留为 JSON null，不输出 NaN 或 Infinity。CSV 使用 UTF-8 BOM，转义引号、换行及可能被电子表格解释为公式的文本。

## `regionalProfile(rows, region)`

世界销量版图的右侧画像、地区结构剖面、平台集中度和作品排名统一调用此纯函数。`region` 只允许 `na`、`eu`、`jp`、`other`。

返回值包括：

- `total`：所选地区销量合计。
- `fourTotal`：同一记录集合的四地区销量合计。
- `share`：`total / fourTotal`。
- `records`：所选地区销量大于 0 的记录数。
- `median`：这些正销量记录的单条地区销量中位数。
- `criticCoverage`：这些记录中媒体评分有效记录数 / 正销量记录数。
- `genres[].regionShare`：该类型所选地区销量 / 所选地区总销量。
- `genres[].benchmarkShare`：该类型四地区销量 / 全样本四地区销量。
- `genres[].delta`：`(regionShare - benchmarkShare) × 100`，单位为百分点。
- `genres[].lq`：`regionShare / benchmarkShare`。基准为零时返回 null。
- `platformCr3`：前三平台所选地区销量 / 所选地区总销量。
- `games[].regionRank`：只在所选地区销量大于 0 的平台版本中排名。
- `games[].globalRank`：在同一当前记录集合中按原全球字段排名。
- `games[].regionContribution`：该记录的地区销量 / 该记录四地区销量之和。

总销量为零时份额、LQ、集中度和相关比率返回 null。排名同销量时按稳定记录 ID 排序。

## 其他专题接口

- 双地区差异：地区 A 内类型份额减地区 B 内类型份额，乘 100 得百分点差；任一地区总销量为零时不计算。
- 地区游戏案例：同一平台版本分别按两个地区正销量记录排名，零销量一侧显示“—”。
- 年代变化：按筛选区间中点划分前后闭区间并比较类型份额；单年或零销量区间显示缺省。
- 评分案例：只使用媒体评分有效记录，媒体阈值为 80，销量阈值为该评分样本当前销量指标的 Q75。
- 平台媒体均分：只计算媒体评分有效记录，并同时返回有效人数和覆盖率。

## 资源边界

Natural Earth GeoJSON 只提供底图形状，地图气泡只把北美、欧洲和日本放在大致标签锚点。“其他地区”显示为独立汇总卡，不设置虚构地理中心。

ESA、Video Games Europe 和 CESA 的外部行业资料只供背景阅读，不进入计算，也不与本快照直接比较。断网只影响用户主动打开外链；本地销量、评分、底图、封面和全部分析不受影响。

## AI 数据助手的数据边界

DeepSeek 请求只包含用户问题、当前专题与筛选摘要、框选数量，以及以下本地工具按需返回的有限结果：

- `summarize_current_view`：样本量、销量、均值、中位数、评分覆盖率、CR5 与 HHI。
- `group_sales`：按类型、平台或发行商聚合，最多 12 项。
- `rank_games`：平台版本记录排名，最多 10 条。
- `regional_profile`：地区 KPI、类型偏差、LQ、平台 CR3 与有限代表游戏。
- `compare_periods`：两个发行年份区间的规模和结构差异，结构变化最多 10 项。
- `rating_relationship`：成对完整评分样本的覆盖率、Spearman 系数与四分位组统计。
- `propose_view_change`：经白名单校验的页面变更草案，不执行页面操作。

完整 `games.json` 和原始 CSV 不进入模型请求。浏览器不持有 DeepSeek Key；本地 Node 代理从 `.env` 读取 Key，并固定使用 DeepSeek 官方 Chat Completions 地址。深度模式的 `reasoning_content` 只在连续工具调用时回传给模型，不在界面或日志中显示。AI 文本是辅助解释，不作为新字段写回数据，也不能替代图表与统计结果的核验。
