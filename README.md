# md-ditaval

Markdown 条件内容过滤系统——在单一 Markdown 源文件中用标签标记多变体内容，通过 Ditaval 配置过滤发布，并配合 AI Agent 实现跨标签智能同步写作。

## 解决什么问题

技术文档通常需要维护多个变体（如国内版/国际版/欧洲版）。传统做法是为每个变体维护独立文件，导致结构变更难同步、内容容易不一致。

md-ditaval 的方案：

- **单一源文件**：所有变体写在同一个 `.md` 文件中，用标签标记
- **Ditaval 过滤**：发布时按配置只输出指定标签的内容
- **AI Agent 写作**：写作者通过自然语言指令操作，Agent 理解标签语义并智能同步

## 快速开始

### 安装

```bash
cd md-ditaval-system
npm install
npm run build
```

CLI 工具位于 `packages/cli/dist/index.js`，可 symlink 到 PATH：

```bash
npm link
# 之后可直接使用
md-ditaval --help
```

### 创建配置

在文档项目根目录创建 `ditaval.yaml`：

```yaml
version: "1.0"

tags:
  hws:
    label: "华为云国内版"
    dimension: audience
  hws_hk:
    label: "华为云国际版"
    dimension: audience

profiles:
  hws-mainland:
    description: "国内版完整文档"
    include: [hws]
    exclude: [hws_hk]
  hws-intl:
    description: "国际版完整文档"
    include: [hws_hk]
    exclude: [hws]

default_profile: hws-mainland
```

### 编写源文件

在 Markdown 中用 HTML 注释标记条件内容：

```markdown
# VPC用户指南

<!-- if: hws -->
本文档介绍华为云VPC界面的使用方法。
<!-- /if -->

<!-- if: hws_hk -->
This document introduces the VPC international interface.
<!-- /if -->

## 创建虚拟私有云

<!-- if: hws, hws_hk -->
以下步骤适用于所有区域：

1. 登录控制台
2. 选择"虚拟私有云"

<!-- /if -->

<!-- if: hws -->
3. 在区域下拉框中选择 `cn-north-4`
<!-- /if -->

<!-- if: hws_hk -->
3. Select region `ap-southeast-1` from the dropdown
<!-- /if -->

## VPC<!-- if: hws -->界面<!-- /if --><!-- if: hws_hk -->International Interface<!-- /if -->功能列表
```

### 过滤发布

```bash
# 过滤为国内版
md-ditaval docs/ --profile hws-mainland -o build/hws/

# 过滤为国际版
md-ditaval docs/ --profile hws-intl -o build/hws_hk/

# 一次性构建所有 profile
md-ditaval docs/ --all-profiles -o build/
```

国内版输出：

```markdown
# VPC用户指南

本文档介绍华为云VPC界面的使用方法。

## 创建虚拟私有云

以下步骤适用于所有区域：

1. 登录控制台
2. 选择"虚拟私有云"

3. 在区域下拉框中选择 `cn-north-4`

## VPC界面功能列表
```

### 校验

```bash
md-ditaval docs/vpc-guide.md --validate
md-ditaval docs/vpc-guide.md --stats
```

## 语法参考

### 块级标记

```markdown
<!-- if: tag_name -->
仅 tag_name 可见的内容
<!-- /if -->
```

### 行内标记

```markdown
VPC<!-- if: hws -->界面<!-- /if --><!-- if: hws_hk -->International Interface<!-- /if -->功能
```

### 多标签共享（OR 语义）

逗号分隔 = 任一标签匹配即包含：

```markdown
<!-- if: hws, hws_hk -->
两个标签都可见的共享内容
<!-- /if -->
```

### 排除标记

```markdown
<!-- ifnot: hws_eu -->
非欧洲版可见的内容
<!-- /ifnot -->
```

### Flag 标记（可见但高亮）

```markdown
<!-- flag: hws_hk -->
> **[注意]** 此内容会高亮显示
<!-- /flag -->
```

### 过滤规则

| 规则 | 说明 |
|------|------|
| `if:` 中任一标签在 include 集 | 包含 |
| `if:` 中所有标签在 exclude 集 | 排除 |
| exclude 优先于 include | 同时出现时排除 |
| 无标记内容 | 始终包含 |
| flag 标签 | 包含但加高亮标记 |

## AI Agent 集成

Agent Skill 定义在 `packages/agent-skill/SKILL.md`，支持以下命令：

| 命令 | 说明 | 示例 |
|------|------|------|
| `show` | 查看指定标签的过滤视图 | "show me the hws version" |
| `edit` | 只修改指定标签的内容 | "在 hws 的登录步骤加 MFA" |
| `sync` | 智能同步到其他标签 | "sync to hws_hk" |
| `diff` | 比较不同标签差异 | "diff hws vs hws_hk" |
| `add-tag` | 创建新标签变体 | "add hws_eu variant" |
| `validate` | 检查文档健康度 | "validate" |
| `publish` | 构建过滤输出 | "publish hws" |

### 智能同步

当写作者修改了 `hws` 内容后同步到 `hws_hk`，Agent 会：

- 自动适配已知差异（URL、区域代码、产品名）
- 结构新增 → 插入占位符 `[待补充 - {标签名}]`
- 内容删除 → 标记 `<!-- REVIEW -->` 待审核，不自动删除
- 合规/监管内容 → 标记待审核

### 工作流示例

```
写作者: "打开 vpc-guide.md，我今天写 hws 版本"
Agent:  [展示 hws 过滤视图] "hws 视图活跃，12 个标签节"

写作者: "在登录步骤前加一步：启用 MFA"
Agent:  [修改 hws 块] "已添加到 hws。其他标签未更新。"

写作者: "sync to hws_hk"
Agent:  [在 hws_hk 插入带占位符的 MFA 步骤] "确认？"

写作者: "确认"
Agent:  [写入文件] "同步完成。hws_hk MFA 步骤待填内容。"

写作者: "publish hws"
Agent:  [运行 CLI] "已发布到 build/hws/vpc-guide.md"
```

## 项目结构

```
md-ditaval-system/
├── packages/
│   ├── core/                  # 核心处理库（TypeScript）
│   │   └── src/
│   │       ├── parser.ts      # 分词器：识别 if:/ifnot:/flag 标记
│   │       ├── evaluator.ts   # 作用域树 + profile 评估
│   │       ├── emitter.ts     # 过滤输出 + 行合并
│   │       ├── config.ts      # ditaval.yaml 加载和校验
│   │       ├── validator.ts   # 源文件校验
│   │       └── stats.ts       # 标签使用统计
│   ├── cli/                   # CLI 工具
│   ├── markdown-it/           # markdown-it 插件（VS Code 预览）
│   └── agent-skill/           # AI Agent Skill 定义
├── examples/
│   ├── basic/                 # 完整示例
│   └── broken/                # 用于测试校验的破损文件
└── docs/
```

## 测试

```bash
cd packages/core && npx vitest run
```

36 个测试用例覆盖：Parser（10）、Evaluator（12）、Config（5）、Full Pipeline（4）、Edge Cases（5）。

## VS Code 预览（Phase 2）

Phase 1 的 markdown-it 插件提供了预览过滤的基础能力。完整 VS Code 扩展（状态栏 profile 切换、标签颜色高亮、实时预览刷新）将在 Phase 2 实现。

## License

MIT
