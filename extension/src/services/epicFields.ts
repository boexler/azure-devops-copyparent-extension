import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds, IProjectPageService } from "azure-devops-extension-api";
import { EpicFieldDefinition } from "shared/types";
import { filterConfigurableEpicFields, getProjectId } from "./configStorage";

interface ProcessProjectSummary {
  id: string;
  name: string;
}

interface ProcessSummary {
  typeId: string;
  name: string;
  customizationType?: string;
  parentProcessTypeId?: string;
  isDefault?: boolean;
  projects?: ProcessProjectSummary[];
}

interface ProjectProcessTemplate {
  templateTypeId?: string;
  templateName?: string;
}

interface ProjectCapabilitiesResponse {
  capabilities?: {
    processTemplate?: ProjectProcessTemplate;
  };
}

interface WorkItemTypeSummary {
  name: string;
  referenceName: string;
  isDisabled?: boolean;
}

interface ProcessFieldResponse {
  value: Array<{
    referenceName: string;
    name: string;
    type: string;
    readOnly?: boolean;
    customization?: "system" | "inherited" | "custom";
  }>;
}

interface ProjectWitFieldResponse {
  value: Array<{
    referenceName: string;
    name: string;
    type: string;
    readOnly: boolean;
  }>;
}

const DEFAULT_EPIC_REFERENCE_NAME = "Epic";

/** Builds authorization headers for Azure DevOps REST calls. */
function buildHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/json"
  };
}

/** Resolves the organization base URL from the extension host. */
function getOrgUrl(): string {
  const host = SDK.getHost();
  return `https://dev.azure.com/${host.name}`;
}

/** Returns the current project name from the extension host context. */
async function getProjectName(): Promise<string> {
  const projectService = await SDK.getService<IProjectPageService>(CommonServiceIds.ProjectPageService);
  const project = await projectService.getProject();
  if (!project?.name) {
    throw new Error("Projektname konnte nicht geladen werden.");
  }
  return project.name;
}

/** Returns true when a process project entry matches the current project. */
function isMatchingProject(
  processProject: ProcessProjectSummary,
  projectId: string,
  projectName: string
): boolean {
  if (processProject.id.toLowerCase() === projectId.toLowerCase()) {
    return true;
  }

  return processProject.name.toLowerCase() === projectName.toLowerCase();
}

/** Returns true for inherited or custom process templates. */
function isInheritedOrCustomProcess(process: ProcessSummary): boolean {
  const customizationType = process.customizationType?.toLowerCase();
  return customizationType === "inherited" || customizationType === "custom";
}

/** Returns true for system/base process templates. */
function isSystemProcess(process: ProcessSummary): boolean {
  return process.customizationType?.toLowerCase() === "system";
}

