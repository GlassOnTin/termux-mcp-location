#!/data/data/com.termux/files/usr/bin/bash

# MCP Location Server Management Script for Termux
# Safe to run multiple times - handles all setup and management

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MCP_DIR="$SCRIPT_DIR"
MCP_SERVER_FILE="$MCP_DIR/mcp-location-server.js"
PID_FILE="$MCP_DIR/mcp-location.pid"
LOG_FILE="$MCP_DIR/mcp-location.log"
CONFIG_FILE="$HOME/.claude/claude_config.json"

# Function to print colored messages
print_msg() {
    echo -e "${2}${1}${NC}"
}

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to install dependencies
install_dependencies() {
    print_msg "Installing dependencies..." "$YELLOW"
    
    # Update package list
    pkg update -y
    
    # Install required packages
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
    
    # Create .claude directory if it doesn't exist
    mkdir -p "$HOME/.claude"
    
    # Create or update Claude config
    if [ -f "$CONFIG_FILE" ]; then
        # Backup existing config
        cp "$CONFIG_FILE" "${CONFIG_FILE}.backup"
        
        # Check if MCP servers section exists
        if ! grep -q "mcpServers" "$CONFIG_FILE"; then
            # Add MCP servers configuration
            cat > "$CONFIG_FILE.tmp" << EOF
{
  "mcpServers": {
    "termux-location": {
      "command": "node",
      "args": ["$MCP_SERVER_FILE"],
      "env": {}
    }
  }
}
EOF
            # Merge with existing config if needed
            if command_exists jq; then
                jq -s '.[0] * .[1]' "$CONFIG_FILE" "$CONFIG_FILE.tmp" > "$CONFIG_FILE.new"
                mv "$CONFIG_FILE.new" "$CONFIG_FILE"
                rm "$CONFIG_FILE.tmp"
            else
                mv "$CONFIG_FILE.tmp" "$CONFIG_FILE"
            fi
        fi
    else
        # Create new config
        cat > "$CONFIG_FILE" << EOF
{
  "mcpServers": {
    "termux-location": {
      "command": "node",
      "args": ["$MCP_SERVER_FILE"],
      "env": {}
    }
  }
}
EOF
    fi
    
    print_msg "Claude configuration updated!" "$GREEN"
}

# Function to start the MCP server
start_server() {
    if [ -f "$PID_FILE" ]; then
        PID=$(cat "$PID_FILE")
        if ps -p "$PID" > /dev/null 2>&1; then
            print_msg "MCP server is already running (PID: $PID)" "$YELLOW"
            return 0
        fi
    fi
    
    print_msg "Starting MCP Location Server..." "$YELLOW"
    nohup node "$MCP_SERVER_FILE" > "$LOG_FILE" 2>&1 &
    echo $! > "$PID_FILE"
    sleep 2
    
    if ps -p $(cat "$PID_FILE") > /dev/null 2>&1; then
        print_msg "MCP server started successfully (PID: $(cat $PID_FILE))" "$GREEN"
    else
        print_msg "Failed to start MCP server. Check $LOG_FILE for errors" "$RED"
        return 1
    fi
}

# Function to stop the MCP server
stop_server() {
    if [ -f "$PID_FILE" ]; then
        PID=$(cat "$PID_FILE")
        if ps -p "$PID" > /dev/null 2>&1; then
            print_msg "Stopping MCP server (PID: $PID)..." "$YELLOW"
            kill "$PID"
            rm "$PID_FILE"
            print_msg "MCP server stopped" "$GREEN"
        else
            print_msg "MCP server is not running" "$YELLOW"
            rm "$PID_FILE"
        fi
    else
        print_msg "MCP server is not running" "$YELLOW"
    fi
}

# Function to check server status
check_status() {
    if [ -f "$PID_FILE" ]; then
        PID=$(cat "$PID_FILE")
        if ps -p "$PID" > /dev/null 2>&1; then
            print_msg "MCP server is running (PID: $PID)" "$GREEN"
            return 0
        else
            print_msg "MCP server is not running (stale PID file)" "$RED"
            rm "$PID_FILE"
            return 1
        fi
    else
        print_msg "MCP server is not running" "$YELLOW"
        return 1
    fi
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

# Main menu
show_menu() {
    echo ""
    print_msg "=== MCP Location Server Manager ===" "$GREEN"
    echo "1. Install/Update dependencies"
    echo "2. Start MCP server"
    echo "3. Stop MCP server"
    echo "4. Check server status"
    echo "5. Test location service"
    echo "6. Configure Claude"
    echo "7. Full setup (recommended for first run)"
    echo "8. View logs"
    echo "9. Exit"
    echo ""
    read -p "Select option: " choice
    
    case $choice in
        1)
            install_dependencies
            ;;
        2)
            start_server
            ;;
        3)
            stop_server
            ;;
        4)
            check_status
            ;;
        5)
            test_location
            ;;
        6)
            configure_claude
            ;;
        7)
            install_dependencies
            check_permission
            configure_claude
            start_server
            test_location
            ;;
        8)
            if [ -f "$LOG_FILE" ]; then
                tail -n 50 "$LOG_FILE"
            else
                print_msg "No log file found" "$YELLOW"
            fi
            ;;
        9)
            exit 0
            ;;
        *)
            print_msg "Invalid option" "$RED"
            ;;
    esac
}

# Parse command line arguments
if [ $# -eq 0 ]; then
    # Interactive mode
    while true; do
        show_menu
    done
else
    case "$1" in
        install)
            install_dependencies
            ;;
        start)
            start_server
            ;;
        stop)
            stop_server
            ;;
        restart)
            stop_server
            start_server
            ;;
        status)
            check_status
            ;;
        test)
            test_location
            ;;
        setup)
            install_dependencies
            check_permission
            configure_claude
            start_server
            test_location
            ;;
        logs)
            if [ -f "$LOG_FILE" ]; then
                tail -f "$LOG_FILE"
            else
                print_msg "No log file found" "$YELLOW"
            fi
            ;;
        *)
            echo "Usage: $0 [install|start|stop|restart|status|test|setup|logs]"
            echo "  Or run without arguments for interactive menu"
            exit 1
            ;;
    esac
fi