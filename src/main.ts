import { Notice, Plugin, TFile } from "obsidian";
import { classifyFile, scanVaultForUncategorizedFiles } from "./rule-engine";
import { CategorizerSettings } from "./types";
import { CategorizerSettingTab } from "./settings";

const DEFAULT_SETTINGS: CategorizerSettings = {
    enabled: true,
    moveOnCreate: true,
    scanOnStartup: true,
    logToConsole: true,
    rules: [],
    wereadCategoryMap: {
        "文学-外国文学": "书架/小说及文学",
        "精品小说-社会小说": "书架/小说及文学",
        "精品小说-治愈小说": "书架/小说及文学",
        "精品小说-悬疑小说": "书架/小说及文学",
        "精品小说-科幻小说": "书架/小说及文学",
        "童书-儿童文学": "书架/小说及文学",
        "文学-散文杂著": "书架/小说及文学",
        "文学-古典文学": "书架/小说及文学",
        "心理-心理学研究": "书架/心理学精神分析学",
        "心理-社会心理学": "书架/心理学精神分析学",
        "心理-亲密关系": "书架/心理学精神分析学",
        "心理-认知与行为": "书架/心理学精神分析学",
        "心理-心理学应用": "书架/心理学精神分析学",
        "哲学宗教-东方哲学": "书架/哲学哲学史",
        "哲学宗教-西方哲学": "书架/哲学哲学史",
        "哲学宗教-美学": "书架/哲学哲学史",
        "哲学宗教-宗教": "书架/哲学哲学史",
        "政治军事-政治": "书架/哲学哲学史",
        "社会文化-社科": "书架/社会科学",
        "社会文化-文化": "书架/社会科学",
        "社会文化-社会": "书架/社会科学",
        "历史-历史地理": "书架/哲学哲学史",
        "经济理财-财经": "书架/社会科学",
        "个人成长-认知思维": "书架/心理学精神分析学",
        "个人成长-沟通表达": "书架/心理学精神分析学",
        "个人成长-情绪心灵": "书架/心理学精神分析学",
    },
};

export default class AutoWereadCategorizerPlugin extends Plugin {
    settings: CategorizerSettings;
    private processingPaths = new Set<string>();

    async onload() {
        await this.loadSettings();
        this.addSettingTab(new CategorizerSettingTab(this.app, this));

        this.registerEvent(this.app.vault.on("create", (file) => {
            if (file instanceof TFile && file.extension === "md") {
                void this.handleFile(file);
            }
        }));

        this.registerEvent(this.app.vault.on("modify", (file) => {
            if (file instanceof TFile && file.extension === "md") {
                void this.handleFile(file);
            }
        }));

        this.addCommand({
            id: "scan-book-notes",
            name: "扫描并分类书籍笔记",
            callback: async () => {
                await this.runScan();
            },
        });

        this.addCommand({
            id: "classify-current-file",
            name: "分类当前文件",
            callback: async () => {
                const file = this.app.workspace.getActiveFile();
                if (file) {
                    await this.handleFile(file);
                }
            },
        });

        if (this.settings.scanOnStartup) {
            await this.runScan();
        }
    }

    async loadSettings() {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    async runScan() {
        const files = await scanVaultForUncategorizedFiles(this.app, this.settings);
        let movedCount = 0;

        for (const file of files) {
            const result = await this.handleFile(file);
            if (result.moved) {
                movedCount += 1;
            }
        }

        new Notice(`扫描完成，已移动 ${movedCount} 个文件`);
    }

    async handleFile(file: TFile): Promise<{ moved: boolean; newPath?: string }> {
        if (!this.settings.enabled || !this.settings.moveOnCreate) {
            return { moved: false };
        }

        if (file.extension !== "md") {
            return { moved: false };
        }

        if (this.processingPaths.has(file.path)) {
            return { moved: false };
        }

        this.processingPaths.add(file.path);

        try {
            const result = await classifyFile(this.app, file, this.settings);
            if (result.moved && result.newPath) {
                this.processingPaths.add(result.newPath);
            }
            return result;
        } finally {
            this.processingPaths.delete(file.path);
        }
    }
}
