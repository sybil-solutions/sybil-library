// Minimal direct MCP caller for the user's Sitegeist browser bridge.
// Usage: node tools/sitegeist-call.mjs --tools
//        node tools/sitegeist-call.mjs navigate '{"url":"https://…"}'
import { Client } from "/home/sero/Projects/sitegeist/cli/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js";
import { StdioClientTransport } from "/home/sero/Projects/sitegeist/cli/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js";

const name = process.argv[2] || "--tools";
const args = process.argv[3] ? JSON.parse(process.argv[3]) : undefined;
const client = new Client({ name: "library-domain-setup", version: "1.0.0" }, { capabilities: {} });
const transport = new StdioClientTransport({
  command: "sitegeist",
  args: ["mcp"],
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    SITEGEIST_SESSION: "pi-cloudflare-library",
    SITEGEIST_CLIENT_NAME: "pi"
  }
});
try {
  await client.connect(transport);
  if (name === "--tools") {
    const response = await client.listTools();
    console.log(JSON.stringify(response, null, 2));
  } else {
    const response = await client.callTool({ name, arguments: args || {} });
    console.log(JSON.stringify(response, null, 2));
  }
} finally {
  await client.close();
}
