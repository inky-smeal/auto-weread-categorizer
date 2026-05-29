import { App, ButtonComponent, PluginSettingTab, Setting } from "obsidian";
import AutoWereadCategorizerPlugin from "./main";

export class CategorizerSettingTab extends PluginSettingTab {
    plugin: AutoWereadCategorizerPlugin;

    constructor(app: App, plugin: AutoWereadCategorizerPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();

        new Setting(containerEl)
            .setName("启用自动分类")
            .setDesc("监听新生成的笔记并自动归档")
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.enabled)
                .onChange(async (value) => {
                    this.plugin.settings.enabled = value;
                    await this.plugin.saveSettings();
                })
            );

        new Setting(containerEl)
            .setName("新建文件时自动分类")
            .setDesc("同步生成笔记后立即整理到目标目录")
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.moveOnCreate)
                .onChange(async (value) => {
                    this.plugin.settings.moveOnCreate = value;
                    await this.plugin.saveSettings();
                })
            );

        new Setting(containerEl)
            .setName("启动时扫描历史笔记")
            .setDesc("插件启动后扫描已有书籍笔记并尝试分类")
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.scanOnStartup)
                .onChange(async (value) => {
                    this.plugin.settings.scanOnStartup = value;
                    await this.plugin.saveSettings();
                })
            );

        new Setting(containerEl)
            .setName("控制台日志")
            .setDesc("在开发者控制台输出移动日志")
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings.logToConsole)
                .onChange(async (value) => {
                    this.plugin.settings.logToConsole = value;
                    await this.plugin.saveSettings();
                })
            );

        // --- 微信读书分类映射 ---
        containerEl.createEl("h2", { text: "微信读书分类映射" });
        containerEl.createEl("p", {
            text: "微信读书笔记中的「分类」字段将自动映射到对应文件夹。优先级高于下方规则。",
            cls: "setting-item-description",
        });

        const mapContainer = containerEl.createDiv({ cls: "weread-map-container" });
        this.renderWereadMap(mapContainer);

        // 添加新映射
        let newCategory = "";
        let newFolder = "";

        new Setting(containerEl)
            .setName("添加映射")
            .setDesc("微信读书分类名 → 目标文件夹")
            .addText(text => {
                text.setPlaceholder("如：文学-外国文学")
                    .onChange(value => { newCategory = value; });
                return text;
            })
            .addText(text => {
                text.setPlaceholder("如：书架/小说及文学")
                    .onChange(value => { newFolder = value; });
                return text;
            })
            .addButton((button: ButtonComponent) => button
                .setButtonText("添加")
                .setCta()
                .onClick(async () => {
                    const cat = newCategory.trim();
                    const folder = newFolder.trim();
                    if (cat && folder) {
                        this.plugin.settings.wereadCategoryMap[cat] = folder;
                        await this.plugin.saveSettings();
                        this.display();
                    }
                })
            );

        // 批量导入当前打开文件中的分类
        new Setting(containerEl)
            .setName("从当前文件导入")
            .setDesc("打开一篇微信读书笔记，自动读取其分类并添加到映射")
            .addButton((button: ButtonComponent) => button
                .setButtonText("导入当前文件分类")
                .onClick(async () => {
                    const file = this.app.workspace.getActiveFile();
                    if (!file) return;
                    const content = await this.app.vault.cachedRead(file);
                    const match = content.match(/^> - 分类：\s*(.+)$/m);
                    if (match) {
                        const cat = match[1].trim();
                        this.plugin.settings.wereadCategoryMap[cat] = "";
                        await this.plugin.saveSettings();
                        this.display();
                    }
                })
            );

        // --- 自定义规则 ---
        containerEl.createEl("h2", { text: "自定义分类规则" });
        containerEl.createEl("p", {
            text: "以下规则可用于非微信读书笔记，或补充微信读书映射之外的特殊情况。",
            cls: "setting-item-description",
        });

        this.plugin.settings.rules.forEach((rule, index) => {
            const ruleContainer = containerEl.createDiv({ cls: "categorizer-rule-block" });
            ruleContainer.createEl("h3", { text: `规则 ${index + 1}` });

            new Setting(ruleContainer)
                .setName("启用")
                .addToggle(toggle => toggle
                    .setValue(rule.enabled)
                    .onChange(async (value) => {
                        rule.enabled = value;
                        await this.plugin.saveSettings();
                    })
                );

            new Setting(ruleContainer)
                .setName("匹配方式")
                .addDropdown(dropdown => dropdown
                    .addOption("frontmatter", "frontmatter")
                    .addOption("tag", "tag")
                    .addOption("filename", "filename")
                    .addOption("folder", "folder")
                    .addOption("weread-category", "weread-category")
                    .setValue(rule.matchType)
                    .onChange(async (value) => {
                        rule.matchType = value as "frontmatter" | "tag" | "filename" | "folder" | "weread-category";
                        await this.plugin.saveSettings();
                    })
                );

            new Setting(ruleContainer)
                .setName("匹配字段")
                .setDesc("frontmatter 中的字段名，如 category")
                .addText(text => text
                    .setPlaceholder("如：category")
                    .setValue(rule.field ?? "")
                    .onChange(async (value) => {
                        rule.field = value || undefined;
                        await this.plugin.saveSettings();
                    })
                );

            new Setting(ruleContainer)
                .setName("匹配值")
                .setDesc("weread-category 模式填写微信读书分类名，如「文学-外国文学」")
                .addText(text => text
                    .setPlaceholder("如：小说")
                    .setValue(rule.value)
                    .onChange(async (value) => {
                        rule.value = value;
                        await this.plugin.saveSettings();
                    })
                );

            new Setting(ruleContainer)
                .setName("目标目录")
                .addText(text => text
                    .setPlaceholder("如：书架/小说")
                    .setValue(rule.targetFolder)
                    .onChange(async (value) => {
                        rule.targetFolder = value;
                        await this.plugin.saveSettings();
                    })
                );

            new Setting(ruleContainer)
                .setName("优先级")
                .addText(text => text
                    .setValue(String(rule.priority))
                    .onChange(async (value) => {
                        const parsed = Number(value);
                        if (!Number.isNaN(parsed)) {
                            rule.priority = parsed;
                            await this.plugin.saveSettings();
                        }
                    })
                );

            new Setting(ruleContainer)
                .addButton((button: ButtonComponent) => button
                    .setButtonText("删除规则")
                    .setWarning()
                    .onClick(async () => {
                        this.plugin.settings.rules.splice(index, 1);
                        await this.plugin.saveSettings();
                        this.display();
                    })
                );
        });

        new Setting(containerEl)
            .addButton((button: ButtonComponent) => button
                .setButtonText("添加规则")
                .setCta()
                .onClick(async () => {
                    this.plugin.settings.rules.push({
                        id: `rule-${Date.now()}`,
                        enabled: true,
                        matchType: "frontmatter",
                        field: "category",
                        value: "",
                        targetFolder: "",
                        priority: this.plugin.settings.rules.length + 1,
                    });
                    await this.plugin.saveSettings();
                    this.display();
                })
            );
    }

    private renderWereadMap(container: HTMLElement): void {
        const map = this.plugin.settings.wereadCategoryMap;
        const entries = Object.entries(map).sort(([a], [b]) => a.localeCompare(b));

        if (entries.length === 0) {
            container.createEl("p", {
                text: "暂无映射，请添加微信读书分类映射或点击「导入当前文件分类」。",
                cls: "setting-item-description",
            });
            return;
        }

        for (const [category, folder] of entries) {
            let currentFolder = folder;

            new Setting(container)
                .setName(category)
                .setDesc(`当前映射: ${folder || "（未设置）"}`)
                .addText(text => text
                    .setPlaceholder("书架/目标文件夹")
                    .setValue(currentFolder)
                    .onChange(async (value) => {
                        this.plugin.settings.wereadCategoryMap[category] = value;
                        await this.plugin.saveSettings();
                    })
                )
                .addButton((button: ButtonComponent) => button
                    .setButtonText("删除")
                    .setWarning()
                    .onClick(async () => {
                        delete this.plugin.settings.wereadCategoryMap[category];
                        await this.plugin.saveSettings();
                        this.display();
                    })
                );
        }
    }
}