/** Compares process or template names case-insensitively. */
function isMatchingName(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** Removes duplicate process entries while preserving order. */
function dedupeProcesses(processes: ProcessSummary[]): ProcessSummary[] {
  const seen = new Set<string>();
  const unique: ProcessSummary[] = [];

  for (const process of processes) {
    const normalized = process.typeId.toLowerCase();
    if (seen.has(normalized)) {
      continue;
    }

    seen.add(normalized);
    unique.push(process);
  }

  return unique;
}

/** Loads all organization processes including assigned projects. */
async function loadAllProcesses(orgUrl: string, token: string): Promise<ProcessSummary[]> {
  const response = await fetch(
    `${orgUrl}/_apis/work/processes?$expand=projects&api-version=7.1`,
    { headers: buildHeaders(token) }
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Prozesse konnten nicht geladen werden: ${response.status} ${body}`);
  }

  const result = (await response.json()) as { value: ProcessSummary[] };
  return result.value;
}

/** Reads process template metadata from project capabilities. */
async function loadProjectProcessTemplate(
  orgUrl: string,
  projectId: string,
  token: string
): Promise<ProjectProcessTemplate> {
  const response = await fetch(
    `${orgUrl}/_apis/projects/${projectId}?includeCapabilities=true&api-version=7.1`,
    { headers: buildHeaders(token) }
  );

  if (!response.ok) {
    return {};
  }

  const project = (await response.json()) as ProjectCapabilitiesResponse;
  return project.capabilities?.processTemplate ?? {};
}

/** Finds inherited/custom processes assigned to the current project. */
function findProcessesForProject(
  processes: ProcessSummary[],
  projectId: string,
  projectName: string
): ProcessSummary[] {
  return processes.filter(
    (process) =>
      isInheritedOrCustomProcess(process) &&
      process.projects?.some((project) => isMatchingProject(project, projectId, projectName))
  );
}

/** Finds a process by template name or type ID (inherited/custom only). */
function findProcessByTemplate(
  processes: ProcessSummary[],
  template: ProjectProcessTemplate
): ProcessSummary[] {
  const matches: ProcessSummary[] = [];

  if (template.templateName) {
    const byName = processes.find((process) => isMatchingName(process.name, template.templateName!));
    if (byName && isInheritedOrCustomProcess(byName)) {
      matches.push(byName);
    }
  }

  if (template.templateTypeId) {
    const byId = processes.find(
      (process) => process.typeId.toLowerCase() === template.templateTypeId!.toLowerCase()
    );
    if (byId && isInheritedOrCustomProcess(byId)) {
      matches.push(byId);
    }
  }

  return matches;
}

/** Finds inherited/custom child processes for a system/base template. */
function findInheritedProcessesForSystemTemplate(
  processes: ProcessSummary[],
  systemProcessTypeId: string
): ProcessSummary[] {
  return processes.filter(
    (process) =>
      isInheritedOrCustomProcess(process) &&
      process.parentProcessTypeId?.toLowerCase() === systemProcessTypeId.toLowerCase()
  );
}

/** Sorts inherited processes, preferring org defaults such as "(default)". */
function sortInheritedProcessesByPreference(processes: ProcessSummary[]): ProcessSummary[] {
  return [...processes].sort((left, right) => {
    const leftScore = getInheritedProcessPreferenceScore(left);
    const rightScore = getInheritedProcessPreferenceScore(right);
    if (leftScore !== rightScore) {
      return leftScore - rightScore;
    }

    return left.name.localeCompare(right.name, "de");
  });
}

/** Returns a lower score for more preferred inherited processes. */
function getInheritedProcessPreferenceScore(process: ProcessSummary): number {
  if (process.isDefault) {
    return 0;
  }

  if (process.name.toLowerCase().includes("(default)")) {
    return 1;
  }

  return 2;
}

/** Resolves candidate processes for the current project. */
async function resolveProcessCandidates(
  orgUrl: string,
  projectId: string,
  projectName: string,
  token: string
): Promise<ProcessSummary[]> {
  const processes = await loadAllProcesses(orgUrl, token);
  const template = await loadProjectProcessTemplate(orgUrl, projectId, token);
  const candidates: ProcessSummary[] = [];

  candidates.push(...findProcessesForProject(processes, projectId, projectName));
  candidates.push(...findProcessByTemplate(processes, template));

  if (template.templateTypeId) {
    const templateProcess = processes.find(
      (process) => process.typeId.toLowerCase() === template.templateTypeId!.toLowerCase()
    );

    if (templateProcess && isSystemProcess(templateProcess)) {
      candidates.push(
        ...sortInheritedProcessesByPreference(
          findInheritedProcessesForSystemTemplate(processes, template.templateTypeId)
        )
      );
    }
  }

  const uniqueCandidates = dedupeProcesses(candidates).filter((process) => !isSystemProcess(process));

  if (uniqueCandidates.length === 0) {
    throw new Error(
      `Kein Inherited Process für Projekt "${projectName}" gefunden` +
        (template.templateName ? ` (Template: ${template.templateName}).` : ".") +
        " Prüfen Sie unter Organization Settings → Process, ob ein Inherited Process existiert."
    );
  }

  return uniqueCandidates;
}

/** Returns true when a work item type represents Epic. */
function isEpicWorkItemType(workItemType: WorkItemTypeSummary): boolean {
  if (workItemType.isDisabled) {
    return false;
  }

  const referenceName = workItemType.referenceName.toLowerCase();
  const name = workItemType.name.toLowerCase();

  return referenceName === "epic" || name === "epic" || referenceName.endsWith(".epic");
}

/** Resolves the Epic reference name from project work item types. */
async function resolveEpicReferenceNameFromProject(
  orgUrl: string,
  projectName: string,
  token: string
): Promise<string> {
  const url = `${orgUrl}/${encodeURIComponent(projectName)}/_apis/wit/workitemtypes?api-version=7.1`;
  const response = await fetch(url, { headers: buildHeaders(token) });

  if (!response.ok) {
    return DEFAULT_EPIC_REFERENCE_NAME;
  }

  const result = (await response.json()) as { value: WorkItemTypeSummary[] };
  const epicType = result.value.find(isEpicWorkItemType);
  return epicType?.referenceName ?? DEFAULT_EPIC_REFERENCE_NAME;
}

/** Resolves the Epic reference name from a process definition. */
async function resolveEpicReferenceNameFromProcess(
  orgUrl: string,
  processId: string,
  token: string
): Promise<string | null> {
  const url = `${orgUrl}/_apis/work/processes/${processId}/workitemtypes?api-version=7.1`;
  const response = await fetch(url, { headers: buildHeaders(token) });

  if (!response.ok) {
    return null;
  }

  const result = (await response.json()) as { value: WorkItemTypeSummary[] };
  const epicType = result.value.find(isEpicWorkItemType);
  return epicType?.referenceName ?? null;
}

/** Loads Epic fields from the organization process API. */
async function loadEpicFieldsFromProcess(
  orgUrl: string,
  processId: string,
  epicReferenceName: string,
  token: string
): Promise<EpicFieldDefinition[]> {
  const url =
    `${orgUrl}/_apis/work/processes/${processId}/workItemTypes/` +
    `${encodeURIComponent(epicReferenceName)}/fields?api-version=7.1`;

  const response = await fetch(url, {
    headers: buildHeaders(token)
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Epic-Felder konnten nicht geladen werden: ${response.status} ${body}`);
  }

  const result = (await response.json()) as ProcessFieldResponse;
  return result.value.map((field) => ({
    referenceName: field.referenceName,
    name: field.name,
    type: field.type,
    readOnly: field.readOnly ?? false,
    customization: field.customization
  }));
}

