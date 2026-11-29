import { expect, test } from "vitest";
import { createPaseoApi } from "@getpaseo/client";
import { DaemonClient } from "./test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "./test-utils/paseo-daemon.js";

test("a plugin renames an agent through its handle and other clients see the new title", async () => {
  const daemon = await createTestPaseoDaemon({ mcpEnabled: false });
  const pluginClient = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    appVersion: "0.8.0",
    capabilities: { owned_subscriptions: true },
  });
  const appClient = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    appVersion: "0.8.0",
    capabilities: { owned_subscriptions: true },
  });
  const plugin = createPaseoApi(pluginClient);
  const app = createPaseoApi(appClient);
  try {
    await pluginClient.connect();
    await appClient.connect();
    const created = await appClient.createAgent({
      provider: "codex",
      cwd: daemon.staticDir,
      title: "Untitled",
    });
    const appUpdates: unknown[] = [];
    app.agents.subscribe((update) => appUpdates.push(update));
    await app.agents.list({ scope: "active", subscribe: {} });

    const handle = plugin.agents.ref(created.id);
    await handle.setTitle("Review auth flow");

    await expect
      .poll(() => appUpdates)
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: "upsert",
            agent: expect.objectContaining({ id: created.id, title: "Review auth flow" }),
          }),
        ]),
      );
    const refreshed = await handle.refresh();
    expect(refreshed?.agent?.title).toBe("Review auth flow");

    await expect(handle.setTitle("   ")).rejects.toThrow("Agent title cannot be empty");
    expect((await handle.refresh())?.agent?.title).toBe("Review auth flow");
  } finally {
    await plugin.dispose();
    await app.dispose();
    await pluginClient.close();
    await appClient.close();
    await daemon.close();
  }
});
