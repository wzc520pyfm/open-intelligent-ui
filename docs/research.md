# 调研：现有 Gen UI 方案，以及 UI SDK 能否成为新方案的地基

调研时间：2026-11-22。OpenAI 智能界面一节按 2026-12-18 的工程文章更新；分享对话里看到、文章没有写明的细节仍标为观察。除特别注明外，结论来自官方页面、随包发布的文档，以及在本仓库里实际运行的结果。每一节末尾列出来源。

- [结论](#结论)
- [为什么不是 HTML](#为什么不是-html)
- [四个方案放在一起看](#四个方案放在一起看)
- [A2UI](#a2ui)
- [OpenUI](#openui)
- [OpenAI 智能界面](#openai-智能界面)
- [UI SDK](#ui-sdk)
- [DESIGN.md](#designmd)
- [动效讨论](#动效讨论)
- [UI SDK 兼容性：实测](#ui-sdk-兼容性实测)
- [预置小组件：借了什么，和 UI SDK 冲突吗](#预置小组件借了什么和-ui-sdk-冲突吗)
- [状态语法：三家怎么存数据，我们怎么选](#状态语法三家怎么存数据我们怎么选)
- [其他框架](#其他框架)
- [怎么保证模型写对](#怎么保证模型写对)
- [没有验证的部分](#没有验证的部分)

## 结论

1. **A2UI 和 OpenUI 的上限由组件目录决定。** A2UI 的原话是“Your design system, locked. Agents place only components you registered”；OpenUI 的模型只能调用用 Zod 注册过的组件。模型在选择和组合。没注册过的外形，它写不出来。OpenAI 2026-12-18 的工程文章写的是另一条路：模型用一组低层原语组件、以 JSX 语法组合界面，交互靠 JavaScript；原语要足够低层，才能做出他们没有预先想到的界面。
2. **UI SDK 可以把“组件库”换成“行为库”。** 它提供 55 个入口、367 个部件，只管焦点、键盘、选中、弹层和无障碍，不带视觉。模型拿到的是积木的“关节”，外形由它自己用布局、CSS 和 SVG 决定。
3. **兼容性实测通过。** 55 个入口里，52 个的官方示例可以原样写成标记并渲染；Calendar 需要一个 `let:` 语法来接住函数子节点；Toast 和 Preferences 是 JavaScript API，用 `toast()` 动作和 `<state persist>` 代替。详见[实测](#ui-sdk-兼容性实测)。
4. **UI SDK 缺的是内容。** 它没有布局、排版、图表、数据表格；交互行为它已经有了。这部分借鉴了 ChatGPT 的布局原语和 OpenUI 的数据组件，做成 15 个原语和 6 个预置组件，全部读 DESIGN.md 的令牌，和 UI SDK 互不干扰。
5. **端渲染器必须有状态语法。** A2UI 用数据模型加 JSON Pointer，OpenUI 用 `$变量` 加 `Query`/`Mutation`。OpenAI 的工程文章写明模型用 JavaScript 写状态、绑定和回调，客户端运行时保存答案的本地状态；此前从编译产物里看到的常量表仍是观察所得。本方案用 `<state>`、`<derive>`、`<query>`、`bind:` 和动作，写法接近 Svelte，可以边流边解析。
6. **样式靠 DESIGN.md，动效靠令牌加一套会“看”的流程。** DESIGN.md 的令牌变成 CSS 变量，正文交给模型当设计指导；动效按“变化的种类”取令牌，并用真实浏览器逐帧截图来检查。
7. **白名单 HTML 和 SVG 可以当画材。要反对的是另一份契约：模型直接写一整页 HTML/JS。** 真正缺的是安全边界、设计系统、行为关节和端侧运行时。详见[为什么不是 HTML](#为什么不是-html)。

## 为什么不是 HTML

A2UI 和 OpenUI 都明确说过：为什么让模型写 GenUI，而不直接写 HTML。他们的理由大体成立。本方案要补上一层：标记里可以写白名单 HTML 和 SVG。要反对的契约是，把一整页可执行的 HTML（往往还带 JS）当作模型与宿主之间的约定。

### 他们怎么说

| | A2UI | OpenUI |
| --- | --- | --- |
| 核心反对 | 远程、不可信的智能体若发 HTML/JS，历史上只能塞进 iframe 沙箱 | HTML / React 是好的*渲染目标*，却是差的*模型写作语言* |
| 安全 | 声明式数据，不是可执行代码；catalog 限制能力面 | 任意代码需要沙箱；对话可被分享时攻击面更大 |
| 设计与品牌 | iframe 里的样子、状态、无障碍和宿主脱节 | 产品说的是品牌组件语言，不是 `div` / `button` |
| 流式与成本 | （侧重原生与跨端） | 半截 HTML 是坏布局；HTML 啰嗦，token 付两遍（钱和延迟） |
| 数据 | 结构与数据模型分离 | HTML 没有「这次查询的结果」这种引用，模型只好把值再打一遍 |

A2UI 还画过一条光谱：预制小部件 → 从原生目录组合 → 生成 HTML/JS 在沙箱里跑。第三档最自由，但隔离在 iframe，和设计系统、状态、无障碍脱节。本方案比从目录组合更自由，又不执行任意代码。A2UI 标出过这个位置，没有给出做法。

### 本方案的理由

1. **安全，但不靠 iframe。** 标记按不可信输入解释：没有 `eval`，危险标签和事件属性丢弃，表达式进沙箱解释器，CSS 被限定在界面内。宿主得到的是一份声明式描述，不是一段要跑的脚本。完整边界见 [`docs/architecture.md`](architecture.md) 的安全模型。沙箱 iframe 能挡脚本，也会把界面从宿主的焦点环、主题和状态里割开；我们要的是前者的安全，不要后者的割裂。

2. **设计系统要进得去。** 模型写的颜色、间距、动效应读 DESIGN.md 的令牌（`--iui-*`），换一份设计，提示词和画面一起换。整页 HTML 若跑在隔离文档里，宿主的令牌和组件样式带不走，除非再做一套主题桥。声明式这一层就是为了省掉那套桥。

3. **交互行为不是 `div` + 事件。** 焦点陷阱、键盘、选中、弹层、无障碍是 UI SDK 的职责。让模型用原始 HTML 重造一遍，既贵又容易错，还和宿主的无障碍树对不齐。标记里写 `<Dialog>`、`<Tabs>`，拿到的是关节；外形仍可用原语、CSS 和 SVG 自己定。

4. **端侧要有运行时，HTML 没有。** `<state>`、`<derive>`、`bind:`、`<query>`、`call()`、`send()` 让模型写一次接线。拖动滑块改本地状态、轮询工具刷新表格、把决定交还给下一轮对话，都不经过模型。裸 HTML 只有 DOM；要同等能力就得再塞 JS，于是又回到沙箱与信任边界问题。

5. **流式是常态。** 回复边生成边上屏。解析器对半截标签暂缓、坏掉的块记诊断、其余继续画；测试用源码前缀而不是整段来验收。浏览器吃半截 HTML 得到的是残缺树，不是「小一点的界面」。

6. **同一份标记，五个渲染器。** 契约是 IUI 标记，落地可以是 React、Vue、Solid、Svelte 或 Web Components。模型若直接写宿主 DOM 的 HTML，就绑死在网页上，也绑死在那一个框架的属性约定上。

7. **创作空间：比目录自由，比 HTML/JS 收束。** 目录方案（A2UI / OpenUI）保证品牌与安全，但模型做不出没人注册过的东西。开端 HTML/JS 能做，却付出隔离与不可控。本方案用行为库 + 布局原语 + CSS/SVG + `<define>` 填中间：看板、齿轮图、自定义卡片可以现场做，脚本执行、外站资源、逃出界面的样式仍然被挡。

### 和「直接写 HTML」对照

| 需求 | 模型写 HTML（常在 iframe） | 本方案 |
| --- | --- | --- |
| 不执行任意脚本 | 靠沙箱 / CSP | 声明式标记 + 解释器；危险构造丢弃 |
| 跟上宿主设计 | 难；两套文档、两套主题 | DESIGN.md → CSS 变量 + 提示词 |
| 可用的 Dialog / Tabs | 自己造，或没有 | UI SDK 行为，按名使用 |
| 本地状态与工具读写 | 自己写 JS，或没有 | `<state>` / `<query>` / `call()` / `send()` |
| 边流边画 | 半截树易坏 | 半截标签暂缓，诊断不抛死 |
| 目录里没有的外形 | 能，代价是隔离 | 原语 + CSS + SVG + `<define>`，仍在同一表面里 |
| 跨框架 | 否（DOM） | 同一标记，五个渲染器 |

白名单 HTML 和 SVG 留在界面里当画材。模型与产品之间交换的是 IUI 标记，安全、设计、行为、状态和工具都写在这份标记里。

## 四个方案放在一起看

| | A2UI | OpenUI | OpenAI 智能界面 | 本方案 |
| --- | --- | --- | --- | --- |
| 模型输出 | JSON 消息流 | OpenUI Lang，一行一个组件 | Markdown、JSX 和 JavaScript（类 MDX），服务端编译成 JavaScript 程序 | Markdown 加标签（IUI 标记） |
| 可用的东西 | 宿主注册的组件目录 | 宿主用 Zod 定义的组件库 | 低层原语组件（文章举例 `box`、`text`）和 JavaScript；超出这套格式时可内联 HTML | UI SDK 行为、布局原语、CSS、SVG、`<define>` 自定义组件，少量预置组件 |
| 模型能否做出没人预先定义的组件 | 不能 | 不能 | 能组合出没有预先做好的界面。文章写明原语须足够低层，以便做出他们没有预料到的界面。完整原语名单未公布 | 能，用行为加样式组合，或用 `<define>` |
| 界面内状态 | 每个 surface 一份 JSON 数据模型，JSON Pointer 绑定 | `$变量`，`@Set`、`@Reset` | 模型用 JavaScript 写状态、绑定和回调；运行时保存本地状态。常量表仍是对编译产物的观察 | `<state>`、`<derive>`、`bind:`、赋值语句 |
| 读写后端 | 事件回传智能体，或调用智能体侧函数 | `Query`、`Mutation`，由渲染器直接调工具 | 文章写了图片搜索（标签完成后服务端拉取并回填）和运行时上的有限 API；通用的工具读写没有写明 | `<query>` 读，`call()` 写，由渲染器直接调工具 |
| 把决定交还给模型 | `action.event` | `@ToAssistant` | 未公开 | `send()` |
| 流式渲染 | 支持 | 支持 | 支持。自动闭合 JSX 和 Markdown；开始标签完整后编译器补上结束标签；JavaScript 块用分隔符，控件可以在其余内容还在流时使用 | 支持，半截标签会被暂缓 |
| 视觉来源 | 宿主组件自带 | 宿主组件自带 | 组件默认样式；文章写明不设属性时也要好看 | DESIGN.md：令牌变 CSS 变量，正文进提示词 |
| 动效 | 由组件决定 | 由组件决定 | 文章未说明动效由谁决定 | 设计系统里的动效令牌，加标记属性 |
| 跨端 | React、Lit、Angular、Flutter、SwiftUI、Compose | React、Vue、Svelte、Angular 等 | ChatGPT 网页与移动端；移动端组件渲染为原生视图 | React、Vue、Svelte、Solid、Web Components 五个渲染器，UI SDK 支持的每个框架各一个 |
| 安全边界 | 声明式数据，不执行代码 | 声明式语言 | 模型代码在隔离沙箱中运行，经运行时向渲染器发送 UI 更新；动作走有限 API。文章把运行时里的 `fetch` 当作要把数据送出 ChatGPT 的风险并做了加固 | 声明式标记；表达式在解释器里运行，CSS 被限定作用域 |

这张表里本方案最弱的一项是成熟度：五个渲染器里四个是新写的，都没有在产品里用过；UI SDK 自身还在 beta。

## A2UI

Google 主导的开源生成式 UI 框架。智能体发 JSON 消息，客户端用原生组件渲染。

- **消息。** `createSurface` 建立一个界面，`updateComponents` 发组件，`updateDataModel` 发数据。组件以扁平列表给出，靠 id 互相引用。
- **组件目录。** 宿主注册组件目录（catalog），模型只能放目录里的组件。官网把这一点作为卖点：品牌一致、安全。
- **数据模型。** 每个 surface 有一份独立的 JSON 数据模型。组件属性可以是字面量，也可以是绑定 `{"@path": "/reservation/destination"}`（RFC 6901 JSON Pointer）。输入类组件的 `value` 绑定是双向的，用户输入只改本地数据模型，不逐键回传。
- **列表。** 容器的 `children` 可以是 `{ "path": "/guests", "componentId": "guestRow" }`，渲染器按数组逐项展开模板，模板内的相对路径相对于当前项。
- **回传。** 三种：事件里带上绑定路径的当前值（`action.event.context`）；v1.0 起可以直接调智能体侧函数（`action.functionCall`）；或 `sendDataModel: true` 让每条消息都附上整份数据模型。
- **“生成式 UI 光谱”。** 官网把方案分三档：预制小部件（完全受控，但没预料到的需求只能退回文字）、从原生目录组合（A2UI 的主场）、生成 HTML 和 JS 在沙箱里跑（最自由，但隔离在 iframe 里，和设计系统、状态、无障碍脱节）。

对本方案的启发：数据和结构分离、双向绑定只改本地状态、列表模板的局部作用域，都被采纳了。它点出的第三档有两个缺点，脱离设计系统和 iframe 隔离。本方案避开这两点：比从目录组合更自由，但不执行任意代码。

来源：<https://a2ui.org/>，<https://a2ui.org/concepts/data-binding/>。

## OpenUI

Thesys 维护的开源方案，核心是 OpenUI Lang。

- **语言。** 不是 JSON。每行定义一个组件并赋给一个名字，例如 `root = Stack([header, chart])`，所以可以边流边渲染。官网称比 JSON 格式少 67% 的 token。
- **组件库。** 宿主用 Zod schema 和框架组件定义库；提示词由库生成；解析器按库校验；渲染器把解析结果映射到宿主组件。
- **状态。** 名字以 `$` 开头的语句是响应式变量，右边是默认值。把它传给输入组件的 `value` 就是双向绑定。`@Set($days, "30")` 在点击时赋值，`@Reset($title)` 恢复默认。变量变化时，读它的表达式重算，用它做参数的 `Query` 重新请求。
- **读写。** `Query("list_tickets", {}, {rows: []}, 30)` 四个参数：工具名、参数、加载前的默认值、自动刷新的秒数。`Mutation(...)` 不会自动执行，要在动作里 `@Run`。工具由渲染器的 `toolProvider` 提供，可以是函数表或 MCP 客户端，调用不经过模型。
- **交还。** `@ToAssistant("…")` 把一句话发回给模型，用在需要重新推理或重新布局的时候。
- **看板。** 文档有专门的 Dashboards 部分：智能体按提示词生成看板，每次打开时加载最新数据；还有增量编辑（模型只发补丁，按名字合并）。

对本方案的启发：`Query` 的四个参数几乎原样对应 `<query tool input every>`，`Mutation` 加 `@Run` 对应 `call()`，`@ToAssistant` 对应 `send()`。“模型只写一次接线，之后界面自己跑”这个原则被完整采纳。没有采纳的是它的语法：位置参数（`Select("days", […], null, null, $days)`）要求模型记住每个组件的参数顺序，也没法自然地嵌入 Markdown、CSS 和 SVG。

来源：<https://www.openui.com/>，<https://www.openui.com/docs/openui-lang/overview>，<https://www.openui.com/docs/openui-lang/reactive-state>，<https://www.openui.com/docs/openui-lang/queries-mutations>，<https://www.openui.com/llms.txt>。

## OpenAI 智能界面

2026-10-07 随 GPT-6 发布。2026-12-18，OpenAI 发表工程文章 “How we built Intelligent UI in ChatGPT”，说明了响应格式和渲染栈。

**发布文章（2026-10-07）说了什么：**

- 回答可以包含图形、可点按的按钮、表单、图表和可直接使用的交互体验；模型自己决定用界面还是用文字。
- 实现上是“一个支持流式呈现的原生组件库，以及一个能在模型生成界面的同时对其进行处理的编译器”。组件库提供熟悉的设计基础，模型决定如何组合。
- 模型经过专门训练，评估维度是清晰度、实用性和完整性。
- 展望：“不再是人去适应软件，而是软件来适应人。”

**工程文章（2026-12-18）说了什么：**

- 目标是让 ChatGPT 用为这一次回答设计的界面来作答。格式要同时有 HTML 的表达范围、答题卡片的完成度，以及日常对话的速度。
- 他们试过 Markdown、内联 HTML、预先做好的答题卡片。HTML 生成慢，移动端要放进 WebView。卡片对天气、股价这类格式固定的请求又快又好看，但用户稍微改一下问法就不够用：比较两座城市的天气时，卡片可以出现两次，却不能并排放在一起比。为每种请求预先设计和建造一张卡片，他们判断说不通。
- 选定的格式是 Markdown、JSX 和 JavaScript，类 MDX，用他们自己的组件库。模型用一组低层原语组件以 JSX 组合界面，交互用 JavaScript，概念接近 React 的状态、绑定和回调。文章举例的组件是 `box` 和 `text`，对应 HTML 的 `div` 和 `span`。完整的原语名单文章没有列出。
- 原语粒度：必须足够低层，模型才能组合出他们没有预料到的界面；又要足够抽象，模型不必每次重做一整套 UI 系统的细节。
- 选用模型在预训练里已经熟悉的语法，训练时间用来教判断，而不是一门新语言。和现有标准的偏差，文章说只留给安全和延迟上的需要。
- 组件默认样式承担 ChatGPT 的外观；每个组件在不设属性时也要好看，单独用和和其他组件一起用都一样。这样模型少做布局和样式上的决定，也少花 token。
- 流式：自动闭合 JSX 标签和 Markdown。JavaScript 块用特殊分隔符包起来，模型可以在控件出现前写下这块控件最少需要的代码，用户可以在其余内容还在生成时操作已经出现的部分。
- 超出这套格式的能力（文章举例完整的 3D 库、Web Audio API）可以内联 HTML，并带上 ChatGPT 的共享样式。
- 渲染栈三部分：服务端编译器把回复编成 JavaScript 程序；客户端运行时执行程序、保存本地状态、处理交互；各平台原生渲染器把结果画出来。移动端组件渲染为原生视图。
- 编译器在 JSX 开始标签完整后补上结束标签，客户端可以在子节点还在写的时候先画出这个组件。模型要显示一张图时，可以在图该出现的位置写一条搜索；标签一完整，服务端就开始搜，结果就绪后填回。
- 模型写的代码在隔离沙箱里运行，通过运行时把 UI 更新交给渲染器；动作走有限 API。文章举例：若让模型从运行时 `fetch`，可能把数据送出 ChatGPT。他们用自动化红队测试加固了这些边界。
- 流式过程中用户改过的状态会保留：运行时在更新之间保持组件身份和状态，滑块不会弹回初始值。
- 以前团队设计和建造一组界面供模型挑选；现在模型可以自己设计界面。产品投入转到建造和塑造这套生成界面的系统上。

**从一段分享对话的页面数据里观察到的**（非公开文档，可能随版本变化；工程文章没有逐条确认这些细节）：

- 模型的原始输出是 Markdown 混合标签。小写标签是布局和文字原语：`<box>`、`<row>`、`<grid>`、`<grid-item>`、`<list>`、`<list-item>`、`<text>`、`<title>`、`<badge>`、`<icon>`、`<divider>`。大写开头的是智能组件：`<AsyncImage query="…">`、`<Entity value="…">`、`<Link ref="…">`。其中 `<box>` 和 `<text>` 与工程文章的举例一致；其余名字仍是观察。
- 属性写法是 `gap={3}`、`align="center"`、`background="surface-secondary"`、`color="secondary"`，颜色和间距用的是语义名，不是具体值。
- 有 Svelte 风格的控制流：`{#each [...] as item} … {item.t} … {/each}`。工程文章写的是 JSX 和 JavaScript，没有提到这种控制流。
- 编译产物是一个渲染函数，形如 `DIL.render(__dil.jsx(() => { const __dilConstants = DIL.useConstants(); const __dilModelDataBindings = DIL.useAppData(…modelDataBindings…) … }))`，文字被抽成常量表，求值包在 `__dilSafe(evaluate, failureValue)` 里。工程文章确认存在服务端编译器和“编成 JavaScript 程序”，没有写出这些内部名字，也没有写常量表。

对本方案的启发：标记的整体形态（Markdown、小写原语、大写组件、`{#each}`、语义化属性值）直接沿用，这样模型已有的习惯可以迁移；容错也照做了，每个块有自己的错误边界。大写标签背后是 UI SDK 的全部行为，加上模型自己 `<define>` 的组件。工程文章把 OpenAI 的组件库描述为低层原语，而不是预先做好的卡片。

来源：<https://openai.com/zh-Hans-CN/index/gpt-6-for-everyone/>；<https://openai.com/index/how-we-built-intelligent-ui/>；分享对话 <https://chatgpt.com/share/6b028551-ed5c-83ec-b8b4-e6077d6b79e1> 的页面内嵌数据。

## UI SDK

Vercel 的 `@ui-sdk/core` 加上各框架的包，调研版本 0.1.0-beta.13，自述是“A library of behaviors to build your components. Made for agents.”框架包有五个：`@ui-sdk/react`、`@ui-sdk/vue`（含 Nuxt）、`@ui-sdk/svelte`、`@ui-sdk/solid` 和 `@ui-sdk/web`（Web Components）。本方案五个都接了，下面几条按 React 那一个来写；其余几个见“[其他框架](#其他框架)”。

- **形态。** 无样式组件，按部件组合：`Popover` 持有状态，`PopoverTrigger` 打开它，`PopoverContent` 显示内容。部件通过上下文找到自己的根。
- **状态约定。** 统一的受控写法：`value`/`onValueChange`、`open`/`onOpenChange`、`checked`/`onCheckedChange`、`pressed`/`onPressedChange`，以及对应的 `defaultValue` 等非受控写法。
- **样式钩子。** 每个部件有 `data-slot`；状态是属性（`data-open`、`data-selected`、`data-disabled`）；进出场用 `data-starting-style` 和 `data-ending-style`；弹层暴露 `--transform-origin`、`--available-width` 等变量。
- **可选的默认样式。** `@ui-sdk/core/web.css` 给每个组件一个朴素的外观，读 `--ui-*` 变量。
- **弹层。** 用浏览器的 Popover API 进入顶层，不受滚动容器裁剪。
- **面向智能体。** 文档以 Markdown 随包发布（`docs/`、`llms.txt`），带一个 skill；`@ui-sdk/react/agent` 的 `createAgent()` 能给出界面快照并代为操作。
- **要求。** React 包要求 React 19 以上。

来源：npm 包 `@ui-sdk/react@0.1.0-beta.13` 内的 `docs/`，<https://ui-sdk.dev/docs>。

## DESIGN.md

Google Labs 的格式：一份 Markdown，前面是 YAML 令牌，后面是给智能体读的设计说明。

- **令牌。** `colors`、`typography`、`rounded`、`spacing`、`components`。
- **正文。** Overview、Colors、Typography、Layout、Elevation、Shapes、Components、Do's and Don'ts 等章节，用自然语言解释“什么时候用、为什么”。
- **工具。** `@google/design.md` 提供 `lint`、`diff`、`export`（Tailwind、DTCG、CSS 变量）、`spec`。
- **版本差。** 仓库主分支的规范已有明暗两套颜色（`colors.light`、`colors.dark`）和 `motion` 分组；npm 上的 0.4.0 还不认识它们，会报“缺少 primary”“令牌未被引用”“motion 不是已知键”三类警告。`pnpm design:lint` 过滤掉这三类，其余照常报。

本方案对它的用法是“一份文件，两个读者”：渲染器读令牌，生成 `--iui-*` CSS 变量并映射到 UI SDK 的 `--ui-*`；提示词生成器把令牌名和正文交给模型。所以换一份 DESIGN.md，界面和模型的设计判断一起换。

来源：<https://github.com/google-labs-code/design.md>，`npx design.md spec`。

## 动效讨论

来自需求里给出的那段 ChatGPT 对话（标题“指导AI创建丝滑动效”）。要点：

- 问题有两层：**设计认知**（何时该动、怎么动、节奏和层次）和**工程实现**（用专业手段而不是随手写 transition）。
- **统一动效令牌。** 时长、缓动、位移距离先定成一套，避免每个组件各写各的。
- **九条原则。** 目的、连续、自然、层次、错峰、可打断、性能、无障碍、一致。并强调“不是动画越多越好”。
- **六步流程。** 分析、设计、实现、预览、审查、精修。
- **最值得做的方向。** “不要只让 AI 学会写动画，而是让 AI 学会观察动画”：在真实浏览器里录制、逐帧看、检查跳变和掉帧。
- 推荐了几个现成的 skill 和引擎（Emil Kowalski 的 skills、LottieFiles 的 motion-design-skill、GSAP、Motion），并建议长期自建一套。

本方案的落实：

| 讨论里的建议 | 落实在哪里 |
| --- | --- |
| 统一动效令牌 | DESIGN.md 的 `motion` 分组，五个角色：`state-change`、`surface-enter`、`surface-exit`、`layout`、`emphasis` |
| 原则与流程 | `skills/motion/SKILL.md`，以及系统提示词里的 Motion 一节 |
| 可复用的动效模式 | 标记属性 `motion`、`delay`、`stagger`、`show`、`morph`，模型不需要自己写关键帧 |
| 让 AI 观察动画 | `skills/motion/scripts/capture.mjs`：放慢播放、逐帧截图、拼成一张图，并列出正在运行的动画和可疑之处 |
| 可打断、无障碍 | 状态切换用 transition；`prefers-reduced-motion` 下统一降级 |

没有采纳的：引入 Motion 或 GSAP 之类的动画引擎。生成的界面不能执行任意 JavaScript，CSS 动画、`@starting-style` 和 View Transitions 已经覆盖了入场、退场、状态切换和位置变化；引擎可以由宿主通过自有组件提供。

那个截图脚本在本仓库里已经起过一次作用：它拍到看板卡片移动时，滚动区域外的卡片会在过渡期间盖住输入框，据此改了 `morph` 的实现（只给完整可见的元素命名）。

## UI SDK 兼容性：实测

问题是：一个声明式的、不执行 JavaScript 的标记，能不能驱动一个为 JSX 设计的组件库。

**方法。** `scripts/generate-ui-sdk.mjs` 读取随包文档，生成两份清单：每个组件名从哪个入口懒加载，以及每个入口的说明、部件、结构、示例和属性。测试 `packages/react/test/ui-sdk.test.tsx` 把每个入口的官方示例转成标记后逐个挂载。

**结果。**

| 项目 | 结果 |
| --- | --- |
| 入口数 | 55 |
| 可按标签名使用的组件 | 367 |
| 官方示例原样可挂载 | 52 / 55 |
| Calendar | 子节点是函数。用 `let:` 接住：`<CalendarWeeks let:cell><CalendarDay value={cell.date} /></CalendarWeeks>` |
| Toast | 靠 JavaScript 调用触发。改用 `toast(message, tone)` 动作 |
| Preferences | 需要在 JavaScript 里创建控制器。改用 `<state persist>` |
| 受控状态 | 机械映射：`bind:value={x}` 等于 `value={x}` 加 `onValueChange` 写回。对 `checked`、`open`、`pressed`、`page` 等同理 |
| 事件 | `on:valueChange={…}` 对应 `onValueChange`；`$value` 是新值 |
| 异步按钮 | `Button` 的处理函数返回 Promise 时自带 pending 状态；`await call(...)` 的动作直接受益 |
| 弹层 | 进入浏览器顶层，在聊天的滚动列里不被裁剪 |
| 智能体桥 | `createAgent()` 可以读取并操作生成的界面（测试里改了一个输入框的值） |

**遇到的问题和处理。**

- **默认样式的作用域。** `web.css` 的规则是全局的。生成脚本把它整体收进 `.iui-root` 和一个层叠层 `ui-sdk`，不影响宿主页面。
- **令牌对接。** UI SDK 读 `--ui-background`、`--ui-primary` 等；在 `.iui-root` 上把它们指向 DESIGN.md 生成的 `--iui-color-*`，UI SDK 组件就跟着设计系统走了。
- **伪元素图标。** 部件没有图标时，`web.css` 会用 `::before` 画一个。模型常常既不放图标也放了文字（“−”“+”），于是出现两个符号。对有内容的增减按钮关掉伪元素；对日历翻页和日期选择触发器，隐藏文字、保留图标。
- **元素选择器的冲突。** 我们给 Markdown 的 `table`、`th`、`h2`、`button` 写的基础样式会落到 UI SDK 的部件上（日历是 `table`，手风琴标题是 `h3`）。现在基础样式一律排除带 `data-slot` 的元素。
- **没写遮罩的对话框。** 官方示例的 Dialog 不含 `DialogBackdrop`，模型照着写就没有变暗的背景。现在没有遮罩部件时，用内容元素的 `::backdrop` 补上。
- **宿主的无层样式。** 层叠层之外的 CSS 优先级高于层内，所以宿主的全局 reset 会盖过渲染器。这是用层的代价，写在集成文档里。

**判断。** 兼容是成立的，而且不是偶然：UI SDK 的三个设计（部件组合、统一的受控约定、状态走属性）恰好都能被声明式标记表达。风险在于它还是 beta：升级后需要重新运行 `pnpm generate`，上面那个“52 / 55”的测试会指出哪里变了。

## 预置小组件：借了什么，和 UI SDK 冲突吗

UI SDK 的 55 个入口几乎全是交互。回答问题最常用的“内容”它没有，所以补了两组。

**布局与文字原语（15 个，小写标签）。** `box`、`row`、`grid`、`grid-item`、`card`、`title`、`text`、`badge`、`icon`、`divider`、`spacer`、`image`、`link`、`list`、`list-item`。命名和属性风格跟 ChatGPT 观察到的原语保持一致（`gap={3}`、`color="muted"`、`radius="lg"`），值一律是设计令牌。

**预置组件（6 个）。**

| 组件 | 借鉴 | 为什么不让模型自己画 |
| --- | --- | --- |
| `Chart` | OpenUI 的图表组件，ChatGPT 的图表 | 坐标轴、刻度、取整、悬停、图例，每次重画又贵又容易错 |
| `Stat` | 看板里的指标卡 | 数字格式、涨跌方向、涨跌颜色有固定规矩 |
| `Number` | 无对应项 | 数值变化时滚动到新值，是“数值变了”这类动效的标准做法 |
| `DataTable` | OpenUI 的 `Table` | 排序、分页、选中行、单元格格式 |
| `CodeBlock` | Markdown 代码块 | 复制按钮 |
| `Skeleton` | 无对应项 | 查询加载时的占位 |

**与 UI SDK 的关系。**

- 名字不冲突：UI SDK 没有这六个名字，有一条测试守着这一点。
- 样式同源：预置组件只读 `--iui-*` 变量，和 UI SDK 部件用的是同一套令牌，换设计时一起变。
- 状态同构：`Chart` 和 `DataTable` 的 `on:select` 与 UI SDK 的回调走同一条路，写进同一个状态。
- 可以嵌套，也共用同一份状态：看板示例里 `Stat` 嵌着迷你图，`SegmentedControl` 切换柱状图的指标，点环形图的一块会筛选下面的 `DataTable`；工作台示例把 `DataTable`、`Select` 筛选和 `Dialog` 里的表单接在同一组查询上。
- 无新依赖：图表是手写 SVG，没有引入图表库。

刻意没有预置的：看板卡片、时间线、对比表、定价卡之类。这些正是该由模型用原语、CSS 和 `<define>` 现场做的东西，示例里的冲刺看板就是这样写出来的。

## 状态语法：三家怎么存数据，我们怎么选

| 需求 | A2UI | OpenUI | 本方案 |
| --- | --- | --- | --- |
| 声明状态 | `updateDataModel` 写入路径 | `$days = "7"` | `<state days={7} />` |
| 派生值 | 函数调用 | 表达式语句 | `<derive total={…} />` |
| 双向绑定 | `value: {"@path": "/a/b"}` | 把 `$var` 传给 `value` | `bind:value={a.b}` |
| 按钮改状态 | 事件回传或本地函数 | `@Set($x, v)` | `on:click={x = v}` |
| 条件与循环 | 模板加数据路径 | 三元表达式 | `{#if}`、`{#each}` |
| 读数据 | 智能体推送 | `Query(tool, args, default, refresh)` | `<query id tool input every />` |
| 写数据 | `functionCall` | `Mutation` 加 `@Run` | `await call(tool, input)` |
| 交还模型 | `action.event` | `@ToAssistant(text)` | `send(text, data)` |
| 持久化 | 宿主负责 | 看板产品里由服务端保存 | `<state persist />` |

选择标签加表达式而不是 JSON 或赋值语句，理由有四条：

1. **和内容同处一个流。** 状态声明、文字、控件都在同一份 Markdown 里，自上而下出现；不需要第二个通道，也不需要模型维护一张 id 表。
2. **表达式是 JavaScript 的子集。** 模型不需要学新语言：`items.filter(i => i.done).length`、`price * qty`、`cond ? a : b` 直接可用。运行在解释器里，碰不到页面。
3. **赋值就是更新。** `on:click={item.qty += 1}` 会沿路径复制并写回状态；对经过 `filter` 或 `sort` 的列表项、对传进 `<define>` 的对象也成立（按对象身份找回原位）。
4. **残缺也能渲染。** 流到一半的 `<state …` 不生效，已经渲染的部分保持用户调过的值；半截标签暂缓，不报错。

代价是要自己实现标记解析器、表达式解释器和状态仓库，合计约四千五百行，在 `packages/core`。

## 其他框架

这份调研的第一版只看了 `@ui-sdk/react`，把 React 包的要求写成了 UI SDK 的要求，这是遗漏。UI SDK 是多框架的，下面是 2026-11-23 补查的结果。

**UI SDK 提供了什么。** 都在 npm 上，版本同为 0.1.0-beta.13。

| 包 | 面向 | 要求 | 受控写法 |
| --- | --- | --- | --- |
| `@ui-sdk/react` | React | React 19 以上 | `value` 加 `onValueChange` |
| `@ui-sdk/vue` | Vue、Nuxt | Vue 3.5 以上 | `v-model:value`，事件 `@value-change` |
| `@ui-sdk/svelte` | Svelte | Svelte 5.33 以上 | `bind:value` |
| `@ui-sdk/solid` | Solid | solid-js 2 | `value` 加 `onValueChange` |
| `@ui-sdk/web` | 任何页面 | 无框架 | 自定义元素，属性加 DOM 事件（如 `valuechange`） |

**组件名对得上。** 把 React 注册表里的 367 个组件名，和 Vue、Svelte、Solid 三个包各入口实际导出的名字逐一比对，367 个全部都有；三个包各多一个 `OverlayHost`，Svelte 另多一个 `Part`。只比了名字，每个组件的属性是否逐一相同没有核对。`@ui-sdk/web` 不一样：它是 361 个自定义元素（`<ui-tabs>`、`<ui-tabs-tab>`），结构也略有出入，例如 `ui-tabs-tab` 里要再放一个原生 `<button>`。

**所以没有技术卡点。** 只支持 React 的原因是第一版只写了一个渲染器，而不是别的框架做不了。当时的代码按是否依赖框架分成两半：

| 部分 | 手写代码量 | 依赖框架吗 |
| --- | --- | --- |
| `packages/core`：解析器、表达式解释器、状态仓库、DESIGN.md、系统提示词 | 约 6300 行 | 不依赖 |
| `packages/react/src/styles`：原语、Markdown、预置组件、动效的样式 | 约 2000 行 CSS | 不依赖，但当时放在 React 包里 |
| `packages/react`：树到元素的渲染和指令（约 1300 行）、15 个原语、6 个预置组件、`<IntelligentUI>` | 约 3500 行 | 依赖 React |

换一个框架要重写的是第三行。其中最容易出偏差的是指令：`bind:value` 在 React 和 Solid 里是 `value` 加 `onValueChange`，在 Vue 里是 `v-model:value`，在 Svelte 里是 `bind:value`，进出场和 `morph` 的时机也各不相同。

**三条路线。** 下面是动手之前的判断。后来第 1 条（Vue、Solid、Svelte）和第 2 条（Web Components）都做了，结果见后面两节；第 3 条没有做，也不再需要。

1. **每个框架写一个原生渲染器**，建在对应的 `@ui-sdk/*` 包上。模型写的标记、系统提示词、组件目录都不用变，宿主组件可以直接传框架自己的组件。代价是每个框架重写上表第三行，而且需要一套不依赖框架的一致性测试（同一段标记，各渲染器产出相同的 DOM），否则几个渲染器会慢慢走样。
2. **写一个 Web Components 渲染器** `<intelligent-ui>`，建在 `@ui-sdk/web` 上，一次实现到处可用。问题在于它的元素结构和 React 版不同，由 React 文档生成的组件目录和提示词示例不能直接用，要么另生成一份，要么在渲染器里做转换；宿主组件也只能以自定义元素的形式传入。
3. **把现有 React 渲染器包成自定义元素。** 最省事，任何框架今天就能用；代价是页面要带上 React 和 react-dom，宿主组件同样受限。

**倾向。** 先做第 1 条里的 Vue：组件名一致，目录和提示词原样复用，模型写出的标记在各框架下完全相同，这一点是整个方案最值得守住的不变量。动手前先把样式表和预置组件里与框架无关的部分（数值格式化、图表的几何计算）挪到共享的位置，再用一致性测试约束两个渲染器。如果有人现在就要在非 React 页面里用，第 3 条可以先顶上。

来源：npm 包 `@ui-sdk/vue`、`@ui-sdk/svelte`、`@ui-sdk/solid`、`@ui-sdk/web` 0.1.0-beta.13 的 `package.json`、导出文件和包内 `docs/`。

### Vue 渲染器

按上面的倾向做了：`@open-intelligent-ui/vue`，建在 `@ui-sdk/vue` 上。

**先把共用的部分挪出来。** 原来 React 包里约 3500 行，其中绝大部分其实不取决于框架：属性和指令怎么解释、原语和预置组件画成什么、图表的几何、数字格式。这些现在在 `packages/core/src/renderer`（约 3300 行），样式表在 `packages/core/styles`。挪完之后两个框架包各剩约一千行：

| 部分 | 手写代码量 |
| --- | --- |
| `packages/core/src/renderer`：共用的渲染层 | 约 3300 行 |
| `packages/react/src` | 约 900 行 |
| `packages/vue/src` | 约 1100 行 |

挪动前后，用仓库里的 53 个示例各渲染一遍 React 的输出，HTML 逐字节相同。

**一致性测试。** `packages/vue/test/conformance.test.ts` 把这 53 个示例（六个演示、提示词里的全部示例、文档和 skill 里的 `iui` 代码块）分别交给两个渲染器，比较归一化后的 DOM 和报出的警告，要求完全相同。另外在桌面版 Chrome 里对六个演示做了同样的事，比较每个元素的位置、尺寸、颜色和字号，并在两边执行同一串操作（滑块、分段控件、表格排序、下拉选择、对话框、移动卡片等 30 步）后再比，结果一致。

**做的过程中遇到的差异**，都是调研时没预料到的：

| 差异 | 处理 |
| --- | --- |
| Vue 把 `onKeyDown` 读成事件 `key-down`，DOM 事件必须写成 `onKeydown` | 每个框架一份命名规则（`PropsDialect`） |
| 标记里的 `on:change` 按 React 的意思是“每次编辑”，DOM 的 `change` 是“提交时” | Vue 里原生元素的 `change` 落到 `input` 事件 |
| React 的部件把一个值传给函数子节点；Vue 的部件把 `{ state }` 传给插槽，而且 `state` 是只能按字段读取的代理，复制它会得到空对象 | `let:` 在 Vue 里按字段惰性读取（`lazyRecord`） |
| `lucide-react` 有按名字懒加载的入口，`@lucide/vue` 没有 | 生成一张图标名到单个文件的表，自己画同样的 `<svg>` |
| Vue 的宿主组件习惯用 `update:value` 而不是 `onValueChange` | `bind:value` 在 Vue 里两个都监听 |
| 组件没声明的属性，Vue 会在根元素上按 property 赋值，`outerHTML`、`hostname` 因此可以被标记利用；`onVnodeMounted` 一类钩子能拿到虚拟节点；按 attribute 设置的 `onclick` 字符串是内联事件处理器 | 这类名字只按 attribute 设置，钩子和 `on` 开头的字符串一律丢弃；见架构文档的安全模型 |

最后一行是安全问题，是在对照 React 逐项检查 Vue 的属性通道时发现的，一致性测试本身发现不了它。合并前的代码评审又在共用层里指出了几处：被禁的属性名换成大写、或者改用 `bind:` 绑定，就能绕过检查。这些在两个渲染器里都存在，已经一并修掉并补了测试。换下一个框架时，同样需要单独过一遍“这个框架会把属性名变成什么”。

**没有做的。** 没有在真实的 Vue 应用或 Nuxt 里用过；服务端用 `renderToString` 能输出 HTML，但水合（hydration）没有测过。

### Solid、Svelte 和 Web Components 渲染器

Vue 之后把 UI SDK 支持的其余三个也做了：`@open-intelligent-ui/solid`、`@open-intelligent-ui/svelte`、`@open-intelligent-ui/web`。模型写的标记、系统提示词、组件目录都没有变。演示站加了一个渲染器开关，同一条回复可以换五个渲染器来画。

| 部分 | 手写代码量 |
| --- | --- |
| `packages/core/src/renderer`：共用的渲染层 | 约 3500 行 |
| `packages/react/src` | 约 1000 行 |
| `packages/vue/src` | 约 1200 行 |
| `packages/svelte/src` | 约 1900 行 |
| `packages/solid/src` | 约 2300 行 |
| `packages/web/src` | 约 3600 行 |

后三个比 Vue 的大，多出来的都是“把一棵每次重新算出来的树对到已有的 DOM 上”这件事。React 和 Vue 有虚拟 DOM，这件事由框架做；Solid 的组件只运行一次，Svelte 只能通过组件模板创建元素，不用框架时更是什么都没有，所以这三个渲染器各自带了一部分对账的代码，Web Components 那个带的是完整的一套。

**做的过程中遇到的差异：**

| 差异 | 处理 |
| --- | --- |
| Solid 没有虚拟 DOM，而标记在每次状态变化后都重新求值成一棵树 | 渲染器按 key 把新树对到已有的元素上，元素只创建一次，焦点、输入到一半的文字和组件自己的状态不丢 |
| Solid 的 `createUniqueId()` 和 Svelte 的 `$props.id()` 按页面上各自那一份运行时计数，有第二份运行时或另一个渲染器时会给出相同的 id，一条回复的样式就会套到另一条上 | 五个渲染器都在页面范围内登记 id（`claimId`） |
| Svelte 的库按惯例发布 `.svelte` 源文件，由使用方编译 | 用 `svelte-package` 打包；使用方需要 Svelte 的 Vite 插件或 SvelteKit |
| 把属性原样展开到元素上的组件，会让元素把 `STYLE` 读成样式，而检查只在 `style` 这个名字下做 | 共用层里组件的 `style` 只认这一种写法，对五个渲染器都生效 |
| `@ui-sdk/svelte` 画出的 DOM 和 React 版有两处不同：部件之间可能多一个空格文本节点；`Slider`、`NumberInput` 的隐藏输入框位置不同，`Select` 收起时列表仍留在页面里 | 一致性测试先还原这两处再比，并把依赖这一步的示例写死在测试里 |
| `@ui-sdk/web` 是自定义元素，结构和 React 版不同，367 个组件名里有 14 个没有对应的元素 | 调研时担心的“目录和提示词不能直接用”没有发生：生成一张组件名到元素的表，在渲染器里加一层适配，目录和提示词原样复用 |
| 有些自定义元素只在接入页面时读一次自己的子节点，流式期间子节点还没到齐 | 共用层告诉渲染器组件的结束标签到了没有，这类部件到齐后重画一次，流式结束时和一次性画出来的结果相同 |
| 自定义元素得不到样式表和浏览器给 `<label>`、`<button>`、`<table>` 的默认样子 | 另加约 130 行 CSS 补回来 |
| `@ui-sdk/web` 的 `Pagination` 页码是按钮，不是链接 | `getHref` 在那里不起作用，包的 README 里写明 |

**对照检查时在共用层里发现的问题。** 和做 Vue 时一样，逐项过“这个框架会把属性名变成什么”又找出了几处，这次都在共用层，所以对已有的渲染器同样成立：

- 回复可以用 `form` 属性把自己的控件挂到宿主页面的表单上，甚至提交它。五个渲染器都受影响。
- `Pagination` 的 `getHref` 返回的地址没有检查，`javascript:` 地址在 Vue、Solid、Svelte 里会成为可点击的链接（React 自己会拦）。
- `open(url)` 动作没有经过宿主的 `allowUrl`。
- `FileInputDropzone` 的 `target="document"` 和 `pasteTarget` 会让回复里的拖放区接走读者拖到、粘贴到宿主页面上的文件。这两个选项是 UI SDK 的核心读的，五个渲染器都受影响。
- 动作在 `morph` 的过渡里执行时，事件已经派发完，`$value` 和 `$event` 读到的是空的。
- 流式期间后来才声明的状态不会触发 `onStateChange`；表格里 id 重复的行、图表里写了两次的字段会得到相同的 key，排序后 React 会把一行画两次；加载失败的图片换了地址也不再重试。

这些都修了并补了测试，前四条是安全问题，见架构文档的安全模型。npm 上的 0.2.0（React 和 Vue）带着这些问题，0.3.0 起修复。

**验证。** 每个渲染器都有和 React 的一致性测试（见架构文档“测试守着什么”）。在桌面版 Chrome 里，把演示站切换到每个渲染器，和 React 对比六个演示：Solid 和 Svelte 逐元素比较位置、尺寸、颜色和字号；Web Components 的元素结构不同，比的是截图。再执行同一串 36 步操作，每一步之后的状态都和 React 相同。另用一组攻击标记检查没有脚本执行、没有外部请求。另外各写了一个仓库之外的应用，从打好的 tarball 安装，通过严格模式的类型检查并在生产构建下运行。

**没有做的。** 这三个渲染器都没有在真实的应用里用过。服务端渲染：Solid 渲染器在服务端什么都不输出，Svelte 能输出 HTML 但水合没有测过，Web Components 渲染器只在浏览器里工作。目测只在桌面版 Chrome 里做过。

## 怎么保证模型写对

调研时间：2026-11-25。

三个方案的做法是同一个模式：提示词由“实际存在的东西”生成，输出按它校验，错误发回给模型重写。

| | 提示词 | 校验 | 校验不过时 |
| --- | --- | --- | --- |
| OpenUI | 由组件库的 schema 生成 | 解析器按 schema 校验每个组件，错误带代码；流式期间先扣住，流结束才报 | 把错误交回模型再写一次。官方发布了一份可靠性基准 |
| A2UI | 由组件目录生成，附带经过校验的少样本示例 | 流式修补器先补全半截 JSON，再按目录校验消息 | 结构化的错误（`A2uiError`）回到智能体，重试次数有上限（示例里是 2 次）；用 Pass@1、Pass@2 做评测 |
| 本方案 | 由组件库、设计和工具生成；提示词里的每个示例都由测试渲染 | 解析器诊断、注册组件的严格属性，加一个检查器 `checkMarkup` | `repairMessage` 发回模型，最多两轮；其间渲染器照常画出写对的部分 |

不同之处在于要检查的东西。目录式的格式校验的是一棵由已知组件构成的树，对着 schema 查就够了。IUI 标记还有表达式、状态和事件处理，所以检查器要跟着名字走过作用域，要分清读和写，要知道哪些函数和方法是语言有的。只靠 schema 查不出 `setCount(count + 1)` 或者写入派生值这类错。

这次做了什么（`packages/core/src/check`）：

- **不需要浏览器的检查器。** 之前所有检查都发生在渲染时，而且有几类错误渲染出来不报任何问题：`{open && <card>…</card>}` 被当作文字，`<text bold>` 的属性被忽略，`on:click="…"` 没有反应，`setCount(…)` 要等用户按了才失败。现在都在展示之前报出，带行号和改法。
- **流式期间少报。** 能复现的“写对了却有警告”只有一种：名字或 `<define>` 在流里先被用到、后被声明。现在流结束时仍然缺失才报。
- **提示词点名常见错误。** 语言指南末尾列出会让回复坏掉的写法，测试保证其中每个例子都被检查器抓到。
- **演示站接上了它。** 标记面板按行列出检查结果；实时模式下有错误的回复会发回模型，最多两轮。

测量结果：一个较强的模型按默认提示词写了 32 份回复，渲染全部没有警告；检查器在其中发现一处潜在错误（通过 `<derive>` 选出的对象来改状态），这种写法现在是支持的。全部十一个演示、文档和提示词里的每个例子，在五个渲染器上整段和流式渲染都没有警告。

来源：<https://www.openui.com/>，<https://www.openui.com/llms.txt>，<https://a2ui.org/>。

## 没有验证的部分

- **只在一个模型上测量过。** 上一节的 32 份回复来自同一个较强的模型。环境里没有 DeepSeek、OpenAI 等的密钥，所以更小、更便宜的模型写得怎么样、修复之后的通过率是多少，没有数据；在演示站里见到的 Events 警告也没能原样复现。演示站的 Live 模式可以接任意 OpenAI 兼容端点，SSE 客户端和修复循环只对着假端点测过。
- **token 成本没有量过。** 默认系统提示词约 3.4 万字符。标记比 JSON 省多少、比 OpenUI Lang 多多少，没有做基准。
- **OpenAI 的工程文章公开了格式（Markdown、JSX、JavaScript）和原语粒度，以及编译器、运行时、沙箱和原生渲染器。** 分享对话里看到的具体标签名、属性写法、`{#each}` 和编译产物细节，文章没有逐条确认，文中仍标为观察。
- **React 之外的四个渲染器是新的。** 它们和 React 的一致性由测试和 Chrome 里的对比守着，但都没有在真实的应用里用过，服务端渲染后的水合也没有测过。见“[其他框架](#其他框架)”。
- **UI SDK 是 beta。** 以上结论对应 0.1.0-beta.13。
- **浏览器。** 目测检查只在桌面版 Chrome 里做过；`morph` 依赖 View Transitions API，不支持的浏览器会直接切换。
