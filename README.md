# MCP Location Server for Termux

This setup provides a Model Context Protocol (MCP) server for location services in Android Termux. Unlike other Android MCP solutions that require ADB or external connections, this runs entirely on your Android device through Termux.

## Why Termux MCP Location?

- **Privacy-First**: All processing happens on your device, no external connections required
- **Simple Setup**: No USB debugging, no ADB, no host computer needed
- **Lightweight**: Minimal resource usage compared to automation-based solutions
- **Direct GPS Access**: Native location API access through Termux:API

See [COMPARISON.md](COMPARISON.md) for a detailed comparison with other Android MCP solutions.

## Prerequisites

1. **Termux app** installed from F-Droid or Play Store
2. **Termux:API app** installed from the same source as Termux
3. Location permissions granted to Termux:API

## Quick Start

Run the management script for automatic setup:

```bash
./manage-location-mcp.sh setup
```

This will:
- Install all required dependencies (Node.js, termux-api)
- Set up the MCP server
- Configure Claude to use the server
- Test location services

## Manual Usage

### Interactive Menu
```bash
./manage-location-mcp.sh
```

### Command Line Options
```bash
# One-time full setup
./manage-location-mcp.sh setup

# Install dependencies only
./manage-location-mcp.sh install

# Start the MCP server
./manage-location-mcp.sh start

# Stop the MCP server
./manage-location-mcp.sh stop

# Restart the server
./manage-location-mcp.sh restart

# Check server status
./manage-location-mcp.sh status

# Test location service
./manage-location-mcp.sh test

# View logs
./manage-location-mcp.sh logs
```

## Available MCP Tools

Once the server is running and configured, Claude will have access to:

1. **get_location** - Get current GPS location
   - Parameters: provider (gps/network/passive), request (once/last/updates)

2. **get_location_info** - Get detailed location with address
   - Parameters: latitude, longitude (optional, uses current if not provided)

3. **check_location_permission** - Verify location permissions

## Troubleshooting

### Location not working?
1. Ensure Termux:API app is installed
2. Grant location permission to Termux:API in Android settings
3. Enable location services on your device
4. Run `./manage-location-mcp.sh test` to verify

### Server won't start?
1. Check logs: `./manage-location-mcp.sh logs`
2. Ensure Node.js is installed: `node --version`
3. Reinstall dependencies: `./manage-location-mcp.sh install`

### Permission denied errors?
Make sure the script is executable:
```bash
chmod +x manage-location-mcp.sh
```

## Files Created

- `~/mcp-location/` - MCP server directory
- `~/mcp-location/server.js` - The MCP server implementation
- `~/mcp-location/package.json` - Node.js dependencies
- `~/mcp-location/mcp-location.pid` - Process ID file
- `~/mcp-location/mcp-location.log` - Server logs
- `~/.claude/claude_config.json` - Claude configuration

## Security Notes

- Location data is only accessible locally
- No data is sent to external servers
- The MCP server runs with your user permissions
- Always review scripts before running them