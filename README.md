# 考研每日一题

[DeepSeek Harness](https://www.deepseek.com/zh/harness/) 的开源考研练习插件。**每科每天一道题**，从自己的题库抽题，或让 AI 出题。答错的题会进入错题本，到期后出现在「今日复习」。

[在线试做](https://scienmicroit.github.io/Daily-Question/#try) · [观看演示](https://scienmicroit.github.io/Daily-Question/assets/demo.mp4) · [安装指南](#安装) · [使用手册](https://github.com/Scienmicroit/Daily-Question/blob/main/docs/guide.md) · [下载插件](https://github.com/Scienmicroit/Daily-Question/releases/latest)

[![从选择答案、查看解析和本题追问，到打开错题本与学习统计的操作演示](https://scienmicroit.github.io/Daily-Question/assets/demo.gif)](https://scienmicroit.github.io/Daily-Question/)

上方录屏使用插件前端和示例数据。无需安装即可在[产品官网](https://scienmicroit.github.io/Daily-Question/)试做三道样题。网页中的追问回复为预设内容，不调用模型，也不保存作答。

## 一道题可以怎么练

| 你的目标 | 在插件里怎么做 |
| --- | --- |
| 跟着自己的复习进度练 | 按科目设置题型和练习范围。可添加计算机 408 等自定义科目，导入大纲与历年真题作为出题参考。 |
| 看懂一道数学题 | 提交答案，查看带公式的逐步解析。点击「本题追问」，直接询问卡住的那一步。每道题的对话单独保留。 |
| 找回上周做错的题 | 在「错题本」按关键词、题型和掌握状态查找。按期连续答对三次后，题目会自动移出错题本，作答历史仍然保留。 |
| 整理考前复习卷 | 在「设置 → 题目导出」中选择科目、收藏或错题，设置答案位置和留白，导出 PDF 或 Markdown。 |
| 安排下一轮复习 | 查看分科正确率、待复习题数和连续练习天数。可为目标年份开启考试倒计时。 |

## 安装

需要已安装的 DeepSeek Harness（DSH），宿主需支持 Connection Fetch 路由接口，Node.js 版本需为 **20.3.0 或以上**。

### 桌面端

1. 打开 DeepSeek Harness 的「插件」页面，选择添加插件。
2. 粘贴 [npm 包名](https://www.npmjs.com/package/daily-question) `daily-question` 并确认安装。也可在 [GitHub Releases](https://github.com/Scienmicroit/Daily-Question/releases/latest) 下载 `.tgz` 附件，填写文件的本地绝对路径。
3. 刷新客户端或重启宿主，在左侧栏打开「考研每日一题」。

### Web 端

在运行 Web 宿主的环境中启用 pnpm，执行以下命令。

```bash
dsh plugin --profile web add daily-question
```

如果使用自定义配置，请将 `web` 替换为对应的 profile。桌面端的 `desktop` 配置由应用管理。升级、卸载与源码安装见[安装手册](https://github.com/Scienmicroit/Daily-Question/blob/main/docs/guide.md#安装)。

## 第一次练习

1. **选科目。** 在「设置 → 科目管理」启用数学一、数学二、数学三或思想政治理论。也可以添加自定义科目。
2. **选来源并保存。** 「在线出题」使用宿主默认模型。「题库出题」从已导入的题库抽取。「自动」优先使用题库，缺题时再在线出题。
3. **开始作答。** 打开「今日题目」，首次点击「开始出题」。首次成功后，以后打开插件或页面跨过零点时会安排当天的题。
4. **查看解析。** 选择题选好后点击「提交答案」。主观题先自行作答，再查看解析并判定对错。想换一种解法时可以点击「本题追问」。

### 不配置模型也能试试

将以下示例保存为 UTF-8 编码的 `练习.md`，在「设置 → 题库管理」选择「本地解析 Markdown」，指定数学一，核对预览后确认入库。把对应科目的来源改成「题库出题」并保存。

```markdown
## 第 1 题
直线 $y=x$ 与抛物线 $y=x^2$ 围成的区域面积是多少？

A. $1/2$
B. $1/3$
C. $1/6$
D. $1/4$

答案：C
解析：两条曲线在 $x=0$ 和 $x=1$ 处相交，面积为 $\int_0^1(x-x^2)\,dx=1/6$。
知识点：定积分的应用
难度：2
```

## 界面截图

点击图片查看大图。截图中的题目、对话与统计均为演示数据。

| 今日题目 | 解析与追问 |
| --- | --- |
| [![数学一单选题与考试倒计时](https://scienmicroit.github.io/Daily-Question/assets/practice.png)](https://scienmicroit.github.io/Daily-Question/assets/practice.png) | [![对照积分公式，追问上下边界的取法](https://scienmicroit.github.io/Daily-Question/assets/explain.png)](https://scienmicroit.github.io/Daily-Question/assets/explain.png) |
| **错题本** | **学习统计** |
| [![错题列表与复习日期](https://scienmicroit.github.io/Daily-Question/assets/review.png)](https://scienmicroit.github.io/Daily-Question/assets/review.png) | [![近七天作答趋势与分科正确率](https://scienmicroit.github.io/Daily-Question/assets/stats.png)](https://scienmicroit.github.io/Daily-Question/assets/stats.png) |

## 使用前须知

- **答案核验。** 在线命题后，模型在看不到原答案的情况下独立解题并比对结果。通过复核仍可能有误，存疑时请核对教材。导入的参考答案默认待核验。
- **数据和费用。** 学习记录保存在本机，换设备前请在「设置 → 备份与恢复」导出备份。本地解析 Markdown 无需模型。在线出题、追问、答案修订和模型识别会将相关内容发给配置的模型服务，可能产生费用。
- **文件与环境。** 扫描 PDF 识别需要支持图片的模型。导出 PDF 需要在宿主环境安装 Playwright Chromium。详见[题库导入](https://github.com/Scienmicroit/Daily-Question/blob/main/docs/guide.md#导入题库)、[导出设置](https://github.com/Scienmicroit/Daily-Question/blob/main/docs/guide.md#题目导出)和[已知限制](https://github.com/Scienmicroit/Daily-Question/blob/main/docs/guide.md#已知限制)。

## 开发与反馈

当前版本为 **3.0.5**。本地开发使用 `npm ci` 安装依赖，修改 `ui/` 后运行 `npm run build:client`，再运行 `npm test` 验证。

[开发与验证](https://github.com/Scienmicroit/Daily-Question/blob/main/docs/guide.md#开发与验证) · [更新记录](https://github.com/Scienmicroit/Daily-Question/blob/main/CHANGELOG.md) · [反馈问题](https://github.com/Scienmicroit/Daily-Question/issues)

插件代码采用 [MIT 许可](LICENSE)。随包 [MathJax](vendor/mathjax/LICENSE) 使用 Apache 2.0，界面字体[霞鹜文楷](vendor/lxgw-wenkai/OFL.txt)使用 SIL OFL 1.1。
