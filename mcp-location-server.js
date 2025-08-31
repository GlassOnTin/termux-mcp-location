#!/usr/bin/env node

const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { exec } = require('child_process');
const { promisify } = require('util');

const execAsync = promisify(exec);

class LocationMCPServer {
  constructor() {
    this.server = new Server(
      {
        name: 'termux-location',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  setupHandlers() {
    // List available tools
    this.server.setRequestHandler('tools/list', async () => ({
      tools: [
        {
          name: 'get_location',
          description: 'Get current GPS location using termux-location',
          inputSchema: {
            type: 'object',
            properties: {
              provider: {
                type: 'string',
                enum: ['gps', 'network', 'passive'],
                description: 'Location provider to use',
                default: 'gps'
              },
              request: {
                type: 'string',
                enum: ['once', 'last', 'updates'],
                description: 'Request type: once for single update, last for cached, updates for continuous',
                default: 'once'
              }
            }
          }
        },
        {
          name: 'get_location_info',
          description: 'Get detailed location information including address',
          inputSchema: {
            type: 'object',
            properties: {
              latitude: {
                type: 'number',
                description: 'Latitude for reverse geocoding'
              },
              longitude: {
                type: 'number',
                description: 'Longitude for reverse geocoding'
              }
            }
          }
        },
        {
          name: 'check_location_permission',
          description: 'Check if location permissions are granted',
          inputSchema: {
            type: 'object',
            properties: {}
          }
        }
      ]
    }));

    // Handle tool calls
    this.server.setRequestHandler('tools/call', async (request) => {
      const { name, arguments: args } = request.params;

      switch (name) {
        case 'get_location':
          return await this.getLocation(args);
        
        case 'get_location_info':
          return await this.getLocationInfo(args);
        
        case 'check_location_permission':
          return await this.checkLocationPermission();
        
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    });
  }

  async getLocation(args = {}) {
    const provider = args.provider || 'gps';
    const request = args.request || 'once';
    
    try {
      // Check if termux-location is available
      await execAsync('which termux-location');
      
      let command = `termux-location -p ${provider}`;
      if (request === 'last') {
        command += ' -r last';
      } else if (request === 'once') {
        command += ' -r once';
      }
      
      const { stdout, stderr } = await execAsync(command);
      
      if (stderr) {
        return {
          content: [
            {
              type: 'text',
              text: `Error getting location: ${stderr}`
            }
          ]
        };
      }
      
      try {
        const location = JSON.parse(stdout);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                status: 'success',
                location: {
                  latitude: location.latitude,
                  longitude: location.longitude,
                  altitude: location.altitude,
                  accuracy: location.accuracy,
                  bearing: location.bearing,
                  speed: location.speed,
                  provider: location.provider,
                  timestamp: new Date().toISOString()
                }
              }, null, 2)
            }
          ]
        };
      } catch (e) {
        return {
          content: [
            {
              type: 'text',
              text: `Failed to parse location data: ${e.message}`
            }
          ]
        };
      }
    } catch (error) {
      if (error.message.includes('which')) {
        return {
          content: [
            {
              type: 'text',
              text: 'termux-location not found. Please install termux-api package and Termux:API app'
            }
          ]
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: `Error: ${error.message}`
          }
        ]
      };
    }
  }

  async getLocationInfo(args) {
    if (!args.latitude || !args.longitude) {
      // Get current location first
      const locationResult = await this.getLocation();
      try {
        const content = JSON.parse(locationResult.content[0].text);
        if (content.status === 'success') {
          args.latitude = content.location.latitude;
          args.longitude = content.location.longitude;
        } else {
          return locationResult;
        }
      } catch {
        return locationResult;
      }
    }

    try {
      // Use termux-geocode for reverse geocoding if available
      const { stdout } = await execAsync(
        `termux-geocode ${args.latitude} ${args.longitude}`
      );
      
      const addresses = JSON.parse(stdout);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'success',
              latitude: args.latitude,
              longitude: args.longitude,
              addresses: addresses
            }, null, 2)
          }
        ]
      };
    } catch (error) {
      // Fallback to just coordinates
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'success',
              latitude: args.latitude,
              longitude: args.longitude,
              note: 'Geocoding not available. Install termux-api for address lookup.'
            }, null, 2)
          }
        ]
      };
    }
  }

  async checkLocationPermission() {
    try {
      // Try to get location to check permission
      const { stdout, stderr } = await execAsync('termux-location -r last');
      
      if (stderr && stderr.includes('permission')) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                status: 'error',
                hasPermission: false,
                message: 'Location permission not granted. Please grant location permission to Termux:API app'
              }, null, 2)
            }
          ]
        };
      }
      
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'success',
              hasPermission: true,
              message: 'Location permission is granted'
            }, null, 2)
          }
        ]
      };
    } catch (error) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'error',
              message: `Could not check permission: ${error.message}`
            }, null, 2)
          }
        ]
      };
    }
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Termux Location MCP server running');
  }
}

const server = new LocationMCPServer();
server.run().catch(console.error);