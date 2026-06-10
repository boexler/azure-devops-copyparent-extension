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

/** Returns true for Microsoft VSTS standard fields that add noise to the config UI. */
export function isMicrosoftVstsField(referenceName: string): boolean {
  return referenceName.startsWith("Microsoft.VSTS.");
}

/** Returns true for custom or inherited process fields. */
export function isCustomEpicField(field: EpicFieldDefinition): boolean {
  if (field.referenceName.startsWith("Custom.")) {
    return true;
  }

  return field.customization === "custom" || field.customization === "inherited";
}

/** Filters Epic fields for the config UI, prioritizing custom process fields. */
export function filterConfigurableEpicFields(fields: EpicFieldDefinition[]): EpicFieldDefinition[] {
  return fields.filter((field) => {
    if (isSystemField(field.referenceName) || isMicrosoftVstsField(field.referenceName)) {
      return false;
    }

    if (isCustomEpicField(field)) {
      return true;
    }

    return !field.readOnly;
  });
}

/** Splits configurable Epic fields into custom and other groups for the config UI. */
export function groupEpicFieldsForDisplay(fields: EpicFieldDefinition[]): {
  customFields: EpicFieldDefinition[];
  otherFields: EpicFieldDefinition[];
} {
  const customFields: EpicFieldDefinition[] = [];
  const otherFields: EpicFieldDefinition[] = [];

  for (const field of fields) {
    if (isCustomEpicField(field)) {
      customFields.push(field);
    } else {
      otherFields.push(field);
    }
  }

  return {
    customFields: sortEpicFields(customFields),
    otherFields: sortEpicFields(otherFields)
  };
}
