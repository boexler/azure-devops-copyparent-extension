import {
  CONFIG_DOCUMENT_ID,
  EpicFieldDefinition,
  EXTENSION_ID,
  EXTENSION_PUBLISHER,
  ProjectCopyConfig
} from "shared/types";
import * as SDK from "azure-devops-extension-sdk";
import {
  CommonServiceIds,
  IExtensionDataService,
  IProjectPageService
} from "azure-devops-extension-api";

const DEFAULT_CONFIG: ProjectCopyConfig = {
  selectedFieldReferenceNames: [],
  enabled: true
};

async function getDataManager() {
  const dataService = await SDK.getService<IExtensionDataService>(CommonServiceIds.ExtensionDataService);
  const token = await SDK.getAccessToken();
  const extensionId = `${EXTENSION_PUBLISHER}.${EXTENSION_ID}`;
  return dataService.getExtensionDataManager(extensionId, token);
}

export async function getProjectId(): Promise<string> {
  const projectService = await SDK.getService<IProjectPageService>(CommonServiceIds.ProjectPageService);
  const context = await projectService.getProject();
  if (!context?.id) {
    throw new Error("Projektkontext konnte nicht geladen werden.");
  }
  return context.id;
}

export async function loadProjectConfig(): Promise<ProjectCopyConfig> {
  const projectId = await getProjectId();
  const manager = await getDataManager();
  try {
    const stored = await manager.getDocument(projectId, CONFIG_DOCUMENT_ID);
    return { ...DEFAULT_CONFIG, ...(stored as ProjectCopyConfig) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export async function saveProjectConfig(config: ProjectCopyConfig): Promise<void> {
  const projectId = await getProjectId();
  const manager = await getDataManager();
  const payload: ProjectCopyConfig & { id: string } = {
    id: CONFIG_DOCUMENT_ID,
    ...config,
    updatedAt: new Date().toISOString()
  };
  await manager.setDocument(projectId, payload);
}

export function toggleFieldSelection(
  selected: string[],
  referenceName: string,
  checked: boolean
): string[] {
  if (checked) {
    return selected.includes(referenceName) ? selected : [...selected, referenceName];
  }
  return selected.filter((field) => field !== referenceName);
}

export function sortEpicFields(fields: EpicFieldDefinition[]): EpicFieldDefinition[] {
  return [...fields].sort((a, b) => a.name.localeCompare(b.name, "de"));
}

export function isSystemField(referenceName: string): boolean {
  return referenceName.startsWith("System.");
}

export function filterConfigurableEpicFields(fields: EpicFieldDefinition[]): EpicFieldDefinition[] {
  return fields.filter((field) => !field.readOnly && !isSystemField(field.referenceName));
}
