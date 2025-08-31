# About MCP Server Restart

The MCP (Model Context Protocol) server is designed to be started automatically by Claude when needed, not run as a background daemon.

## How it works:
- Claude starts the MCP server when you use location commands
- The server communicates via stdin/stdout (stdio)
- It automatically stops when Claude disconnects

## If you see "Failed to start" messages:
This is normal! The server can't run as a traditional background service because it needs an active stdio connection.

## To use the location service:
Simply reconnect Claude to the MCP server using:
```
/mcp reconnect
```

Then use the location commands normally. Claude will handle starting/stopping the server as needed.