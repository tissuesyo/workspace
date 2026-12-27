import { QueryClient, useQuery } from "@tanstack/react-query";
import { parseRegistry, type Dashboard, type Me } from "@workspace/contracts";
import { createApiClient, createSignOut, isApiError } from "@workspace/sdk";

// The CSRF token stays in this variable. It is never written to storage.
let csrfToken: string | null = null;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => count < 1 && !(isApiError(error) && error.status < 500),
      staleTime: 30_000,
    },
  },
});

const options = {
  getCsrfToken: () => csrfToken,
  // Asking again makes /api/me fail with 401, and then the Shell shows the sign-in page.
  onSignedOut: () => {
    if (csrfToken === null) return;
    csrfToken = null;
    void queryClient.invalidateQueries({ queryKey: ["workspace", "me"] });
  },
};
export const api = createApiClient(options);

const PAGE = /^\/[a-z][a-z0-9-]{0,31}(\/[A-Za-z0-9_-]{1,64}){0,8}$/;
export const signIn = () => {
  const returnTo = PAGE.test(location.pathname) ? location.pathname : "/";
  location.assign(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
};

const requestSignOut = createSignOut(options);
/** Ends the Workspace session, then opens the identity provider's own sign-out page. */
export const signOut = async () => {
  let next: string | null = null;
  try {
    next = await requestSignOut();
  } catch (error) {
    // 401 means the session had already ended. Anything else: the user is still signed in.
    if (!isApiError(error) || error.status !== 401) throw error;
  }
  location.replace(next ?? "/");
};

export const useMe = () =>
  useQuery({
    queryKey: ["workspace", "me"],
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const { csrfToken: token, ...user } = await api.get<Me>("/api/me", signal);
      csrfToken = token;
      return user;
    },
  });

export const useRegistry = () =>
  useQuery({
    queryKey: ["workspace", "modules"],
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const registry = parseRegistry(await api.get<unknown>("/api/workspace/modules", signal));
      for (const { id, reason } of registry.rejected) {
        console.warn(`[registry] rejected module "${id}": ${reason}`);
      }
      return registry;
    },
  });

export const useDashboard = () =>
  useQuery({
    queryKey: ["workspace", "dashboard"],
    refetchOnMount: "always",
    queryFn: ({ signal }) => api.get<Dashboard>("/api/workspace/dashboard", signal),
  });
