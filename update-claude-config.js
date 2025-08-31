#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const configPath = path.join(process.env.HOME, '.claude.json');

// Read the current config
let config;
try {
  const configContent = fs.readFileSync(configPath, 'utf8');
  config = JSON.parse(configContent);
} catch (error) {
  console.error('Error reading .claude.json:', error);
  process.exit(1);
}

// Add MCP server configuration to the project
const projectPath = '/data/data/com.termux/files/home';
if (!config.projects) {
  config.projects = {};
}
if (!config.projects[projectPath]) {
  config.projects[projectPath] = {};
}

config.projects[projectPath].mcpServers = {
  'termux-location': {
    'command': 'node',
    'args': ['/data/data/com.termux/files/home/termux-mcp-location/mcp-location-server.js'],
    'env': {}
  }
};

// Write back the updated config
try {
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  console.log('✅ MCP server configuration added to Claude config');
  console.log('Please restart Claude Code or reload the window for changes to take effect');
} catch (error) {
  console.error('Error writing .claude.json:', error);
  process.exit(1);
}