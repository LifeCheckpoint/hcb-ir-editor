# Agent 工作说明

这个仓库给 Agent 提供了一个不依赖 UI 自动化的编辑入口：

```bash
node bin/hcb.cjs --help
```

开始改剧情前，先读：

- [skills/hcb-ir-editor/SKILL.md](skills/hcb-ir-editor/SKILL.md)
- [skills/hcb-ir-editor/references/patch.md](skills/hcb-ir-editor/references/patch.md)

推荐流程：

```text
hcb outline → hcb scene → hcb apply --dry-run → hcb apply → hcb render → 查看 PNG
```

不要通过鼠标点击、截图坐标或直接改 `.hcbproj` 的 `story` 之外字段来编辑剧情。  
`apply` 是唯一写入口；它使用临时文件 + rename，失败不会改项目。  
`render` 输出 PNG，但图片查看使用宿主已有工具，不要新增图片工具。
