import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds, IProjectPageService } from "azure-devops-extension-api";
import { EpicFieldDefinition } from "shared/types";
import { filterConfigurableEpicFields } from "./configStorage";

interface WorkItemTypeFieldResponse {
  value: Array<{
    referenceName: string;
    name: string;
    type: string;
    readOnly: boolean;
  }>;
}

async function getProjectContext(): Promise<{ orgUrl: string; projectName: string }> {
  const projectService = await SDK.getService<IProjectPageService>(CommonServiceIds.ProjectPageService);
  const project = await projectService.getProject();
  if (!project?.name) {
    throw new Error("Projektname konnte nicht geladen werden.");
  }

  const host = SDK.getHost();
  const orgUrl = `https://dev.azure.com/${host.name}`;
  return { orgUrl, projectName: project.name };
}

export async function loadEpicFields(): Promise<EpicFieldDefinition[]> {
  const { orgUrl, projectName } = await getProjectContext();
  const token = await SDK.getAccessToken();
  const url =
    `${orgUrl}/${encodeURIComponent(projectName)}/_apis/wit/workitemtypes/Epic/fields?` +
    "api-version=7.1";

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Epic-Felder konnten nicht geladen werden: ${response.status} ${body}`);
  }

  const result = (await response.json()) as WorkItemTypeFieldResponse;
  return filterConfigurableEpicFields(
    result.value.map((field) => ({
      referenceName: field.referenceName,
      name: field.name,
      type: field.type,
      readOnly: field.readOnly
    }))
  );
}
