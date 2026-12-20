# 医疗器械工作台 · MedDevice Workbench

在 DeepSeek Harness（DSH）里查阅医疗器械法规，管理个人和企业资料，整理从调研、研发、验证到临床、注册、生产质量和上市后的项目记录。

## 安装

在 macOS 上安装 DeepSeek Harness 和 Python 3.9 或更高版本。Python 自带的 SQLite 需要支持 FTS5 trigram、JSON 和 RETURNING。使用独立 Node.js 环境时需要 Node.js 22.13 或更高版本。

- **DSH 桌面版** 在插件管理中搜索并安装 `dsh-meddevice-workbench`。使用旧版插件时先移除旧插件，保留本机数据目录。
- **DSH Web 版** 在终端运行以下命令，打开后在左侧选择「医疗器械工作台」。

~~~sh
dsh plugin --profile web add dsh-meddevice-workbench
dsh web --host 127.0.0.1 --port 0
~~~

## 开始使用

1. 「法规动态」按中国 NMPA、美国 FDA、欧盟分别查看官方目录和日、周、月速览。工作台运行期间默认每天 8 点检查更新，也可以在「知识库」中手动检查。官方目录受各来源可访问性和历史收录范围影响，适用版本请核对官网原文。
2. 打开「知识库」，在个人资料或企业资料下选择文件夹。共享盘需要先在本机挂载。工作台每分钟检查文件变化。删除新增目录会清除本机索引、阅读稿和关联引用，保留原文件。
3. 在阶段页面选择适用市场和资料来源。「全部市场」也能检索未标注市场的文件。点击文件名用 DSH 右侧栏预览原件，点击「详情」调整分类或关联项目。
4. 「AI 自动分类」由用户按目录启动。使用 DSH 时会将文件名和每份最多 600 字的正文摘录发送给所选模型提供方。独立网页使用本机 Ollama。批次结果自动保存，已手动分类的文件会跳过。
5. 「模板」支持直接填写、保存草稿和导出。「项目」可关联文件、需求及工作清单。

## 本机数据

新安装默认将索引和工作记录保存在 `~/Library/Application Support/MedDeviceWorkbench/`，实际位置见「知识库」页底部。可通过 `MEDDEVICE_DATA` 指定独立数据目录。公共目录随包提供官方链接和分类元数据，个人和企业资料来自用户选择的目录。可选安装 Poppler 的 pdftotext 和 LibreOffice 来提取 PDF 与旧版 Office 文档正文。

## 从源码启动独立网页

~~~sh
git clone https://github.com/huiikeung/meddevice-workbench.git
cd meddevice-workbench
npm ci
npm run build
npm start
~~~

在浏览器中打开 [本机工作台](http://127.0.0.1:4386/)。网页版在新标签页中显示 PDF、图片及文本，Office 文件通过 macOS 默认应用打开。

界面参考 [adong-media-desk](https://github.com/adongwanai/adong-media-desk)。授权和原作者署名见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。
