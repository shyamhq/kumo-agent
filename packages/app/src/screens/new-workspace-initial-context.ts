import {
  canCreateWorkspaceForHostProject,
  filterWorkspaceProjectsForHost,
  resolveHostProjectCandidate,
  type HostProjectListItem,
} from "@/projects/host-projects";
import type { HostRuntimeConnectionStatus } from "@/runtime/host-runtime";

export interface NewWorkspaceInitialServerInput {
  allServerIds: readonly string[];
  routeServerId: string | null | undefined;
  lastActiveProject: HostProjectListItem | null;
  projects: readonly HostProjectListItem[];
  hostConnectionStatusByServerId: ReadonlyMap<string, HostRuntimeConnectionStatus>;
  workspaceMultiplicityByServerId: ReadonlyMap<string, boolean>;
}

interface WorkspaceHostSelection {
  routeServerId: string;
  serverId: string;
  source: "automatic" | "fixed";
}

interface WorkspaceHostState {
  selection: WorkspaceHostSelection | null;
  open: boolean;
}

type WorkspaceHostAction =
  | { type: "picker"; open: boolean; isNative: boolean }
  | { type: "select"; serverId: string }
  | { type: "sync"; selection: WorkspaceHostSelection };

export function reduceWorkspaceHost(
  state: WorkspaceHostState,
  action: WorkspaceHostAction,
): WorkspaceHostState {
  const { selection } = state;
  switch (action.type) {
    case "picker":
      // Starting a computer in the picker must not choose it for an untargeted draft.
      if (action.open && action.isNative && selection) {
        return { open: true, selection: { ...selection, source: "fixed" } };
      }
      return { ...state, open: action.open };
    case "select":
      if (!selection) return state;
      return {
        open: false,
        selection: { ...selection, serverId: action.serverId, source: "fixed" },
      };
    case "sync":
      return { ...state, selection: action.selection };
  }
}

interface WorkspaceHostChoice {
  input: NewWorkspaceInitialServerInput;
  selection: WorkspaceHostSelection | null;
  isNative: boolean;
}

export function resolveWorkspaceHostSelection({
  input,
  selection,
  isNative,
}: WorkspaceHostChoice): WorkspaceHostSelection {
  const routeServerId = input.routeServerId?.trim() ?? "";
  const current = selection?.routeServerId === routeServerId ? selection : null;
  if (current?.source === "fixed") {
    if (!current.serverId || input.allServerIds.includes(current.serverId)) return current;
    if (isNative) return { ...current, serverId: "" };
  }

  // A route can arrive before its host. Do not redirect that draft to another computer.
  const routedPhone = isNative && routeServerId !== "";
  const nextServerId = routedPhone ? routeServerId : resolveNewWorkspaceInitialServerId(input);
  if (isNative) {
    if (isOnline(input.hostConnectionStatusByServerId, nextServerId)) {
      return { routeServerId, serverId: nextServerId, source: "fixed" };
    }
    return current ?? { routeServerId, serverId: "", source: "automatic" };
  }

  let serverId = nextServerId;
  if (current) {
    serverId = resolveNewWorkspaceAutomaticServerId({
      ...input,
      currentServerId: current.serverId,
      nextServerId,
    });
    if (current.serverId === serverId) return current;
  }
  return { routeServerId, serverId, source: "automatic" };
}

function knownServerId(serverIds: ReadonlySet<string>, serverId: string | null | undefined) {
  const normalized = serverId?.trim() ?? "";
  return normalized && serverIds.has(normalized) ? normalized : null;
}

function supportsAllProjects(
  workspaceMultiplicityByServerId: ReadonlyMap<string, boolean>,
  serverId: string,
) {
  return workspaceMultiplicityByServerId.get(serverId) === true;
}

function canUseProjectForServer(input: {
  project: HostProjectListItem;
  projects: readonly HostProjectListItem[];
  serverId: string;
  workspaceMultiplicityByServerId: ReadonlyMap<string, boolean>;
}) {
  const allowAllProjects = supportsAllProjects(
    input.workspaceMultiplicityByServerId,
    input.serverId,
  );
  const selectableProjects = filterWorkspaceProjectsForHost({
    projects: input.projects,
    serverId: input.serverId,
    allowAllProjects,
  });
  const project =
    resolveHostProjectCandidate({
      candidate: input.project,
      projects: selectableProjects,
      serverId: input.serverId,
    }) ?? input.project;
  return canCreateWorkspaceForHostProject({
    project,
    serverId: input.serverId,
    allowAllProjects,
  });
}

function findLastActiveProjectServerId(input: {
  serverIds: ReadonlySet<string>;
  lastActiveProject: HostProjectListItem | null;
  projects: readonly HostProjectListItem[];
  workspaceMultiplicityByServerId: ReadonlyMap<string, boolean>;
}) {
  if (!input.lastActiveProject) {
    return null;
  }

  for (const host of input.lastActiveProject.hosts) {
    if (!input.serverIds.has(host.serverId)) {
      continue;
    }
    if (
      canUseProjectForServer({
        project: input.lastActiveProject,
        projects: input.projects,
        serverId: host.serverId,
        workspaceMultiplicityByServerId: input.workspaceMultiplicityByServerId,
      })
    ) {
      return host.serverId;
    }
  }

  return null;
}

