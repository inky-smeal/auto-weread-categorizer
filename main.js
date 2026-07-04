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
function resolveTargetFolder(folder) {
  const normalized = normalizeFolder(folder);
  if (!normalized) return "";
  if (normalized === "\u4E66\u67B6" || normalized.startsWith("\u4E66\u67B6/")) {
    return normalized;
  }
  return `\u4E66\u67B6/${normalized}`;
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
async function findSimilarFolder(app, folder, settings) {
  const segments = folder.split("/");
  if (segments.length < 2 || segments[0] !== "\u4E66\u67B6") return null;
  const folderName = segments[segments.length - 1];
  if (folderName.length < 2) return null;
  const bookshelf = app.vault.getAbstractFileByPath("\u4E66\u67B6");
  if (!bookshelf || !("children" in bookshelf)) return null;
  for (const child of bookshelf.children) {
    if (!("children" in child)) continue;
    if (child.name.includes(folderName) || folderName.includes(child.name)) {
      const merged = `\u4E66\u67B6/${child.name}`;
      if (settings.logToConsole) {
        console.log(`[AutoWereadCategorizer] \u667A\u80FD\u5408\u5E76\uFF1A${folder} \u2192 ${merged}`);
      }
      return merged;
    }
  }
  return null;
}
async function resolveTargetWithMerge(app, rawFolder, settings) {
  const folder = resolveTargetFolder(rawFolder);
  if (!folder) return null;
  if (app.vault.getAbstractFileByPath(folder)) return folder;
  const merged = await findSimilarFolder(app, folder, settings);
  if (merged) return merged;
  if (!settings.autoCreateMissingFolders) {
    if (settings.logToConsole) {
      console.log(`[AutoWereadCategorizer] \u8DF3\u8FC7\u672A\u5B58\u5728\u7684\u5206\u7C7B\u76EE\u5F55: ${folder}`);
    }
    return null;
  }
  await createFolderIfNeeded(app, folder);
  return folder;
}
async function createFolderIfNeeded(app, folderPath) {
  const normalized = normalizeFolder(folderPath);
  if (!normalized) return false;
  if (app.vault.getAbstractFileByPath(normalized)) {
    return true;
  }
  await app.vault.createFolder(normalized);
  return true;
}
async function autoDetectMapping(app, wereadCategory, settings) {
  const categoryPrefix = wereadCategory.split("-")[0];
  if (!categoryPrefix) return null;
  const bookshelf = app.vault.getAbstractFileByPath("\u4E66\u67B6");
  if (!bookshelf || !("children" in bookshelf)) return null;
  for (const child of bookshelf.children) {
    if (!("children" in child)) continue;
    if (child.name === categoryPrefix) {
      const folder = `\u4E66\u67B6/${child.name}`;
      settings.wereadCategoryMap[wereadCategory] = folder;
      if (settings.logToConsole) {
        console.log(`[AutoWereadCategorizer] \u81EA\u52A8\u53D1\u73B0\u6620\u5C04\uFF1A${wereadCategory} \u2192 ${folder}`);
      }
      return folder;
    }
  }
  return null;
}

// Extract book metadata from weread note for AI classification
async function extractBookMetadata(file, app) {
  var fm = getFrontmatter(file, app);
  var content = await app.vault.cachedRead(file);
  var title = fm.title || "";
  if (!title) {
    var titleMatch = content.match(/^> - 书名：\s*(.+)$/m);
    title = titleMatch ? titleMatch[1].trim() : "";
  }
  var author = fm.author || "";
  if (!author) {
    var authorMatch = content.match(/^> - 作者：\s*(.+)$/m);
    author = authorMatch ? authorMatch[1].trim() : "";
  }
  var intro = "";
  var introMatch = content.match(/^> - 简介：\s*(.+)$/m);
  if (introMatch) {
    intro = introMatch[1].trim();
    if (intro.length > 500) {
      intro = intro.substring(0, 500) + "...";
    }
  }
  return { title, author, intro };
}

// Get available bookshelf subfolders (exclude 待分类)
function getAvailableBookshelfFolders(app) {
  var bookshelf = app.vault.getAbstractFileByPath("书架");
  if (!bookshelf || !("children" in bookshelf)) return [];
  var result = [];
  for (var i = 0; i < bookshelf.children.length; i++) {
    var child = bookshelf.children[i];
    if (!("children" in child)) continue;
    if (child.name === "待分类") continue;
    result.push("书架/" + child.name);
  }
  return result;
}

// Dedup helper: only show Notice when the message differs from the last one
var _lastAiErrorNotice = "";
function _showAiErrorOnce(msg) {
  if (msg !== _lastAiErrorNotice) {
    _lastAiErrorNotice = msg;
    new import_obsidian2.Notice("[AI分类] " + msg, 8000);
  }
}

// Call AI API to classify a book into the best-matching bookshelf folder
async function callAIClassification(app, file, settings, wereadCategory) {
  if (!settings.aiEnabled) return null;
  if (!settings.aiEndpoint || !settings.aiApiKey || !settings.aiModel) {
    if (settings.logToConsole) {
      console.log("[AutoWereadCategorizer] AI classification is enabled but configuration is incomplete");
    }
    return null;
  }
  var meta = await extractBookMetadata(file, app);
  var folders = getAvailableBookshelfFolders(app);
  if (folders.length === 0) return null;
  var prompt = settings.aiPromptTemplate;
  prompt = prompt.replace(/\{\{title\}\}/g, meta.title || "(unknown)");
  prompt = prompt.replace(/\{\{author\}\}/g, meta.author || "(unknown)");
  prompt = prompt.replace(/\{\{wereadCategory\}\}/g, wereadCategory || "(unknown)");
  prompt = prompt.replace(/\{\{intro\}\}/g, meta.intro || "(no description)");
  prompt = prompt.replace(/\{\{folderList\}\}/g, folders.join("\n"));
  if (settings.logToConsole) {
    console.log("[AutoWereadCategorizer] Calling AI classification for: " + (meta.title || "unknown book"));
  }
  try {
    var timeoutMs = settings.aiTimeout || 15000;
    var apiPromise = import_obsidian2.requestUrl({
      url: settings.aiEndpoint,
      method: "POST",
      contentType: "application/json",
      headers: {
        "Authorization": "Bearer " + settings.aiApiKey
      },
      body: JSON.stringify({
        model: settings.aiModel,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
        max_tokens: 50
      }),
      throw: false
    });
    var timeoutPromise = new Promise(function(_, reject) {
      setTimeout(function() { reject(new Error("Timeout")); }, timeoutMs);
    });
    var response = await Promise.race([apiPromise, timeoutPromise]);
    if (response.status !== 200) {
      var errMsg = "API 返回状态码 " + response.status;
      // Try to extract error detail from response body
      try {
        var errData = typeof response.json === "object" && response.json ? response.json : JSON.parse(response.text || "{}");
        if (errData.error && errData.error.message) {
          errMsg += ": " + errData.error.message;
        }
      } catch (_) {}
      if (settings.logToConsole) {
        console.log("[AutoWereadCategorizer] " + errMsg);
        if (response.text) console.log("[AutoWereadCategorizer] Response body: " + response.text.substring(0, 500));
      }
      _showAiErrorOnce(errMsg + "。请检查 API 地址、Key 和模型名称是否正确");
      return null;
    }
    var data = response.json;
    if (typeof data !== "object" || !data) {
      try { data = JSON.parse(response.text || "{}"); } catch (e) {
        if (settings.logToConsole) {
          console.log("[AutoWereadCategorizer] AI response is not valid JSON: " + (response.text || "").substring(0, 200));
        }
        _showAiErrorOnce("API 返回的不是 JSON 格式，请检查 API 地址是否正确（应为 chat/completions 端点）");
        return null;
      }
    }
    var rawAnswer = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content || "").trim();
    if (!rawAnswer) {
      if (settings.logToConsole) {
        console.log("[AutoWereadCategorizer] AI returned empty response. Full response: " + JSON.stringify(data).substring(0, 300));
      }
      return null;
    }
    // Tier 1: exact match on full path or folder name
    for (var i = 0; i < folders.length; i++) {
      if (rawAnswer === folders[i] || rawAnswer === folders[i].replace("书架/", "")) {
        return folders[i];
      }
    }
    // Tier 2: AI answer contains a folder name
    for (var i = 0; i < folders.length; i++) {
      if (rawAnswer.indexOf(folders[i].replace("书架/", "")) !== -1) {
        return folders[i];
      }
    }
    // Tier 3: a folder name contains the AI answer
    for (var i = 0; i < folders.length; i++) {
      var folderName = folders[i].replace("书架/", "");
      if (folderName.indexOf(rawAnswer) !== -1) {
        return folders[i];
      }
    }
    if (settings.logToConsole) {
      console.log("[AutoWereadCategorizer] AI returned unrecognized folder: \"" + rawAnswer + "\"");
    }
    _showAiErrorOnce("AI 返回了无法匹配的文件夹名: \"" + rawAnswer + "\"。已跳过，请检查书架文件夹列表");
    return null;
  } catch (err) {
    var errStr = err && err.message ? err.message : String(err);
    if (settings.logToConsole) {
      console.log("[AutoWereadCategorizer] AI API error: " + errStr);
    }
    if (errStr === "Timeout") {
      _showAiErrorOnce("AI API 请求超时，请检查网络或增加超时时间");
    } else {
      _showAiErrorOnce("AI API 请求失败: " + errStr + "。请检查 API 地址是否正确");
    }
    return null;
  }
}

