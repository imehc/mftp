export default function McpStatusBadge(_props: {
  variant?: "trailing" | "overlay";
}) {
  return null;
}

export function useMcpServiceStatus() {
  return {
    isPending: true,
    isError: false,
    data: undefined,
    refetch: () => Promise.resolve(),
  };
}

export function mcpStatusQuery() {
  return {};
}

export function refreshMcpStatus() {
  return Promise.resolve();
}

export function installMcpStatusRuntime() {
  return () => {};
}
