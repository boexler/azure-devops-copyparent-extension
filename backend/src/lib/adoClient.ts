import { AdoWorkItem } from "../../../shared/types.js";

function getPat(): string {
  const pat = process.env.AZURE_DEVOPS_PAT;
  if (!pat) {
    throw new Error("AZURE_DEVOPS_PAT ist nicht gesetzt.");
  }
  return pat;
}

function authHeader(): string {
  const pat = getPat();
  return `Basic ${Buffer.from(`:${pat}`).toString("base64")}`;
}

export class AdoClient {
  constructor(
    private readonly collectionBaseUrl: string,
    private readonly projectName: string
  ) {}

  private buildUrl(path: string): string {
    const base = this.collectionBaseUrl.replace(/\/$/, "");
    return `${base}/${encodeURIComponent(this.projectName)}${path}`;
  }

  private async request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await fetch(url, {
      ...init,
      headers: {
        Authorization: authHeader(),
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

  async getWorkItem(workItemId: number, expandRelations = true): Promise<AdoWorkItem> {
    const expand = expandRelations ? "&$expand=relations" : "";
    const url =
      this.buildUrl(`/_apis/wit/workitems/${workItemId}?api-version=7.1${expand}`);
    return this.request<AdoWorkItem>(url);
  }

  async getWorkItemTypeFields(workItemType: string): Promise<Set<string>> {
    const url = this.buildUrl(
      `/_apis/wit/workitemtypes/${encodeURIComponent(workItemType)}/fields?api-version=7.1`
    );
    const result = await this.request<{ value: Array<{ referenceName: string }> }>(url);
    return new Set(result.value.map((field) => field.referenceName));
  }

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

  getParentIds(workItem: AdoWorkItem): number[] {
    return (workItem.relations ?? [])
      .filter((relation: { rel: string }) => relation.rel === "System.LinkTypes.Hierarchy-Reverse")
      .map((relation: { url: string }) => extractWorkItemId(relation.url))
      .filter((id: number | null): id is number => id !== null);
  }

  getChildIds(workItem: AdoWorkItem): number[] {
    return (workItem.relations ?? [])
      .filter((relation: { rel: string }) => relation.rel === "System.LinkTypes.Hierarchy-Forward")
      .map((relation: { url: string }) => extractWorkItemId(relation.url))
      .filter((id: number | null): id is number => id !== null);
  }
}

export function extractWorkItemId(relationOrWorkItemUrl: string): number | null {
  const match = relationOrWorkItemUrl.match(/workItems\/(\d+)(?:\?|$)/i);
  return match ? Number.parseInt(match[1], 10) : null;
}

export function getWorkItemType(workItem: AdoWorkItem): string {
  return String(workItem.fields["System.WorkItemType"] ?? "");
}

export function valuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }

  if (left == null && right == null) {
    return true;
  }

  return JSON.stringify(left) === JSON.stringify(right);
}
