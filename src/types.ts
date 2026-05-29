export type MatchType = "frontmatter" | "tag" | "filename" | "folder" | "weread-category";

export interface CategorizerRule {
    id: string;
    enabled: boolean;
    matchType: MatchType;
    field?: string;
    value: string;
    targetFolder: string;
    priority: number;
}

export interface CategorizerSettings {
    enabled: boolean;
    moveOnCreate: boolean;
    scanOnStartup: boolean;
    logToConsole: boolean;
    rules: CategorizerRule[];
    wereadCategoryMap: Record<string, string>;
}
