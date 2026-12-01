"use client";

import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useState } from "react";
import GlobalModals from "./GlobalModals";
import { reloadIfStaleDeploy } from "@/lib/stale-deploy";

export default function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({ onError: reloadIfStaleDeploy }),
        mutationCache: new MutationCache({ onError: reloadIfStaleDeploy }),
        defaultOptions: {
          queries: {
            staleTime: 5 * 60_000,
            gcTime: 10 * 60_000,
            networkMode: "offlineFirst",
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <GlobalModals />
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}
