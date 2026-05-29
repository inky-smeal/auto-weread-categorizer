"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => AutoWereadCategorizerPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian2 = require("obsidian");

// src/rule-engine.ts
function normalizeFolder(folder) {
  return folder.replace(/^\/+|\/+$/g, "").trim();
}
function getFrontmatter(file, app) {
  return app.metadataCache.getFileCache(file)?.frontmatter ?? {};
}
function getTagValues(frontmatter) {
  const raw = frontmatter.tags;
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw.split(/[,;\s]+/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}
function normalizePathValue(value) {
  return normalizeFolder(value).toLowerCase();
}
function getFolderCandidates(file) {
  const normalizedPath = normalizeFolder(file.parent?.path ?? "");
  const segments = normalizedPath.split("/").filter(Boolean);
  const folderName = segments[segments.length - 1] ?? "";
  return Array.from(new Set([
    normalizedPath,
    folderName
  ].filter(Boolean)));
}
function isWereadNote(file, app) {
  const fm = getFrontmatter(file, app);
  return fm.doc_type === "weread-highlights-reviews";
}
async function getWereadCategory(file, app) {
  if (!isWereadNote(file, app)) return null;
  const content = await app.vault.cachedRead(file);
  const match = content.match(/^> - 分类：\s*(.+)$/m);
  return match ? match[1].trim() : null;
}
async function matchesRule(file, app, rule, wereadCategory) {
  const frontmatter = getFrontmatter(file, app);
  switch (rule.matchType) {
    case "frontmatter": {
      if (!rule.field) return false;
      const value = frontmatter[rule.field];
      if (Array.isArray(value)) {
        return value.some((item) => String(item).trim() === rule.value.trim());
      }
      return String(value ?? "").trim() === rule.value.trim();
    }
    case "tag": {
      const tags = getTagValues(frontmatter);
      return tags.includes(rule.value.trim());
    }
    case "filename":
      return file.basename.includes(rule.value.trim());
    case "folder": {
      const matchValue = normalizePathValue(rule.value);
      return getFolderCandidates(file).map(normalizePathValue).includes(matchValue);
    }
    case "weread-category": {
      const cat = wereadCategory ?? await getWereadCategory(file, app);
      return cat !== null && cat === rule.value.trim();
    }
    default:
      return false;
  }
}
async function createFolderIfNeeded(app, folderPath) {
  const normalized = normalizeFolder(folderPath);
  if (!normalized) return;
  await app.vault.createFolder(normalized);
}
async function classifyFile(app, file, settings) {
  if (!settings.enabled) {
    return { moved: false };
  }
  const wereadCategory = isWereadNote(file, app) ? await getWereadCategory(file, app) : null;
  if (wereadCategory && settings.wereadCategoryMap[wereadCategory]) {
    const folder = normalizeFolder(settings.wereadCategoryMap[wereadCategory]);
    if (folder) {
      await createFolderIfNeeded(app, folder);
      const targetPath = `${folder}/${file.name}`;
      await app.fileManager.renameFile(file, targetPath);
      if (settings.logToConsole) {
        console.log(`[AutoWereadCategorizer] \u5FAE\u4FE1\u8BFB\u4E66\u5206\u7C7B "${wereadCategory}" -> ${file.path} -> ${targetPath}`);
      }
      return { moved: true, newPath: targetPath };
    }
  }
  const rules = [...settings.rules].filter((rule) => rule.enabled).sort((a, b) => a.priority - b.priority);
  for (const rule of rules) {
    if (!await matchesRule(file, app, rule, wereadCategory)) continue;
    const folder = normalizeFolder(rule.targetFolder);
    if (!folder) continue;
    await createFolderIfNeeded(app, folder);
    const targetPath = `${folder}/${file.name}`;
    await app.fileManager.renameFile(file, targetPath);
    if (settings.logToConsole) {
      console.log(`[AutoWereadCategorizer] moved ${file.path} -> ${targetPath}`);
    }
    return { moved: true, newPath: targetPath };
  }
  return { moved: false };
}
async function scanVaultForUncategorizedFiles(app, settings) {
  const files = app.vault.getMarkdownFiles();
  const targetFolders = settings.rules.filter((rule) => rule.enabled).map((rule) => normalizeFolder(rule.targetFolder));
  const mappedFolders = Object.values(settings.wereadCategoryMap).map(normalizeFolder);
  const allTargets = [...targetFolders, ...mappedFolders];
  const results = [];
  for (const file of files) {
    if (allTargets.some((folder) => file.path.startsWith(`${folder}/`))) {
      continue;
    }
    const wereadCategory = isWereadNote(file, app) ? await getWereadCategory(file, app) : null;
    if (wereadCategory && settings.wereadCategoryMap[wereadCategory]) {
      results.push(file);
      continue;
    }
    let matched = false;
    for (const rule of settings.rules) {
      if (!rule.enabled) continue;
      if (await matchesRule(file, app, rule, wereadCategory)) {
        matched = true;
        break;
      }
    }
    if (matched) {
      results.push(file);
    }
  }
  return results;
}

// src/settings.ts
var import_obsidian = require("obsidian");
var CategorizerSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new import_obsidian.Setting(containerEl).setName("\u542F\u7528\u81EA\u52A8\u5206\u7C7B").setDesc("\u76D1\u542C\u65B0\u751F\u6210\u7684\u7B14\u8BB0\u5E76\u81EA\u52A8\u5F52\u6863").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.enabled).onChange(async (value) => {
        this.plugin.settings.enabled = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u65B0\u5EFA\u6587\u4EF6\u65F6\u81EA\u52A8\u5206\u7C7B").setDesc("\u540C\u6B65\u751F\u6210\u7B14\u8BB0\u540E\u7ACB\u5373\u6574\u7406\u5230\u76EE\u6807\u76EE\u5F55").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.moveOnCreate).onChange(async (value) => {
        this.plugin.settings.moveOnCreate = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u542F\u52A8\u65F6\u626B\u63CF\u5386\u53F2\u7B14\u8BB0").setDesc("\u63D2\u4EF6\u542F\u52A8\u540E\u626B\u63CF\u5DF2\u6709\u4E66\u7C4D\u7B14\u8BB0\u5E76\u5C1D\u8BD5\u5206\u7C7B").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.scanOnStartup).onChange(async (value) => {
        this.plugin.settings.scanOnStartup = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u63A7\u5236\u53F0\u65E5\u5FD7").setDesc("\u5728\u5F00\u53D1\u8005\u63A7\u5236\u53F0\u8F93\u51FA\u79FB\u52A8\u65E5\u5FD7").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.logToConsole).onChange(async (value) => {
        this.plugin.settings.logToConsole = value;
        await this.plugin.saveSettings();
      })
    );
    containerEl.createEl("h2", { text: "\u5FAE\u4FE1\u8BFB\u4E66\u5206\u7C7B\u6620\u5C04" });
    containerEl.createEl("p", {
      text: "\u5FAE\u4FE1\u8BFB\u4E66\u7B14\u8BB0\u4E2D\u7684\u300C\u5206\u7C7B\u300D\u5B57\u6BB5\u5C06\u81EA\u52A8\u6620\u5C04\u5230\u5BF9\u5E94\u6587\u4EF6\u5939\u3002\u4F18\u5148\u7EA7\u9AD8\u4E8E\u4E0B\u65B9\u89C4\u5219\u3002",
      cls: "setting-item-description"
    });
    const mapContainer = containerEl.createDiv({ cls: "weread-map-container" });
    this.renderWereadMap(mapContainer);
    let newCategory = "";
    let newFolder = "";
    new import_obsidian.Setting(containerEl).setName("\u6DFB\u52A0\u6620\u5C04").setDesc("\u5FAE\u4FE1\u8BFB\u4E66\u5206\u7C7B\u540D \u2192 \u76EE\u6807\u6587\u4EF6\u5939").addText((text) => {
      text.setPlaceholder("\u5982\uFF1A\u6587\u5B66-\u5916\u56FD\u6587\u5B66").onChange((value) => {
        newCategory = value;
      });
      return text;
    }).addText((text) => {
      text.setPlaceholder("\u5982\uFF1A\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66").onChange((value) => {
        newFolder = value;
      });
      return text;
    }).addButton(
      (button) => button.setButtonText("\u6DFB\u52A0").setCta().onClick(async () => {
        const cat = newCategory.trim();
        const folder = newFolder.trim();
        if (cat && folder) {
          this.plugin.settings.wereadCategoryMap[cat] = folder;
          await this.plugin.saveSettings();
          this.display();
        }
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u4ECE\u5F53\u524D\u6587\u4EF6\u5BFC\u5165").setDesc("\u6253\u5F00\u4E00\u7BC7\u5FAE\u4FE1\u8BFB\u4E66\u7B14\u8BB0\uFF0C\u81EA\u52A8\u8BFB\u53D6\u5176\u5206\u7C7B\u5E76\u6DFB\u52A0\u5230\u6620\u5C04").addButton(
      (button) => button.setButtonText("\u5BFC\u5165\u5F53\u524D\u6587\u4EF6\u5206\u7C7B").onClick(async () => {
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
    containerEl.createEl("h2", { text: "\u81EA\u5B9A\u4E49\u5206\u7C7B\u89C4\u5219" });
    containerEl.createEl("p", {
      text: "\u4EE5\u4E0B\u89C4\u5219\u53EF\u7528\u4E8E\u975E\u5FAE\u4FE1\u8BFB\u4E66\u7B14\u8BB0\uFF0C\u6216\u8865\u5145\u5FAE\u4FE1\u8BFB\u4E66\u6620\u5C04\u4E4B\u5916\u7684\u7279\u6B8A\u60C5\u51B5\u3002",
      cls: "setting-item-description"
    });
    this.plugin.settings.rules.forEach((rule, index) => {
      const ruleContainer = containerEl.createDiv({ cls: "categorizer-rule-block" });
      ruleContainer.createEl("h3", { text: `\u89C4\u5219 ${index + 1}` });
      new import_obsidian.Setting(ruleContainer).setName("\u542F\u7528").addToggle(
        (toggle) => toggle.setValue(rule.enabled).onChange(async (value) => {
          rule.enabled = value;
          await this.plugin.saveSettings();
        })
      );
      new import_obsidian.Setting(ruleContainer).setName("\u5339\u914D\u65B9\u5F0F").addDropdown(
        (dropdown) => dropdown.addOption("frontmatter", "frontmatter").addOption("tag", "tag").addOption("filename", "filename").addOption("folder", "folder").addOption("weread-category", "weread-category").setValue(rule.matchType).onChange(async (value) => {
          rule.matchType = value;
          await this.plugin.saveSettings();
        })
      );
      new import_obsidian.Setting(ruleContainer).setName("\u5339\u914D\u5B57\u6BB5").setDesc("frontmatter \u4E2D\u7684\u5B57\u6BB5\u540D\uFF0C\u5982 category").addText(
        (text) => text.setPlaceholder("\u5982\uFF1Acategory").setValue(rule.field ?? "").onChange(async (value) => {
          rule.field = value || void 0;
          await this.plugin.saveSettings();
        })
      );
      new import_obsidian.Setting(ruleContainer).setName("\u5339\u914D\u503C").setDesc("weread-category \u6A21\u5F0F\u586B\u5199\u5FAE\u4FE1\u8BFB\u4E66\u5206\u7C7B\u540D\uFF0C\u5982\u300C\u6587\u5B66-\u5916\u56FD\u6587\u5B66\u300D").addText(
        (text) => text.setPlaceholder("\u5982\uFF1A\u5C0F\u8BF4").setValue(rule.value).onChange(async (value) => {
          rule.value = value;
          await this.plugin.saveSettings();
        })
      );
      new import_obsidian.Setting(ruleContainer).setName("\u76EE\u6807\u76EE\u5F55").addText(
        (text) => text.setPlaceholder("\u5982\uFF1A\u4E66\u67B6/\u5C0F\u8BF4").setValue(rule.targetFolder).onChange(async (value) => {
          rule.targetFolder = value;
          await this.plugin.saveSettings();
        })
      );
      new import_obsidian.Setting(ruleContainer).setName("\u4F18\u5148\u7EA7").addText(
        (text) => text.setValue(String(rule.priority)).onChange(async (value) => {
          const parsed = Number(value);
          if (!Number.isNaN(parsed)) {
            rule.priority = parsed;
            await this.plugin.saveSettings();
          }
        })
      );
      new import_obsidian.Setting(ruleContainer).addButton(
        (button) => button.setButtonText("\u5220\u9664\u89C4\u5219").setWarning().onClick(async () => {
          this.plugin.settings.rules.splice(index, 1);
          await this.plugin.saveSettings();
          this.display();
        })
      );
    });
    new import_obsidian.Setting(containerEl).addButton(
      (button) => button.setButtonText("\u6DFB\u52A0\u89C4\u5219").setCta().onClick(async () => {
        this.plugin.settings.rules.push({
          id: `rule-${Date.now()}`,
          enabled: true,
          matchType: "frontmatter",
          field: "category",
          value: "",
          targetFolder: "",
          priority: this.plugin.settings.rules.length + 1
        });
        await this.plugin.saveSettings();
        this.display();
      })
    );
  }
  renderWereadMap(container) {
    const map = this.plugin.settings.wereadCategoryMap;
    const entries = Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
    if (entries.length === 0) {
      container.createEl("p", {
        text: "\u6682\u65E0\u6620\u5C04\uFF0C\u8BF7\u6DFB\u52A0\u5FAE\u4FE1\u8BFB\u4E66\u5206\u7C7B\u6620\u5C04\u6216\u70B9\u51FB\u300C\u5BFC\u5165\u5F53\u524D\u6587\u4EF6\u5206\u7C7B\u300D\u3002",
        cls: "setting-item-description"
      });
      return;
    }
    for (const [category, folder] of entries) {
      let currentFolder = folder;
      new import_obsidian.Setting(container).setName(category).setDesc(`\u5F53\u524D\u6620\u5C04: ${folder || "\uFF08\u672A\u8BBE\u7F6E\uFF09"}`).addText(
        (text) => text.setPlaceholder("\u4E66\u67B6/\u76EE\u6807\u6587\u4EF6\u5939").setValue(currentFolder).onChange(async (value) => {
          this.plugin.settings.wereadCategoryMap[category] = value;
          await this.plugin.saveSettings();
        })
      ).addButton(
        (button) => button.setButtonText("\u5220\u9664").setWarning().onClick(async () => {
          delete this.plugin.settings.wereadCategoryMap[category];
          await this.plugin.saveSettings();
          this.display();
        })
      );
    }
  }
};

// src/main.ts
var DEFAULT_SETTINGS = {
  enabled: true,
  moveOnCreate: true,
  scanOnStartup: true,
  logToConsole: true,
  rules: [],
  wereadCategoryMap: {
    "\u6587\u5B66-\u5916\u56FD\u6587\u5B66": "\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66",
    "\u7CBE\u54C1\u5C0F\u8BF4-\u793E\u4F1A\u5C0F\u8BF4": "\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66",
    "\u7CBE\u54C1\u5C0F\u8BF4-\u6CBB\u6108\u5C0F\u8BF4": "\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66",
    "\u7CBE\u54C1\u5C0F\u8BF4-\u60AC\u7591\u5C0F\u8BF4": "\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66",
    "\u7CBE\u54C1\u5C0F\u8BF4-\u79D1\u5E7B\u5C0F\u8BF4": "\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66",
    "\u7AE5\u4E66-\u513F\u7AE5\u6587\u5B66": "\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66",
    "\u6587\u5B66-\u6563\u6587\u6742\u8457": "\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66",
    "\u6587\u5B66-\u53E4\u5178\u6587\u5B66": "\u4E66\u67B6/\u5C0F\u8BF4\u53CA\u6587\u5B66",
    "\u5FC3\u7406-\u5FC3\u7406\u5B66\u7814\u7A76": "\u4E66\u67B6/\u5FC3\u7406\u5B66\u7CBE\u795E\u5206\u6790\u5B66",
    "\u5FC3\u7406-\u793E\u4F1A\u5FC3\u7406\u5B66": "\u4E66\u67B6/\u5FC3\u7406\u5B66\u7CBE\u795E\u5206\u6790\u5B66",
    "\u5FC3\u7406-\u4EB2\u5BC6\u5173\u7CFB": "\u4E66\u67B6/\u5FC3\u7406\u5B66\u7CBE\u795E\u5206\u6790\u5B66",
    "\u5FC3\u7406-\u8BA4\u77E5\u4E0E\u884C\u4E3A": "\u4E66\u67B6/\u5FC3\u7406\u5B66\u7CBE\u795E\u5206\u6790\u5B66",
    "\u5FC3\u7406-\u5FC3\u7406\u5B66\u5E94\u7528": "\u4E66\u67B6/\u5FC3\u7406\u5B66\u7CBE\u795E\u5206\u6790\u5B66",
    "\u54F2\u5B66\u5B97\u6559-\u4E1C\u65B9\u54F2\u5B66": "\u4E66\u67B6/\u54F2\u5B66\u54F2\u5B66\u53F2",
    "\u54F2\u5B66\u5B97\u6559-\u897F\u65B9\u54F2\u5B66": "\u4E66\u67B6/\u54F2\u5B66\u54F2\u5B66\u53F2",
    "\u54F2\u5B66\u5B97\u6559-\u7F8E\u5B66": "\u4E66\u67B6/\u54F2\u5B66\u54F2\u5B66\u53F2",
    "\u54F2\u5B66\u5B97\u6559-\u5B97\u6559": "\u4E66\u67B6/\u54F2\u5B66\u54F2\u5B66\u53F2",
    "\u653F\u6CBB\u519B\u4E8B-\u653F\u6CBB": "\u4E66\u67B6/\u54F2\u5B66\u54F2\u5B66\u53F2",
    "\u793E\u4F1A\u6587\u5316-\u793E\u79D1": "\u4E66\u67B6/\u793E\u4F1A\u79D1\u5B66",
    "\u793E\u4F1A\u6587\u5316-\u6587\u5316": "\u4E66\u67B6/\u793E\u4F1A\u79D1\u5B66",
    "\u793E\u4F1A\u6587\u5316-\u793E\u4F1A": "\u4E66\u67B6/\u793E\u4F1A\u79D1\u5B66",
    "\u5386\u53F2-\u5386\u53F2\u5730\u7406": "\u4E66\u67B6/\u54F2\u5B66\u54F2\u5B66\u53F2",
    "\u7ECF\u6D4E\u7406\u8D22-\u8D22\u7ECF": "\u4E66\u67B6/\u793E\u4F1A\u79D1\u5B66",
    "\u4E2A\u4EBA\u6210\u957F-\u8BA4\u77E5\u601D\u7EF4": "\u4E66\u67B6/\u5FC3\u7406\u5B66\u7CBE\u795E\u5206\u6790\u5B66",
    "\u4E2A\u4EBA\u6210\u957F-\u6C9F\u901A\u8868\u8FBE": "\u4E66\u67B6/\u5FC3\u7406\u5B66\u7CBE\u795E\u5206\u6790\u5B66",
    "\u4E2A\u4EBA\u6210\u957F-\u60C5\u7EEA\u5FC3\u7075": "\u4E66\u67B6/\u5FC3\u7406\u5B66\u7CBE\u795E\u5206\u6790\u5B66"
  }
};
var AutoWereadCategorizerPlugin = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    this.processingPaths = /* @__PURE__ */ new Set();
  }
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new CategorizerSettingTab(this.app, this));
    this.registerEvent(this.app.vault.on("create", (file) => {
      if (file instanceof import_obsidian2.TFile && file.extension === "md") {
        void this.handleFile(file);
      }
    }));
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof import_obsidian2.TFile && file.extension === "md") {
        void this.handleFile(file);
      }
    }));
    this.addCommand({
      id: "scan-book-notes",
      name: "\u626B\u63CF\u5E76\u5206\u7C7B\u4E66\u7C4D\u7B14\u8BB0",
      callback: async () => {
        await this.runScan();
      }
    });
    this.addCommand({
      id: "classify-current-file",
      name: "\u5206\u7C7B\u5F53\u524D\u6587\u4EF6",
      callback: async () => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          await this.handleFile(file);
        }
      }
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
    new import_obsidian2.Notice(`\u626B\u63CF\u5B8C\u6210\uFF0C\u5DF2\u79FB\u52A8 ${movedCount} \u4E2A\u6587\u4EF6`);
  }
  async handleFile(file) {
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
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsic3JjL21haW4udHMiLCAic3JjL3J1bGUtZW5naW5lLnRzIiwgInNyYy9zZXR0aW5ncy50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiaW1wb3J0IHsgTm90aWNlLCBQbHVnaW4sIFRGaWxlIH0gZnJvbSBcIm9ic2lkaWFuXCI7XHJcbmltcG9ydCB7IGNsYXNzaWZ5RmlsZSwgc2NhblZhdWx0Rm9yVW5jYXRlZ29yaXplZEZpbGVzIH0gZnJvbSBcIi4vcnVsZS1lbmdpbmVcIjtcclxuaW1wb3J0IHsgQ2F0ZWdvcml6ZXJTZXR0aW5ncyB9IGZyb20gXCIuL3R5cGVzXCI7XHJcbmltcG9ydCB7IENhdGVnb3JpemVyU2V0dGluZ1RhYiB9IGZyb20gXCIuL3NldHRpbmdzXCI7XHJcblxyXG5jb25zdCBERUZBVUxUX1NFVFRJTkdTOiBDYXRlZ29yaXplclNldHRpbmdzID0ge1xyXG4gICAgZW5hYmxlZDogdHJ1ZSxcclxuICAgIG1vdmVPbkNyZWF0ZTogdHJ1ZSxcclxuICAgIHNjYW5PblN0YXJ0dXA6IHRydWUsXHJcbiAgICBsb2dUb0NvbnNvbGU6IHRydWUsXHJcbiAgICBydWxlczogW10sXHJcbiAgICB3ZXJlYWRDYXRlZ29yeU1hcDoge1xyXG4gICAgICAgIFwiXHU2NTg3XHU1QjY2LVx1NTkxNlx1NTZGRFx1NjU4N1x1NUI2NlwiOiBcIlx1NEU2Nlx1NjdCNi9cdTVDMEZcdThCRjRcdTUzQ0FcdTY1ODdcdTVCNjZcIixcclxuICAgICAgICBcIlx1N0NCRVx1NTRDMVx1NUMwRlx1OEJGNC1cdTc5M0VcdTRGMUFcdTVDMEZcdThCRjRcIjogXCJcdTRFNjZcdTY3QjYvXHU1QzBGXHU4QkY0XHU1M0NBXHU2NTg3XHU1QjY2XCIsXHJcbiAgICAgICAgXCJcdTdDQkVcdTU0QzFcdTVDMEZcdThCRjQtXHU2Q0JCXHU2MTA4XHU1QzBGXHU4QkY0XCI6IFwiXHU0RTY2XHU2N0I2L1x1NUMwRlx1OEJGNFx1NTNDQVx1NjU4N1x1NUI2NlwiLFxyXG4gICAgICAgIFwiXHU3Q0JFXHU1NEMxXHU1QzBGXHU4QkY0LVx1NjBBQ1x1NzU5MVx1NUMwRlx1OEJGNFwiOiBcIlx1NEU2Nlx1NjdCNi9cdTVDMEZcdThCRjRcdTUzQ0FcdTY1ODdcdTVCNjZcIixcclxuICAgICAgICBcIlx1N0NCRVx1NTRDMVx1NUMwRlx1OEJGNC1cdTc5RDFcdTVFN0JcdTVDMEZcdThCRjRcIjogXCJcdTRFNjZcdTY3QjYvXHU1QzBGXHU4QkY0XHU1M0NBXHU2NTg3XHU1QjY2XCIsXHJcbiAgICAgICAgXCJcdTdBRTVcdTRFNjYtXHU1MTNGXHU3QUU1XHU2NTg3XHU1QjY2XCI6IFwiXHU0RTY2XHU2N0I2L1x1NUMwRlx1OEJGNFx1NTNDQVx1NjU4N1x1NUI2NlwiLFxyXG4gICAgICAgIFwiXHU2NTg3XHU1QjY2LVx1NjU2M1x1NjU4N1x1Njc0Mlx1ODQ1N1wiOiBcIlx1NEU2Nlx1NjdCNi9cdTVDMEZcdThCRjRcdTUzQ0FcdTY1ODdcdTVCNjZcIixcclxuICAgICAgICBcIlx1NjU4N1x1NUI2Ni1cdTUzRTRcdTUxNzhcdTY1ODdcdTVCNjZcIjogXCJcdTRFNjZcdTY3QjYvXHU1QzBGXHU4QkY0XHU1M0NBXHU2NTg3XHU1QjY2XCIsXHJcbiAgICAgICAgXCJcdTVGQzNcdTc0MDYtXHU1RkMzXHU3NDA2XHU1QjY2XHU3ODE0XHU3QTc2XCI6IFwiXHU0RTY2XHU2N0I2L1x1NUZDM1x1NzQwNlx1NUI2Nlx1N0NCRVx1Nzk1RVx1NTIwNlx1Njc5MFx1NUI2NlwiLFxyXG4gICAgICAgIFwiXHU1RkMzXHU3NDA2LVx1NzkzRVx1NEYxQVx1NUZDM1x1NzQwNlx1NUI2NlwiOiBcIlx1NEU2Nlx1NjdCNi9cdTVGQzNcdTc0MDZcdTVCNjZcdTdDQkVcdTc5NUVcdTUyMDZcdTY3OTBcdTVCNjZcIixcclxuICAgICAgICBcIlx1NUZDM1x1NzQwNi1cdTRFQjJcdTVCQzZcdTUxNzNcdTdDRkJcIjogXCJcdTRFNjZcdTY3QjYvXHU1RkMzXHU3NDA2XHU1QjY2XHU3Q0JFXHU3OTVFXHU1MjA2XHU2NzkwXHU1QjY2XCIsXHJcbiAgICAgICAgXCJcdTVGQzNcdTc0MDYtXHU4QkE0XHU3N0U1XHU0RTBFXHU4ODRDXHU0RTNBXCI6IFwiXHU0RTY2XHU2N0I2L1x1NUZDM1x1NzQwNlx1NUI2Nlx1N0NCRVx1Nzk1RVx1NTIwNlx1Njc5MFx1NUI2NlwiLFxyXG4gICAgICAgIFwiXHU1RkMzXHU3NDA2LVx1NUZDM1x1NzQwNlx1NUI2Nlx1NUU5NFx1NzUyOFwiOiBcIlx1NEU2Nlx1NjdCNi9cdTVGQzNcdTc0MDZcdTVCNjZcdTdDQkVcdTc5NUVcdTUyMDZcdTY3OTBcdTVCNjZcIixcclxuICAgICAgICBcIlx1NTRGMlx1NUI2Nlx1NUI5N1x1NjU1OS1cdTRFMUNcdTY1QjlcdTU0RjJcdTVCNjZcIjogXCJcdTRFNjZcdTY3QjYvXHU1NEYyXHU1QjY2XHU1NEYyXHU1QjY2XHU1M0YyXCIsXHJcbiAgICAgICAgXCJcdTU0RjJcdTVCNjZcdTVCOTdcdTY1NTktXHU4OTdGXHU2NUI5XHU1NEYyXHU1QjY2XCI6IFwiXHU0RTY2XHU2N0I2L1x1NTRGMlx1NUI2Nlx1NTRGMlx1NUI2Nlx1NTNGMlwiLFxyXG4gICAgICAgIFwiXHU1NEYyXHU1QjY2XHU1Qjk3XHU2NTU5LVx1N0Y4RVx1NUI2NlwiOiBcIlx1NEU2Nlx1NjdCNi9cdTU0RjJcdTVCNjZcdTU0RjJcdTVCNjZcdTUzRjJcIixcclxuICAgICAgICBcIlx1NTRGMlx1NUI2Nlx1NUI5N1x1NjU1OS1cdTVCOTdcdTY1NTlcIjogXCJcdTRFNjZcdTY3QjYvXHU1NEYyXHU1QjY2XHU1NEYyXHU1QjY2XHU1M0YyXCIsXHJcbiAgICAgICAgXCJcdTY1M0ZcdTZDQkJcdTUxOUJcdTRFOEItXHU2NTNGXHU2Q0JCXCI6IFwiXHU0RTY2XHU2N0I2L1x1NTRGMlx1NUI2Nlx1NTRGMlx1NUI2Nlx1NTNGMlwiLFxyXG4gICAgICAgIFwiXHU3OTNFXHU0RjFBXHU2NTg3XHU1MzE2LVx1NzkzRVx1NzlEMVwiOiBcIlx1NEU2Nlx1NjdCNi9cdTc5M0VcdTRGMUFcdTc5RDFcdTVCNjZcIixcclxuICAgICAgICBcIlx1NzkzRVx1NEYxQVx1NjU4N1x1NTMxNi1cdTY1ODdcdTUzMTZcIjogXCJcdTRFNjZcdTY3QjYvXHU3OTNFXHU0RjFBXHU3OUQxXHU1QjY2XCIsXHJcbiAgICAgICAgXCJcdTc5M0VcdTRGMUFcdTY1ODdcdTUzMTYtXHU3OTNFXHU0RjFBXCI6IFwiXHU0RTY2XHU2N0I2L1x1NzkzRVx1NEYxQVx1NzlEMVx1NUI2NlwiLFxyXG4gICAgICAgIFwiXHU1Mzg2XHU1M0YyLVx1NTM4Nlx1NTNGMlx1NTczMFx1NzQwNlwiOiBcIlx1NEU2Nlx1NjdCNi9cdTU0RjJcdTVCNjZcdTU0RjJcdTVCNjZcdTUzRjJcIixcclxuICAgICAgICBcIlx1N0VDRlx1NkQ0RVx1NzQwNlx1OEQyMi1cdThEMjJcdTdFQ0ZcIjogXCJcdTRFNjZcdTY3QjYvXHU3OTNFXHU0RjFBXHU3OUQxXHU1QjY2XCIsXHJcbiAgICAgICAgXCJcdTRFMkFcdTRFQkFcdTYyMTBcdTk1N0YtXHU4QkE0XHU3N0U1XHU2MDFEXHU3RUY0XCI6IFwiXHU0RTY2XHU2N0I2L1x1NUZDM1x1NzQwNlx1NUI2Nlx1N0NCRVx1Nzk1RVx1NTIwNlx1Njc5MFx1NUI2NlwiLFxyXG4gICAgICAgIFwiXHU0RTJBXHU0RUJBXHU2MjEwXHU5NTdGLVx1NkM5Rlx1OTAxQVx1ODg2OFx1OEZCRVwiOiBcIlx1NEU2Nlx1NjdCNi9cdTVGQzNcdTc0MDZcdTVCNjZcdTdDQkVcdTc5NUVcdTUyMDZcdTY3OTBcdTVCNjZcIixcclxuICAgICAgICBcIlx1NEUyQVx1NEVCQVx1NjIxMFx1OTU3Ri1cdTYwQzVcdTdFRUFcdTVGQzNcdTcwNzVcIjogXCJcdTRFNjZcdTY3QjYvXHU1RkMzXHU3NDA2XHU1QjY2XHU3Q0JFXHU3OTVFXHU1MjA2XHU2NzkwXHU1QjY2XCIsXHJcbiAgICB9LFxyXG59O1xyXG5cclxuZXhwb3J0IGRlZmF1bHQgY2xhc3MgQXV0b1dlcmVhZENhdGVnb3JpemVyUGx1Z2luIGV4dGVuZHMgUGx1Z2luIHtcclxuICAgIHNldHRpbmdzOiBDYXRlZ29yaXplclNldHRpbmdzO1xyXG4gICAgcHJpdmF0ZSBwcm9jZXNzaW5nUGF0aHMgPSBuZXcgU2V0PHN0cmluZz4oKTtcclxuXHJcbiAgICBhc3luYyBvbmxvYWQoKSB7XHJcbiAgICAgICAgYXdhaXQgdGhpcy5sb2FkU2V0dGluZ3MoKTtcclxuICAgICAgICB0aGlzLmFkZFNldHRpbmdUYWIobmV3IENhdGVnb3JpemVyU2V0dGluZ1RhYih0aGlzLmFwcCwgdGhpcykpO1xyXG5cclxuICAgICAgICB0aGlzLnJlZ2lzdGVyRXZlbnQodGhpcy5hcHAudmF1bHQub24oXCJjcmVhdGVcIiwgKGZpbGUpID0+IHtcclxuICAgICAgICAgICAgaWYgKGZpbGUgaW5zdGFuY2VvZiBURmlsZSAmJiBmaWxlLmV4dGVuc2lvbiA9PT0gXCJtZFwiKSB7XHJcbiAgICAgICAgICAgICAgICB2b2lkIHRoaXMuaGFuZGxlRmlsZShmaWxlKTtcclxuICAgICAgICAgICAgfVxyXG4gICAgICAgIH0pKTtcclxuXHJcbiAgICAgICAgdGhpcy5yZWdpc3RlckV2ZW50KHRoaXMuYXBwLnZhdWx0Lm9uKFwibW9kaWZ5XCIsIChmaWxlKSA9PiB7XHJcbiAgICAgICAgICAgIGlmIChmaWxlIGluc3RhbmNlb2YgVEZpbGUgJiYgZmlsZS5leHRlbnNpb24gPT09IFwibWRcIikge1xyXG4gICAgICAgICAgICAgICAgdm9pZCB0aGlzLmhhbmRsZUZpbGUoZmlsZSk7XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICB9KSk7XHJcblxyXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XHJcbiAgICAgICAgICAgIGlkOiBcInNjYW4tYm9vay1ub3Rlc1wiLFxyXG4gICAgICAgICAgICBuYW1lOiBcIlx1NjI2Qlx1NjNDRlx1NUU3Nlx1NTIwNlx1N0M3Qlx1NEU2Nlx1N0M0RFx1N0IxNFx1OEJCMFwiLFxyXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xyXG4gICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5ydW5TY2FuKCk7XHJcbiAgICAgICAgICAgIH0sXHJcbiAgICAgICAgfSk7XHJcblxyXG4gICAgICAgIHRoaXMuYWRkQ29tbWFuZCh7XHJcbiAgICAgICAgICAgIGlkOiBcImNsYXNzaWZ5LWN1cnJlbnQtZmlsZVwiLFxyXG4gICAgICAgICAgICBuYW1lOiBcIlx1NTIwNlx1N0M3Qlx1NUY1M1x1NTI0RFx1NjU4N1x1NEVGNlwiLFxyXG4gICAgICAgICAgICBjYWxsYmFjazogYXN5bmMgKCkgPT4ge1xyXG4gICAgICAgICAgICAgICAgY29uc3QgZmlsZSA9IHRoaXMuYXBwLndvcmtzcGFjZS5nZXRBY3RpdmVGaWxlKCk7XHJcbiAgICAgICAgICAgICAgICBpZiAoZmlsZSkge1xyXG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMuaGFuZGxlRmlsZShmaWxlKTtcclxuICAgICAgICAgICAgICAgIH1cclxuICAgICAgICAgICAgfSxcclxuICAgICAgICB9KTtcclxuXHJcbiAgICAgICAgaWYgKHRoaXMuc2V0dGluZ3Muc2Nhbk9uU3RhcnR1cCkge1xyXG4gICAgICAgICAgICBhd2FpdCB0aGlzLnJ1blNjYW4oKTtcclxuICAgICAgICB9XHJcbiAgICB9XHJcblxyXG4gICAgYXN5bmMgbG9hZFNldHRpbmdzKCkge1xyXG4gICAgICAgIHRoaXMuc2V0dGluZ3MgPSBPYmplY3QuYXNzaWduKHt9LCBERUZBVUxUX1NFVFRJTkdTLCBhd2FpdCB0aGlzLmxvYWREYXRhKCkpO1xyXG4gICAgfVxyXG5cclxuICAgIGFzeW5jIHNhdmVTZXR0aW5ncygpIHtcclxuICAgICAgICBhd2FpdCB0aGlzLnNhdmVEYXRhKHRoaXMuc2V0dGluZ3MpO1xyXG4gICAgfVxyXG5cclxuICAgIGFzeW5jIHJ1blNjYW4oKSB7XHJcbiAgICAgICAgY29uc3QgZmlsZXMgPSBhd2FpdCBzY2FuVmF1bHRGb3JVbmNhdGVnb3JpemVkRmlsZXModGhpcy5hcHAsIHRoaXMuc2V0dGluZ3MpO1xyXG4gICAgICAgIGxldCBtb3ZlZENvdW50ID0gMDtcclxuXHJcbiAgICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGZpbGVzKSB7XHJcbiAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IHRoaXMuaGFuZGxlRmlsZShmaWxlKTtcclxuICAgICAgICAgICAgaWYgKHJlc3VsdC5tb3ZlZCkge1xyXG4gICAgICAgICAgICAgICAgbW92ZWRDb3VudCArPSAxO1xyXG4gICAgICAgICAgICB9XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICBuZXcgTm90aWNlKGBcdTYyNkJcdTYzQ0ZcdTVCOENcdTYyMTBcdUZGMENcdTVERjJcdTc5RkJcdTUyQTggJHttb3ZlZENvdW50fSBcdTRFMkFcdTY1ODdcdTRFRjZgKTtcclxuICAgIH1cclxuXHJcbiAgICBhc3luYyBoYW5kbGVGaWxlKGZpbGU6IFRGaWxlKTogUHJvbWlzZTx7IG1vdmVkOiBib29sZWFuOyBuZXdQYXRoPzogc3RyaW5nIH0+IHtcclxuICAgICAgICBpZiAoIXRoaXMuc2V0dGluZ3MuZW5hYmxlZCB8fCAhdGhpcy5zZXR0aW5ncy5tb3ZlT25DcmVhdGUpIHtcclxuICAgICAgICAgICAgcmV0dXJuIHsgbW92ZWQ6IGZhbHNlIH07XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICBpZiAoZmlsZS5leHRlbnNpb24gIT09IFwibWRcIikge1xyXG4gICAgICAgICAgICByZXR1cm4geyBtb3ZlZDogZmFsc2UgfTtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIGlmICh0aGlzLnByb2Nlc3NpbmdQYXRocy5oYXMoZmlsZS5wYXRoKSkge1xyXG4gICAgICAgICAgICByZXR1cm4geyBtb3ZlZDogZmFsc2UgfTtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIHRoaXMucHJvY2Vzc2luZ1BhdGhzLmFkZChmaWxlLnBhdGgpO1xyXG5cclxuICAgICAgICB0cnkge1xyXG4gICAgICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCBjbGFzc2lmeUZpbGUodGhpcy5hcHAsIGZpbGUsIHRoaXMuc2V0dGluZ3MpO1xyXG4gICAgICAgICAgICBpZiAocmVzdWx0Lm1vdmVkICYmIHJlc3VsdC5uZXdQYXRoKSB7XHJcbiAgICAgICAgICAgICAgICB0aGlzLnByb2Nlc3NpbmdQYXRocy5hZGQocmVzdWx0Lm5ld1BhdGgpO1xyXG4gICAgICAgICAgICB9XHJcbiAgICAgICAgICAgIHJldHVybiByZXN1bHQ7XHJcbiAgICAgICAgfSBmaW5hbGx5IHtcclxuICAgICAgICAgICAgdGhpcy5wcm9jZXNzaW5nUGF0aHMuZGVsZXRlKGZpbGUucGF0aCk7XHJcbiAgICAgICAgfVxyXG4gICAgfVxyXG59XHJcbiIsICJpbXBvcnQgeyBBcHAsIFRGaWxlIH0gZnJvbSBcIm9ic2lkaWFuXCI7XG5pbXBvcnQgeyBDYXRlZ29yaXplclJ1bGUsIENhdGVnb3JpemVyU2V0dGluZ3MgfSBmcm9tIFwiLi90eXBlc1wiO1xuXG5mdW5jdGlvbiBub3JtYWxpemVGb2xkZXIoZm9sZGVyOiBzdHJpbmcpOiBzdHJpbmcge1xuICAgIHJldHVybiBmb2xkZXIucmVwbGFjZSgvXlxcLyt8XFwvKyQvZywgXCJcIikudHJpbSgpO1xufVxuXG5mdW5jdGlvbiBnZXRGcm9udG1hdHRlcihmaWxlOiBURmlsZSwgYXBwOiBBcHApOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB7XG4gICAgcmV0dXJuIGFwcC5tZXRhZGF0YUNhY2hlLmdldEZpbGVDYWNoZShmaWxlKT8uZnJvbnRtYXR0ZXIgPz8ge307XG59XG5cbmZ1bmN0aW9uIGdldFRhZ1ZhbHVlcyhmcm9udG1hdHRlcjogUmVjb3JkPHN0cmluZywgdW5rbm93bj4pOiBzdHJpbmdbXSB7XG4gICAgY29uc3QgcmF3ID0gZnJvbnRtYXR0ZXIudGFncztcbiAgICBpZiAoQXJyYXkuaXNBcnJheShyYXcpKSB7XG4gICAgICAgIHJldHVybiByYXcubWFwKGl0ZW0gPT4gU3RyaW5nKGl0ZW0pLnRyaW0oKSkuZmlsdGVyKEJvb2xlYW4pO1xuICAgIH1cbiAgICBpZiAodHlwZW9mIHJhdyA9PT0gXCJzdHJpbmdcIikge1xuICAgICAgICByZXR1cm4gcmF3LnNwbGl0KC9bLDtcXHNdKy8pLm1hcChpdGVtID0+IGl0ZW0udHJpbSgpKS5maWx0ZXIoQm9vbGVhbik7XG4gICAgfVxuICAgIHJldHVybiBbXTtcbn1cblxuZnVuY3Rpb24gbm9ybWFsaXplUGF0aFZhbHVlKHZhbHVlOiBzdHJpbmcpOiBzdHJpbmcge1xuICAgIHJldHVybiBub3JtYWxpemVGb2xkZXIodmFsdWUpLnRvTG93ZXJDYXNlKCk7XG59XG5cbmZ1bmN0aW9uIGdldEZvbGRlckNhbmRpZGF0ZXMoZmlsZTogVEZpbGUpOiBzdHJpbmdbXSB7XG4gICAgY29uc3Qgbm9ybWFsaXplZFBhdGggPSBub3JtYWxpemVGb2xkZXIoZmlsZS5wYXJlbnQ/LnBhdGggPz8gXCJcIik7XG4gICAgY29uc3Qgc2VnbWVudHMgPSBub3JtYWxpemVkUGF0aC5zcGxpdChcIi9cIikuZmlsdGVyKEJvb2xlYW4pO1xuICAgIGNvbnN0IGZvbGRlck5hbWUgPSBzZWdtZW50c1tzZWdtZW50cy5sZW5ndGggLSAxXSA/PyBcIlwiO1xuXG4gICAgcmV0dXJuIEFycmF5LmZyb20obmV3IFNldChbXG4gICAgICAgIG5vcm1hbGl6ZWRQYXRoLFxuICAgICAgICBmb2xkZXJOYW1lLFxuICAgIF0uZmlsdGVyKEJvb2xlYW4pKSk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBpc1dlcmVhZE5vdGUoZmlsZTogVEZpbGUsIGFwcDogQXBwKTogYm9vbGVhbiB7XG4gICAgY29uc3QgZm0gPSBnZXRGcm9udG1hdHRlcihmaWxlLCBhcHApO1xuICAgIHJldHVybiBmbS5kb2NfdHlwZSA9PT0gXCJ3ZXJlYWQtaGlnaGxpZ2h0cy1yZXZpZXdzXCI7XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBnZXRXZXJlYWRDYXRlZ29yeShmaWxlOiBURmlsZSwgYXBwOiBBcHApOiBQcm9taXNlPHN0cmluZyB8IG51bGw+IHtcbiAgICBpZiAoIWlzV2VyZWFkTm90ZShmaWxlLCBhcHApKSByZXR1cm4gbnVsbDtcblxuICAgIGNvbnN0IGNvbnRlbnQgPSBhd2FpdCBhcHAudmF1bHQuY2FjaGVkUmVhZChmaWxlKTtcbiAgICBjb25zdCBtYXRjaCA9IGNvbnRlbnQubWF0Y2goL14+IC0gXHU1MjA2XHU3QzdCXHVGRjFBXFxzKiguKykkL20pO1xuICAgIHJldHVybiBtYXRjaCA/IG1hdGNoWzFdLnRyaW0oKSA6IG51bGw7XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBtYXRjaGVzUnVsZShcbiAgICBmaWxlOiBURmlsZSxcbiAgICBhcHA6IEFwcCxcbiAgICBydWxlOiBDYXRlZ29yaXplclJ1bGUsXG4gICAgd2VyZWFkQ2F0ZWdvcnk/OiBzdHJpbmcgfCBudWxsLFxuKTogUHJvbWlzZTxib29sZWFuPiB7XG4gICAgY29uc3QgZnJvbnRtYXR0ZXIgPSBnZXRGcm9udG1hdHRlcihmaWxlLCBhcHApO1xuXG4gICAgc3dpdGNoIChydWxlLm1hdGNoVHlwZSkge1xuICAgICAgICBjYXNlIFwiZnJvbnRtYXR0ZXJcIjoge1xuICAgICAgICAgICAgaWYgKCFydWxlLmZpZWxkKSByZXR1cm4gZmFsc2U7XG4gICAgICAgICAgICBjb25zdCB2YWx1ZSA9IGZyb250bWF0dGVyW3J1bGUuZmllbGRdO1xuICAgICAgICAgICAgaWYgKEFycmF5LmlzQXJyYXkodmFsdWUpKSB7XG4gICAgICAgICAgICAgICAgcmV0dXJuIHZhbHVlLnNvbWUoaXRlbSA9PiBTdHJpbmcoaXRlbSkudHJpbSgpID09PSBydWxlLnZhbHVlLnRyaW0oKSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm4gU3RyaW5nKHZhbHVlID8/IFwiXCIpLnRyaW0oKSA9PT0gcnVsZS52YWx1ZS50cmltKCk7XG4gICAgICAgIH1cbiAgICAgICAgY2FzZSBcInRhZ1wiOiB7XG4gICAgICAgICAgICBjb25zdCB0YWdzID0gZ2V0VGFnVmFsdWVzKGZyb250bWF0dGVyKTtcbiAgICAgICAgICAgIHJldHVybiB0YWdzLmluY2x1ZGVzKHJ1bGUudmFsdWUudHJpbSgpKTtcbiAgICAgICAgfVxuICAgICAgICBjYXNlIFwiZmlsZW5hbWVcIjpcbiAgICAgICAgICAgIHJldHVybiBmaWxlLmJhc2VuYW1lLmluY2x1ZGVzKHJ1bGUudmFsdWUudHJpbSgpKTtcbiAgICAgICAgY2FzZSBcImZvbGRlclwiOiB7XG4gICAgICAgICAgICBjb25zdCBtYXRjaFZhbHVlID0gbm9ybWFsaXplUGF0aFZhbHVlKHJ1bGUudmFsdWUpO1xuICAgICAgICAgICAgcmV0dXJuIGdldEZvbGRlckNhbmRpZGF0ZXMoZmlsZSlcbiAgICAgICAgICAgICAgICAubWFwKG5vcm1hbGl6ZVBhdGhWYWx1ZSlcbiAgICAgICAgICAgICAgICAuaW5jbHVkZXMobWF0Y2hWYWx1ZSk7XG4gICAgICAgIH1cbiAgICAgICAgY2FzZSBcIndlcmVhZC1jYXRlZ29yeVwiOiB7XG4gICAgICAgICAgICBjb25zdCBjYXQgPSB3ZXJlYWRDYXRlZ29yeSA/PyBhd2FpdCBnZXRXZXJlYWRDYXRlZ29yeShmaWxlLCBhcHApO1xuICAgICAgICAgICAgcmV0dXJuIGNhdCAhPT0gbnVsbCAmJiBjYXQgPT09IHJ1bGUudmFsdWUudHJpbSgpO1xuICAgICAgICB9XG4gICAgICAgIGRlZmF1bHQ6XG4gICAgICAgICAgICByZXR1cm4gZmFsc2U7XG4gICAgfVxufVxuXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gY3JlYXRlRm9sZGVySWZOZWVkZWQoYXBwOiBBcHAsIGZvbGRlclBhdGg6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICAgIGNvbnN0IG5vcm1hbGl6ZWQgPSBub3JtYWxpemVGb2xkZXIoZm9sZGVyUGF0aCk7XG4gICAgaWYgKCFub3JtYWxpemVkKSByZXR1cm47XG4gICAgYXdhaXQgYXBwLnZhdWx0LmNyZWF0ZUZvbGRlcihub3JtYWxpemVkKTtcbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGNsYXNzaWZ5RmlsZShcbiAgICBhcHA6IEFwcCxcbiAgICBmaWxlOiBURmlsZSxcbiAgICBzZXR0aW5nczogQ2F0ZWdvcml6ZXJTZXR0aW5ncyxcbik6IFByb21pc2U8eyBtb3ZlZDogYm9vbGVhbjsgbmV3UGF0aD86IHN0cmluZyB9PiB7XG4gICAgaWYgKCFzZXR0aW5ncy5lbmFibGVkKSB7XG4gICAgICAgIHJldHVybiB7IG1vdmVkOiBmYWxzZSB9O1xuICAgIH1cblxuICAgIGNvbnN0IHdlcmVhZENhdGVnb3J5ID0gaXNXZXJlYWROb3RlKGZpbGUsIGFwcClcbiAgICAgICAgPyBhd2FpdCBnZXRXZXJlYWRDYXRlZ29yeShmaWxlLCBhcHApXG4gICAgICAgIDogbnVsbDtcblxuICAgIGlmICh3ZXJlYWRDYXRlZ29yeSAmJiBzZXR0aW5ncy53ZXJlYWRDYXRlZ29yeU1hcFt3ZXJlYWRDYXRlZ29yeV0pIHtcbiAgICAgICAgY29uc3QgZm9sZGVyID0gbm9ybWFsaXplRm9sZGVyKHNldHRpbmdzLndlcmVhZENhdGVnb3J5TWFwW3dlcmVhZENhdGVnb3J5XSk7XG4gICAgICAgIGlmIChmb2xkZXIpIHtcbiAgICAgICAgICAgIGF3YWl0IGNyZWF0ZUZvbGRlcklmTmVlZGVkKGFwcCwgZm9sZGVyKTtcbiAgICAgICAgICAgIGNvbnN0IHRhcmdldFBhdGggPSBgJHtmb2xkZXJ9LyR7ZmlsZS5uYW1lfWA7XG4gICAgICAgICAgICBhd2FpdCBhcHAuZmlsZU1hbmFnZXIucmVuYW1lRmlsZShmaWxlLCB0YXJnZXRQYXRoKTtcbiAgICAgICAgICAgIGlmIChzZXR0aW5ncy5sb2dUb0NvbnNvbGUpIHtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmxvZyhgW0F1dG9XZXJlYWRDYXRlZ29yaXplcl0gXHU1RkFFXHU0RkUxXHU4QkZCXHU0RTY2XHU1MjA2XHU3QzdCIFwiJHt3ZXJlYWRDYXRlZ29yeX1cIiAtPiAke2ZpbGUucGF0aH0gLT4gJHt0YXJnZXRQYXRofWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuIHsgbW92ZWQ6IHRydWUsIG5ld1BhdGg6IHRhcmdldFBhdGggfTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIGNvbnN0IHJ1bGVzID0gWy4uLnNldHRpbmdzLnJ1bGVzXVxuICAgICAgICAuZmlsdGVyKHJ1bGUgPT4gcnVsZS5lbmFibGVkKVxuICAgICAgICAuc29ydCgoYSwgYikgPT4gYS5wcmlvcml0eSAtIGIucHJpb3JpdHkpO1xuXG4gICAgZm9yIChjb25zdCBydWxlIG9mIHJ1bGVzKSB7XG4gICAgICAgIGlmICghKGF3YWl0IG1hdGNoZXNSdWxlKGZpbGUsIGFwcCwgcnVsZSwgd2VyZWFkQ2F0ZWdvcnkpKSkgY29udGludWU7XG5cbiAgICAgICAgY29uc3QgZm9sZGVyID0gbm9ybWFsaXplRm9sZGVyKHJ1bGUudGFyZ2V0Rm9sZGVyKTtcbiAgICAgICAgaWYgKCFmb2xkZXIpIGNvbnRpbnVlO1xuXG4gICAgICAgIGF3YWl0IGNyZWF0ZUZvbGRlcklmTmVlZGVkKGFwcCwgZm9sZGVyKTtcblxuICAgICAgICBjb25zdCB0YXJnZXRQYXRoID0gYCR7Zm9sZGVyfS8ke2ZpbGUubmFtZX1gO1xuICAgICAgICBhd2FpdCBhcHAuZmlsZU1hbmFnZXIucmVuYW1lRmlsZShmaWxlLCB0YXJnZXRQYXRoKTtcblxuICAgICAgICBpZiAoc2V0dGluZ3MubG9nVG9Db25zb2xlKSB7XG4gICAgICAgICAgICBjb25zb2xlLmxvZyhgW0F1dG9XZXJlYWRDYXRlZ29yaXplcl0gbW92ZWQgJHtmaWxlLnBhdGh9IC0+ICR7dGFyZ2V0UGF0aH1gKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiB7IG1vdmVkOiB0cnVlLCBuZXdQYXRoOiB0YXJnZXRQYXRoIH07XG4gICAgfVxuXG4gICAgcmV0dXJuIHsgbW92ZWQ6IGZhbHNlIH07XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzY2FuVmF1bHRGb3JVbmNhdGVnb3JpemVkRmlsZXMoXG4gICAgYXBwOiBBcHAsXG4gICAgc2V0dGluZ3M6IENhdGVnb3JpemVyU2V0dGluZ3MsXG4pOiBQcm9taXNlPFRGaWxlW10+IHtcbiAgICBjb25zdCBmaWxlcyA9IGFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCk7XG4gICAgY29uc3QgdGFyZ2V0Rm9sZGVycyA9IHNldHRpbmdzLnJ1bGVzXG4gICAgICAgIC5maWx0ZXIocnVsZSA9PiBydWxlLmVuYWJsZWQpXG4gICAgICAgIC5tYXAocnVsZSA9PiBub3JtYWxpemVGb2xkZXIocnVsZS50YXJnZXRGb2xkZXIpKTtcblxuICAgIGNvbnN0IG1hcHBlZEZvbGRlcnMgPSBPYmplY3QudmFsdWVzKHNldHRpbmdzLndlcmVhZENhdGVnb3J5TWFwKS5tYXAobm9ybWFsaXplRm9sZGVyKTtcbiAgICBjb25zdCBhbGxUYXJnZXRzID0gWy4uLnRhcmdldEZvbGRlcnMsIC4uLm1hcHBlZEZvbGRlcnNdO1xuXG4gICAgY29uc3QgcmVzdWx0czogVEZpbGVbXSA9IFtdO1xuXG4gICAgZm9yIChjb25zdCBmaWxlIG9mIGZpbGVzKSB7XG4gICAgICAgIGlmIChhbGxUYXJnZXRzLnNvbWUoZm9sZGVyID0+IGZpbGUucGF0aC5zdGFydHNXaXRoKGAke2ZvbGRlcn0vYCkpKSB7XG4gICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHdlcmVhZENhdGVnb3J5ID0gaXNXZXJlYWROb3RlKGZpbGUsIGFwcClcbiAgICAgICAgICAgID8gYXdhaXQgZ2V0V2VyZWFkQ2F0ZWdvcnkoZmlsZSwgYXBwKVxuICAgICAgICAgICAgOiBudWxsO1xuXG4gICAgICAgIGlmICh3ZXJlYWRDYXRlZ29yeSAmJiBzZXR0aW5ncy53ZXJlYWRDYXRlZ29yeU1hcFt3ZXJlYWRDYXRlZ29yeV0pIHtcbiAgICAgICAgICAgIHJlc3VsdHMucHVzaChmaWxlKTtcbiAgICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICB9XG5cbiAgICAgICAgbGV0IG1hdGNoZWQgPSBmYWxzZTtcbiAgICAgICAgZm9yIChjb25zdCBydWxlIG9mIHNldHRpbmdzLnJ1bGVzKSB7XG4gICAgICAgICAgICBpZiAoIXJ1bGUuZW5hYmxlZCkgY29udGludWU7XG4gICAgICAgICAgICBpZiAoYXdhaXQgbWF0Y2hlc1J1bGUoZmlsZSwgYXBwLCBydWxlLCB3ZXJlYWRDYXRlZ29yeSkpIHtcbiAgICAgICAgICAgICAgICBtYXRjaGVkID0gdHJ1ZTtcbiAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIGlmIChtYXRjaGVkKSB7XG4gICAgICAgICAgICByZXN1bHRzLnB1c2goZmlsZSk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICByZXR1cm4gcmVzdWx0cztcbn1cbiIsICJpbXBvcnQgeyBBcHAsIEJ1dHRvbkNvbXBvbmVudCwgUGx1Z2luU2V0dGluZ1RhYiwgU2V0dGluZyB9IGZyb20gXCJvYnNpZGlhblwiO1xuaW1wb3J0IEF1dG9XZXJlYWRDYXRlZ29yaXplclBsdWdpbiBmcm9tIFwiLi9tYWluXCI7XG5cbmV4cG9ydCBjbGFzcyBDYXRlZ29yaXplclNldHRpbmdUYWIgZXh0ZW5kcyBQbHVnaW5TZXR0aW5nVGFiIHtcbiAgICBwbHVnaW46IEF1dG9XZXJlYWRDYXRlZ29yaXplclBsdWdpbjtcblxuICAgIGNvbnN0cnVjdG9yKGFwcDogQXBwLCBwbHVnaW46IEF1dG9XZXJlYWRDYXRlZ29yaXplclBsdWdpbikge1xuICAgICAgICBzdXBlcihhcHAsIHBsdWdpbik7XG4gICAgICAgIHRoaXMucGx1Z2luID0gcGx1Z2luO1xuICAgIH1cblxuICAgIGRpc3BsYXkoKTogdm9pZCB7XG4gICAgICAgIGNvbnN0IHsgY29udGFpbmVyRWwgfSA9IHRoaXM7XG4gICAgICAgIGNvbnRhaW5lckVsLmVtcHR5KCk7XG5cbiAgICAgICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAgICAgICAuc2V0TmFtZShcIlx1NTQyRlx1NzUyOFx1ODFFQVx1NTJBOFx1NTIwNlx1N0M3QlwiKVxuICAgICAgICAgICAgLnNldERlc2MoXCJcdTc2RDFcdTU0MkNcdTY1QjBcdTc1MUZcdTYyMTBcdTc2ODRcdTdCMTRcdThCQjBcdTVFNzZcdTgxRUFcdTUyQThcdTVGNTJcdTY4NjNcIilcbiAgICAgICAgICAgIC5hZGRUb2dnbGUodG9nZ2xlID0+IHRvZ2dsZVxuICAgICAgICAgICAgICAgIC5zZXRWYWx1ZSh0aGlzLnBsdWdpbi5zZXR0aW5ncy5lbmFibGVkKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuZW5hYmxlZCA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKFwiXHU2NUIwXHU1RUZBXHU2NTg3XHU0RUY2XHU2NUY2XHU4MUVBXHU1MkE4XHU1MjA2XHU3QzdCXCIpXG4gICAgICAgICAgICAuc2V0RGVzYyhcIlx1NTQwQ1x1NkI2NVx1NzUxRlx1NjIxMFx1N0IxNFx1OEJCMFx1NTQwRVx1N0FDQlx1NTM3M1x1NjU3NFx1NzQwNlx1NTIzMFx1NzZFRVx1NjgwN1x1NzZFRVx1NUY1NVwiKVxuICAgICAgICAgICAgLmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLm1vdmVPbkNyZWF0ZSlcbiAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLm1vdmVPbkNyZWF0ZSA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgKTtcblxuICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXJFbClcbiAgICAgICAgICAgIC5zZXROYW1lKFwiXHU1NDJGXHU1MkE4XHU2NUY2XHU2MjZCXHU2M0NGXHU1Mzg2XHU1M0YyXHU3QjE0XHU4QkIwXCIpXG4gICAgICAgICAgICAuc2V0RGVzYyhcIlx1NjNEMlx1NEVGNlx1NTQyRlx1NTJBOFx1NTQwRVx1NjI2Qlx1NjNDRlx1NURGMlx1NjcwOVx1NEU2Nlx1N0M0RFx1N0IxNFx1OEJCMFx1NUU3Nlx1NUMxRFx1OEJENVx1NTIwNlx1N0M3QlwiKVxuICAgICAgICAgICAgLmFkZFRvZ2dsZSh0b2dnbGUgPT4gdG9nZ2xlXG4gICAgICAgICAgICAgICAgLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLnNjYW5PblN0YXJ0dXApXG4gICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5zY2FuT25TdGFydHVwID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgIH0pXG4gICAgICAgICAgICApO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoXCJcdTYzQTdcdTUyMzZcdTUzRjBcdTY1RTVcdTVGRDdcIilcbiAgICAgICAgICAgIC5zZXREZXNjKFwiXHU1NzI4XHU1RjAwXHU1M0QxXHU4MDA1XHU2M0E3XHU1MjM2XHU1M0YwXHU4RjkzXHU1MUZBXHU3OUZCXHU1MkE4XHU2NUU1XHU1RkQ3XCIpXG4gICAgICAgICAgICAuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcbiAgICAgICAgICAgICAgICAuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MubG9nVG9Db25zb2xlKVxuICAgICAgICAgICAgICAgIC5vbkNoYW5nZShhc3luYyAodmFsdWUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MubG9nVG9Db25zb2xlID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgIH0pXG4gICAgICAgICAgICApO1xuXG4gICAgICAgIC8vIC0tLSBcdTVGQUVcdTRGRTFcdThCRkJcdTRFNjZcdTUyMDZcdTdDN0JcdTY2MjBcdTVDMDQgLS0tXG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKFwiaDJcIiwgeyB0ZXh0OiBcIlx1NUZBRVx1NEZFMVx1OEJGQlx1NEU2Nlx1NTIwNlx1N0M3Qlx1NjYyMFx1NUMwNFwiIH0pO1xuICAgICAgICBjb250YWluZXJFbC5jcmVhdGVFbChcInBcIiwge1xuICAgICAgICAgICAgdGV4dDogXCJcdTVGQUVcdTRGRTFcdThCRkJcdTRFNjZcdTdCMTRcdThCQjBcdTRFMkRcdTc2ODRcdTMwMENcdTUyMDZcdTdDN0JcdTMwMERcdTVCNTdcdTZCQjVcdTVDMDZcdTgxRUFcdTUyQThcdTY2MjBcdTVDMDRcdTUyMzBcdTVCRjlcdTVFOTRcdTY1ODdcdTRFRjZcdTU5MzlcdTMwMDJcdTRGMThcdTUxNDhcdTdFQTdcdTlBRDhcdTRFOEVcdTRFMEJcdTY1QjlcdTg5QzRcdTUyMTlcdTMwMDJcIixcbiAgICAgICAgICAgIGNsczogXCJzZXR0aW5nLWl0ZW0tZGVzY3JpcHRpb25cIixcbiAgICAgICAgfSk7XG5cbiAgICAgICAgY29uc3QgbWFwQ29udGFpbmVyID0gY29udGFpbmVyRWwuY3JlYXRlRGl2KHsgY2xzOiBcIndlcmVhZC1tYXAtY29udGFpbmVyXCIgfSk7XG4gICAgICAgIHRoaXMucmVuZGVyV2VyZWFkTWFwKG1hcENvbnRhaW5lcik7XG5cbiAgICAgICAgLy8gXHU2REZCXHU1MkEwXHU2NUIwXHU2NjIwXHU1QzA0XG4gICAgICAgIGxldCBuZXdDYXRlZ29yeSA9IFwiXCI7XG4gICAgICAgIGxldCBuZXdGb2xkZXIgPSBcIlwiO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoXCJcdTZERkJcdTUyQTBcdTY2MjBcdTVDMDRcIilcbiAgICAgICAgICAgIC5zZXREZXNjKFwiXHU1RkFFXHU0RkUxXHU4QkZCXHU0RTY2XHU1MjA2XHU3QzdCXHU1NDBEIFx1MjE5MiBcdTc2RUVcdTY4MDdcdTY1ODdcdTRFRjZcdTU5MzlcIilcbiAgICAgICAgICAgIC5hZGRUZXh0KHRleHQgPT4ge1xuICAgICAgICAgICAgICAgIHRleHQuc2V0UGxhY2Vob2xkZXIoXCJcdTU5ODJcdUZGMUFcdTY1ODdcdTVCNjYtXHU1OTE2XHU1NkZEXHU2NTg3XHU1QjY2XCIpXG4gICAgICAgICAgICAgICAgICAgIC5vbkNoYW5nZSh2YWx1ZSA9PiB7IG5ld0NhdGVnb3J5ID0gdmFsdWU7IH0pO1xuICAgICAgICAgICAgICAgIHJldHVybiB0ZXh0O1xuICAgICAgICAgICAgfSlcbiAgICAgICAgICAgIC5hZGRUZXh0KHRleHQgPT4ge1xuICAgICAgICAgICAgICAgIHRleHQuc2V0UGxhY2Vob2xkZXIoXCJcdTU5ODJcdUZGMUFcdTRFNjZcdTY3QjYvXHU1QzBGXHU4QkY0XHU1M0NBXHU2NTg3XHU1QjY2XCIpXG4gICAgICAgICAgICAgICAgICAgIC5vbkNoYW5nZSh2YWx1ZSA9PiB7IG5ld0ZvbGRlciA9IHZhbHVlOyB9KTtcbiAgICAgICAgICAgICAgICByZXR1cm4gdGV4dDtcbiAgICAgICAgICAgIH0pXG4gICAgICAgICAgICAuYWRkQnV0dG9uKChidXR0b246IEJ1dHRvbkNvbXBvbmVudCkgPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoXCJcdTZERkJcdTUyQTBcIilcbiAgICAgICAgICAgICAgICAuc2V0Q3RhKClcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGNhdCA9IG5ld0NhdGVnb3J5LnRyaW0oKTtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgZm9sZGVyID0gbmV3Rm9sZGVyLnRyaW0oKTtcbiAgICAgICAgICAgICAgICAgICAgaWYgKGNhdCAmJiBmb2xkZXIpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLndlcmVhZENhdGVnb3J5TWFwW2NhdF0gPSBmb2xkZXI7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMuZGlzcGxheSgpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSlcbiAgICAgICAgICAgICk7XG5cbiAgICAgICAgLy8gXHU2Mjc5XHU5MUNGXHU1QkZDXHU1MTY1XHU1RjUzXHU1MjREXHU2MjUzXHU1RjAwXHU2NTg3XHU0RUY2XHU0RTJEXHU3Njg0XHU1MjA2XHU3QzdCXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLnNldE5hbWUoXCJcdTRFQ0VcdTVGNTNcdTUyNERcdTY1ODdcdTRFRjZcdTVCRkNcdTUxNjVcIilcbiAgICAgICAgICAgIC5zZXREZXNjKFwiXHU2MjUzXHU1RjAwXHU0RTAwXHU3QkM3XHU1RkFFXHU0RkUxXHU4QkZCXHU0RTY2XHU3QjE0XHU4QkIwXHVGRjBDXHU4MUVBXHU1MkE4XHU4QkZCXHU1M0Q2XHU1MTc2XHU1MjA2XHU3QzdCXHU1RTc2XHU2REZCXHU1MkEwXHU1MjMwXHU2NjIwXHU1QzA0XCIpXG4gICAgICAgICAgICAuYWRkQnV0dG9uKChidXR0b246IEJ1dHRvbkNvbXBvbmVudCkgPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgLnNldEJ1dHRvblRleHQoXCJcdTVCRkNcdTUxNjVcdTVGNTNcdTUyNERcdTY1ODdcdTRFRjZcdTUyMDZcdTdDN0JcIilcbiAgICAgICAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGZpbGUgPSB0aGlzLmFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlRmlsZSgpO1xuICAgICAgICAgICAgICAgICAgICBpZiAoIWZpbGUpIHJldHVybjtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IHRoaXMuYXBwLnZhdWx0LmNhY2hlZFJlYWQoZmlsZSk7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IG1hdGNoID0gY29udGVudC5tYXRjaCgvXj4gLSBcdTUyMDZcdTdDN0JcdUZGMUFcXHMqKC4rKSQvbSk7XG4gICAgICAgICAgICAgICAgICAgIGlmIChtYXRjaCkge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgY2F0ID0gbWF0Y2hbMV0udHJpbSgpO1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3Mud2VyZWFkQ2F0ZWdvcnlNYXBbY2F0XSA9IFwiXCI7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMuZGlzcGxheSgpO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSlcbiAgICAgICAgICAgICk7XG5cbiAgICAgICAgLy8gLS0tIFx1ODFFQVx1NUI5QVx1NEU0OVx1ODlDNFx1NTIxOSAtLS1cbiAgICAgICAgY29udGFpbmVyRWwuY3JlYXRlRWwoXCJoMlwiLCB7IHRleHQ6IFwiXHU4MUVBXHU1QjlBXHU0RTQ5XHU1MjA2XHU3QzdCXHU4OUM0XHU1MjE5XCIgfSk7XG4gICAgICAgIGNvbnRhaW5lckVsLmNyZWF0ZUVsKFwicFwiLCB7XG4gICAgICAgICAgICB0ZXh0OiBcIlx1NEVFNVx1NEUwQlx1ODlDNFx1NTIxOVx1NTNFRlx1NzUyOFx1NEU4RVx1OTc1RVx1NUZBRVx1NEZFMVx1OEJGQlx1NEU2Nlx1N0IxNFx1OEJCMFx1RkYwQ1x1NjIxNlx1ODg2NVx1NTE0NVx1NUZBRVx1NEZFMVx1OEJGQlx1NEU2Nlx1NjYyMFx1NUMwNFx1NEU0Qlx1NTkxNlx1NzY4NFx1NzI3OVx1NkI4QVx1NjBDNVx1NTFCNVx1MzAwMlwiLFxuICAgICAgICAgICAgY2xzOiBcInNldHRpbmctaXRlbS1kZXNjcmlwdGlvblwiLFxuICAgICAgICB9KTtcblxuICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5ydWxlcy5mb3JFYWNoKChydWxlLCBpbmRleCkgPT4ge1xuICAgICAgICAgICAgY29uc3QgcnVsZUNvbnRhaW5lciA9IGNvbnRhaW5lckVsLmNyZWF0ZURpdih7IGNsczogXCJjYXRlZ29yaXplci1ydWxlLWJsb2NrXCIgfSk7XG4gICAgICAgICAgICBydWxlQ29udGFpbmVyLmNyZWF0ZUVsKFwiaDNcIiwgeyB0ZXh0OiBgXHU4OUM0XHU1MjE5ICR7aW5kZXggKyAxfWAgfSk7XG5cbiAgICAgICAgICAgIG5ldyBTZXR0aW5nKHJ1bGVDb250YWluZXIpXG4gICAgICAgICAgICAgICAgLnNldE5hbWUoXCJcdTU0MkZcdTc1MjhcIilcbiAgICAgICAgICAgICAgICAuYWRkVG9nZ2xlKHRvZ2dsZSA9PiB0b2dnbGVcbiAgICAgICAgICAgICAgICAgICAgLnNldFZhbHVlKHJ1bGUuZW5hYmxlZClcbiAgICAgICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgcnVsZS5lbmFibGVkID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICAgICAgfSlcbiAgICAgICAgICAgICAgICApO1xuXG4gICAgICAgICAgICBuZXcgU2V0dGluZyhydWxlQ29udGFpbmVyKVxuICAgICAgICAgICAgICAgIC5zZXROYW1lKFwiXHU1MzM5XHU5MTREXHU2NUI5XHU1RjBGXCIpXG4gICAgICAgICAgICAgICAgLmFkZERyb3Bkb3duKGRyb3Bkb3duID0+IGRyb3Bkb3duXG4gICAgICAgICAgICAgICAgICAgIC5hZGRPcHRpb24oXCJmcm9udG1hdHRlclwiLCBcImZyb250bWF0dGVyXCIpXG4gICAgICAgICAgICAgICAgICAgIC5hZGRPcHRpb24oXCJ0YWdcIiwgXCJ0YWdcIilcbiAgICAgICAgICAgICAgICAgICAgLmFkZE9wdGlvbihcImZpbGVuYW1lXCIsIFwiZmlsZW5hbWVcIilcbiAgICAgICAgICAgICAgICAgICAgLmFkZE9wdGlvbihcImZvbGRlclwiLCBcImZvbGRlclwiKVxuICAgICAgICAgICAgICAgICAgICAuYWRkT3B0aW9uKFwid2VyZWFkLWNhdGVnb3J5XCIsIFwid2VyZWFkLWNhdGVnb3J5XCIpXG4gICAgICAgICAgICAgICAgICAgIC5zZXRWYWx1ZShydWxlLm1hdGNoVHlwZSlcbiAgICAgICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgcnVsZS5tYXRjaFR5cGUgPSB2YWx1ZSBhcyBcImZyb250bWF0dGVyXCIgfCBcInRhZ1wiIHwgXCJmaWxlbmFtZVwiIHwgXCJmb2xkZXJcIiB8IFwid2VyZWFkLWNhdGVnb3J5XCI7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICAgICAgfSlcbiAgICAgICAgICAgICAgICApO1xuXG4gICAgICAgICAgICBuZXcgU2V0dGluZyhydWxlQ29udGFpbmVyKVxuICAgICAgICAgICAgICAgIC5zZXROYW1lKFwiXHU1MzM5XHU5MTREXHU1QjU3XHU2QkI1XCIpXG4gICAgICAgICAgICAgICAgLnNldERlc2MoXCJmcm9udG1hdHRlciBcdTRFMkRcdTc2ODRcdTVCNTdcdTZCQjVcdTU0MERcdUZGMENcdTU5ODIgY2F0ZWdvcnlcIilcbiAgICAgICAgICAgICAgICAuYWRkVGV4dCh0ZXh0ID0+IHRleHRcbiAgICAgICAgICAgICAgICAgICAgLnNldFBsYWNlaG9sZGVyKFwiXHU1OTgyXHVGRjFBY2F0ZWdvcnlcIilcbiAgICAgICAgICAgICAgICAgICAgLnNldFZhbHVlKHJ1bGUuZmllbGQgPz8gXCJcIilcbiAgICAgICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgcnVsZS5maWVsZCA9IHZhbHVlIHx8IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgICAgICk7XG5cbiAgICAgICAgICAgIG5ldyBTZXR0aW5nKHJ1bGVDb250YWluZXIpXG4gICAgICAgICAgICAgICAgLnNldE5hbWUoXCJcdTUzMzlcdTkxNERcdTUwM0NcIilcbiAgICAgICAgICAgICAgICAuc2V0RGVzYyhcIndlcmVhZC1jYXRlZ29yeSBcdTZBMjFcdTVGMEZcdTU4NkJcdTUxOTlcdTVGQUVcdTRGRTFcdThCRkJcdTRFNjZcdTUyMDZcdTdDN0JcdTU0MERcdUZGMENcdTU5ODJcdTMwMENcdTY1ODdcdTVCNjYtXHU1OTE2XHU1NkZEXHU2NTg3XHU1QjY2XHUzMDBEXCIpXG4gICAgICAgICAgICAgICAgLmFkZFRleHQodGV4dCA9PiB0ZXh0XG4gICAgICAgICAgICAgICAgICAgIC5zZXRQbGFjZWhvbGRlcihcIlx1NTk4Mlx1RkYxQVx1NUMwRlx1OEJGNFwiKVxuICAgICAgICAgICAgICAgICAgICAuc2V0VmFsdWUocnVsZS52YWx1ZSlcbiAgICAgICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgcnVsZS52YWx1ZSA9IHZhbHVlO1xuICAgICAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgICAgIH0pXG4gICAgICAgICAgICAgICAgKTtcblxuICAgICAgICAgICAgbmV3IFNldHRpbmcocnVsZUNvbnRhaW5lcilcbiAgICAgICAgICAgICAgICAuc2V0TmFtZShcIlx1NzZFRVx1NjgwN1x1NzZFRVx1NUY1NVwiKVxuICAgICAgICAgICAgICAgIC5hZGRUZXh0KHRleHQgPT4gdGV4dFxuICAgICAgICAgICAgICAgICAgICAuc2V0UGxhY2Vob2xkZXIoXCJcdTU5ODJcdUZGMUFcdTRFNjZcdTY3QjYvXHU1QzBGXHU4QkY0XCIpXG4gICAgICAgICAgICAgICAgICAgIC5zZXRWYWx1ZShydWxlLnRhcmdldEZvbGRlcilcbiAgICAgICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgcnVsZS50YXJnZXRGb2xkZXIgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgICAgICk7XG5cbiAgICAgICAgICAgIG5ldyBTZXR0aW5nKHJ1bGVDb250YWluZXIpXG4gICAgICAgICAgICAgICAgLnNldE5hbWUoXCJcdTRGMThcdTUxNDhcdTdFQTdcIilcbiAgICAgICAgICAgICAgICAuYWRkVGV4dCh0ZXh0ID0+IHRleHRcbiAgICAgICAgICAgICAgICAgICAgLnNldFZhbHVlKFN0cmluZyhydWxlLnByaW9yaXR5KSlcbiAgICAgICAgICAgICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgcGFyc2VkID0gTnVtYmVyKHZhbHVlKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGlmICghTnVtYmVyLmlzTmFOKHBhcnNlZCkpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBydWxlLnByaW9yaXR5ID0gcGFyc2VkO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgICAgICk7XG5cbiAgICAgICAgICAgIG5ldyBTZXR0aW5nKHJ1bGVDb250YWluZXIpXG4gICAgICAgICAgICAgICAgLmFkZEJ1dHRvbigoYnV0dG9uOiBCdXR0b25Db21wb25lbnQpID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgICAgICAuc2V0QnV0dG9uVGV4dChcIlx1NTIyMFx1OTY2NFx1ODlDNFx1NTIxOVwiKVxuICAgICAgICAgICAgICAgICAgICAuc2V0V2FybmluZygpXG4gICAgICAgICAgICAgICAgICAgIC5vbkNsaWNrKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnJ1bGVzLnNwbGljZShpbmRleCwgMSk7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIHRoaXMuZGlzcGxheSgpO1xuICAgICAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgICAgICk7XG4gICAgICAgIH0pO1xuXG4gICAgICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgICAgICAgLmFkZEJ1dHRvbigoYnV0dG9uOiBCdXR0b25Db21wb25lbnQpID0+IGJ1dHRvblxuICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KFwiXHU2REZCXHU1MkEwXHU4OUM0XHU1MjE5XCIpXG4gICAgICAgICAgICAgICAgLnNldEN0YSgpXG4gICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5ydWxlcy5wdXNoKHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGlkOiBgcnVsZS0ke0RhdGUubm93KCl9YCxcbiAgICAgICAgICAgICAgICAgICAgICAgIGVuYWJsZWQ6IHRydWUsXG4gICAgICAgICAgICAgICAgICAgICAgICBtYXRjaFR5cGU6IFwiZnJvbnRtYXR0ZXJcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIGZpZWxkOiBcImNhdGVnb3J5XCIsXG4gICAgICAgICAgICAgICAgICAgICAgICB2YWx1ZTogXCJcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIHRhcmdldEZvbGRlcjogXCJcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIHByaW9yaXR5OiB0aGlzLnBsdWdpbi5zZXR0aW5ncy5ydWxlcy5sZW5ndGggKyAxLFxuICAgICAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMuZGlzcGxheSgpO1xuICAgICAgICAgICAgICAgIH0pXG4gICAgICAgICAgICApO1xuICAgIH1cblxuICAgIHByaXZhdGUgcmVuZGVyV2VyZWFkTWFwKGNvbnRhaW5lcjogSFRNTEVsZW1lbnQpOiB2b2lkIHtcbiAgICAgICAgY29uc3QgbWFwID0gdGhpcy5wbHVnaW4uc2V0dGluZ3Mud2VyZWFkQ2F0ZWdvcnlNYXA7XG4gICAgICAgIGNvbnN0IGVudHJpZXMgPSBPYmplY3QuZW50cmllcyhtYXApLnNvcnQoKFthXSwgW2JdKSA9PiBhLmxvY2FsZUNvbXBhcmUoYikpO1xuXG4gICAgICAgIGlmIChlbnRyaWVzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgY29udGFpbmVyLmNyZWF0ZUVsKFwicFwiLCB7XG4gICAgICAgICAgICAgICAgdGV4dDogXCJcdTY2ODJcdTY1RTBcdTY2MjBcdTVDMDRcdUZGMENcdThCRjdcdTZERkJcdTUyQTBcdTVGQUVcdTRGRTFcdThCRkJcdTRFNjZcdTUyMDZcdTdDN0JcdTY2MjBcdTVDMDRcdTYyMTZcdTcwQjlcdTUxRkJcdTMwMENcdTVCRkNcdTUxNjVcdTVGNTNcdTUyNERcdTY1ODdcdTRFRjZcdTUyMDZcdTdDN0JcdTMwMERcdTMwMDJcIixcbiAgICAgICAgICAgICAgICBjbHM6IFwic2V0dGluZy1pdGVtLWRlc2NyaXB0aW9uXCIsXG4gICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuXG4gICAgICAgIGZvciAoY29uc3QgW2NhdGVnb3J5LCBmb2xkZXJdIG9mIGVudHJpZXMpIHtcbiAgICAgICAgICAgIGxldCBjdXJyZW50Rm9sZGVyID0gZm9sZGVyO1xuXG4gICAgICAgICAgICBuZXcgU2V0dGluZyhjb250YWluZXIpXG4gICAgICAgICAgICAgICAgLnNldE5hbWUoY2F0ZWdvcnkpXG4gICAgICAgICAgICAgICAgLnNldERlc2MoYFx1NUY1M1x1NTI0RFx1NjYyMFx1NUMwNDogJHtmb2xkZXIgfHwgXCJcdUZGMDhcdTY3MkFcdThCQkVcdTdGNkVcdUZGMDlcIn1gKVxuICAgICAgICAgICAgICAgIC5hZGRUZXh0KHRleHQgPT4gdGV4dFxuICAgICAgICAgICAgICAgICAgICAuc2V0UGxhY2Vob2xkZXIoXCJcdTRFNjZcdTY3QjYvXHU3NkVFXHU2ODA3XHU2NTg3XHU0RUY2XHU1OTM5XCIpXG4gICAgICAgICAgICAgICAgICAgIC5zZXRWYWx1ZShjdXJyZW50Rm9sZGVyKVxuICAgICAgICAgICAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy53ZXJlYWRDYXRlZ29yeU1hcFtjYXRlZ29yeV0gPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgICAgICB9KVxuICAgICAgICAgICAgICAgIClcbiAgICAgICAgICAgICAgICAuYWRkQnV0dG9uKChidXR0b246IEJ1dHRvbkNvbXBvbmVudCkgPT4gYnV0dG9uXG4gICAgICAgICAgICAgICAgICAgIC5zZXRCdXR0b25UZXh0KFwiXHU1MjIwXHU5NjY0XCIpXG4gICAgICAgICAgICAgICAgICAgIC5zZXRXYXJuaW5nKClcbiAgICAgICAgICAgICAgICAgICAgLm9uQ2xpY2soYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgZGVsZXRlIHRoaXMucGx1Z2luLnNldHRpbmdzLndlcmVhZENhdGVnb3J5TWFwW2NhdGVnb3J5XTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnNhdmVTZXR0aW5ncygpO1xuICAgICAgICAgICAgICAgICAgICAgICAgdGhpcy5kaXNwbGF5KCk7XG4gICAgICAgICAgICAgICAgICAgIH0pXG4gICAgICAgICAgICAgICAgKTtcbiAgICAgICAgfVxuICAgIH1cbn1cbiJdLAogICJtYXBwaW5ncyI6ICI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLElBQUFBLG1CQUFzQzs7O0FDR3RDLFNBQVMsZ0JBQWdCLFFBQXdCO0FBQzdDLFNBQU8sT0FBTyxRQUFRLGNBQWMsRUFBRSxFQUFFLEtBQUs7QUFDakQ7QUFFQSxTQUFTLGVBQWUsTUFBYSxLQUFtQztBQUNwRSxTQUFPLElBQUksY0FBYyxhQUFhLElBQUksR0FBRyxlQUFlLENBQUM7QUFDakU7QUFFQSxTQUFTLGFBQWEsYUFBZ0Q7QUFDbEUsUUFBTSxNQUFNLFlBQVk7QUFDeEIsTUFBSSxNQUFNLFFBQVEsR0FBRyxHQUFHO0FBQ3BCLFdBQU8sSUFBSSxJQUFJLFVBQVEsT0FBTyxJQUFJLEVBQUUsS0FBSyxDQUFDLEVBQUUsT0FBTyxPQUFPO0FBQUEsRUFDOUQ7QUFDQSxNQUFJLE9BQU8sUUFBUSxVQUFVO0FBQ3pCLFdBQU8sSUFBSSxNQUFNLFNBQVMsRUFBRSxJQUFJLFVBQVEsS0FBSyxLQUFLLENBQUMsRUFBRSxPQUFPLE9BQU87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
