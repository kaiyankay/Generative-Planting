# Generative Planting · Integrated Design Prototype — 中文交接报告

日期：2026-11-26 · 分支：本地 `integration/design-prototype`（含 Knowledge 模块，完整验收版）；GitHub `integration/design-prototype`（不含待授权的 Knowledge 资料，见 §9）
本地打开：`python3 -I tools/serve.py --port 8790` → http://127.0.0.1:8790/ （无缓存静态服务器；Claude 预览配置名 `gp-design`）

<!-- RESULTS -->

## 1. 这一轮交付了什么

一个从「选择场地 → 进入场地 → 选择 / 创建 Mix → 填色或绘制 → 2D/3D 查看 → 修改与迭代」都在同一个空间工作区里完成的种植设计原型，建立在已有 Detroit 模型上（地形、种植床、Reference 设计、2D/3D 共用模型、Computational Space、原子化编辑 API 都没有重建或覆盖）。

- **入口**：首次打开先看到 Detroit site preset 的轴测图，卡片上直接有两个开始方式：*Empty beds*（清空 15 个主床）或 *From the reference*（在重建的 Reference 种植上覆盖）。*Open site* 仍可只看场地。Detroit 是 preset，不是产品本身。
- **左侧 Mixes 调色盘**：5 个初始 Mix（4 个可执行 + 1 个待完成模板），新建、复制、编辑。
- **画布工具栏里的笔刷**：Select · Fill · Area · Curve · Point · Erase · Keep。Axo / Plan 切换、Layers、Reset view 保留。
- **右侧按需出现的面板**：Mix 编辑器（待提交修改 → Preview → Apply）、空间（Assignment）卡片、植物卡片（含知识与「添加我知道的」）、Feedback。
- **右下角数字**：植物数、面积、密度、未填充面积、未种植位置；点开即 Feedback。
- **Ask · Operate 抽屉**：结构化设计操作（JSON，和笔刷是同一个接口）的 Preview / Apply / Undo，以及给语言模型用的设计上下文导出。没有接入经过授权的 LLM，因此自然语言**不会被解释**，界面明确说明。

## 2. 最重要的连接逻辑：一次填色 = 一条真实的 Design Assignment

填色不是改多边形颜色，也不是画一层视觉植物：

1. 笔刷得到实际几何（床的集合 / 套索多边形 / 曲线 + 宽度 / 点 + 数量）→ 一条 **Design Assignment**（引用某个 Mix，带局部参数、优先级和保留规则）。一条 Assignment 可以跨多个床。
2. 与种植床和可种植范围求交（polygon-clipping）；床内的路、栈道、构筑物扣除。
3. 在每个植物位置精确读取 Computational Space 的场（不是 1 m 网格值）：高程、到路距离、到床边距离、现有树冠。
4. 从 Plant Library 读取 Mix 中植物的知识（水文分区、光照、花期），只用适用于 Detroit 的记录。
5. 按群落角色、比例、株距、配置方法生成候选位置（世界坐标锚定的格网 + 抖动，不是随机 scatter）。
6. 独立验证：在本床内、不在路 / 构筑物上、与同层植物间距 ≥ 0.55 × 株距；失败者丢弃并计数。
7. 通过已有的 `applyPatch` 写入 Working Design（新增 `kind: 'plants'` 的 placement，一行 = 一株计划中的植物）。
8. 2D、3D、数量与反馈都从同一份数据重绘。

三个空间概念彼此独立：**原始床边界**（模型对象，永不修改）、**设计者的空间**（Assignment）、**环境计算分区**（ComputeSpace 1 m 网格与 zones）。

1 m 分析网格不是株距：株距来自 Mix（0.25–1.2 m）。每株植物的 Z 都是 3DEP 1 m DEM 在该点的双线性值（NAVD88）；3D 的 ×1.6 竖向夸张只用于显示，从不进入计算。

三类位置明确区分：**现有真实位置**（现有树冠，NAIP 数字化，`pl = −1`）、**设计生成位置**（design plants，`k = 1`，一行一株）、**渲染 proxy**（Reference 的视觉符号 ≈ 0.42 / 株多年生植物，以及 3D 里给每株设计植物用的形体）。

## 3. Plant Library（植物库）

- 已有 Knowledge 模块（02A.1）整合进同一站点：`knowledge/src/kb.js` 读取 Base 快照 + 浏览器 IndexedDB `gp-knowledge` 里的个人事件——与 Knowledge 工作区共享同一层个人知识。
- 映射：`species_map.json`（科学名、cultivar、canonical id 与空间物种 id）。**cultivar 不当作种的同义名**：种级记录只显示、不自动用于品种。
- **适用范围**：记录的地点与项目地点（Detroit）比较：same / within / broader（如 North America）默认可用；elsewhere（Vancouver、UK、St. Louis）只列出，不自动应用。设计者可以「Apply in Detroit」——这一判断本身作为带范围的个人记录（`applies_in`）保存。没有地点的个人记录会保存，但不被设计规则使用（个人经验必须写明适用范围）。
- 站点属性：`data/detroit/design-library.json`——官方 2026 East / West Meadow 名录上每个种印的水文分区（S-OGD-MEADOW）。两份名录不一致的 6 个种保留两种印法（范围）。
- 可以在植物卡片里新增光照、花期、水文、笔记；会写进同一个个人知识层，设计立即重新读取。
- 缺失就是 Unknown：Detroit 物种几乎没有花期与光照记录，界面与 Feedback 都显示覆盖率或 unknown。

