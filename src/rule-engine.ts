import { App, TFile } from "obsidian";
import { CategorizerRule, CategorizerSettings } from "./types";

function normalizeFolder(folder: string): string {
    return folder.replace(/^\/+|\/+$/g, "").trim();
}

function getFrontmatter(file: TFile, app: App): Record<string, unknown> {
    return app.metadataCache.getFileCache(file)?.frontmatter ?? {};
}

function getTagValues(frontmatter: Record<string, unknown>): string[] {
    const raw = frontmatter.tags;
    if (Array.isArray(raw)) {
        return raw.map(item => String(item).trim()).filter(Boolean);
    }
    if (typeof raw === "string") {
        return raw.split(/[,;\s]+/).map(item => item.trim()).filter(Boolean);
    }
    return [];
}

function normalizePathValue(value: string): string {
    return normalizeFolder(value).toLowerCase();
}

function getFolderCandidates(file: TFile): string[] {
    const normalizedPath = normalizeFolder(file.parent?.path ?? "");
    const segments = normalizedPath.split("/").filter(Boolean);
    const folderName = segments[segments.length - 1] ?? "";

    return Array.from(new Set([
        normalizedPath,
        folderName,
    ].filter(Boolean)));
}

export function isWereadNote(file: TFile, app: App): boolean {
    const fm = getFrontmatter(file, app);
    return fm.doc_type === "weread-highlights-reviews";
}

export async function getWereadCategory(file: TFile, app: App): Promise<string | null> {
    if (!isWereadNote(file, app)) return null;

    const content = await app.vault.cachedRead(file);
    const match = content.match(/^> - 分类：\s*(.+)$/m);
    return match ? match[1].trim() : null;
}

export async function matchesRule(
    file: TFile,
    app: App,
    rule: CategorizerRule,
    wereadCategory?: string | null,
): Promise<boolean> {
    const frontmatter = getFrontmatter(file, app);

    switch (rule.matchType) {
        case "frontmatter": {
            if (!rule.field) return false;
            const value = frontmatter[rule.field];
            if (Array.isArray(value)) {
                return value.some(item => String(item).trim() === rule.value.trim());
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
            return getFolderCandidates(file)
                .map(normalizePathValue)
                .includes(matchValue);
        }
        case "weread-category": {
            const cat = wereadCategory ?? await getWereadCategory(file, app);
            return cat !== null && cat === rule.value.trim();
        }
        default:
            return false;
    }
}

export async function createFolderIfNeeded(app: App, folderPath: string): Promise<void> {
    const normalized = normalizeFolder(folderPath);
    if (!normalized) return;
    await app.vault.createFolder(normalized);
}

export async function classifyFile(
    app: App,
    file: TFile,
    settings: CategorizerSettings,
): Promise<{ moved: boolean; newPath?: string }> {
    if (!settings.enabled) {
        return { moved: false };
    }

    const wereadCategory = isWereadNote(file, app)
        ? await getWereadCategory(file, app)
        : null;

    if (wereadCategory && settings.wereadCategoryMap[wereadCategory]) {
        const folder = normalizeFolder(settings.wereadCategoryMap[wereadCategory]);
        if (folder) {
            await createFolderIfNeeded(app, folder);
            const targetPath = `${folder}/${file.name}`;
            await app.fileManager.renameFile(file, targetPath);
            if (settings.logToConsole) {
                console.log(`[AutoWereadCategorizer] 微信读书分类 "${wereadCategory}" -> ${file.path} -> ${targetPath}`);
            }
            return { moved: true, newPath: targetPath };
        }
    }

    const rules = [...settings.rules]
        .filter(rule => rule.enabled)
        .sort((a, b) => a.priority - b.priority);

    for (const rule of rules) {
        if (!(await matchesRule(file, app, rule, wereadCategory))) continue;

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

export async function scanVaultForUncategorizedFiles(
    app: App,
    settings: CategorizerSettings,
): Promise<TFile[]> {
    const files = app.vault.getMarkdownFiles();
    const targetFolders = settings.rules
        .filter(rule => rule.enabled)
        .map(rule => normalizeFolder(rule.targetFolder));

    const mappedFolders = Object.values(settings.wereadCategoryMap).map(normalizeFolder);
    const allTargets = [...targetFolders, ...mappedFolders];

    const results: TFile[] = [];

    for (const file of files) {
        if (allTargets.some(folder => file.path.startsWith(`${folder}/`))) {
            continue;
        }

        const wereadCategory = isWereadNote(file, app)
            ? await getWereadCategory(file, app)
            : null;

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
