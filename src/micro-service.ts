// Serialized into the renderer. Read the committed tree on every evaluation so
// callbacks from a previous window or a disconnected device are never reused.
export function findMicroService(deviceNamespaces: Record<string, any>[] = []) {
  const root = document.getElementById?.("root") as any;
  const key = root && Object.keys(root).find(key => key.startsWith("__reactContainer$"));
  const current = key && root[key]?.stateNode?.current;
  if (!current) return;

  const queue = [current];
  for (let visited = 0; queue.length && visited < 30000; visited++) {
    const fiber = queue.pop();
    if (fiber.sibling) queue.push(fiber.sibling);
    if (fiber.child) queue.push(fiber.child);
    const service = fiber.memoizedProps?.codexMicro;
    if (!service || typeof fiber.type !== "function" || !String(fiber.type).includes(".subscribeDevice(")) continue;

    // The device effect depends on [codexMicro, scoped signal store].
    const effects = fiber.updateQueue?.memoCache?.data ?? [];
    for (const row of effects) {
      const deps = row.find((item: any) => Array.isArray(item) && item[0] === service &&
        typeof item[1]?.get === "function" && typeof item[1]?.set === "function");
      if (!deps) continue;
      const store = deps[1];
      const input = fiber.child;
      // The compiler memoizes [service, HID event, joystick event, effect].
      // Verify the effect shape before using its adjacent dependencies.
      for (const cache of input?.memoizedProps?.codexMicro === service ? input.updateQueue?.memoCache?.data ?? [] : []) {
        for (let i = 0; i + 3 < cache.length; i++) {
          if (cache[i] !== service) continue;
          const [, hid, joystick, effect] = cache.slice(i, i + 4);
          if (typeof hid !== "function" || typeof joystick !== "function" || typeof effect !== "function") continue;
          const source = String(effect);
          if (source.includes(".subscribeInput(") && /hid:.*joystick:/.test(source)) return { store, hid, joystick };
        }
      }
      for (const namespace of deviceNamespaces) {
        for (const signal of Object.values(namespace)) {
          if (typeof signal?.resolve !== "function") continue;
          try {
            const state = store.get(signal);
            if (state?.status !== "not-detected" || !("battery" in state) || !("transport" in state) || !("model" in state)) continue;
            return { store, connect() {
              if (store.get(signal) === state) store.set(signal, { ...state, status: "connected", error: null });
            } };
          } catch { /* Signals from another scope cannot be resolved here. */ }
        }
      }
      return { store };
    }
  }
}
