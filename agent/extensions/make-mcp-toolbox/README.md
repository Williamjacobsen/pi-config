# Make MCP Toolbox for Pi

Before starting Pi, export the Make toolbox URL and key in the shell that launches Pi:

```bash
export MAKE_MCP_URL='https://eu2.make.com/mcp/server/...'
export MAKE_MCP_KEY='your-toolbox-key'
pi
```

The extension discovers toolbox scenarios at startup and exposes them to Pi as `make_*` tools. Restart Pi after changing the toolbox or credentials. Run `/make-mcp-status` to check its status.

Do not put the key in project files or commit it.
