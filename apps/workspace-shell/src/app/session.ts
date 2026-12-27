import { QueryClient, useQuery } from "@tanstack/react-query";
import { parseRegistry, type Dashboard, type Me } from "@workspace/contracts";
import { createApiClient, isApiError } from "@workspace/sdk";

// The CSRF token stays in this variable. It is never written to storage.
let csrfToken: string | null = null;
export const api = createApiClient({ getCsrfToken: () => csrfToken });

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => count < 1 && !(isApiError(error) && error.status < 500),
      staleTime: 30_000,
    },
  },
});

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
