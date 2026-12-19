<div align="center">
<img src="assets/Before.svg" width="96" alt="Before">

# Before

**One last check.** 在发送、提交、分享之前，再确认一次。

[下载发布版](https://github.com/JHHRR/Before/releases/latest) · [检查范围](#检查范围) · [开发与测试](#开发与测试)
</div>

![Before 工作台](docs/home.png)

Before 是一款离线交付检查工具。材料无需上传，可在同一次检查中放入源稿、导出 PDF 和附件。点击检查项上方的筛选器区分问题、复核、通过和未检查。所有处理均生成新副本。

## 快速开始

- **macOS 13+**　下载 macOS ZIP 并解压。通用二进制支持 Apple Silicon 与 Intel，仅有本地临时签名，未经 Apple 公证。系统若拦截，可使用 Web 版或自行编译。
- **Windows、Linux、Mac**　解压 Web ZIP，保留目录结构，用近期 Chrome 或 Edge 打开 index.html。无需服务端或账号。窄屏提供折叠导航，移动设备本地 HTML 支持因浏览器而异。
- 从工作台拖入材料，或用 ⌘O / Ctrl+O 选择文件。快速检查会直接运行。若要核对附件或打印参数，先选左侧场景再添加文件。单次最多 20 个文件，每个 48 MiB，总计 120 MiB。

## 检查范围

| 场景 | v1.2.0 能力与边界 |
| --- | --- |
| 发送文件 | DOCX 正文批注、修订、占位词，XLSX 隐藏表、隐藏行列、批注、单元格错误与占位文字（内联和共享字符串），Office 作者属性。DOCX、PPTX、TXT、MD 可指定 PDF 比对源稿段落，Office 文件另比对修改时间。纯文本支持 TXT、CSV、MD 至 2 MiB。 |
| 提交材料 | 自行输入文件名关键词、单份大小和必需材料，按名称包含匹配，另存改名副本。没有 OCR 或自动解读通知。 |
| 上台汇报 | PPTX 页序、隐藏页、备注、外链、部分字体和均摊时长。仍需现场试播。 |
| 发送邮件 | 单个邮箱格式、正文附件提示、历史引用及文件名清单。不访问邮箱。 |
| 分享图片 | JPEG EXIF 与 GPS 指针、画框遮挡、重新绘制 PNG。也能编辑 PNG 和 WebP，仅导出静态图，不自动识别人脸或二维码。 |
| 上传项目 | ZIP 目录、常见配置和缓存文件名、小型 README 的绝对路径。可勾选排除文件，预览差异后重建并核对目录（最多 1200 个文件）。无代码执行，不检测仓库历史或全部凭据。 |
| 打印文件 | PDF 页数、尺寸变化、注释、缺失内容流、单双面纸张数和费用。逐页预览并标明双面位置。字体与图像可能与实际输出不同。 |
| 参加会议 | 扬声器测试音、麦克风电平、摄像头预览和共享清单。设备接口依赖浏览器和系统授权。 |
| 公开发布 | 文案中的部分行程与联系方式提示，复用图片工具。未进行语义分析。 |

![检查报告](docs/report.png)

### 表格交付

XLSX 通过工作簿关系定位工作表，按工作表名和单元格地址显示疑似占位文字与错误值，例如「数据!B7」。隐藏的行列可能来自筛选，请按实际情况复核。最多读取 15 万个单元格，不执行公式，仅检查文件保存的值。不会自动取消隐藏或删除数据。

## 如何比对源稿与 PDF

在工作台一次选中源文件和 PDF，例如 report.docx 和 report.pdf。文件名相同时自动配对。名称不同或有多个同名候选时，在「源稿与导出件」中按文件大小与材料序号指定 PDF，或跳过单份源稿。若目标文件无法读取，报告会标为未检查，不会改用其他文件。工具会忽略大小写、空白和部分字符宽度差异，从 PDF 中查找每个不短于 10 个字符的源段落。报告显示匹配比例与最多五个未匹配片段。请打开逐页预览核对。此检查不能确认图片、顺序、重复次数、PDF 新增内容或版式是否一致。

仅提取前 120 页、不超过 60 万个非空白字符的可读文本，源段落超过 3000 个时跳过比对。没有 OCR。扫描页、缺少字体映射和特殊布局都可能产生漏报或误报。字符计数含页眉页脚。

## 隐私与限制

- 离线规则运行，无外部模型、遥测或自动发送。文件与最多 30 条检查记录仅在窗口会话内使用。检查报告可能包含个人信息、文件路径及文字片段，请妥善保管。
- 作者副本只移除 docProps/core.xml 中的 creator 和 lastModifiedBy，复查两项后允许下载。批注、署名、修订及其他自定义属性仍可能存在。重新打包可能影响签名。请保留原件，用原软件核对副本。
- 仅处理可信材料。ZIP 与 Office 最多 4000 项、声明解压体积 128 MiB，单个解析 XML 至 12 MiB。复杂文件可能导致等待，取消在文件间生效。加密或解析失败会提示未检查。
- 所有结果都是辅助提示，不能证明文档完全无误、无敏感信息或对方能正常打开。

## 开发与测试

运行时依赖已随仓库提供。直接打开 index.html 即可调试。engine.js 负责本地检查，ui.js 管理会话和交互，mac/Before.swift 提供 AppKit 与 WKWebView 外壳。

在安装 Xcode 命令行工具的 Mac 上运行 ./build.sh 可生成 dist/Before.app、通用 Mac 压缩包、Web 压缩包和 SHA-256 清单。Linux 下运行脚本仅生成 Web 版，需要 zip 和 shasum。

浏览器集成测试使用 Node.js 和 Playwright，材料均在测试内生成。

```sh
npm install --no-save playwright
npx playwright install chromium
node tests/browser.cjs
```

也可将 CHROME 环境变量指向本机 Chrome。测试覆盖九个场景的主要路径、异常材料、导出与窄屏布局，不调用实际摄像头和麦克风。

可选的完整 Office 回归测试会使用 Python 库生成合成文件，以浏览器导出副本，再通过独立解析器核对核心属性、批注、演讲备注和表格内容。生成文件只保存在 work/。

```sh
python3 -m pip install python-docx==1.2.0 python-pptx==1.0.2 openpyxl==3.1.5
python3 tests/office.py
OFFICE_FIXTURES=1 node tests/browser.cjs
python3 tests/office.py --verify
```

PDF.js 5.6.205 离线包由 tools/bundle-pdf.cjs 根据 pdfjs-dist 的 legacy 构建生成。仅将模块封装为可从本地 HTML 加载的脚本，不依赖远程服务。

## License

Apache-2.0。第三方依赖保留各自许可，见 vendor/ 下 JSZip、pdf-lib、PDF.js 的许可和 assets/Lucide-LICENSE。
