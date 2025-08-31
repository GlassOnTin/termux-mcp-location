#!/bin/bash

# Termux MCP Location Server Management Script
# This script helps install dependencies and test the MCP location server

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
MCP_DIR="$HOME/termux-mcp-location"
MCP_SERVER_FILE="$MCP_DIR/mcp-location-server.js"
CONFIG_FILE="$HOME/.claude/claude_desktop_config.json"

# Function to print colored messages
print_msg() {
    echo -e "${2}${1}${NC}"
}

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to install dependencies
install_deps() {
    print_msg "Installing dependencies..." "$YELLOW"
    
    if ! command_exists node; then
        print_msg "Installing Node.js..." "$YELLOW"
        pkg install nodejs -y
    fi
    
    if ! command_exists termux-location; then
        print_msg "Installing termux-api..." "$YELLOW"
        pkg install termux-api -y
        print_msg "NOTE: You also need to install the Termux:API app from F-Droid/Play Store" "$RED"
    fi
    
    # Create MCP directory if it doesn't exist
    mkdir -p "$MCP_DIR"
    
    # Server file should already be in the project directory
    if [ ! -f "$MCP_SERVER_FILE" ]; then
        print_msg "Error: Server file not found at $MCP_SERVER_FILE" "$RED"
        return 1
    fi
    
    # Install npm dependencies
    cd "$MCP_DIR"
    if [ ! -f "package.json" ]; then
        print_msg "Initializing npm project..." "$YELLOW"
        npm init -y >/dev/null 2>&1
    fi
    
    print_msg "Installing MCP SDK..." "$YELLOW"
    npm install @modelcontextprotocol/sdk >/dev/null 2>&1
    
    print_msg "Dependencies installed successfully!" "$GREEN"
}

# Function to check location permission
check_permission() {
    print_msg "Checking location permission..." "$YELLOW"
    
    if termux-location -r last 2>/dev/null | grep -q "latitude"; then
        print_msg "Location permission is granted!" "$GREEN"
        return 0
    else
        print_msg "Location permission not granted!" "$RED"
        print_msg "Please:" "$YELLOW"
        print_msg "1. Open Termux:API app" "$YELLOW"
        print_msg "2. Grant location permission" "$YELLOW"
        print_msg "3. Run this script again" "$YELLOW"
        return 1
    fi
}

# Function to configure Claude
configure_claude() {
    print_msg "Configuring Claude to use MCP server..." "$YELLOW"
    
    # Check if we're using Claude Code (has claude CLI command)
    if command_exists claude; then
        print_msg "Detected Claude Code - registering MCP server..." "$YELLOW"
        
        # Add the MCP server using Claude Code's CLI
        claude mcp add termux-location node /data/data/com.termux/files/home/termux-mcp-location/mcp-location-server.js
        
        if [ $? -eq 0 ]; then
            print_msg "MCP server registered with Claude Code!" "$GREEN"
        else
            print_msg "Failed to register MCP server. Please try manually:" "$RED"
            print_msg "claude mcp add termux-location node $MCP_SERVER_FILE" "$YELLOW"
        fi
    else
        # Fallback to manual config file creation for other Claude versions
        print_msg "Claude CLI not found - creating manual configuration..." "$YELLOW"
        
        # Create .claude directory if it doesn't exist
        mkdir -p "$HOME/.claude"
        
        # Create or update Claude config
        if [ -f "$CONFIG_FILE" ]; then
            # Backup existing config
            cp "$CONFIG_FILE" "$CONFIG_FILE.bak"
            print_msg "Backed up existing config to $CONFIG_FILE.bak" "$YELLOW"
        fi
        
        # Create the config with MCP server
        cat > "$CONFIG_FILE" << 'EOF'
{
  "mcpServers": {
    "termux-location": {
      "command": "node",
      "args": ["/data/data/com.termux/files/home/termux-mcp-location/mcp-location-server.js"],
      "env": {
        "PATH": "/data/data/com.termux/files/usr/bin"
      }
    }
  }
}
EOF
        
        print_msg "Manual configuration created at $CONFIG_FILE" "$GREEN"
    fi
    
    print_msg "" "$NC"
    print_msg "IMPORTANT: How MCP servers work:" "$YELLOW"
    print_msg "• MCP servers are NOT background services" "$GREEN"
    print_msg "• Claude automatically starts the server when needed" "$GREEN"
    print_msg "• The server runs only while Claude is using it" "$GREEN"
    print_msg "• You DON'T need to manually start/stop/restart anything" "$GREEN"
    print_msg "" "$NC"
    print_msg "To use location features in Claude:" "$YELLOW"
    print_msg "1. Type: /mcp" "$GREEN"
    print_msg "2. Use location commands normally" "$GREEN"
}

# Function to test the location
test_location() {
    print_msg "Testing location service..." "$YELLOW"
    
    LOCATION=$(termux-location -r once 2>/dev/null)
    if echo "$LOCATION" | grep -q "latitude"; then
        print_msg "Location test successful!" "$GREEN"
        echo "$LOCATION" | python3 -m json.tool 2>/dev/null || echo "$LOCATION"
    else
        print_msg "Location test failed!" "$RED"
        print_msg "Make sure:" "$YELLOW"
        print_msg "1. Termux:API app is installed" "$YELLOW"
        print_msg "2. Location permission is granted" "$YELLOW"
        print_msg "3. Location services are enabled on your device" "$YELLOW"
    fi
}

# Function to show usage
show_usage() {
    print_msg "Termux MCP Location Server Setup" "$GREEN"
    print_msg "" "$NC"
    print_msg "This script sets up the MCP location server for Claude." "$YELLOW"
    print_msg "" "$NC"
    print_msg "Usage: $0 [command]" "$GREEN"
    print_msg "" "$NC"
    print_msg "Commands:" "$YELLOW"
    print_msg "  install    - Install all dependencies and configure Claude" "$NC"
    print_msg "  test       - Test location service" "$NC"
    print_msg "  permission - Check location permissions" "$NC"
    print_msg "  help       - Show this help message" "$NC"
    print_msg "" "$NC"
    print_msg "Note: MCP servers are managed automatically by Claude." "$GREEN"
    print_msg "You don't need to start/stop them manually!" "$GREEN"
}

# Main script logic
case "$1" in
    install)
        install_deps
        check_permission
        configure_claude
        print_msg "" "$NC"
        print_msg "Setup complete! In Claude, type: /mcp" "$GREEN"
        ;;
    test)
        test_location
        ;;
    permission)
        check_permission
        ;;
    help|--help|-h)
        show_usage
        ;;
    start|stop|restart|status)
        print_msg "⚠️  MCP servers don't run as background services!" "$YELLOW"
        print_msg "" "$NC"
        print_msg "Claude automatically manages the MCP server." "$GREEN"
        print_msg "You don't need to start/stop/restart it." "$GREEN"
        print_msg "" "$NC"
        print_msg "To use location features:" "$YELLOW"
        print_msg "1. In Claude, type: /mcp" "$GREEN"
        print_msg "2. Use location commands normally" "$GREEN"
        ;;
    *)
        show_usage
        ;;
esac