## 4. Planting Mixes（颜料）

每个 Mix 是可复用、可编辑、有版本的设计对象：角色（层：base 按面积份额 / overlay 每 m² 株数 / ephemeral 漂移覆盖率）、种与权重、比例与单位、株距、配置方法（matrix · intermingled · blocks · groups · scatter · drift）、规则、颜色、名称、依据与来源。每个角色同时记录 **图纸角色**（来自 Detroit 图例）与 **群落 / 功能角色**，并标明依据：图例 / 名录 / 设计假设。

| Mix | 系统 | 来源与状态 |
|---|---|---|
| Dropseed matrix | Matrix-based | B 床图例：Sporobolus heterolepis 为记录在案的 matrix；8 个 groups、5 个 emergents、3 种球根。可执行 |
| Colour blocks | Maximal colour | A 床图例：base blocks + emergents + ephemerals；块大小按研究依据（约 20–50 株 / 块）。可执行 |
| Organic groups | Custom（C 床 grouping） | C 床图例：groups 镶嵌 + individuals + 球根。可执行 |
| Native meadow | True meadow | 官方草甸名录物种 + 印刷的水文分区；四个功能角色（暖季、冷季、固氮、动态填充）是**设计假设**。可执行（带提示） |
| Under trees | Under trees | 研究依据中的五个角色；候选种来自 Detroit 名录，多数没有光照记录 → **待完成模板**；树冠下只种有适用遮阴知识的种 |

种的比例：图纸没有公布真实比例，初始为等权（与示意重建一致），可编辑。株距与密度是设计输入。

## 5. Planting Brushes（笔刷）

Point / Line / Area 是几何；Matrix / Blocks / Groups / Mixed 是配置方法；功能角色是群落中的角色——三者可以任意组合。

- **Fill**：点一个床即填色；Shift-点多个床再 *Fill*（一条跨床 Assignment）；*Fill all 15 main beds*。
- **Area**：任意套索；路面部分不种并报告面积。
- **Curve**：沿曲线的带（宽度 0.8–8 m）：*drifts*（沿线交替的群落块，对应手绘草图）或 *rows*（Layout Plant Row）。
- **Point**：点击放置 N 株的小群（叶序排列），角色 / 种可选。
- **Erase**：拖框清空（设计植物以及该处原有种植，真正删除数据，不是隐藏）；点一个空间则删除它。
- **Keep**：拖框保留该处植物快照，之后的修改与 Mix 更新都不影响；点一个空间则冻结 / 解冻。
- 隐藏植物（Layers → Site only，视图）与清空（数据）仍是两回事。

## 6. 环境响应

真实可用的条件：高程、坡度、到路距离、到床边距离、障碍物、现有树冠。日照、土壤湿度、pH 保持 Unknown；不把高程当湿度，不把树冠当日照分析。

- **到路距离（OSM，真实）**：角色规则（例如 emergents 离路 ≥ 0.6 m）。
- **现有树冠（NAIP，真实）**：所有植物离树冠中心 ≥ 0.6 m（近似树干）；Under trees 规则：树冠下只种有适用遮阴记录的种。
- **到床边距离**：植物留在钢边内（约 0.16–0.3 m）。
- **假设情景（明确标注、可关闭）**：「低处更湿」指数 + 名录上的水文分区 → 湿生种向低处聚集。只用于对比实验；湿度本身仍是 unknown。
- 局部替换优先保持原角色（同角色替换计数、理由记录）；无法满足时留下未种植位置并报告原因（plan 里 × 标记）。

## 7. AI build-in workflow

- 鼠标操作与 AI 操作使用同一套接口 `GP.design.run(ops, { preview })`：fill、paint、line、point、erase、keep、freeze、remove、setAssignment、createMix、editMix、setScenario；知识操作 `addKnowledge`、`applyRecordHere`、`setKnowledgePolicy` 通过 `runAsync`。
- `GP.design.context()` 输出语言模型需要读取的全部内容：当前设计、空间、场的注册表（unknown 保留）、各床条件范围、Mix 中物种的知识与覆盖、知识策略、可用操作。
- AI 负责理解、检索、提出与解释操作；引擎负责几何、配置、验证与执行。Preview / Apply / Undo / Reference 对照都可用。
- **限制**：本机没有经过授权的模型接入方式（无 API key，不产生额外费用），所以没有自然语言理解，界面上的 *Ask* 明确回答「Not interpreted」，不伪造。

<!-- EXPERIMENTS -->

## 9. 发布检查

- 没有上传 slides、私有输入（`private-inputs/` 仍被 git 忽略）、密钥。
- Knowledge 模块交接中写明：Robertson 数字化表与 Metro Vancouver 原文引语**在许可确认前只留本地**。所以：
  - 本地分支 `integration/design-prototype` = computational-space + 设计层 + 合并的 Knowledge 分支（完整验收版，未 push）；
  - GitHub 分支 `integration/design-prototype-public` = 同样的设计层，但不含 Knowledge 模块文件；在那里植物库报告 `unavailable`，光照 / 花期为 unknown，水文分区仍可用（站点属性）。
- `design-library.json` 只存事实（种名 → 名录上印的水文分区，附来源 S-OGD-MEADOW），PDF 本身仍在 `private-inputs/`。请确认是否接受公开。
- 没有覆盖 main、没有动 Knowledge Agent 的 worktree（那里还有一个未提交的 `tools/knowledge/llm/`，未触碰）。

<!-- LIMITS -->
