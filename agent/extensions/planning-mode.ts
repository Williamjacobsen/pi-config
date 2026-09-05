import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

export default function planningMode(pi: ExtensionContext) {
  let toolsDisabled = false;

  // Register a slash command: /plan
  pi.registerCommand({
    name: "plan",
    description: "Toggle planning mode (tools off/on)",
    handler: async (_args, ctx) => {
      toolsDisabled = !toolsDisabled;

      if (toolsDisabled) {
        await pi.tools.disable(["read", "bash", "edit", "write", "grep", "find", "ls"]);
        ctx.ui.status("🔒 Planning mode ON — tools disabled");
      } else {
        await pi.tools.enable(["read", "bash", "edit", "write", "grep", "find", "ls"]);
        ctx.ui.status("🔧 Planning mode OFF — tools enabled");
      }
    },
  });

  // Also bind to a key: Ctrl+Shift+P
  pi.registerShortcut("ctrl+shift+p", {
    name: "Toggle planning mode",
    handler: async (ctx) => {
      toolsDisabled = !toolsDisabled;

      if (toolsDisabled) {
        await pi.tools.disable(["read", "bash", "edit", "write", "grep", "find", "ls"]);
        ctx.ui.status("🔒 Planning mode ON — tools disabled");
      } else {
        await pi.tools.enable(["read", "bash", "edit", "write", "grep", "find", "ls"]);
        ctx.ui.status("🔧 Planning mode OFF — tools enabled");
      }
    },
  });
}