async function classifyFile(app, file, settings) {
  if (!settings.enabled) {
    console.log("[AutoWereadCategorizer] SKIP: plugin disabled");
    return { moved: false };
  }
  var _isWeread = isWereadNote(file, app);
  var wereadCategory = _isWeread ? await getWereadCategory(file, app) : null;
  console.log("[AutoWereadCategorizer] FILE: " + file.path + " | weread=" + _isWeread + " | cat=" + (wereadCategory || "(none)") + " | inMap=" + !!(wereadCategory && settings.wereadCategoryMap[wereadCategory]));
  if (!wereadCategory && _isWeread) {
    const parentFolder = file.parent?.name ?? "";
    if (parentFolder) {
      const matchedKey = Object.keys(settings.wereadCategoryMap).find(
        (key) => key.startsWith(parentFolder + "-")
      );
      if (matchedKey) {
        wereadCategory = matchedKey;
        if (settings.logToConsole) {
          console.log(`[AutoWereadCategorizer] \u56DE\u9000\u5339\u914D\uFF1A\u6587\u4EF6\u5939 "${parentFolder}" \u2192 \u6620\u5C04\u952E "${matchedKey}"`);
        }
      }
    }
  }
  let newMapping;
  if (wereadCategory && !settings.wereadCategoryMap[wereadCategory]) {
    const autoFolder = await autoDetectMapping(app, wereadCategory, settings);
    if (autoFolder) {
      newMapping = { category: wereadCategory, folder: autoFolder };
    }
  }
  if (wereadCategory && settings.wereadCategoryMap[wereadCategory]) {
    const folder = await resolveTargetWithMerge(app, settings.wereadCategoryMap[wereadCategory], settings);
    if (folder) {
      const targetPath = `${folder}/${file.name}`;
      await app.fileManager.renameFile(file, targetPath);
      if (settings.logToConsole) {
        console.log(`[AutoWereadCategorizer] \u5FAE\u4FE1\u8BFB\u4E66\u5206\u7C7B "${wereadCategory}" -> ${file.path} -> ${targetPath}`);
      }
      return { moved: true, newPath: targetPath, newMapping };
    }
  }
  const rules = [...settings.rules].filter((rule) => rule.enabled).sort((a, b) => a.priority - b.priority);
  for (const rule of rules) {
    if (!await matchesRule(file, app, rule, wereadCategory)) continue;
    const folder = await resolveTargetWithMerge(app, rule.targetFolder, settings);
    if (!folder) continue;
    const targetPath = `${folder}/${file.name}`;
    await app.fileManager.renameFile(file, targetPath);
    if (settings.logToConsole) {
      console.log(`[AutoWereadCategorizer] moved ${file.path} -> ${targetPath}`);
    }
    return { moved: true, newPath: targetPath, newMapping };
  }
  // AI classification fallback -- for weread notes that couldn't be matched
  // Only runs when file is still in 待分类 to avoid re-processing already-classified files
  var _inInbox = file.parent && (file.parent.name === "待分类");
  if (_isWeread && _inInbox) {
    if (settings.logToConsole) {
      console.log("[AutoWereadCategorizer] Entering AI fallback, category=" + (wereadCategory || "none"));
    }
    var aiFolder = await callAIClassification(app, file, settings, wereadCategory);
    if (aiFolder) {
      // Cache by category if available, otherwise cache by bookId to prevent re-calls
      if (wereadCategory) {
        settings.wereadCategoryMap[wereadCategory] = aiFolder;
        newMapping = { category: wereadCategory, folder: aiFolder };
      }
      var resolved = await resolveTargetWithMerge(app, aiFolder, settings);
      if (resolved) {
        var aiTargetPath = resolved + "/" + file.name;
        await app.fileManager.renameFile(file, aiTargetPath);
        if (settings.logToConsole) {
          console.log("[AutoWereadCategorizer] AI classified \"" + (wereadCategory || "no-cat") + "\" -> " + aiTargetPath);
        }
        new import_obsidian2.Notice("AI 分类：" + (file.basename || file.name) + " → " + resolved.replace("书架/", ""));
        return { moved: true, newPath: aiTargetPath, newMapping };
      }
    }
  }
  console.log("[AutoWereadCategorizer] NO MATCH: " + file.path + " | cat=" + (wereadCategory || "none") + " | weread=" + _isWeread);
  return { moved: false, newMapping };
}
async function scanVaultForUncategorizedFiles(app, settings) {
  const files = app.vault.getMarkdownFiles();
  const targetFolders = settings.rules.filter((rule) => rule.enabled).map((rule) => resolveTargetFolder(rule.targetFolder));
  const mappedFolders = Object.values(settings.wereadCategoryMap).map(resolveTargetFolder);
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
    new import_obsidian.Setting(containerEl).setName("\u7F3A\u5931\u5206\u7C7B\u76EE\u5F55\u65F6\u81EA\u52A8\u521B\u5EFA").setDesc("\u5173\u95ED\u65F6\u53EA\u4F1A\u653E\u5165\u5DF2\u5B58\u5728\u7684\u4E66\u67B6\u7C7B\u522B\uFF1B\u5F00\u542F\u540E\u624D\u4F1A\u4E3A\u7F3A\u5931\u5206\u7C7B\u81EA\u52A8\u65B0\u5EFA\u76EE\u5F55").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.autoCreateMissingFolders).onChange(async (value) => {
        this.plugin.settings.autoCreateMissingFolders = value;
        await this.plugin.saveSettings();
      })
    );
    containerEl.createEl("h2", { text: "AI \u667A\u80FD\u5206\u7C7B" });
    containerEl.createEl("p", {
      text: "\u5F53\u5206\u7C7B\u6620\u5C04\u8868\u548C\u81EA\u5B9A\u4E49\u89C4\u5219\u90FD\u65E0\u6CD5\u5339\u914D\u65F6\uFF0C\u4F7F\u7528 AI \u6839\u636E\u4E66\u7C4D\u7B80\u4ECB\u81EA\u52A8\u9009\u62E9\u6700\u5408\u9002\u7684\u4E66\u67B6\u6587\u4EF6\u5939\u3002\u9700\u586B\u5199 OpenAI \u517C\u5BB9 API \u914D\u7F6E\u3002",
      cls: "setting-item-description"
    });
    new import_obsidian.Setting(containerEl).setName("\u542F\u7528 AI \u5206\u7C7B").setDesc("\u6253\u5F00\u540E\uFF0C\u63D2\u4EF6\u4F1A\u5728\u5206\u7C7B\u5931\u8D25\u65F6\u8C03\u7528 AI \u8FDB\u884C\u667A\u80FD\u5206\u7C7B").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.aiEnabled).onChange(async (value) => {
        this.plugin.settings.aiEnabled = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian.Setting(containerEl).setName("API \u5730\u5740").setDesc("OpenAI \u517C\u5BB9\u7684 API \u7AEF\u70B9").addText(
      (text) => { text.setPlaceholder("https://api.openai.com/v1/chat/completions"); text.setValue(this.plugin.settings.aiEndpoint || ""); text.onChange(async (value) => { this.plugin.settings.aiEndpoint = value; await this.plugin.saveSettings(); }); return text; }
    );
    new import_obsidian.Setting(containerEl).setName("API Key").setDesc("\u60A8\u7684 API \u5BC6\u94A5\uFF0C\u5B58\u50A8\u5728\u672C\u5730 data.json \u4E2D\u3002\u8BF7\u59A5\u5584\u4FDD\u7BA1\u3002").addText(
      (text) => { text.setPlaceholder("sk-..."); text.setValue(this.plugin.settings.aiApiKey || ""); text.inputEl.type = "password"; text.onChange(async (value) => { this.plugin.settings.aiApiKey = value; await this.plugin.saveSettings(); }); return text; }
    );
    new import_obsidian.Setting(containerEl).setName("\u6A21\u578B\u540D\u79F0").setDesc("\u4F8B\u5982 gpt-4o-mini, gpt-4o, deepseek-chat \u7B49").addText(
      (text) => { text.setPlaceholder("gpt-4o-mini"); text.setValue(this.plugin.settings.aiModel || ""); text.onChange(async (value) => { this.plugin.settings.aiModel = value; await this.plugin.saveSettings(); }); return text; }
    );
    new import_obsidian.Setting(containerEl).setName("\u8D85\u65F6\u65F6\u95F4\uFF08\u6BEB\u79D2\uFF09").setDesc("AI API \u8BF7\u6C42\u7684\u8D85\u65F6\u65F6\u95F4\uFF0C\u9ED8\u8BA4 15000ms").addText(
      (text) => { text.setValue(String(this.plugin.settings.aiTimeout || 15000)); text.onChange(async (value) => { const parsed = Number(value); if (!Number.isNaN(parsed) && parsed > 0) { this.plugin.settings.aiTimeout = parsed; await this.plugin.saveSettings(); } }); return text; }
    );
    new import_obsidian.Setting(containerEl).setName("\u63D0\u793A\u8BCD\u6A21\u677F").setDesc("\u53EF\u7528\u53D8\u91CF\uFF1A{{title}}\u3001{{author}}\u3001{{wereadCategory}}\u3001{{intro}}\u3001{{folderList}}\u3002AI \u5E94\u4EC5\u8F93\u51FA\u6587\u4EF6\u5939\u5168\u540D\u3002").addTextArea(
      (text) => { text.setPlaceholder("\u4F60\u662F\u4E00\u4F4D\u56FE\u4E66\u5206\u7C7B\u52A9\u624B..."); text.setValue(this.plugin.settings.aiPromptTemplate || ""); text.onChange(async (value) => { this.plugin.settings.aiPromptTemplate = value; await this.plugin.saveSettings(); }); return text; }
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
  autoCreateMissingFolders: false,
  aiEnabled: false,
  aiEndpoint: "https://api.openai.com/v1/chat/completions",
  aiApiKey: "",
  aiModel: "gpt-4o-mini",
  aiTimeout: 15000,
  aiPromptTemplate: "你是一位图书分类助手。请根据以下书籍信息，将其归类到最合适的书架文件夹中。\n\n你需要从下方列出的文件夹中选择一个。请仅输出你选择的文件夹全名，不要输出任何其他内容，不要解释。\n\n书籍信息：\n- 书名：{{title}}\n- 作者：{{author}}\n- 微信读书原始分类：{{wereadCategory}}\n- 内容简介：{{intro}}\n\n可选的书架文件夹（完整路径）：\n{{folderList}}",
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
      if (file instanceof import_obsidian2.TFile && file.extension === "md" && this.settings.moveOnCreate) {
        void this.handleFile(file);
      }
    }));
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof import_obsidian2.TFile && file.extension === "md" && this.settings.moveOnCreate) {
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
    if (!this.settings.enabled) {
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
      const sourcePath = file.path;
      const result = await classifyFile(this.app, file, this.settings);
      if (result.newMapping) {
        await this.saveSettings();
      }
      if (!result.moved && isWereadNote(file, this.app)) {
        await new Promise((resolve) => setTimeout(resolve, 2e3));
        const currentFile = this.app.vault.getAbstractFileByPath(sourcePath);
        if (currentFile instanceof import_obsidian2.TFile) {
          const retryResult = await classifyFile(this.app, currentFile, this.settings);
          if (retryResult.newMapping) {
            await this.saveSettings();
          }
          if (retryResult.moved) {
            if (retryResult.newPath) {
              this.processingPaths.add(retryResult.newPath);
            }
            await this.cleanupEmptyFolder(sourcePath);
            return retryResult;
          }
        }
      }
      if (result.moved && result.newPath) {
        this.processingPaths.add(result.newPath);
        await this.cleanupEmptyFolder(sourcePath);
      }
      return result;
    } finally {
      this.processingPaths.delete(file.path);
    }
  }
  async cleanupEmptyFolder(filePath) {
    const segments = filePath.split("/");
    if (segments.length < 2) return;
    const folderPath = segments.slice(0, -1).join("/");
    if (!folderPath || folderPath === "\u4E66\u67B6" || folderPath.startsWith("\u4E66\u67B6/")) return;
    const folder = this.app.vault.getAbstractFileByPath(folderPath);
    if (!folder || folder.children === void 0) return;
    if (folder.children.length === 0) {
      await this.app.vault.delete(folder);
      if (this.settings.logToConsole) {
        console.log(`[AutoWereadCategorizer] \u5DF2\u5220\u9664\u7A7A\u5206\u7C7B\u6587\u4EF6\u5939: ${folderPath}`);
      }
    }
  }
};
