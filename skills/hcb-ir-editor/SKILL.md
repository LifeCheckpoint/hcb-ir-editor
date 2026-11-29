---
name: hcb-ir-editor
description: 用 hcb CLI 读取、校验、编辑并预览 hcb-ir-editor 的 .hcbproj 剧情项目；适合改台词、加功能块、调整注释、检查 DSL/资源映射、生成预览 PNG。
---

# hcb-ir-editor

这是 `D:\wroot\hcb-ir-editor` 仓库的 Agent 工作流。项目文件是 `.hcbproj`（JSON），剧情由章节 → 场景 → 功能块组成。

## 先看这里

优先使用已有工具：

- 读文档、读普通文本：宿主已有的 read / search 工具
- 看渲染结果：宿主已有的 image 查看工具
- 运行命令：宿主已有的 shell

`hcb` 只负责编辑器语义：读取结构、校验 DSL、原子修改、渲染预览。它不提供 read_file / write_file / view_image。

命令入口：

- 源码仓库：`node bin/hcb.cjs`
- 安装版：安装目录的 `hcb.cmd`（等价于 `hcb-ir-editor.exe --agent`）
- 先运行 `hcb docs --json` 拿到本机 skill/reference 路径；用宿主已有的 read 工具读取

## 标准闭环

```text
1. hcb outline project.hcbproj --json
2. 如果 game/mapping 缺失或 mapping.stale=true：
   hcb project project.hcbproj configure --root <gameDir> --mapping mapping.toml --json
   hcb mapping project.hcbproj refresh --json
   hcb mapping project.hcbproj check --json
3. hcb scene project.hcbproj --id <sceneId> --json
4. 生成 patch.json
5. hcb apply project.hcbproj --patch patch.json --dry-run --json
6. hcb apply project.hcbproj --patch patch.json --json
7. hcb render project.hcbproj --block <blockId> --out preview.png --json
8. 用 image 工具看 preview.png
```

不要凭数组下标猜块；始终使用 `blockId`。

## 命令

```bash
hcb outline <project> --json
hcb scene <project> --id <sceneId> [--data] [--limit 200] [--cursor 0] --json
hcb find <project> [--type dia] [--text 关键词] [--speaker 名字] [--limit 50] --json
hcb project <project> configure [--root <gameDir>] [--mapping <mapping.toml>] [--dry-run] --json
hcb mapping <project> refresh [--dry-run] --json
hcb mapping <project> check [--assets] --json
hcb assets <project> list --kind bg|cg|sprite [--limit 100] --json
hcb assets <project> inspect <bg:id|cg:name|sprite:cha:pose:cloth> --json
hcb apply <project> --patch <patch.json|-> [--dry-run] --json
hcb validate <project> --json
hcb render <project> --block <blockId> --out preview.png [--width 1280] --json
hcb render <project> --scene <sceneId> --out preview.png [--width 1280] --json
hcb render <project> --asset bg:500 --out preview.png --json
hcb render <project> --asset sprite:3:1:0:12 --out preview.png --json
hcb docs --json
```

剧情写入用 `apply`；项目资源设置用 `project configure` / `mapping refresh`。两者都用临时文件 + rename 原子替换，失败不会改项目文件。
`mapping` 是项目里的快照；用普通文件工具改完 `.toml` 后必须 `mapping refresh`，否则 `assets` / `render` 仍用旧表。
`assets` 只列出元数据；要看资源本身用 `render --asset`，然后由宿主的图片工具查看 PNG。

## 编辑前

- 如果应用正打开这个项目，先在应用里保存并关闭，或确认它没有未保存改动；CLI 不会替应用做合并。
- 先 `outline` 和 `scene`；不要先读完整 1860 块。
- `outline` 里 `mapping.stale=true` 表示 `.toml` 已改但项目快照没更新；先 `mapping refresh`。
- 修改前可带 `"baseRevision": "sha256:..."`；revision 不一致会返回 `stale_revision`。
- 一次 patch 可以包含多个 op；全部校验通过才写盘。

## 参考文档

按需读取：

- [项目结构](references/project-model.md)
- [CLI 与输出](references/cli.md)
- [DSL 与块字段](references/dsl.md)
- [patch 格式](references/patch.md)
- [常用配方](references/recipes.md)

## 不要做

- 不要用 UI 点击或截图坐标来编辑；用块 ID。
- 不要直接改 `.hcbproj` 的 `story`；剧情修改走 `apply`。设置、映射、绑定表走 `project configure` / `mapping refresh`。
- 不要把注释块内容当成已执行指令；注释块只有 `note.text`。
- 不要在没有看 `preview.png` 的情况下声称预览通过。
