export default function LanStatusBadge(_props: {
  variant?: "trailing" | "overlay";
}) {
  return null;
}

export function useLanServiceStatus() {
  return {
    isPending: true,
    isError: false,
    data: undefined,
  };
}

export function refreshLanStatus() {
  return Promise.resolve();
}

export function installLanStatusRuntime() {
  return () => {};
}