/** Fallback loader using the project-scoped work item type fields API. */
async function loadEpicFieldsFromProjectWit(
  orgUrl: string,
  projectName: string,
  epicReferenceName: string,
  token: string
): Promise<EpicFieldDefinition[]> {
  const url =
    `${orgUrl}/${encodeURIComponent(projectName)}/_apis/wit/workitemtypes/` +
    `${encodeURIComponent(epicReferenceName)}/fields?api-version=7.1`;

  const response = await fetch(url, {
    headers: buildHeaders(token)
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Epic-Felder konnten nicht geladen werden: ${response.status} ${body}`);
  }

  const result = (await response.json()) as ProjectWitFieldResponse;
  return result.value.map((field) => ({
    referenceName: field.referenceName,
    name: field.name,
    type: field.type,
    readOnly: field.readOnly
  }));
}

/** Loads Epic fields via process API, trying each candidate process. */
async function loadEpicFieldsViaProcessApi(
  orgUrl: string,
  processes: ProcessSummary[],
  epicReferenceName: string,
  token: string
): Promise<EpicFieldDefinition[]> {
  let lastError: unknown;

  for (const process of processes) {
    try {
      const processEpicReferenceName =
        (await resolveEpicReferenceNameFromProcess(orgUrl, process.typeId, token)) ??
        epicReferenceName;

      return await loadEpicFieldsFromProcess(
        orgUrl,
        process.typeId,
        processEpicReferenceName,
        token
      );
    } catch (error) {
      lastError = error;
      console.warn(
        `[CopyParentFields] Epic-Felder für Prozess "${process.name}" (${process.typeId}) nicht geladen:`,
        error
      );
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** Loads configurable Epic fields for the current project. */
export async function loadEpicFields(): Promise<EpicFieldDefinition[]> {
  const orgUrl = getOrgUrl();
  const token = await SDK.getAccessToken();
  const projectId = await getProjectId();
  const projectName = await getProjectName();
  const epicReferenceName = await resolveEpicReferenceNameFromProject(orgUrl, projectName, token);

  let rawFields: EpicFieldDefinition[];

  try {
    const processCandidates = await resolveProcessCandidates(orgUrl, projectId, projectName, token);
    rawFields = await loadEpicFieldsViaProcessApi(
      orgUrl,
      processCandidates,
      epicReferenceName,
      token
    );
  } catch (processError) {
    console.warn("[CopyParentFields] Process-API fehlgeschlagen, Fallback auf Projekt-WIT-API:", processError);
    rawFields = await loadEpicFieldsFromProjectWit(orgUrl, projectName, epicReferenceName, token);
  }

  return filterConfigurableEpicFields(rawFields);
}
