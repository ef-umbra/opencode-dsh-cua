import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { Plugin, Skill } from "@opencode/plugin"

function resolveSkillLanguage(preference) {
  if (preference === "zh-CN" || preference === "en") return preference
  const locale = Intl.DateTimeFormat().resolvedOptions().locale
  return new Intl.Locale(locale).language === "zh" ? "zh-CN" : "en"
}

export default Plugin.define({
  id: "opencode-dsh-cua",
  async setup(context) {
    const language = resolveSkillLanguage(context.options.skillLanguage)
    const skillFile = new URL(language === "zh-CN" ? "./skills/dsh-cua/SKILL.md" : "./skills/dsh-cua/SKILL.en.md", import.meta.url)
    const markdown = await readFile(skillFile, "utf8")
    const match = /^---\r?\nname: ([^\r\n]+)\r?\ndescription: ([^\r\n]+)\r?\n---\r?\n([\s\S]+)$/.exec(markdown)
    if (!match) throw new Error("dsh-cua SKILL.md 的 frontmatter 格式无效")
    const [, name, description, body] = match
    await context.skill.transform((editor) => {
      editor.add({
        id: Skill.ID.make("dsh-cua"),
        name: Skill.Name.make(name),
        description,
        path: Skill.Info.fields.path.make(fileURLToPath(skillFile)),
        content: body.trim(),
      })
    })
  },
})
