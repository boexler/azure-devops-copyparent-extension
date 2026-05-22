import {
  CONFIG_DOCUMENT_ID,
  EXTENSION_ID,
  EXTENSION_PUBLISHER,
  ProjectCopyConfig
} from "../../../shared/types.js";

const DEFAULT_CONFIG: ProjectCopyConfig = {
  webhookUrl: "",
  selectedFieldReferenceNames: [],
  enabled: false
};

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

function extractOrganizationName(collectionBaseUrl: string): string {
  const url = new URL(collectionBaseUrl);
  const parts = url.pathname.split("/").filter(Boolean);
  return parts[0] ?? url.hostname;
}

export async function loadProjectConfig(
  collectionBaseUrl: string,
  projectId: string
): Promise<ProjectCopyConfig> {
  const org = extractOrganizationName(collectionBaseUrl);
  const publisher = process.env.EXTENSION_PUBLISHER ?? EXTENSION_PUBLISHER;
  const extensionId = process.env.EXTENSION_ID ?? EXTENSION_ID;

  const url =
    `https://extmgmt.dev.azure.com/${org}/_apis/ExtensionManagement/InstalledExtensions/` +
    `${publisher}/${extensionId}/Data/Scopes/Default/Current/Collections/${projectId}/Documents/` +
    `${CONFIG_DOCUMENT_ID}?api-version=7.1-preview.1`;

  const response = await fetch(url, {
    headers: {
      Authorization: authHeader(),
      Accept: "application/json"
    }
  });

  if (response.status === 404) {
    return DEFAULT_CONFIG;
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Extension-Konfiguration konnte nicht geladen werden: ${response.status} ${body}`);
  }

  return { ...DEFAULT_CONFIG, ...(await response.json()) };
}