function hasSelectableProject(input: {
  projects: readonly HostProjectListItem[];
  serverId: string;
  workspaceMultiplicityByServerId: ReadonlyMap<string, boolean>;
}) {
  return input.projects.some((project) =>
    canUseProjectForServer({
      project,
      projects: input.projects,
      serverId: input.serverId,
      workspaceMultiplicityByServerId: input.workspaceMultiplicityByServerId,
    }),
  );
}

function isOnline(
  statuses: ReadonlyMap<string, HostRuntimeConnectionStatus>,
  serverId: string,
): boolean {
  return statuses.get(serverId) === "online";
}

function isKnownUnreachable(
  statuses: ReadonlyMap<string, HostRuntimeConnectionStatus>,
  serverId: string,
): boolean {
  const status = statuses.get(serverId);
  return status === "offline" || status === "error";
}

export function resolveNewWorkspaceInitialServerId(input: NewWorkspaceInitialServerInput): string {
  const serverIds = new Set(input.allServerIds);
  const routeServerId = knownServerId(serverIds, input.routeServerId);
  if (routeServerId) {
    return routeServerId;
  }

  const onlineServerIds = input.allServerIds.filter((serverId) =>
    isOnline(input.hostConnectionStatusByServerId, serverId),
  );
  const onlineServerIdsWithProjects = onlineServerIds.filter((serverId) =>
    hasSelectableProject({
      projects: input.projects,
      serverId,
      workspaceMultiplicityByServerId: input.workspaceMultiplicityByServerId,
    }),
  );
  const serverIdsWithProjects = input.allServerIds.filter((serverId) =>
    hasSelectableProject({
      projects: input.projects,
      serverId,
      workspaceMultiplicityByServerId: input.workspaceMultiplicityByServerId,
    }),
  );

  const lastActiveProjectServerId = findLastActiveProjectServerId({
    serverIds,
    lastActiveProject: input.lastActiveProject,
    projects: input.projects,
    workspaceMultiplicityByServerId: input.workspaceMultiplicityByServerId,
  });
  if (
    lastActiveProjectServerId &&
    isOnline(input.hostConnectionStatusByServerId, lastActiveProjectServerId)
  ) {
    return lastActiveProjectServerId;
  }

  if (onlineServerIdsWithProjects.length > 0) {
    return onlineServerIdsWithProjects[0] ?? "";
  }
  if (onlineServerIds.length === 1) {
    return onlineServerIds[0] ?? "";
  }

  if (onlineServerIds.length > 0) {
    return onlineServerIds[0] ?? "";
  }

  const reachableServerIdsWithProjects = serverIdsWithProjects.filter(
    (serverId) => !isKnownUnreachable(input.hostConnectionStatusByServerId, serverId),
  );
  if (reachableServerIdsWithProjects.length === 1) {
    return reachableServerIdsWithProjects[0] ?? "";
  }

  if (lastActiveProjectServerId) {
    return lastActiveProjectServerId;
  }

  if (serverIdsWithProjects.length === 1) {
    return serverIdsWithProjects[0] ?? "";
  }

  return input.allServerIds[0] ?? "";
}

export function resolveNewWorkspaceAutomaticServerId(
  input: NewWorkspaceInitialServerInput & {
    currentServerId: string | null | undefined;
    nextServerId: string | null | undefined;
  },
): string {
  const serverIds = new Set(input.allServerIds);
  const currentServerId = knownServerId(serverIds, input.currentServerId);
  const nextServerId = knownServerId(serverIds, input.nextServerId) ?? input.allServerIds[0] ?? "";
  if (!currentServerId || currentServerId === nextServerId) {
    return nextServerId;
  }

  if (
    isOnline(input.hostConnectionStatusByServerId, nextServerId) &&
    !isOnline(input.hostConnectionStatusByServerId, currentServerId)
  ) {
    return nextServerId;
  }

  const routeServerId = knownServerId(serverIds, input.routeServerId);
  if (routeServerId === nextServerId) {
    return nextServerId;
  }

  const lastActiveProjectServerId = findLastActiveProjectServerId({
    serverIds,
    lastActiveProject: input.lastActiveProject,
    projects: input.projects,
    workspaceMultiplicityByServerId: input.workspaceMultiplicityByServerId,
  });
  const hasOnlineServer = input.allServerIds.some((serverId) =>
    isOnline(input.hostConnectionStatusByServerId, serverId),
  );
  if (
    lastActiveProjectServerId === nextServerId &&
    (isOnline(input.hostConnectionStatusByServerId, nextServerId) || !hasOnlineServer)
  ) {
    return nextServerId;
  }

  const currentHasProject = hasSelectableProject({
    projects: input.projects,
    serverId: currentServerId,
    workspaceMultiplicityByServerId: input.workspaceMultiplicityByServerId,
  });
  const nextHasProject = hasSelectableProject({
    projects: input.projects,
    serverId: nextServerId,
    workspaceMultiplicityByServerId: input.workspaceMultiplicityByServerId,
  });
  if (
    isKnownUnreachable(input.hostConnectionStatusByServerId, currentServerId) &&
    nextHasProject &&
    !isKnownUnreachable(input.hostConnectionStatusByServerId, nextServerId)
  ) {
    return nextServerId;
  }
  if (
    !currentHasProject &&
    nextHasProject &&
    (!isOnline(input.hostConnectionStatusByServerId, currentServerId) ||
      isOnline(input.hostConnectionStatusByServerId, nextServerId))
  ) {
    return nextServerId;
  }

  return currentServerId;
}
