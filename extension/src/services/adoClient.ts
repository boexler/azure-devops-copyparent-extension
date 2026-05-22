import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds, IProjectPageService } from "azure-devops-extension-api";
import { AdoWorkItem } from "shared/types";

/** REST client for Azure DevOps Work Item Tracking using the extension user token. */
export class AdoClient {
  constructor(
    private readonly orgUrl: string,
    private readonly projectName: string,
    private readonly getToken: () => Promise<string>
  ) {}

  /** Creates an AdoClient from the current extension host context. */
  static async create(): Promise<AdoClient> {
    const projectService = await SDK.getService<IProjectPageService>(CommonServiceIds.ProjectPageService);
    const project = await projectService.getProject();
    if (!project?.name) {
      throw new Error("Projektname konnte nicht geladen werden.");
    }

    const host = SDK.getHost();
    const orgUrl = `https://dev.azure.com/${host.name}`;
    return new AdoClient(orgUrl, project.name, () => SDK.getAccessToken());
  }

  private buildUrl(path: string): string {
    const base = this.orgUrl.replace(/\/$/, "");
    return `${base}/${encodeURIComponent(this.projectName)}${path}`;
  }

  private async request<T>(url: string, init?: RequestInit): Promise<T> {
    const token = await this.getToken();
    const response = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(init?.headers ?? {})
      }
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`ADO API Fehler ${response.status} für ${url}: ${body}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  /** Loads a work item with optional relation expansion. */
  async getWorkItem(workItemId: number, expandRelations = true): Promise<AdoWorkItem> {
    const expand = expandRelations ? "&$expand=relations" : "";
    const url =
      this.buildUrl(`/_apis/wit/workitems/${workItemId}?api-version=7.1${expand}`);
    return this.request<AdoWorkItem>(url);
  }

  /** Returns the set of field reference names defined on a work item type. */
  async getWorkItemTypeFields(workItemType: string): Promise<Set<string>> {
    const url = this.buildUrl(
      `/_apis/wit/workitemtypes/${encodeURIComponent(workItemType)}/fields?api-version=7.1`
    );
    const result = await this.request<{ value: Array<{ referenceName: string }> }>(url);
    return new Set(result.value.map((field) => field.referenceName));
  }

  /** Applies a JSON Patch document to a work item. */
  async updateWorkItem(workItemId: number, patch: Array<Record<string, unknown>>): Promise<void> {
    if (patch.length === 0) {
      return;
    }

    const url = this.buildUrl(`/_apis/wit/workitems/${workItemId}?api-version=7.1`);
    await this.request(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json-patch+json"
      },
      body: JSON.stringify(patch)
    });
  }

  /** Returns parent work item IDs from hierarchy-reverse relations. */
  getParentIds(workItem: AdoWorkItem): number[] {
    return (workItem.relations ?? [])
      .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Reverse")
      .map((relation) => extractWorkItemId(relation.url))
      .filter((id): id is number => id !== null);
  }

  /** Returns child work item IDs from hierarchy-forward relations. */
  getChildIds(workItem: AdoWorkItem): number[] {
    return (workItem.relations ?? [])
      .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Forward")
      .map((relation) => extractWorkItemId(relation.url))
      .filter((id): id is number => id !== null);
  }
}

/** Extracts a work item ID from a relation or work item URL. */
export function extractWorkItemId(relationOrWorkItemUrl: string): number | null {
  const match = relationOrWorkItemUrl.match(/workItems\/(\d+)(?:\?|$)/i);
  return match ? Number.parseInt(match[1], 10) : null;
}

/** Returns the work item type name from loaded fields. */
export function getWorkItemType(workItem: AdoWorkItem): string {
  return String(workItem.fields["System.WorkItemType"] ?? "");
}

/** Deep-equality check for work item field values. */
export function valuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }

  if (left == null && right == null) {
    return true;
  }

  return JSON.stringify(left) === JSON.stringify(right);
}
