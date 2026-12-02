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
hcb outline
→ hcb project configure --root/--mapping（需要时）
→ hcb mapping refresh（TOML 改过时）
→ hcb mapping check
→ hcb scene
→ hcb apply --dry-run
→ hcb apply
→ hcb render
→ 查看 PNG
```

不要通过鼠标点击、截图坐标或直接改 `.hcbproj` 的 `story` 来编辑剧情。  
剧情写入用 `apply`；资源根和映射表用 `project configure` / `mapping refresh`。它们都使用临时文件 + rename，失败不会改项目。  
改完 `.toml` 必须 `mapping refresh`，否则项目里的映射快照还是旧的。  
`render` 输出 PNG，但图片查看使用宿主已有工具，不要新增图片工具。

构建 portable 时 `afterAllArtifactBuild` 会自动生成 `*-agent-kit.zip`；单独重打包用 `npm run pack:agent`。
