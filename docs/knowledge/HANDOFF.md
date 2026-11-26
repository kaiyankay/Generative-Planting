# Phase 02A 交接 — Dynamic Knowledge Canvas

2026-11-26。本阶段做的是 **Data 工作线**：把 Planting Intelligence 已有的真实知识（十种植物、615 条 claims、关系、Survey 候选证据、来源、图谱规则）迁入 Generative Planting，做成「只读 Base + 可持久化的个人层」，用同一份有效数据驱动 Graph / Matrix / Table / Inspector，并提供面向未来 LLM 的查询接口。**没有接入任何 LLM，也没有改动空间模型。**

## 位置与分支

| | |
|---|---|
| 工作目录 | `ARCH540/Generative-Planting-knowledge`（git worktree，与另一 Agent 的 `ARCH540/Generative-Planting` 分开） |
| 分支 | `feature/dynamic-knowledge-canvas`，基于 `origin/main` 5a7062d；**仅本地提交，未 push、未合并**（见下「待决定」） |
| 迁移源 | `kaiyankay/planting-db` main **d577104**（之后所有分支均未改动知识数据） |
| 改动范围 | 只新增文件：`knowledge/`、`tools/knowledge/`、`sources/knowledge/`、`docs/knowledge/`、`docs/qa/knowledge_*`、`docs/screenshots/knowledge/`。未修改任何已有文件（`index.html`、`src/`、`data/detroit/` 均未动） |

## 运行

```bash
cd /Users/kay/Desktop/ARCH540/Generative-Planting-knowledge
```
```bash
python3 -m http.server 8781 --bind 127.0.0.1
```
打开 http://127.0.0.1:8781/knowledge/ （Claude 桌面端 launch 配置名 `gp-knowledge`）。个人层保存在浏览器 IndexedDB；右上角计数按钮 → Export / Import。

重建与测试：

```bash
python3 -I tools/knowledge/build_seed.py
```
```bash
python3 -I tools/knowledge/test_seed.py
```
```bash
python3 -I tools/knowledge/run_knowledge_tests.py
```
```bash
python3 -I tools/knowledge/screenshots.py
```
```bash
python3 -I tools/knowledge/kq.py search "Kinnikinnick drought" --place place:metro_vancouver
```

`fetch_sources.py` 会联网重新下载 Robertson 数据并核对 Metro Vancouver 原文（输出已提交，平时不用跑）。`build_seed.py` 默认读取 `../planting-db` 仓库中的固定 SHA，与该仓库当前检出的分支无关。

## 演示路线（全部是真实操作和数据，截图见 `docs/screenshots/knowledge/`）

1. **Load**：打开页面 → Overview：十种植物、Detroit 8 个 recipe、Robertson 数据集、Metro Vancouver 两个用水主题；右上角「1,050 records in effect · base only」。
2. 搜索 *Kinnikinnick* → 邻域图（72 条 claims 投影；概念按关系类型折叠，可展开）。点 drought 连线 → Inspector 列出 MOBOT / RHS / USDA 等原记录、来源、地点。
3. **Add**：+ Add knowledge → Plant name → `Acer griseum` → 不在库内 → provisional，所有属性 unknown（10 → 11）。再输 `kinnikinnik` 或 `熊果` → 提示已存在，不重复创建。
4. **Note**：Note / experience → 输入“我在温哥华项目中使用 Yarrow，更偏好用于低灌溉种植。” → 自动识别 Yarrow = *Achillea millefolium*（别名精确匹配），原文保存，标记「not extracted」→ 图中出现橙色记录节点。
5. **Edit**：Table 搜 “Kinnikinnick drought established” → 点 MOBOT 记录 → Revise (my copy) → 写自己的观察 → Base 原记录不变、成为 history；Matrix（Water & soil）该格立即显示“yours”；Graph 连线变橙色。Exclude / Restore / Undo 都在 Inspector 和右上角变更抽屉里。
6. **Import**：Table (CSV/JSON) → 预览每行匹配结果 → 只生成 `listed_in`（不生成共现/相容关系）。本机另有 P57 两张清单（`private-inputs/`，不提交）：Yarrow 同时连到两张清单、不新建 Yarrow。
7. **Inspect**：Matrix 的 Season（按来源和地点分开的花期条）、Roles（Detroit recipe 内的绘图角色，生态角色 unknown）、Table → Datasets → Robertson 1929（原始行 + 每种植物的访花昆虫类群数，单位明确，无综合分）。
8. **Query**：Retrieval → `Kinnikinnick drought water`，项目地点 Metro Vancouver → 与 Base 时的 trace 比较：修订记录出现、被替代的 MOBOT 记录消失；外地记录标注“place: different”。只证明检索结果变化，不声称设计结果变化。

## 测试结果（本次实际运行）

| 套件 | 结果 |
|---|---|
| 迁移 `test_seed.py`（T01 无损、T06/T07/T08 数据、T11 隐私、T12 映射） | 26/26 |
| 浏览器验收 `knowledge/tests.html`（T01–T12，含真实 UI iframe 操作、IndexedDB 刷新、导出导入） | 65/65（P57 私有用例在本机运行；在没有 private-inputs 的环境会显示 SKIP） |
| Python `kq.py` 与浏览器一致性 | 一致：同一 revision、1,064 条有效记录、9 个查询的 id 与分数完全相同 |
| 空间模型 `tools/test_model.py` | 23/23 |
| 空间模型浏览器测试 `tools/run_browser_tests.py` | 42/42 |

## 需要 Kay 决定 / 确认

1. **是否 push 分支**（及何时合并到 main / 发布）。本分支会公开：planting-db 已公开的数据、Robertson 子集、7 条 Metro Vancouver 短引文。
2. **Robertson 1929 数字化表的再使用许可**：原著 1929 年出版（美国公有领域），S.E. Miller 的 GitHub 数字化仓库没有 licence 文件。若不放心，可改为只在本地使用。
3. **Metro Vancouver 引文**：短引文 + 署名；其 copyright PDF 无法读取。
4. **导航合并**：Knowledge 页有 Design ↔ Knowledge 导航；空间页（`index.html`）里尚未加 Knowledge 链接——为不与 Phase 01.1 冲突，留到合并时加一行链接。
5. planting-db `synonyms.json` 中 Yarrow 的名称列表混入了 `rhs`、`eflora…` 等来源键（迁移时未作为别名使用，原文件未改），是否在 planting-db 修正。
6. 剩余两个预设场地未定（本阶段未替你选址或造数据）。

## 局限（如实）

- 无 LLM / API：自然语言笔记只保存原文 + 你确认的主体，不做抽取；PDF 等文件只保存、不解析。
- 检索是关键词 + 别名（可替换为语义检索），不是 RAG。
- 新增物候数据、生态角色、群落表现数据、公开许可的植物清单仍是缺口（界面显示为空/unknown）。
- 个人层为单浏览器存储；跨设备需导出/导入。
- Graph 为邻域投影；全库数百节点不会一次性绘出。
