# MCP Location Server for Termux

This provides a Model Context Protocol (MCP) server for GPS location and nearby Wikipedia points of interest in Android Termux. Unlike other Android MCP solutions that require ADB or external connections, this runs entirely on your Android device through Termux.

## Why Termux MCP Location?

- **Privacy-First**: All processing happens on your device, no external connections required
- **Simple Setup**: No USB debugging, no ADB, no host computer needed  
- **Lightweight**: Minimal resource usage compared to automation-based solutions
- **Direct GPS Access**: Native location API access through Termux:API
- **Wikipedia Integration**: Automatically finds nearby points of interest

See [COMPARISON.md](COMPARISON.md) for a detailed comparison with other Android MCP solutions.

## Prerequisites

1. **Termux app** installed from F-Droid or Play Store
2. **Termux:API app** installed from the same source as Termux
3. Location permissions granted to Termux:API

## Quick Start

Run the installation script:

```bash
./manage-location-mcp.sh install
```

This will:
- Install all required dependencies (Node.js, termux-api)
- Configure Claude to use the MCP server
- Test location services

Then in Claude, reconnect to the MCP server:
```
/mcp reconnect
```

## How MCP Servers Work

**Important:** MCP servers are NOT background services. They are automatically managed by Claude:
- Claude starts the server when needed
- The server communicates via stdin/stdout
- It stops when Claude disconnects
- You don't need to manually start/stop anything

## Usage

### Commands
```bash
# Install and configure everything
./manage-location-mcp.sh install

# Test location service
./manage-location-mcp.sh test

# Check location permissions
./manage-location-mcp.sh permission

# Show help
./manage-location-mcp.sh help
```

## Available MCP Tool

The server provides a single consolidated endpoint:

**get_location** - Get comprehensive location data
- Returns GPS coordinates (latitude, longitude, altitude, accuracy, etc.)
- Includes nearby Wikipedia locations with distances
- Parameters:
  - `provider`: gps/network/passive (default: gps)
  - `request`: once/last/updates (default: once)
  - `includeNearby`: Include Wikipedia locations (default: true)
  - `radius`: Search radius in meters (default: 1000, max: 10000)
  - `limit`: Max nearby results (default: 10, max: 50)

## Troubleshooting

### Location not working?
1. Ensure Termux:API app is installed
2. Grant location permission to Termux:API in Android settings
3. Enable location services on your device
4. Run `./manage-location-mcp.sh test` to verify

### Permission denied errors?
Make sure the script is executable:
```bash
chmod +x manage-location-mcp.sh
```

### "Failed to start" messages?
This is normal! MCP servers can't run as background services. Just use `/mcp reconnect` in Claude.

## Files Created

- `~/termux-mcp-location/` - MCP server directory
- `mcp-location-server.js` - The MCP server implementation
- `package.json` - Node.js dependencies
- `~/.claude/claude_desktop_config.json` - Claude configuration

## Security Notes

- Location data is only accessible locally
- No data is sent to external servers (except Wikipedia API for nearby locations)
- The MCP server runs with your user permissions
- Always review scripts before running them